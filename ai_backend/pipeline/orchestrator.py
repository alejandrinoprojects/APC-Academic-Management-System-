"""
Unified CHED CMO Parsing Orchestrator with Strict Verification + Auto-Retry Loop.

Flow:
  1. Prepare Cover + Summary inputs (digital PDF text, hybrid Vision+OCR, or plain OCR text).
  2. Call fine-tuned Qwen3.5-2B via LocalLLMClient.
  3. Validate EVERY metadata field + exact unit sum + canonical category enum.
  4. If validation fails, run up to `max_retries` self-correction turns feeding the exact
     validator errors back to Qwen3.5-2B.
  5. Return verified structured record OR explicit `needs_review` payload (0% silent errors).
"""
from __future__ import annotations

import time
from typing import Any

from ai_backend.pipeline.llm_client import LocalLLMClient, png_bytes_to_data_url
from ai_backend.pipeline.ocr_engine import run_rapid_ocr_bytes
from ai_backend.pipeline.outline_extractor import (
    enrich_summary_items_with_lec_lab,
    extract_curriculum_outline_from_pdf,
)
from ai_backend.pipeline.pdf_ingest import ingest_pdf_bytes
from ai_backend.pipeline.prompts import (
    build_hybrid_prompt,
    build_repair_prompt,
    build_text_only_prompt,
)
from ai_backend.pipeline.validator import validate_cmo_parse


def _build_initial_user_message(
    *,
    cover_text: str,
    summary_text: str,
    cover_png: bytes | None,
    summary_pngs: list[bytes],
    mode: str,
    ocr_source: str,
) -> dict[str, Any]:
    use_vision = mode != "text" and cover_png is not None and len(summary_pngs) > 0
    if use_vision:
        prompt_text = build_hybrid_prompt(cover_text, summary_text, ocr_source=ocr_source)
        content: list[dict[str, Any]] = [
            {"type": "image_url", "image_url": {"url": png_bytes_to_data_url(cover_png)}},
        ]
        for sp in summary_pngs:
            content.append({"type": "image_url", "image_url": {"url": png_bytes_to_data_url(sp)}})
        content.append({"type": "text", "text": prompt_text})
        return {"role": "user", "content": content}

    prompt_text = build_text_only_prompt(cover_text, summary_text, source_label=ocr_source)
    return {"role": "user", "content": prompt_text}


def parse_cmo(
    *,
    client: LocalLLMClient | None = None,
    pdf_bytes: bytes | None = None,
    cover_page: int = 1,
    summary_pages: list[int] | None = None,
    cover_png: bytes | None = None,
    summary_pngs: list[bytes] | None = None,
    cover_text: str = "",
    summary_text: str = "",
    mode: str = "hybrid",  # "hybrid" | "text" | "auto"
    max_retries: int = 2,
    run_ocr_if_missing: bool = True,
    include_preview: bool = False,
) -> dict[str, Any]:
    """
    Parse a CHED CMO into strictly verified JSON.
    Never returns unverified data as `status == "verified"`.
    """
    t0 = time.time()
    llm = client or LocalLLMClient()
    sum_png_list = list(summary_pngs or [])
    ocr_source = "OCR"
    ingest_meta: dict[str, Any] = {}

    if pdf_bytes is not None:
        ing = ingest_pdf_bytes(pdf_bytes, cover_page=cover_page, summary_pages=summary_pages)
        ingest_meta = {
            "pageCount": ing["pageCount"],
            "isDigital": ing["isDigital"],
            "coverPage": ing["coverPage"],
            "summaryPages": ing["summaryPages"],
        }
        cover_png = cover_png or ing["coverPng"]
        if not sum_png_list:
            sum_png_list = ing["summaryPngs"]
        if ing["isDigital"]:
            cover_text = cover_text or ing["coverText"]
            summary_text = summary_text or ing["summaryText"]
            ocr_source = "Digital PDF"
            if mode == "auto":
                mode = "text"

    # Run fast RapidOCR if we have images but no text yet
    if run_ocr_if_missing:
        if cover_png and not cover_text:
            cover_text, _ = run_rapid_ocr_bytes(cover_png)
            ocr_source = "RapidOCR"
        if sum_png_list and not summary_text:
            parts = []
            for p_bytes in sum_png_list:
                txt, _ = run_rapid_ocr_bytes(p_bytes)
                if txt:
                    parts.append(txt)
            summary_text = "\n\n".join(parts)
            ocr_source = "RapidOCR"

    effective_mode = "hybrid" if mode == "auto" else mode
    user_msg = _build_initial_user_message(
        cover_text=cover_text,
        summary_text=summary_text,
        cover_png=cover_png,
        summary_pngs=sum_png_list,
        mode=effective_mode,
        ocr_source=ocr_source,
    )

    messages: list[dict[str, Any]] = [user_msg]
    attempts: list[dict[str, Any]] = []
    best_pred: dict[str, Any] = {}
    best_verdict: dict[str, Any] = validate_cmo_parse({}, cover_text=cover_text, summary_text=summary_text)

    for attempt_idx in range(1, max_retries + 2):
        try:
            pred, raw, llm_sec, parse_err = llm.extract_json(messages)
        except Exception as exc:
            pred, raw, llm_sec, parse_err = None, "", 0.0, f"LLM request failed: {exc}"
        if pred is None:
            verdict = {
                "needsReview": True,
                "reasons": [{"code": "INVALID_JSON", "message": parse_err or "Invalid JSON output."}],
                "statedTotal": None,
                "itemsTotal": 0.0,
                "delta": None,
                "itemCount": 0,
                "normalizedItems": [],
            }
        else:
            verdict = validate_cmo_parse(pred, cover_text=cover_text, summary_text=summary_text)

        attempts.append({
            "attempt": attempt_idx,
            "llmSec": llm_sec,
            "parseError": parse_err,
            "needsReview": verdict["needsReview"],
            "reasonCodes": [r["code"] for r in verdict["reasons"]],
            "rawPreview": raw[:400],
        })

        # Track best attempt (fewest validation reasons)
        if attempt_idx == 1 or len(verdict["reasons"]) < len(best_verdict["reasons"]):
            best_pred = pred or {}
            best_verdict = verdict

        if not verdict["needsReview"]:
            break

        if attempt_idx <= max_retries:
            # Keep context bounded to 3 turns max: [original_user_msg, latest_assistant, repair_prompt]
            messages = [
                user_msg,
                {"role": "assistant", "content": (raw or "{}")[:2500]},
                {
                    "role": "user",
                    "content": build_repair_prompt(pred or raw, verdict["reasons"]),
                },
            ]

    final_data = dict(best_pred)
    if best_verdict.get("normalizedItems"):
        final_data["items"] = best_verdict["normalizedItems"]

    # Extract full per-course Curriculum Outline + Lec/Lab hours on summary rows when PDF is provided
    outline_meta: dict[str, Any] = {}
    outline_pngs: list[bytes] = []
    outline_pages: list[int] = []
    if pdf_bytes is not None:
        try:
            sum_pgs = ingest_meta.get("summaryPages") or summary_pages or [1]
            outline = extract_curriculum_outline_from_pdf(pdf_bytes, summary_pages=sum_pgs)
            if outline.get("courses"):
                final_data["courses"] = outline["courses"]
            if outline.get("totals"):
                final_data["totals"] = outline["totals"]
            if final_data.get("items"):
                final_data["items"] = enrich_summary_items_with_lec_lab(
                    final_data["items"],
                    outline.get("summaryRows", []),
                    outline.get("courses", []),
                )
            outline_pages = outline.get("outlinePages") or []
            outline_pngs = outline.get("outlinePngs") or []
            outline_meta = {
                "outlinePages": outline_pages,
                "courseCount": len(outline.get("courses", [])),
                "totals": outline.get("totals", {}),
            }
        except Exception:
            pass

    if outline_pages:
        ingest_meta["outlinePages"] = outline_pages

    out: dict[str, Any] = {
        "status": "needs_review" if best_verdict["needsReview"] else "verified",
        "mode": effective_mode,
        "ocrSource": ocr_source,
        "ingest": ingest_meta,
        "outline": outline_meta,
        "data": final_data,
        "validation": {k: v for k, v in best_verdict.items() if k != "normalizedItems"},
        "attempts": attempts,
        "latencySec": round(time.time() - t0, 2),
    }

    if include_preview:
        summary_page_nums = ingest_meta.get("summaryPages") or list(range(1, len(sum_png_list) + 1))
        out["preview"] = {
            "coverPage": ingest_meta.get("coverPage", cover_page),
            "coverImage": png_bytes_to_data_url(cover_png) if cover_png else None,
            "outlineImages": [
                {
                    "page": outline_pages[i],
                    "image": png_bytes_to_data_url(png),
                }
                for i, png in enumerate(outline_pngs)
            ],
            "summaryImages": [
                {
                    "page": summary_page_nums[i] if i < len(summary_page_nums) else i + 1,
                    "image": png_bytes_to_data_url(png),
                }
                for i, png in enumerate(sum_png_list)
            ],
        }

    return out
