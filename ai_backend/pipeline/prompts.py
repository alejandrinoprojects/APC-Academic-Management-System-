"""
Canonical prompts for CHED CMO extraction and deterministic self-correction retries.
Shared identically between SFT dataset generation, evaluation, and production serving
so there is zero train/serve prompt drift.
"""
from __future__ import annotations

import json
from typing import Any

from ai_backend.config import CANONICAL_CATEGORIES

CATEGORIES_LIST_STR = ", ".join(f'"{c}"' for c in CANONICAL_CATEGORIES)

BASE_EXTRACTION_RULES = (
    "You are a strict CHED CMO curriculum parser. Extract the exact official metadata and "
    "every top-level curriculum category row whose units add up EXACTLY to minTotalUnits.\n"
    "Strict rules:\n"
    "1. cmoReference MUST use the canonical format: \"CHED CMO No. <number>, s. <YYYY>\" (exact number and series year from the cover page).\n"
    "2. effectiveYear MUST be the 4-digit integer series year from the CMO header (e.g. 2017 for s. 2017).\n"
    "3. NEVER include Sub-Total, Sub-total, Total, or Grand Total rows inside items.\n"
    "4. NEVER double-count PE/NSTP if they are already inside a combined PE & NSTP or Mandated Courses row.\n"
    "5. Every item.category MUST be EXACTLY one of: " + CATEGORIES_LIST_STR + ".\n"
    "6. Verify sum(item.units) == minTotalUnits before answering.\n"
    "Return ONLY valid JSON with keys: cmoReference, effectiveYear, program, title, minTotalUnits, items "
    "(array of {title, units, category})."
)


def build_hybrid_prompt(cover_ocr: str, summary_ocr: str, ocr_source: str = "OCR") -> str:
    cov = (cover_ocr or "").strip()[:3000]
    summ = (summary_ocr or "").strip()[:7500]
    parts = [
        BASE_EXTRACTION_RULES,
        "Cross-check the attached Cover Page and Summary Table images against the OCR text below to avoid any misread digits.",
    ]
    if cov:
        parts.append(f"--- COVER PAGE {ocr_source} ---\n{cov}")
    if summ:
        parts.append(f"--- SUMMARY TABLE {ocr_source} ---\n{summ}")
    return "\n\n".join(parts)


def build_text_only_prompt(cover_text: str, summary_text: str, source_label: str = "OCR") -> str:
    cov = (cover_text or "").strip()[:3500]
    summ = (summary_text or "").strip()[:9000]
    return (
        f"{BASE_EXTRACTION_RULES}\n\n"
        f"--- COVER PAGE ({source_label}) ---\n{cov}\n\n"
        f"--- SUMMARY TABLE ({source_label}) ---\n{summ}"
    )


def build_repair_prompt(
    previous_json: dict[str, Any] | str,
    validation_reasons: list[dict[str, Any]],
) -> str:
    err_lines = "\n".join(f"- [{r['code']}] {r['message']}" for r in validation_reasons)
    prev_str = (
        json.dumps(previous_json, ensure_ascii=False)
        if isinstance(previous_json, dict)
        else str(previous_json)[:2000]
    )
    return (
        "Your previous JSON output failed strict CHED verification checks:\n"
        f"{err_lines}\n\n"
        f"Previous output:\n{prev_str}\n\n"
        "Fix EVERY listed error using the original CMO Cover Page and Summary Table. "
        "Double-check each row's units and ensure sum(item.units) == minTotalUnits, "
        "cmoReference matches 'CHED CMO No. <N>, s. <YYYY>', effectiveYear is the integer series year, "
        f"and every category is one of [{CATEGORIES_LIST_STR}]. "
        "Return ONLY the corrected valid JSON object."
    )
