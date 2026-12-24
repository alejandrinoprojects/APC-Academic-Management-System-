"""
Automatic official CHED CMO PDF resolver & downloader.

Given a programCode (e.g. 'BSCpE') or explicit sourceUrl:
  1. Looks up official CMO metadata in `apc-ams-react/database/ched_catalog.json`.
  2. Checks local cached PDFs (`ai_backend/cache/pdfs/` and legacy dataset `pdfs/`).
  3. If not cached, downloads directly from official CHED CDN (`cms-cdn.e.gov.ph`)
     or the catalog `sourceUrl`, verifies `%PDF-`, and caches locally.
  4. Resolves known summary page numbers when available, otherwise lets `pdf_ingest`
     auto-detect the summary table page(s).
"""
from __future__ import annotations

import json
import re
import ssl
import urllib.request
from pathlib import Path
from typing import Any

from ai_backend.config import BACKEND_DIR, LEGACY_DATASET_DIR, REPO_ROOT

CATALOG_PATH = REPO_ROOT / "database" / "ched_catalog.json"
CACHE_PDF_DIR = BACKEND_DIR / "cache" / "pdfs"
LEGACY_PDF_DIR = LEGACY_DATASET_DIR / "pdfs"

CMO_REF_RE = re.compile(r"No\.?\s*0*(\d+)\s*,?\s*s\.?\s*(20\d{2})", re.IGNORECASE)


def _load_catalog_programs() -> list[dict[str, Any]]:
    if not CATALOG_PATH.exists():
        return []
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return list(data.get("programs") or [])


def _load_known_summary_pages() -> dict[str, list[int]]:
    out: dict[str, list[int]] = {}
    gm_path = LEGACY_DATASET_DIR / "gold_master_cmos.json"
    if gm_path.exists():
        for r in json.loads(gm_path.read_text(encoding="utf-8")):
            key = r.get("cmoKey")
            pages = r.get("summaryPages")
            if key and isinstance(pages, list) and pages:
                out[str(key)] = [int(p) for p in pages]
    return out


def _download_pdf(url: str, timeout: int = 35) -> bytes | None:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "APC-AMS-CHED-Updater/1.0", "Accept": "application/pdf,*/*"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read()
            if len(raw) >= 1024 and raw[:5] == b"%PDF-":
                return raw
    except Exception:
        return None
    return None


def resolve_cached_pdf(filename: str) -> Path | None:
    """Resolve a cached full CMO PDF by bare filename (path traversal safe)."""
    name = Path(str(filename or "")).name
    if not name.lower().endswith(".pdf"):
        return None
    for d in (CACHE_PDF_DIR, LEGACY_PDF_DIR):
        cand = d / name
        if cand.exists() and cand.stat().st_size >= 1024:
            return cand
    return None


def save_uploaded_pdf(raw: bytes) -> str:
    """Cache a manually uploaded full PDF and return its filename."""
    import hashlib

    CACHE_PDF_DIR.mkdir(parents=True, exist_ok=True)
    name = f"upload-{hashlib.sha256(raw).hexdigest()[:16]}.pdf"
    path = CACHE_PDF_DIR / name
    if not path.exists():
        path.write_bytes(raw)
    return name


def render_pdf_page_png(pdf_bytes: bytes, page: int, dpi: int = 110) -> tuple[bytes, int]:
    """Render a single 1-indexed page lazily. Returns (png_bytes, total_pages)."""
    import pymupdf as fitz  # type: ignore

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        total = len(doc)
        idx = max(0, min(total - 1, page - 1))
        scale = max(60, min(220, dpi)) / 72.0
        png = doc[idx].get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False).tobytes("png")
        return png, total
    finally:
        doc.close()


def fetch_official_cmo_pdf(
    program_code: str,
    *,
    source_url: str = "",
) -> dict[str, Any]:
    """
    Resolve and return official CHED CMO PDF bytes + metadata for a programCode.
    Raises ValueError if no official PDF can be resolved or fetched.
    """
    code = (program_code or "").strip()
    programs = _load_catalog_programs()
    entry = next((p for p in programs if str(p.get("programCode", "")).lower() == code.lower()), None)

    cmo_ref = str((entry or {}).get("cmoReference") or "")
    catalog_url = str((entry or {}).get("sourceUrl") or "")
    target_url = (source_url or "").strip() or catalog_url

    m = CMO_REF_RE.search(cmo_ref)
    cmo_file_key = f"{m.group(2)}-CMO-NO{int(m.group(1))}" if m else ""
    cmo_short_key = f"{m.group(2)}-{int(m.group(1))}" if m else ""

    known_pages = _load_known_summary_pages()
    summary_pages = known_pages.get(cmo_short_key)

    # 1. Check local cache / dataset PDFs first
    if cmo_file_key:
        for d in (CACHE_PDF_DIR, LEGACY_PDF_DIR):
            cand = d / f"{cmo_file_key}.pdf"
            if cand.exists() and cand.stat().st_size >= 1024:
                return {
                    "programCode": code,
                    "cmoReference": cmo_ref,
                    "filename": cand.name,
                    "sourceUrl": target_url or f"https://cms-cdn.e.gov.ph/CHED/pdf/{cmo_file_key}.pdf",
                    "fetchedFrom": "local_cache",
                    "summaryPages": summary_pages,
                    "pdfBytes": cand.read_bytes(),
                }

    # 2. Download from official CHED CDN / sourceUrl
    candidate_urls: list[str] = []
    if cmo_file_key:
        candidate_urls.append(f"https://cms-cdn.e.gov.ph/CHED/pdf/{cmo_file_key}.pdf")
    if target_url and target_url not in candidate_urls:
        candidate_urls.append(target_url)

    for url in candidate_urls:
        raw = _download_pdf(url)
        if raw:
            CACHE_PDF_DIR.mkdir(parents=True, exist_ok=True)
            fname = f"{cmo_file_key}.pdf" if cmo_file_key else f"{code or 'cmo'}.pdf"
            (CACHE_PDF_DIR / fname).write_bytes(raw)
            return {
                "programCode": code,
                "cmoReference": cmo_ref,
                "filename": fname,
                "sourceUrl": url,
                "fetchedFrom": "ched_remote",
                "summaryPages": summary_pages,
                "pdfBytes": raw,
            }

    raise ValueError(
        f"Could not fetch official CHED CMO PDF for {code or 'program'}. "
        f"Tried: {', '.join(candidate_urls) or 'no catalog URL found'}."
    )
