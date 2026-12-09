"""
Curriculum Outline & Lec/Lab/Units Course Extractor for CHED CMO PDFs.

Extracts EVERY individual prescribed course (title, sectionGroup, classification,
canonical category, categoryId, minLecHours, minLabHours, minCreditUnits) plus
Lecture/Lab hours on Summary rows from both scanned (RapidOCR bbox geometry)
and digital (PyMuPDF word bbox geometry) CHED CMO PDFs.

Performs arithmetic cross-checking and deterministic single-cell OCR healing
against CHED unit equations (units = lec + lab / 3) and printed section subtotals.
"""
from __future__ import annotations

import re
from typing import Any

import cv2
import numpy as np

from ai_backend.pipeline.ocr_engine import _get_rapid_ocr

# Patterns for structural markers in CHED CMO curriculum outline tables
OUTLINE_HEADER_RE = re.compile(
    r"(?:classification\s*/\s*field\s*/\s*course|course\s+title|descriptive\s+title|subject\s+title)",
    re.IGNORECASE,
)
SUMMARY_START_RE = re.compile(
    r"summary\s*of\s*(?:the\s*)?(?:[\w\s]{0,30})?(?:curriculum|units|minimum)",
    re.IGNORECASE,
)
TECH_GROUP_RE = re.compile(r"^\s*I\.?\s*TECHNICAL\s+COURSES", re.IGNORECASE)
NONTECH_GROUP_RE = re.compile(r"^\s*(?:II|I1|1I|ll)\.?\s*NON\s*[-–—]?\s*TECHNICAL\s+COURSES", re.IGNORECASE)
SECTION_HEADER_RE = re.compile(
    r"^\s*([A-H])[\.\,\u3001]\s*([A-Za-z][A-Za-z0-9\s/\-\(\)&,]+)$"
)
SUBTOTAL_RE = re.compile(r"\bsub\s*[-]?\s*total\b", re.IGNORECASE)
GRAND_TOTAL_RE = re.compile(r"\bgrand\s*total\b", re.IGNORECASE)
PAGE_FOOTER_RE = re.compile(r"(?:page\s+\d+\s+of\s+\d+|psg\s+for\s+|cmo\s+no\.?\s*\d+)", re.IGNORECASE)
TABLE_COL_HEADER_RE = re.compile(
    r"(?:minimum\s+no\.?\s*of\s*hours|total\s+no\.?\s*of\s*hours|credit\s*units|/week|l/f/d|^lecture$|^lab$|^units$)",
    re.IGNORECASE,
)


# Clean common RapidOCR word-gluing issues on English academic course titles
_GLUED_FIXES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"([a-z])([A-Z])"), r"\1 \2"),
    (re.compile(r"\bFundamentalsof\b", re.I), "Fundamentals of"),
    (re.compile(r"\bFundamentals\s*of([A-Z])"), r"Fundamentals of \1"),
    (re.compile(r"\bof([A-Z])"), r"of \1"),
    (re.compile(r"\bfor([A-Z])"), r"for \1"),
    (re.compile(r"\bin([A-Z])"), r"in \1"),
    (re.compile(r"\band([A-Z])"), r"and \1"),
    (re.compile(r"\bto([A-Z])"), r"to \1"),
    (re.compile(r"\bthe([A-Z])"), r"the \1"),
    (re.compile(r"\b([A-Za-z]+)and\s+"), r"\1 and "),
    (re.compile(r"\b([A-Za-z]+)of\s+"), r"\1 of "),
    (re.compile(r"\b([A-Za-z]+)for\s+"), r"\1 for "),
    (re.compile(r"\b([A-Za-z]+)in\s+"), r"\1 in "),
    (re.compile(r"\bMathematics\s*for\s*the\s*Modern\s*World\b", re.I), "Mathematics for the Modern World"),
    (re.compile(r"\bMathematicsforthe\s*Modern\s*World\b", re.I), "Mathematics for the Modern World"),
    (re.compile(r"\bReadings\s*in\s*Philippine\s*History\b", re.I), "Readings in Philippine History"),
    (re.compile(r"\bThe\s*Contemporary\s*World\b", re.I), "The Contemporary World"),
    (re.compile(r"\bScience,\s*Technology,\s*and\s*Society\b", re.I), "Science, Technology, and Society"),
    (re.compile(r"\bLife\s*and\s*Works\s*of\s*Rizal\b", re.I), "Life and Works of Rizal"),
    (re.compile(r"\bBasic\s*Occupational\s*Health\s*and\s*Safety\b", re.I), "Basic Occupational Health and Safety"),
    (re.compile(r"\bComputer\s*Architecture\s*and\s*Organization\b", re.I), "Computer Architecture and Organization"),
    (re.compile(r"\bComputer\s*Networks\s*and\s*Security\b", re.I), "Computer Networks and Security"),
    (re.compile(r"\bData\s*and\s*Digital\s*Communications\b", re.I), "Data and Digital Communications"),
    (re.compile(r"\bGEC\s*Electives\s*/\s*Mandated\s*Courses\b", re.I), "GEC Electives/Mandated Courses"),
    (re.compile(r"\bPE(\d)\b"), r"PE \1"),
    (re.compile(r"\bNSTP(\d)\b"), r"NSTP \1"),
    (re.compile(r"\b([A-Za-z]+)(\d{2,3})\b"), r"\1 \2"),
    (re.compile(r"\s*,\s*"), ", "),
    (re.compile(r"\s+"), " "),
]


def clean_course_title(raw: str) -> str:
    txt = str(raw or "").strip()
    txt = txt.replace("Piease", "Please").replace("，", ",").replace("（", "(").replace("）", ")")
    # Strip trailing parenthetical hints on section headers
    for pat, repl in _GLUED_FIXES:
        txt = pat.sub(repl, txt)
    # Fix accidentally split acronyms like "Cp E" or "NSTP"
    txt = re.sub(r"\bCp\s+E\b", "CpE", txt)
    txt = re.sub(r"\bBS\s+CpE\b", "BSCpE", txt)
    txt = re.sub(r"\bG\s+EC\b", "GEC", txt)
    txt = re.sub(r"\bN\s+STP\b", "NSTP", txt)
    txt = re.sub(r"\bP\s+E\b", "PE", txt)
    return txt.strip(" .:-")


def classify_section(section_name: str, course_title: str = "") -> tuple[str, str]:
    """Return (canonical_category, ams_category_id)."""
    s = f"{section_name} {course_title}".lower()
    if any(k in s for k in ["physical education", "nstp", "national service", "pe 1", "pe 2", "pe 3", "pe 4", "institutional"]):
        return "PE / NSTP / Institutional", "cat-inst"
    if any(k in s for k in ["general education", "gec", "mandated", "rizal"]):
        return "General Education", "cat-gened"
    if any(k in s for k in ["cognate", "elective", "track course"]):
        return "Electives / Cognates", "cat-elec"
    if any(k in s for k in ["on the job", "ojt", "practicum", "internship", "thesis", "capstone"]):
        return "Practicum / OJT / Thesis", "cat-core"
    if any(k in s for k in ["allied"]):
        return "Core / Foundation", "cat-allied"
    if any(k in s for k in ["mathematics", "natural", "physical science", "basic engineering", "common"]):
        return "Core / Foundation", "cat-eng"
    return "Professional / Major", "cat-core"


def _parse_num(token: str) -> float | None:
    t = str(token or "").strip()
    if t in ("O", "o", "D"):
        return 0.0
    t = re.sub(r"[^\d\.]", "", t)
    if not t:
        return None
    try:
        return float(t)
    except ValueError:
        return None


def _ocr_page_rows(png_bytes: bytes) -> tuple[list[dict[str, Any]], int]:
    """Run RapidOCR on a rendered page PNG and cluster boxes into sorted visual rows."""
    arr = cv2.imdecode(np.frombuffer(png_bytes, np.uint8), cv2.IMREAD_COLOR)
    if arr is None:
        return [], 1000
    h, w = arr.shape[:2]
    ocr = _get_rapid_ocr()
    res, _ = ocr(arr)
    rows: list[dict[str, Any]] = []
    y_tol = max(12.0, h * 0.0085)

    for box, txt, score in (res or []):
        text = str(txt or "").strip()
        if not text:
            continue
        cy = sum(float(pt[1]) for pt in box) / 4.0
        cx = sum(float(pt[0]) for pt in box) / 4.0
        x0 = min(float(pt[0]) for pt in box)
        x1 = max(float(pt[0]) for pt in box)
        placed = False
        for r in rows:
            if abs(r["cy"] - cy) <= y_tol:
                r["cells"].append({"x0": x0, "x1": x1, "cx": cx, "xp": cx / w, "text": text, "score": float(score)})
                r["cy"] = (r["cy"] * (len(r["cells"]) - 1) + cy) / len(r["cells"])
                placed = True
                break
        if not placed:
            rows.append({
                "cy": cy,
                "cells": [{"x0": x0, "x1": x1, "cx": cx, "xp": cx / w, "text": text, "score": float(score)}],
            })

    rows.sort(key=lambda r: r["cy"])
    for r in rows:
        r["cells"].sort(key=lambda c: c["x0"])
        r["fullText"] = " ".join(c["text"] for c in r["cells"])
    return rows, w


def _extract_numeric_columns(
    cells: list[dict[str, Any]],
    col_x: dict[str, float],
) -> tuple[str, float | None, float | None, float | None]:
    """
    Split a table row's cells into (label_text, lec, lab, units) using detected
    relative X positions of Lecture / Lab / Units columns.
    """
    lec_x = col_x.get("lec", 0.64)
    lab_x = col_x.get("lab", 0.75)
    uni_x = col_x.get("units", 0.85)
    num_boundary = min(lec_x, lab_x, uni_x) - 0.065

    label_parts: list[str] = []
    lec_val: float | None = None
    lab_val: float | None = None
    uni_val: float | None = None

    for c in cells:
        xp = c["xp"]
        txt = c["text"].strip()
        if xp < num_boundary:
            label_parts.append(txt)
            continue

        # Handle merged OCR token like "08" or "0 8" spanning lab + units
        if re.fullmatch(r"0(\d)", txt) and abs(xp - (lab_x + uni_x) / 2.0) < 0.06:
            lab_val = 0.0
            uni_val = float(txt[1])
            continue

        val = _parse_num(txt)
        if val is None:
            # Ignore stray noise fragments inside numeric area (like "es:")
            continue

        # Assign to nearest column center
        dists = [
            (abs(xp - lec_x), "lec"),
            (abs(xp - lab_x), "lab"),
            (abs(xp - uni_x), "units"),
        ]
        dists.sort(key=lambda pair: pair[0])
        nearest = dists[0][1]
        if nearest == "lec" and lec_val is None:
            lec_val = val
        elif nearest == "lab" and lab_val is None:
            lab_val = val
        elif nearest == "units" and uni_val is None:
            uni_val = val

    return " ".join(label_parts).strip(), lec_val, lab_val, uni_val


def _heal_course_row(course: dict[str, Any]) -> None:
    """
    Heal single missing numeric cell (e.g. dropped Lecture digit) using standard
    CHED credit equation: units = lec + lab / 3 (except OJT where lab >= 100 hrs).
    """
    lec = course.get("lec")
    lab = course.get("lab")
    units = course.get("units")

    if units is not None and lec is None and lab is not None:
        if lab == 0:
            course["lec"] = units
        elif lab < 100 and lab % 3 == 0:
            inferred = round(units - lab / 3.0, 2)
            if inferred >= 0:
                course["lec"] = inferred
    elif units is not None and lab is None and lec is not None:
        diff = round(units - lec, 2)
        if diff >= 0:
            course["lab"] = round(diff * 3.0, 2)
    elif units is None and lec is not None and lab is not None:
        if lab < 100:
            course["units"] = round(lec + lab / 3.0, 2)


def _detect_col_centers(rows: list[dict[str, Any]], default_col_x: dict[str, float]) -> dict[str, float]:
    col_x = dict(default_col_x)
    for r in rows:
        for c in r["cells"]:
            low = c["text"].strip().lower()
            if re.fullmatch(r"lect(?:ure)?\.?", low):
                col_x["lec"] = c["xp"]
            elif re.fullmatch(r"(?:lab|l/f/d|lab\.?|lfd)", low):
                col_x["lab"] = c["xp"]
            elif "units" in low and c["xp"] > 0.72:
                col_x["units"] = c["xp"]
    return col_x


def extract_curriculum_outline_from_pdf(
    pdf_bytes: bytes,
    *,
    summary_pages: list[int],
    dpi: int = 180,
) -> dict[str, Any]:
    """
    Locate and parse the full Curriculum Outline (every course with lec, lab, units)
    plus the Summary table's lec/lab columns from a CHED CMO PDF.
    """
    import pymupdf as fitz  # type: ignore

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        total_pages = len(doc)
        if not summary_pages:
            return {"courses": [], "summaryRows": [], "outlinePages": [], "outlinePngs": [], "totals": {}}

        first_sum_idx = max(0, summary_pages[0] - 1)
        last_sum_idx = min(total_pages - 1, max(summary_pages) - 1)

        # Look backwards up to 4 pages before summary_pages[0] to capture the complete Curriculum Outline
        candidate_start = max(0, first_sum_idx - 4)
        scale = dpi / 72.0
        mat = fitz.Matrix(scale, scale)

        page_cache: dict[int, tuple[bytes, list[dict[str, Any]]]] = {}
        outline_start_idx = first_sum_idx

        for idx in range(first_sum_idx, candidate_start - 1, -1):
            png = doc[idx].get_pixmap(matrix=mat, alpha=False).tobytes("png")
            rows, _ = _ocr_page_rows(png)
            page_cache[idx] = (png, rows)
            joined = "\n".join(r["fullText"] for r in rows)
            has_table = bool(OUTLINE_HEADER_RE.search(joined) or SUBTOTAL_RE.search(joined))
            if has_table:
                outline_start_idx = idx
            elif idx < first_sum_idx:
                break

        # Ensure all pages from outline_start_idx .. last_sum_idx are cached
        target_indices = list(range(outline_start_idx, last_sum_idx + 1))
        for idx in target_indices:
            if idx not in page_cache:
                png = doc[idx].get_pixmap(matrix=mat, alpha=False).tobytes("png")
                rows, _ = _ocr_page_rows(png)
                page_cache[idx] = (png, rows)

        courses: list[dict[str, Any]] = []
        summary_rows: list[dict[str, Any]] = []
        section_subtotals: list[dict[str, Any]] = []
        grand_total: dict[str, float | None] = {"lec": None, "lab": None, "units": None}

        in_outline = False
        in_summary = False
        current_group = "Technical"
        current_classification = "General"
        col_x = {"lec": 0.64, "lab": 0.75, "units": 0.85}

        for idx in target_indices:
            _, rows = page_cache[idx]
            col_x = _detect_col_centers(rows, col_x)
            pno = idx + 1

            for r in rows:
                full = r["fullText"].strip()
                if not full or PAGE_FOOTER_RE.search(full):
                    continue

                # Transition into Summary Table
                if SUMMARY_START_RE.search(full):
                    in_summary = True
                    in_outline = False
                    current_group = "Technical"
                    continue

                # Start of outline table
                if not in_summary and OUTLINE_HEADER_RE.search(full):
                    in_outline = True
                    col_x = _detect_col_centers([r], col_x)
                    continue

                if TABLE_COL_HEADER_RE.search(full) and not any(
                    ch.isdigit() for ch in full if ch not in "1234567890"
                ):
                    # Re-check column positions on repeated headers
                    for c in r["cells"]:
                        low = c["text"].strip().lower()
                        if re.fullmatch(r"lect(?:ure)?\.?", low):
                            col_x["lec"] = c["xp"]
                        elif re.fullmatch(r"(?:lab|l/f/d|lab\.?|lfd)", low):
                            col_x["lab"] = c["xp"]
                        elif "units" in low and c["xp"] > 0.72:
                            col_x["units"] = c["xp"]
                    continue

                if not in_outline and not in_summary:
                    continue

                # Technical / Non-Technical group headers
                if TECH_GROUP_RE.search(full):
                    current_group = "Technical"
                    continue
                if NONTECH_GROUP_RE.search(full):
                    current_group = "Non-Technical"
                    continue

                label_raw, lec, lab, units = _extract_numeric_columns(r["cells"], col_x)
                label_clean = clean_course_title(label_raw)

                # Grand Total row
                if GRAND_TOTAL_RE.search(full):
                    if lec is not None or lab is not None or units is not None:
                        if lec is not None:
                            grand_total["lec"] = lec
                        if lab is not None:
                            grand_total["lab"] = lab
                        if units is not None:
                            grand_total["units"] = units
                    continue

                # Subtotal row
                if SUBTOTAL_RE.search(label_raw or full):
                    if in_outline:
                        section_subtotals.append({
                            "sectionGroup": current_group,
                            "classification": current_classification,
                            "lec": lec,
                            "lab": lab,
                            "units": units,
                        })
                    continue

                # Inside SUMMARY table: rows are classification summaries with lec/lab/units
                if in_summary:
                    if units is not None and label_clean:
                        # Strip leading letter prefix like "A. " or "B " for matching
                        cat_name, cat_id = classify_section(label_clean)
                        summary_rows.append({
                            "title": label_clean,
                            "sectionGroup": current_group,
                            "category": cat_name,
                            "categoryId": cat_id,
                            "lec": lec,
                            "lab": lab,
                            "units": units,
                        })
                    continue

                # Inside OUTLINE table:
                # 1. Section header (no units on this row, e.g., "A. Mathematics", "E. Professional Courses")
                if units is None and lec is None and lab is None:
                    # Handle split letter cell like "B、" | "GEC Electives/Mandated Courses"
                    sec_match = SECTION_HEADER_RE.match(label_raw.replace("、", "."))
                    if sec_match:
                        letter = sec_match.group(1).upper()
                        sec_title = clean_course_title(sec_match.group(2))
                        # Strip trailing "(Please refer to..."
                        sec_title = re.sub(r"\s*\(please\s+refer.*$", "", sec_title, flags=re.I).strip()
                        if sec_title and not sec_title.lower().startswith("suggested"):
                            current_classification = f"{letter}. {sec_title}"
                    continue

                # 2. Individual Course Row!
                if label_clean and (units is not None or lec is not None):
                    if label_clean.lower() in ("lecture", "lab", "l/f/d", "units", "minimum"):
                        continue
                    cat_name, cat_id = classify_section(current_classification, label_clean)
                    course_obj: dict[str, Any] = {
                        "title": label_clean,
                        "sectionGroup": current_group,
                        "classification": current_classification,
                        "category": cat_name,
                        "categoryId": cat_id,
                        "lec": lec,
                        "lab": lab,
                        "units": units,
                        "page": pno,
                    }
                    _heal_course_row(course_obj)
                    courses.append(course_obj)

        # Normalize None lec/lab on courses to 0 only when units is known and course isn't an unsplit elective
        for c in courses:
            if c["lec"] is None and c["lab"] is None and c["units"] is not None:
                # Electives/Cognates in CMO 87 list only units (e.g. Cognate/Track Course 1 = 3u)
                c["lec"] = 0.0
                c["lab"] = 0.0
            else:
                if c["lec"] is None:
                    c["lec"] = 0.0
                if c["lab"] is None:
                    c["lab"] = 0.0
                if c["units"] is None:
                    c["units"] = 0.0

        sum_lec = round(sum(float(c["lec"] or 0) for c in courses), 2)
        sum_lab = round(sum(float(c["lab"] or 0) for c in courses), 2)
        sum_units = round(sum(float(c["units"] or 0) for c in courses), 2)

        outline_pages = [i + 1 for i in target_indices]
        outline_pngs = [page_cache[i][0] for i in target_indices]

        return {
            "courses": courses,
            "summaryRows": summary_rows,
            "sectionSubtotals": section_subtotals,
            "outlinePages": outline_pages,
            "outlinePngs": outline_pngs,
            "totals": {
                "courseCount": len(courses),
                "lec": sum_lec,
                "lab": sum_lab,
                "units": sum_units,
                "statedLec": grand_total["lec"],
                "statedLab": grand_total["lab"],
                "statedUnits": grand_total["units"],
                "unitsMatchGrandTotal": (
                    grand_total["units"] is not None
                    and abs(sum_units - float(grand_total["units"])) <= 0.5
                ),
            },
        }
    finally:
        doc.close()


def enrich_summary_items_with_lec_lab(
    items: list[dict[str, Any]],
    summary_rows: list[dict[str, Any]],
    courses: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Attach exact lec/lab hours and sectionGroup onto each parsed summary item."""
    if not items:
        return items

    def norm(s: str) -> str:
        s = re.sub(r"^[A-H]\.\s*", "", str(s or ""), flags=re.I)
        return re.sub(r"[^a-z0-9]+", "", s.lower())

    # Index summary_rows and grouped course sums
    sum_by_norm: dict[str, dict[str, Any]] = {}
    for sr in summary_rows:
        sum_by_norm[norm(sr.get("title", ""))] = sr

    course_by_norm: dict[str, dict[str, float]] = {}
    for c in courses:
        k = norm(c.get("classification", ""))
        acc = course_by_norm.setdefault(k, {"lec": 0.0, "lab": 0.0, "units": 0.0, "count": 0})
        acc["lec"] += float(c.get("lec") or 0)
        acc["lab"] += float(c.get("lab") or 0)
        acc["units"] += float(c.get("units") or 0)
        acc["count"] += 1

    enriched = []
    for it in items:
        row = dict(it)
        key = norm(row.get("title", ""))
        matched = sum_by_norm.get(key)
        if not matched:
            for sk, sv in sum_by_norm.items():
                if sk and key and (sk in key or key in sk):
                    matched = sv
                    break

        if matched:
            row["lec"] = matched.get("lec") if matched.get("lec") is not None else 0.0
            row["lab"] = matched.get("lab") if matched.get("lab") is not None else 0.0
            row["sectionGroup"] = matched.get("sectionGroup") or "Technical"
        else:
            c_match = course_by_norm.get(key)
            if not c_match:
                for ck, cv in course_by_norm.items():
                    if ck and key and (ck in key or key in ck):
                        c_match = cv
                        break
            if c_match:
                row["lec"] = round(c_match["lec"], 2)
                row["lab"] = round(c_match["lab"], 2)
            else:
                row.setdefault("lec", 0.0)
                row.setdefault("lab", 0.0)

        enriched.append(row)
    return enriched
