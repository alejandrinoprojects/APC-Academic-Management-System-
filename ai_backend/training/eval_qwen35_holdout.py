"""
Strict All-Fields Exactness Benchmark on the 10 unseen Blind Holdout CHED CMOs.

Tracks per-document exactness across EVERY field + 0% silent-wrong-pass verification:
  - cmoRefExact
  - yearExact
  - statedTotalExact
  - itemsSumExact (0.0u error)
  - itemCountExact
  - categoriesValid (all items use canonical CHED categories)
  - allCoreExact (ref + year + stated + sum==gt + valid categories ALL exact)
  - silentWrongPasses (passed validator despite any core error — MUST BE 0/10!)

Usage:
  python ai_backend/training/eval_qwen35_holdout.py --mode hybrid --retries 2 --tag qwen35_lora_hybrid
  python ai_backend/training/eval_qwen35_holdout.py --mode text-paddle --retries 2 --tag qwen35_lora_paddle_text
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ai_backend.config import (
    CANONICAL_CATEGORIES,
    LEGACY_DATASET_DIR,
    LEGACY_REPO_DIR,
    LLM_MODEL_ALIAS,
    LLM_SERVER_URL,
    LOGS_DIR,
)
from ai_backend.pipeline.llm_client import LocalLLMClient
from ai_backend.pipeline.orchestrator import parse_cmo
from ai_backend.pipeline.validator import canonicalize_cmo_ref


def main() -> None:
    ap = argparse.ArgumentParser(description="All-Fields Exactness Holdout Eval for Qwen3.5-2B")
    ap.add_argument("--server", default=LLM_SERVER_URL)
    ap.add_argument("--model", default=LLM_MODEL_ALIAS)
    ap.add_argument("--mode", choices=["hybrid", "text-rapid", "text-paddle", "hybrid-paddle"], default="hybrid")
    ap.add_argument("--retries", type=int, default=2)
    ap.add_argument("--tag", default="qwen35_lora_eval")
    ap.add_argument("--ids", nargs="*", default=None)
    args = ap.parse_args()

    if args.mode in ("text-paddle", "hybrid-paddle"):
        holdout_path = LEGACY_DATASET_DIR / "gold_holdout_paddleocr_vl.json"
    else:
        holdout_path = LEGACY_DATASET_DIR / "gold_holdout_hybrid_eval.json"

    rows = json.loads(holdout_path.read_text(encoding="utf-8"))
    if args.ids:
        want = set(args.ids)
        rows = [r for r in rows if r["id"] in want]

    client = LocalLLMClient(base_url=args.server, model=args.model)
    health = client.health()
    assert health.get("online"), f"LLM server offline at {args.server}"

    results = []
    ref_ok = yr_ok = stated_ok = sum_ok = cnt_ok = cat_ok = all_exact = verified_count = silent_wrong = 0

    print(f"\n=== ALL-FIELDS EXACTNESS EVAL [{args.tag}] mode={args.mode} retries={args.retries} ===", flush=True)
    for row in rows:
        gt = row["label"]
        cov_png = (LEGACY_REPO_DIR / row["coverImageRel"]).read_bytes()
        sum_png = (LEGACY_REPO_DIR / row["summaryImageRel"]).read_bytes()

        cover_txt = row.get("coverOcr") or ""
        summary_txt = row.get("summaryTable") if "paddle" in args.mode else (row.get("summaryOcr") or "")
        orch_mode = "text" if args.mode.startswith("text-") else "hybrid"

        res = parse_cmo(
            client=client,
            cover_png=None if orch_mode == "text" else cov_png,
            summary_pngs=[] if orch_mode == "text" else [sum_png],
            cover_text=cover_txt,
            summary_text=summary_txt,
            mode=orch_mode,
            max_retries=args.retries,
            run_ocr_if_missing=False,
        )

        pred = res["data"]
        val = res["validation"]

        p_ref = canonicalize_cmo_ref(pred.get("cmoReference"))
        g_ref = canonicalize_cmo_ref(gt["cmoReference"])
        r_match = p_ref == g_ref

        try:
            y_match = int(str(pred.get("effectiveYear") or "").strip()) == int(gt["effectiveYear"])
        except Exception:
            y_match = False

        p_stated = val.get("statedTotal")
        gt_u = float(gt["minTotalUnits"])
        s_match = p_stated is not None and abs(float(p_stated) - gt_u) <= 0.5

        items = pred.get("items") or []
        p_sum = round(sum(float(it["units"]) for it in items if isinstance(it, dict) and isinstance(it.get("units"), (int, float))), 2)
        delta = round(p_sum - gt_u, 2)
        is_sum_exact = abs(delta) == 0.0
        is_cnt_exact = len(items) == len(gt["items"])
        cats_valid = bool(items) and all(it.get("category") in CANONICAL_CATEGORIES for it in items)

        is_all_core_exact = r_match and y_match and s_match and is_sum_exact and cats_valid
        is_verified = res["status"] == "verified"
        is_silent_wrong = is_verified and not is_all_core_exact

        ref_ok += int(r_match)
        yr_ok += int(y_match)
        stated_ok += int(s_match)
        sum_ok += int(is_sum_exact)
        cnt_ok += int(is_cnt_exact)
        cat_ok += int(cats_valid)
        all_exact += int(is_all_core_exact)
        verified_count += int(is_verified)
        silent_wrong += int(is_silent_wrong)

        status_lbl = "VERIFIED" if is_verified else f"REVIEW({','.join(r['code'] for r in val['reasons'])})"
        print(
            f"{row['id']:17s} | ALL={'OK' if is_all_core_exact else 'NO'} | ref={'OK' if r_match else 'NO'} "
            f"| yr={'OK' if y_match else 'NO'} | sum={p_sum:5.1f}/{gt_u:5.1f} (d={delta:+5.1f}) "
            f"| n={len(items):2d}/{len(gt['items']):2d} | tries={len(res['attempts'])} | {status_lbl} | {res['latencySec']:.1f}s",
            flush=True,
        )

        results.append({
            "id": row["id"],
            "allCoreExact": is_all_core_exact,
            "silentWrongPass": is_silent_wrong,
            "status": res["status"],
            "refMatch": r_match,
            "yearMatch": y_match,
            "statedMatch": s_match,
            "sumExact": is_sum_exact,
            "countExact": is_cnt_exact,
            "categoriesValid": cats_valid,
            "gtRef": g_ref,
            "predRef": p_ref,
            "gtYear": gt["effectiveYear"],
            "predYear": pred.get("effectiveYear"),
            "gtUnits": gt_u,
            "predStated": p_stated,
            "predItemsSum": p_sum,
            "deltaUnits": delta,
            "predItemCount": len(items),
            "gtItemCount": len(gt["items"]),
            "predItems": [[it.get("title"), it.get("units"), it.get("category")] for it in items],
            "validation": val,
            "attempts": res["attempts"],
            "latencySec": res["latencySec"],
        })

    n = len(rows)
    summary = {
        "tag": args.tag,
        "mode": args.mode,
        "retries": args.retries,
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
        "totalUnseen": n,
        "allCoreExact": f"{all_exact}/{n}",
        "silentWrongPasses": f"{silent_wrong}/{n}",
        "verifiedByGate": f"{verified_count}/{n}",
        "cmoRefExact": f"{ref_ok}/{n}",
        "yearExact": f"{yr_ok}/{n}",
        "statedTotalExact": f"{stated_ok}/{n}",
        "itemsSumExact": f"{sum_ok}/{n}",
        "itemCountExact": f"{cnt_ok}/{n}",
        "categoriesValid": f"{cat_ok}/{n}",
        "results": results,
    }
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    out_file = LOGS_DIR / f"{args.tag}_holdout_eval.json"
    out_file.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== SUMMARY ===", flush=True)
    print(json.dumps({k: v for k, v in summary.items() if k != "results"}, indent=2), flush=True)
    print(f"Saved -> {out_file}", flush=True)


if __name__ == "__main__":
    main()
