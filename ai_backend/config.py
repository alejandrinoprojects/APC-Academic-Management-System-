"""
Centralized configuration for the APC AMS Qwen3.5-2B AI Backend.
All paths, ports, and canonical CHED taxonomy constants live here.
"""
from __future__ import annotations

import glob
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
WORKSPACE_ROOT = REPO_ROOT.parent

HF_CACHE_ROOT = Path(os.environ.get("HF_HOME", r"D:\.hf_cache"))
QWEN35_HF_DIR = Path(os.environ.get("QWEN35_HF_DIR", str(HF_CACHE_ROOT / "Qwen3.5-2B")))

MODELS_DIR = BACKEND_DIR / "models"
LORA_OUT_DIR = BACKEND_DIR / "training" / "lora_out"
LOGS_DIR = BACKEND_DIR / "logs"

# Legacy monolith dataset dir (read-only source for training/holdout data)
LEGACY_REPO_DIR = WORKSPACE_ROOT / "APC-Academic-Management-System-"
LEGACY_DATASET_DIR = LEGACY_REPO_DIR / "local_llm" / "dataset"
LEGACY_LLAMA_DIR = LEGACY_REPO_DIR / "local_llm" / "llama_cpp"
ROCM_PYTHON = LEGACY_REPO_DIR / "local_llm" / ".venv_rocm" / "Scripts" / "python.exe"
LLAMA_CPP_CONV_DIR = HF_CACHE_ROOT / "llama_cpp_conv"

# Service ports
LLM_SERVER_HOST = os.environ.get("APC_LLM_HOST", "127.0.0.1")
LLM_SERVER_PORT = int(os.environ.get("APC_LLM_PORT", "8082"))
LLM_SERVER_URL = f"http://{LLM_SERVER_HOST}:{LLM_SERVER_PORT}"
LLM_MODEL_ALIAS = os.environ.get("APC_LLM_MODEL", "qwen3.5-2b-ched")

API_SERVER_HOST = os.environ.get("APC_AI_API_HOST", "127.0.0.1")
API_SERVER_PORT = int(os.environ.get("APC_AI_API_PORT", "8091"))

# Canonical CHED category taxonomy (exact 6 labels from audited Gold Master)
CANONICAL_CATEGORIES: tuple[str, ...] = (
    "General Education",
    "Core / Foundation",
    "Professional / Major",
    "Electives / Cognates",
    "Practicum / OJT / Thesis",
    "PE / NSTP / Institutional",
)

# Map canonical category -> APC AMS React category IDs (matches chedParser.ts / ams_api)
CATEGORY_TO_AMS_ID: dict[str, str] = {
    "General Education": "cat-gened",
    "Core / Foundation": "cat-eng",
    "Professional / Major": "cat-core",
    "Electives / Cognates": "cat-elec",
    "Practicum / OJT / Thesis": "cat-core",
    "PE / NSTP / Institutional": "cat-inst",
}


def classify_ched_category(title: str, units: float | None = None) -> str:
    """
    Deterministic, contradiction-free mapper from a CHED summary row title
    (+ optional unit count) to one of the 6 CANONICAL_CATEGORIES.
    """
    import re

    t = (title or "").strip().lower()

    # 1. PE / NSTP / ROTC / combined Mandated (14u PE+NSTP or 17u Rizal+PE+NSTP)
    if re.search(
        r"\b(p\.?e\.?|physical\s+education|nstp|rotc|national\s+service|other\s+required)\b",
        t,
    ):
        return "PE / NSTP / Institutional"
    if "mandated" in t and units is not None and float(units) >= 14.0 and "ge" not in t and "elective" not in t:
        return "PE / NSTP / Institutional"

    # 2. Practicum / OJT / Thesis / Capstone / Field Instruction / Shipboard
    if re.search(
        r"(practicum|ojt|on-the-job|internship|thesis|capstone|research|field\s+instruction|"
        r"shipboard|apprenticeship|seminar|immersion|farm\s+practice|special\s+problem|terminal)",
        t,
    ):
        return "Practicum / OJT / Thesis"

    # 3. General Education (including GE Core, GE Electives, General Electives, Rizal/Mandated <= 12u)
    if re.search(
        r"(general\s+education|\bgec?\b|general\s+electives?|mandated|mandatory|rizal|non-?technical)",
        t,
    ):
        return "General Education"

    # 4. Electives / Cognates (Technical, Professional, Free, Language, Track, Cognates)
    if re.search(r"(elective|cognate|specialized\s+track)", t):
        return "Electives / Cognates"

    # 5. Core / Foundation (Math, Natural/Physical Sciences, Engineering Sciences,
    #    Basic/Common/CBMEC, Foundation/Fundamental, standalone Allied, standalone Core Courses)
    if re.search(
        r"(cbmec|common\s+business|business\s+and\s+management\s+education|"
        r"\bmath(?:ematics)?\b|natural\s*(?:/|and)?\s*physical\s+science|natural\s+science|physical\s+science|"
        r"engineering\s+science|basic\s+eng|basic\s+science|basic\s+course|common\s+course|"
        r"foundation|fundamental|biology\s+tool|ancillary|zootechnic|\btechnical\s+courses?\b)",
        t,
    ):
        return "Core / Foundation"
    if re.match(r"^(?:allied\s+courses?|core\s+courses?(?:\s+in\b.*)?)$", t):
        return "Core / Foundation"

    # 6. Professional / Major (Professional Courses, Professional Education, Professional Core,
    #    Major Courses, Specialization, discipline-specific cores, Required Courses)
    return "Professional / Major"


def find_llama_server_exe() -> Path | None:
    candidates = [
        BACKEND_DIR / "bin" / "llama-server.exe",
        LEGACY_LLAMA_DIR / "llama-server.exe",
    ]
    for c in candidates:
        if c.exists():
            return c
    return None


def find_qwen35_gguf() -> tuple[Path | None, Path | None]:
    """Return (model_gguf, mmproj_gguf) preferring ai_backend/models then HF cache."""
    local_model = MODELS_DIR / "Qwen3.5-2B-UD-Q4_K_XL.gguf"
    local_mmproj = MODELS_DIR / "mmproj-F16.gguf"
    if local_model.exists():
        return local_model, (local_mmproj if local_mmproj.exists() else None)

    hub_dir = HF_CACHE_ROOT / "hub" / "models--unsloth--Qwen3.5-2B-GGUF" / "snapshots"
    model_matches = sorted(glob.glob(str(hub_dir / "*" / "*Qwen3.5-2B*.gguf")))
    mmproj_matches = sorted(glob.glob(str(hub_dir / "*" / "*mmproj*.gguf")))
    model_path = Path(model_matches[-1]) if model_matches else None
    mmproj_path = Path(mmproj_matches[-1]) if mmproj_matches else None
    return model_path, mmproj_path


def find_qwen35_lora_gguf() -> Path | None:
    p = MODELS_DIR / "qwen35_2b_ched_lora.gguf"
    return p if p.exists() else None
