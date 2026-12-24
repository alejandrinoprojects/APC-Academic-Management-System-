# APC AMS — Unified AI Backend (Qwen3.5-2B + Strict CHED Verification Gate)

Clean, standalone AI backend for `apc-ams-react` replacing the legacy monolithic `local_llm/` script sprawl.

## Architecture
- `ai_backend/config.py` — Centralized paths, ports, and the 6 canonical CHED categories.
- `ai_backend/pipeline/`
  - `pdf_ingest.py` — Digital PDF text fast-path (PyMuPDF) + per-page PNG rendering (no lossy stitching).
  - `ocr_engine.py` — Fast RapidOCR wrapper + OTSL table converter.
  - `prompts.py` — Single source of truth for SFT, evaluation, production extraction, and repair prompts.
  - `validator.py` — Strict all-fields CHED verification gate (0% silent wrong passes).
  - `llm_client.py` — OpenAI-compatible HTTP client for local `llama-server`.
  - `cmo_fetcher.py` — Official CMO PDF caching, upload storage, and lazy per-page PNG rendering.
  - `outline_extractor.py` — Deterministic course & lec/lab outline table extraction.
  - `orchestrator.py` — End-to-end `parse_cmo()` with automatic self-correction retry loop.
- `ai_backend/server.py` — Local HTTP API (`:8091`) exposing `/health`, `/v1/models`, `/v1/chat/completions`, `/v1/cmo/parse`, `/v1/cmo/pdf`, and `/v1/cmo/page`.
- `ai_backend/training/` — Multi-mode dataset builder, ROCm Qwen3.5-2B LoRA trainer, and strict all-fields holdout benchmark.

## Quick Start
```powershell
# Start both Qwen3.5-2B Vulkan (:8082) and AI Backend API (:8091)
.\ai_backend\scripts\start_ai_backend.ps1
```
