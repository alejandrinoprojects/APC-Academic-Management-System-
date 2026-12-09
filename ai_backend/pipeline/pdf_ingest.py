"""
PDF ingestion:
1. Digital PDF fast-path via PyMuPDF (exact native text, 0 OCR errors).
2. Scanned PDF path: locate cover page + summary table page(s) and render crisp
   per-page PNGs (no lossy giant stitched strips).
"""
from __future__ import annotations

import re
from typing import Any

SUMMARY_HEADER_RE = re.compile(
    r"(?:summary\s+of\s+(?:the\s+)?(?:curriculum|units|minimum)|curriculum\s+summary|total\s+no\.?\s*of\s*units)",
    re.IGNORECASE,
)


def ingest_pdf_bytes(
    pdf_bytes: bytes,
    *,
    cover_page: int = 1,
    summary_pages: list[int] | None = None,
    dpi: int = 200,
) -> dict[str, Any]:
    """
    Inspect PDF bytes and return extracted native text and/or rendered PNG bytes.
    Page numbers are 1-indexed.
    """
    import pymupdf as fitz  # type: ignore

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        total_pages = len(doc)
        if total_pages == 0:
            raise ValueError("PDF has 0 pages.")

        cov_idx = max(0, min(total_pages - 1, cover_page - 1))
        cover_native = doc[cov_idx].get_text("text").strip()

        # Detect summary pages automatically if not provided
        if summary_pages:
            sum_indices = [max(0, min(total_pages - 1, p - 1)) for p in summary_pages]
        else:
            detected = []
            for idx in range(total_pages):
                txt = doc[idx].get_text("text") or ""
                if SUMMARY_HEADER_RE.search(txt):
                    detected.append(idx)
                    if idx + 1 < total_pages and len(detected) < 3:
                        nxt = doc[idx + 1].get_text("text") or ""
                        if re.search(r"\b(?:grand\s*total|sub[\s-]*total|nstp|physical\s+education)\b", nxt, re.I):
                            detected.append(idx + 1)
                    break

            # For scanned image-only PDFs (no native text), scan pages 4..24 quickly with low-DPI RapidOCR
            if not detected and len(cover_native) < 120:
                try:
                    from ai_backend.pipeline.ocr_engine import run_rapid_ocr_bytes

                    scan_mat = fitz.Matrix(110 / 72.0, 110 / 72.0)
                    scan_end = min(total_pages, 24)
                    for idx in range(3, scan_end):
                        low_png = doc[idx].get_pixmap(matrix=scan_mat, alpha=False).tobytes("png")
                        ocr_txt, _ = run_rapid_ocr_bytes(low_png)
                        if SUMMARY_HEADER_RE.search(ocr_txt):
                            detected.append(idx)
                            if (
                                idx + 1 < total_pages
                                and not re.search(r"\bgrand\s*total\b", ocr_txt, re.I)
                            ):
                                nxt_png = doc[idx + 1].get_pixmap(matrix=scan_mat, alpha=False).tobytes("png")
                                nxt_txt, _ = run_rapid_ocr_bytes(nxt_png)
                                if re.search(r"\b(?:grand\s*total|sub[\s-]*total|nstp|physical\s+education)\b", nxt_txt, re.I):
                                    detected.append(idx + 1)
                            break
                except Exception:
                    pass

            sum_indices = detected or [min(total_pages - 1, 1)]

        summary_native_parts = [doc[i].get_text("text").strip() for i in sum_indices]
        summary_native = "\n\n".join(p for p in summary_native_parts if p)

        # Render PNGs for vision / OCR path
        scale = dpi / 72.0
        mat = fitz.Matrix(scale, scale)
        cover_png = doc[cov_idx].get_pixmap(matrix=mat, alpha=False).tobytes("png")
        summary_pngs = [doc[i].get_pixmap(matrix=mat, alpha=False).tobytes("png") for i in sum_indices]

        is_digital = len(cover_native) >= 120 and len(summary_native) >= 120
        return {
            "pageCount": total_pages,
            "isDigital": is_digital,
            "coverPage": cov_idx + 1,
            "summaryPages": [i + 1 for i in sum_indices],
            "coverText": cover_native,
            "summaryText": summary_native,
            "coverPng": cover_png,
            "summaryPngs": summary_pngs,
        }
    finally:
        doc.close()
