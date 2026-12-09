"""
OCR engine adapters:
- Fast path: RapidOCR (ONNXRuntime CPU, ~0.4s/page)
- Heavy fallback: PaddleOCR-VL-1.8 per-page (only invoked if explicitly requested
  and available in the ROCm environment; never stitches multi-page summaries into
  one truncated generation).
"""
from __future__ import annotations

import re
import time
from typing import Any

_RAPID_OCR_INSTANCE: Any = None


def _get_rapid_ocr():
    global _RAPID_OCR_INSTANCE
    if _RAPID_OCR_INSTANCE is None:
        from rapidocr_onnxruntime import RapidOCR  # type: ignore
        _RAPID_OCR_INSTANCE = RapidOCR()
    return _RAPID_OCR_INSTANCE


def run_rapid_ocr_bytes(image_bytes: bytes) -> tuple[str, float]:
    """Run RapidOCR on PNG/JPEG bytes and reconstruct reading-order lines."""
    t0 = time.time()
    try:
        engine = _get_rapid_ocr()
    except ImportError:
        return "", 0.0

    import cv2  # type: ignore
    import numpy as np  # type: ignore

    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return "", round(time.time() - t0, 2)

    result, _ = engine(img)
    if not result:
        return "", round(time.time() - t0, 2)

    # Group OCR boxes by vertical line position for clean table rows
    entries = []
    for box, text, _score in result:
        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        entries.append((sum(ys) / 4.0, min(xs), str(text).strip()))
    entries.sort(key=lambda e: (round(e[0] / 14.0), e[1]))

    lines: list[list[tuple[float, str]]] = []
    last_y: float | None = None
    for y, x, txt in entries:
        if not txt:
            continue
        if last_y is None or abs(y - last_y) > 14.0:
            lines.append([(x, txt)])
            last_y = y
        else:
            lines[-1].append((x, txt))

    out_lines = []
    for row in lines:
        row.sort(key=lambda item: item[0])
        out_lines.append(" | ".join(t for _, t in row))
    return "\n".join(out_lines), round(time.time() - t0, 2)


def otsl_to_pipe_table(raw: str) -> str:
    """Convert PaddleOCR-VL OTSL table tags (<fcel>, <nl>, etc.) into pipe rows."""
    if "<fcel>" not in raw and "<nl>" not in raw:
        return raw.strip()
    lines = []
    for row in raw.split("<nl>"):
        row = row.strip()
        if not row:
            continue
        cells = re.split(r"<(?:fcel|lcel|ucel|ecel)>", row)
        cleaned = [c.strip() for c in cells if c.strip()]
        if cleaned:
            lines.append(" | ".join(cleaned))
    return "\n".join(lines)
