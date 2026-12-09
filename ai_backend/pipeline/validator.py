"""
Strict All-Fields Verification Gate for CHED CMO parses.

Design goal: 0% silent wrong passes.
Verifies EVERY metadata field + exact arithmetic + canonical category taxonomy +
source-text grounding (so truncated OCR or hallucinated CMO numbers cannot slip through).
"""
from __future__ import annotations

import re
from typing import Any

from ai_backend.config import CANONICAL_CATEGORIES, CATEGORY_TO_AMS_ID

TOLERANCE = 0.5
PLAUSIBLE_MIN = 60.0
PLAUSIBLE_MAX = 280.0

CANONICAL_REF_RE = re.compile(r"^CHED CMO No\.\s*([1-9]\d*),\s*s\.\s*(20\d{2})$")
LOOSE_REF_RE = re.compile(
    r"(?:CMO\s*)?No\.?[\s_|:-]*0*(\d+)\s*[,|;\n\r\s]*(?:s\.?|series\s*(?:of)?)\s*(20\d{2})",
    re.IGNORECASE,
)
SUBTOTAL_TITLE_RE = re.compile(
    r"^(?:sub[\s-]*total|grand\s*total|total(?:\s*(?:units|no\.?\s*of\s*units|technical|non[\s-]*technical))?)\b",
    re.IGNORECASE,
)
SUMMARY_TOTAL_MARKER_RE = re.compile(
    r"(?:grand\s*total|^\s*total\b[^\n]{0,50}\b(?:[6-9]\d|[12]\d{2})\b|\btotal\s*(?:units|minimum|credit)[^\n]{0,30}\b(?:[6-9]\d|[12]\d{2})\b)",
    re.IGNORECASE | re.MULTILINE,
)


def _num(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).strip())
    except Exception:
        return None


def canonicalize_cmo_ref(raw: Any) -> str:
    s = str(raw or "").strip()
    m = LOOSE_REF_RE.search(s)
    if m:
        return f"CHED CMO No. {int(m.group(1))}, s. {int(m.group(2))}"
    return s


def extract_cover_cmo_facts(cover_text: str) -> tuple[int | None, int | None]:
    """Extract (cmo_number, series_year) directly from cover OCR/PDF text if present."""
    if not cover_text:
        return None, None
    m = LOOSE_REF_RE.search(cover_text)
    if m:
        return int(m.group(1)), int(m.group(2))
    return None, None


def normalize_category(cat: Any) -> str | None:
    s = str(cat or "").strip()
    if s in CANONICAL_CATEGORIES:
        return s
    low = s.lower()
    for c in CANONICAL_CATEGORIES:
        if low == c.lower():
            return c
    return None


def validate_cmo_parse(
    pred: dict[str, Any] | None,
    *,
    cover_text: str = "",
    summary_text: str = "",
    tolerance: float = TOLERANCE,
) -> dict[str, Any]:
    """
    Validate all metadata fields and arithmetic of a parsed CHED CMO record.
    Returns a pure verdict dict; never mutates `pred`.
    """
    pred = pred if isinstance(pred, dict) else {}
    reasons: list[dict[str, str]] = []

    # 1. cmoReference format & cover grounding
    ref_raw = str(pred.get("cmoReference") or "").strip()
    ref_match = CANONICAL_REF_RE.match(ref_raw)
    ref_num: int | None = None
    ref_year: int | None = None
    if not ref_raw:
        reasons.append({"code": "MISSING_CMO_REF", "message": "cmoReference is missing."})
    elif not ref_match:
        reasons.append({
            "code": "NON_CANONICAL_CMO_REF",
            "message": f"cmoReference '{ref_raw}' must follow 'CHED CMO No. <N>, s. <YYYY>'.",
        })
        m_loose = LOOSE_REF_RE.search(ref_raw)
        if m_loose:
            ref_num, ref_year = int(m_loose.group(1)), int(m_loose.group(2))
    else:
        ref_num, ref_year = int(ref_match.group(1)), int(ref_match.group(2))

    cov_num, cov_year = extract_cover_cmo_facts(cover_text)
    if cov_num is not None and ref_num is not None and cov_num != ref_num:
        reasons.append({
            "code": "CMO_NUM_MISMATCH_COVER",
            "message": f"cmoReference says No. {ref_num} but cover text states No. {cov_num}.",
        })
    if cov_year is not None and ref_year is not None and cov_year != ref_year:
        reasons.append({
            "code": "CMO_YEAR_MISMATCH_COVER",
            "message": f"cmoReference says s. {ref_year} but cover text states s. {cov_year}.",
        })

    # 2. effectiveYear integer & consistency with CMO series year
    eff_raw = pred.get("effectiveYear")
    eff_year: int | None = None
    try:
        if isinstance(eff_raw, bool) or eff_raw is None:
            raise ValueError
        eff_year = int(str(eff_raw).strip())
    except Exception:
        eff_year = None

    if eff_year is None or not (2000 <= eff_year <= 2035):
        reasons.append({
            "code": "INVALID_EFFECTIVE_YEAR",
            "message": f"effectiveYear '{eff_raw}' must be a valid 4-digit year integer.",
        })
    elif ref_year is not None and eff_year != ref_year:
        reasons.append({
            "code": "YEAR_MISMATCH_REF",
            "message": f"effectiveYear ({eff_year}) does not match cmoReference series year ({ref_year}).",
        })

    # 3. program & title
    program = str(pred.get("program") or "").strip()
    title = str(pred.get("title") or "").strip()
    if len(program) < 4:
        reasons.append({"code": "MISSING_PROGRAM", "message": "program name is missing or too short."})
    if len(title) < 8:
        reasons.append({"code": "MISSING_TITLE", "message": "Official CMO title is missing or too short."})

    # 4. items + taxonomy + subtotal checks
    raw_items = pred.get("items")
    items: list[dict[str, Any]] = []
    bad_categories: list[str] = []
    subtotal_rows: list[str] = []

    if isinstance(raw_items, list):
        for it in raw_items:
            if not isinstance(it, dict):
                continue
            units = _num(it.get("units"))
            it_title = str(it.get("title") or "").strip()
            cat_raw = str(it.get("category") or "").strip()
            cat_norm = normalize_category(cat_raw)
            if units is None or not it_title:
                continue
            if SUBTOTAL_TITLE_RE.match(it_title):
                subtotal_rows.append(it_title)
            if cat_norm is None:
                bad_categories.append(f"{it_title} -> '{cat_raw}'")
            items.append({
                "title": it_title,
                "units": round(units, 2),
                "category": cat_norm or cat_raw,
                "categoryId": CATEGORY_TO_AMS_ID.get(cat_norm or "", "cat-core"),
            })

    if not items:
        reasons.append({"code": "NO_ITEMS", "message": "Parser returned no usable curriculum rows."})
    if any(i["units"] <= 0 for i in items):
        reasons.append({"code": "NON_POSITIVE_UNITS", "message": "One or more rows have zero or negative units."})
    if subtotal_rows:
        reasons.append({
            "code": "SUBTOTAL_INCLUDED",
            "message": f"Subtotal/total row(s) leaked into items: {', '.join(subtotal_rows)}.",
        })
    if bad_categories:
        reasons.append({
            "code": "INVALID_CATEGORY",
            "message": f"Non-canonical category label(s): {'; '.join(bad_categories[:4])}.",
        })

    # Exact duplicate (title + units) check
    seen_exact: set[tuple[str, float]] = set()
    dup_exact: list[str] = []
    for i in items:
        k = (i["title"].lower(), i["units"])
        if k in seen_exact:
            dup_exact.append(f"{i['title']} ({i['units']}u)")
        seen_exact.add(k)
    if dup_exact:
        reasons.append({
            "code": "DUPLICATE_ROW",
            "message": f"Duplicate identical row(s): {', '.join(dup_exact)}.",
        })

    # 5. Arithmetic consistency
    items_total = round(sum(i["units"] for i in items), 2)
    stated = _num(pred.get("minTotalUnits"))
    delta: float | None = None

    if stated is None:
        if items:
            reasons.append({
                "code": "STATED_TOTAL_MISSING",
                "message": "Parser did not report minTotalUnits.",
            })
    else:
        delta = round(items_total - stated, 2)
        if abs(delta) > tolerance:
            reasons.append({
                "code": "TOTAL_MISMATCH",
                "message": (
                    f"Rows sum to {items_total:g}u but minTotalUnits is {stated:g}u "
                    f"({delta:+g}u). Fix misread digit, missing row, or extra subtotal row."
                ),
            })

    if items and not (PLAUSIBLE_MIN <= items_total <= PLAUSIBLE_MAX):
        reasons.append({
            "code": "IMPLAUSIBLE_TOTAL",
            "message": f"Row sum {items_total:g}u is outside the plausible CHED range ({PLAUSIBLE_MIN:g}-{PLAUSIBLE_MAX:g}u).",
        })

    # 6. Summary OCR truncation guard (prevents silent wrong passes like truncated multi-page tables)
    if summary_text and len(summary_text) > 200 and not SUMMARY_TOTAL_MARKER_RE.search(summary_text):
        reasons.append({
            "code": "POSSIBLE_TRUNCATED_SUMMARY",
            "message": "Summary text has no TOTAL / GRAND TOTAL line; source page may be truncated.",
        })

    return {
        "needsReview": bool(reasons),
        "reasons": reasons,
        "statedTotal": stated,
        "itemsTotal": items_total,
        "delta": delta,
        "itemCount": len(items),
        "normalizedItems": items,
    }
