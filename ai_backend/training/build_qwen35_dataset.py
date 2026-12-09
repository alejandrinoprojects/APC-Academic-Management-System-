"""
Build the 100%-verified Multi-Mode SFT dataset for Qwen3.5-2B fine-tuning.

Reads AUTHORITATIVELY from `gold_master_cmos.json` (the audited ground truth)
and pulls cached RapidOCR text by ID from `gemma4_hybrid_sft_verified.jsonl`,
guaranteeing every single training label matches the latest corrected gold master
with zero holdout overlap and zero train/serve prompt drift.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ai_backend.config import LEGACY_DATASET_DIR, LEGACY_REPO_DIR
from ai_backend.pipeline.prompts import build_hybrid_prompt, build_text_only_prompt
from ai_backend.pipeline.validator import validate_cmo_parse

OUT_DIR = Path(__file__).resolve().parent / "data"
OUT_JSONL = OUT_DIR / "qwen35_multimode_sft.jsonl"

COVER_SPLIT_RE = re.compile(r"---\s*COVER PAGE OCR\s*---", re.IGNORECASE)
SUMMARY_SPLIT_RE = re.compile(r"---\s*SUMMARY TABLE(?: PAGE)? OCR\s*---", re.IGNORECASE)


def split_ocr_sections(user_text: str) -> tuple[str, str]:
    cov_parts = COVER_SPLIT_RE.split(user_text, maxsplit=1)
    if len(cov_parts) < 2:
        return "", ""
    sum_parts = SUMMARY_SPLIT_RE.split(cov_parts[1], maxsplit=1)
    cover_ocr = sum_parts[0].strip()
    summary_ocr = sum_parts[1].strip() if len(sum_parts) > 1 else ""
    return cover_ocr, summary_ocr


def main() -> None:
    gold_master_src = LEGACY_DATASET_DIR / "gold_master_cmos.json"
    hybrid_ocr_cache_src = LEGACY_DATASET_DIR / "gemma4_hybrid_sft_verified.jsonl"
    holdout_src = LEGACY_DATASET_DIR / "gold_holdout_eval.json"

    holdout_rows = json.loads(holdout_src.read_text(encoding="utf-8"))
    holdout_ids = {r["id"] for r in holdout_rows}
    holdout_refs = {r["label"]["cmoReference"] for r in holdout_rows}

    # Index cached OCR text by sample id (never use labels from this stale file!)
    ocr_by_id: dict[str, tuple[str, str]] = {}
    if hybrid_ocr_cache_src.exists():
        for line in hybrid_ocr_cache_src.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            raw_user_text = r["messages"][0]["content"][-1]["text"]
            ocr_by_id[r["id"]] = split_ocr_sections(raw_user_text)

    gold_rows = json.loads(gold_master_src.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    written: list[dict] = []
    skipped_validation = 0

    for row in gold_rows:
        cid = row["id"]
        target_obj = row["label"]

        # Strict zero-leakage guard against blind holdout set
        assert cid not in holdout_ids, f"Holdout ID leaked into training set: {cid}"
        assert target_obj.get("cmoReference") not in holdout_refs, (
            f"Holdout CMO ref leaked into training set: {target_obj.get('cmoReference')}"
        )

        # Validate authoritative gold target against production schema
        verdict = validate_cmo_parse(target_obj)
        if verdict["needsReview"]:
            print(f"[WARN] Gold sample {cid} failed validator: {verdict['reasons']}")
            skipped_validation += 1
            continue

        cover_ocr, summary_ocr = ocr_by_id.get(cid, ("", ""))

        abs_images = [
            str((LEGACY_REPO_DIR / row["coverImageRel"]).resolve()),
            str((LEGACY_REPO_DIR / row["summaryImageRel"]).resolve()),
        ]
        for img_p in abs_images:
            assert Path(img_p).exists(), f"Missing training image: {img_p}"

        clean_target = json.dumps(target_obj, ensure_ascii=False)

        # 1. Hybrid example (Vision + OCR)
        written.append({
            "id": f"{cid}__hybrid",
            "baseId": cid,
            "mode": "hybrid",
            "images": abs_images,
            "userPrompt": build_hybrid_prompt(cover_ocr, summary_ocr, ocr_source="OCR"),
            "assistantJson": clean_target,
        })

        # 2. Text-only example (OCR -> plain-text LLM)
        if cover_ocr and summary_ocr:
            written.append({
                "id": f"{cid}__text",
                "baseId": cid,
                "mode": "text",
                "images": [],
                "userPrompt": build_text_only_prompt(cover_ocr, summary_ocr, source_label="OCR"),
                "assistantJson": clean_target,
            })

    with OUT_JSONL.open("w", encoding="utf-8") as f:
        for rec in written:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    n_hyb = sum(1 for r in written if r["mode"] == "hybrid")
    n_txt = sum(1 for r in written if r["mode"] == "text")
    print(f"Built from authoritative gold_master_cmos.json ({len(gold_rows)} CMOs):")
    print(f"Wrote {len(written)} verified SFT samples ({n_hyb} hybrid + {n_txt} text) -> {OUT_JSONL}")
    print(f"Skipped validation failures: {skipped_validation}")


if __name__ == "__main__":
    main()
