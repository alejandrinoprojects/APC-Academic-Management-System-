"""
Fine-tune Qwen/Qwen3.5-2B (Vision + Language) with LoRA on AMD ROCm PyTorch (BF16)
using the 100%-verified Multi-Mode CHED CMO dataset (Hybrid Vision+OCR + Text-Only).

Targets ONLY language_model linear layers that map 1:1 to unmerged tensors in
Qwen3.5-2B-UD-Q4_K_XL.gguf so `convert_lora_to_gguf.py` produces a clean GGUF LoRA
for `llama-server.exe --lora`.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("HF_HOME", r"D:\.hf_cache")
os.environ.setdefault("TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL", "1")

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import torch
from PIL import Image
from peft import LoraConfig, get_peft_model
from transformers import AutoProcessor, Qwen3_5ForConditionalGeneration

from ai_backend.config import LOGS_DIR, LORA_OUT_DIR, QWEN35_HF_DIR

DEFAULT_DATASET = Path(__file__).resolve().parent / "data" / "qwen35_multimode_sft.jsonl"
DEFAULT_OUT_DIR = LORA_OUT_DIR / "qwen35_2b_ched_lora"


def load_resized_rgb(path: str, max_side: int = 1008) -> Image.Image:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    scale = min(1.0, max_side / float(max(w, h)))
    if scale < 1.0:
        im = im.resize((max(28, int(w * scale)), max(28, int(h * scale))), Image.Resampling.LANCZOS)
    return im


def build_training_batch(processor, sample: dict, max_side: int = 1008):
    imgs = [load_resized_rgb(p, max_side=max_side) for p in sample.get("images") or []]
    if imgs:
        user_content = [{"type": "image", "image": im} for im in imgs]
        user_content.append({"type": "text", "text": sample["userPrompt"]})
    else:
        user_content = [{"type": "text", "text": sample["userPrompt"]}]

    asst_text = sample["assistantJson"]
    prompt_msgs = [{"role": "user", "content": user_content}]
    full_msgs = [
        {"role": "user", "content": user_content},
        {"role": "assistant", "content": [{"type": "text", "text": asst_text}]},
    ]

    prompt_str = processor.apply_chat_template(
        prompt_msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False
    )
    full_str = processor.apply_chat_template(
        full_msgs, tokenize=False, add_generation_prompt=False, enable_thinking=False
    )

    if imgs:
        prompt_inputs = processor(text=[prompt_str], images=imgs, return_tensors="pt")
        full_inputs = processor(text=[full_str], images=imgs, return_tensors="pt")
    else:
        prompt_inputs = processor(text=[prompt_str], return_tensors="pt")
        full_inputs = processor(text=[full_str], return_tensors="pt")

    prompt_len = int(prompt_inputs["input_ids"].shape[1])
    labels = full_inputs["input_ids"].clone()
    labels[:, :prompt_len] = -100
    full_inputs["labels"] = labels
    return dict(full_inputs), prompt_len, int(labels.shape[1] - prompt_len)


def main() -> None:
    ap = argparse.ArgumentParser(description="Fine-tune Qwen3.5-2B LoRA on AMD ROCm")
    ap.add_argument("--model-dir", default=str(QWEN35_HF_DIR))
    ap.add_argument("--dataset", default=str(DEFAULT_DATASET))
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR))
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--lr", type=float, default=1.5e-4)
    ap.add_argument("--grad-accum", type=int, default=4)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--max-side", type=int, default=768)
    ap.add_argument("--mode-filter", choices=["all", "hybrid", "text"], default="all")
    ap.add_argument("--grad-ckpt", action="store_true", help="Enable gradient checkpointing (slower, lower VRAM)")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    random.seed(args.seed)
    torch.manual_seed(args.seed)

    assert torch.cuda.is_available(), "ROCm/CUDA GPU not available!"
    dev = torch.device("cuda:0")
    props = torch.cuda.get_device_properties(0)
    print(f"Device: {torch.cuda.get_device_name(0)} ({props.total_memory / 1e9:.2f} GB VRAM)", flush=True)

    samples = [json.loads(l) for l in open(args.dataset, encoding="utf-8") if l.strip()]
    if args.mode_filter != "all":
        samples = [s for s in samples if s.get("mode") == args.mode_filter]
    print(f"Loaded {len(samples)} verified SFT samples from {args.dataset} (mode={args.mode_filter})", flush=True)

    t0 = time.time()
    processor = AutoProcessor.from_pretrained(args.model_dir)
    model = Qwen3_5ForConditionalGeneration.from_pretrained(
        args.model_dir,
        dtype=torch.bfloat16,
        attn_implementation="eager",
        use_kernels=False,
    ).to(dev)
    print(f"Loaded Qwen3.5-2B in {time.time() - t0:.1f}s | VRAM alloc: {torch.cuda.memory_allocated() / 1e9:.2f} GB", flush=True)

    # Freeze base model
    for p in model.parameters():
        p.requires_grad = False

    # Inspect language_model linear layers so we target ONLY GGUF-compatible unmerged weights
    allowed_suffixes = (
        "self_attn.q_proj",
        "self_attn.k_proj",
        "self_attn.v_proj",
        "self_attn.o_proj",
        "linear_attn.in_proj_qkv",
        "linear_attn.in_proj_z",
        "linear_attn.out_proj",
        "mlp.gate_proj",
        "mlp.up_proj",
        "mlp.down_proj",
    )
    matched_layers = []
    for name, mod in model.named_modules():
        if isinstance(mod, torch.nn.Linear) and "language_model.layers." in name:
            if any(name.endswith(sfx) for sfx in allowed_suffixes):
                matched_layers.append(name)
    print(f"Matched {len(matched_layers)} language_model linear modules (e.g. {matched_layers[:4]})", flush=True)
    assert len(matched_layers) > 0, "No Qwen3.5 language_model target linear layers found!"

    target_regex = (
        r".*language_model\.layers\.\d+\."
        r"(self_attn\.(q|k|v|o)_proj|linear_attn\.(in_proj_qkv|in_proj_z|out_proj)|mlp\.(gate|up|down)_proj)$"
    )
    lora_cfg = LoraConfig(
        r=args.rank,
        lora_alpha=args.rank * 2,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=target_regex,
    )
    model = get_peft_model(model, lora_cfg)
    model.print_trainable_parameters()

    model.config.use_cache = False
    if args.grad_ckpt:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()
        print("Gradient checkpointing: ENABLED", flush=True)
    else:
        print("Gradient checkpointing: DISABLED (fast mode)", flush=True)

    print(f"Pre-encoding {len(samples)} examples on CPU (max_side={args.max_side})...", flush=True)
    encoded = []
    for s in samples:
        batch, plen, alen = build_training_batch(processor, s, max_side=args.max_side)
        encoded.append((s["id"], batch, plen, alen))
    avg_tot = sum(b["input_ids"].shape[1] for _, b, _, _ in encoded) / len(encoded)
    avg_asst = sum(a for _, _, _, a in encoded) / len(encoded)
    max_tot = max(b["input_ids"].shape[1] for _, b, _, _ in encoded)
    print(f"Encoded {len(encoded)} examples | avg={avg_tot:.0f} tok (max={max_tot}, asst={avg_asst:.0f})", flush=True)

    trainable_params = [p for p in model.parameters() if p.requires_grad]
    optimizer = torch.optim.AdamW(trainable_params, lr=args.lr, weight_decay=0.01)

    total_opt_steps = math.ceil(len(encoded) * args.epochs / args.grad_accum)
    warmup_steps = max(2, int(total_opt_steps * 0.10))

    def lr_lambda(step: int) -> float:
        if step < warmup_steps:
            return float(step + 1) / float(warmup_steps)
        prog = (step - warmup_steps) / max(1, total_opt_steps - warmup_steps)
        return 0.1 + 0.9 * 0.5 * (1.0 + math.cos(math.pi * prog))

    scheduler = torch.optim.lr_scheduler.LambdaLR(optimizer, lr_lambda)

    model.train()
    history = []
    train_start = time.time()

    for epoch in range(1, args.epochs + 1):
        ep_t0 = time.time()
        order = list(range(len(encoded)))
        random.shuffle(order)
        ep_loss = 0.0
        optimizer.zero_grad(set_to_none=True)

        for step_idx, ei in enumerate(order, 1):
            _cid, cpu_batch, _, _ = encoded[ei]
            gpu_batch = {
                k: (v.to(dev, dtype=torch.bfloat16) if torch.is_floating_point(v) else v.to(dev))
                for k, v in cpu_batch.items()
            }
            out = model(**gpu_batch)
            loss = out.loss
            ep_loss += float(loss.item())
            (loss / args.grad_accum).backward()

            del gpu_batch, out, loss

            if step_idx % args.grad_accum == 0 or step_idx == len(order):
                torch.nn.utils.clip_grad_norm_(trainable_params, 1.0)
                optimizer.step()
                scheduler.step()
                optimizer.zero_grad(set_to_none=True)

            if step_idx % 10 == 0 or step_idx == len(order):
                el = time.time() - ep_t0
                print(
                    f"  [Ep {epoch}/{args.epochs} step {step_idx:3d}/{len(order)}] "
                    f"avg_loss={ep_loss / step_idx:.4f} | vram_peak={torch.cuda.max_memory_allocated() / 1e9:.2f} GB "
                    f"| {el / step_idx:.2f}s/sample ({el:.0f}s elapsed)",
                    flush=True,
                )

        avg_loss = ep_loss / len(order)
        peak_gb = torch.cuda.max_memory_allocated() / 1e9
        ep_sec = time.time() - ep_t0
        cur_lr = scheduler.get_last_lr()[0]
        rec = {
            "epoch": epoch,
            "avgLoss": round(avg_loss, 4),
            "lr": round(cur_lr, 6),
            "peakVramGb": round(peak_gb, 2),
            "sec": round(ep_sec, 1),
        }
        history.append(rec)
        print(
            f"Epoch {epoch}/{args.epochs} | loss={avg_loss:.4f} | lr={cur_lr:.2e} | peak_vram={peak_gb:.2f} GB | {ep_sec:.1f}s",
            flush=True,
        )
        # Save latest checkpoint after every epoch
        out_dir = Path(args.out_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        model.save_pretrained(str(out_dir))
        processor.save_pretrained(str(out_dir))
        torch.cuda.empty_cache()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(str(out_dir))
    processor.save_pretrained(str(out_dir))
    total_sec = round(time.time() - train_start, 1)

    summary = {
        "model": "Qwen/Qwen3.5-2B",
        "modeFilter": args.mode_filter,
        "datasetCount": len(encoded),
        "epochs": args.epochs,
        "loraRank": args.rank,
        "lr": args.lr,
        "initialLoss": history[0]["avgLoss"],
        "finalLoss": history[-1]["avgLoss"],
        "peakVramGb": max(h["peakVramGb"] for h in history),
        "trainSec": total_sec,
        "adapterDir": str(out_dir),
        "completedAt": datetime.now(timezone.utc).isoformat(),
        "history": history,
    }
    (out_dir / "training_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    (LOGS_DIR / "qwen35_lora_training_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== QWEN3.5-2B LORA FINE-TUNING COMPLETE ===", flush=True)
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
