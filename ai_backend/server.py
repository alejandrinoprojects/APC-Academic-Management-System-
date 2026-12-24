"""
APC AMS — Unified Local AI Backend HTTP Service.

Zero extra web framework dependencies (uses Python stdlib ThreadingHTTPServer)
so it runs cleanly in any local Python environment with full CORS support.

Endpoints:
  GET  /health               -> backend + llama-server status
  GET  /v1/models            -> OpenAI-compatible model list for React AI drawer
  POST /v1/chat/completions  -> OpenAI-compatible proxy to local Qwen3.5-2B
  POST /v1/cmo/parse         -> Verified CHED CMO extraction (PDF, images, or text)
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Ensure repo root is on sys.path when invoked as `python ai_backend/server.py`
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ai_backend.config import (
    API_SERVER_HOST,
    API_SERVER_PORT,
    LLM_MODEL_ALIAS,
    LLM_SERVER_URL,
    find_qwen35_lora_gguf,
)
from urllib.parse import parse_qs, urlparse

from ai_backend.pipeline.cmo_fetcher import (
    fetch_official_cmo_pdf,
    render_pdf_page_png,
    resolve_cached_pdf,
    save_uploaded_pdf,
)
from ai_backend.pipeline.llm_client import LocalLLMClient
from ai_backend.pipeline.orchestrator import parse_cmo


def _b64_decode(val: str | None) -> bytes | None:
    if not val:
        return None
    if "," in val and val.startswith("data:"):
        val = val.split(",", 1)[1]
    return base64.b64decode(val)


class AiBackendHandler(BaseHTTPRequestHandler):
    llm_client: LocalLLMClient = LocalLLMClient(base_url=LLM_SERVER_URL, model=LLM_MODEL_ALIAS)

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stdout.write(f"[ai_backend] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _send_json(self, payload: dict[str, Any], status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object.")
        return data

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def _send_bytes(self, data: bytes, content_type: str, extra: dict[str, str] | None = None) -> None:
        self.send_response(200)
        self._send_cors()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        path = parsed.path.rstrip("/") or "/"

        if path in ("/v1/cmo/pdf", "/v1/cmo/page"):
            cached = resolve_cached_pdf((query.get("file") or [""])[0])
            if not cached:
                self._send_json({"ok": False, "error": "PDF not found in cache."}, status=404)
                return
            raw = cached.read_bytes()
            if path == "/v1/cmo/pdf":
                self._send_bytes(raw, "application/pdf", {"Content-Disposition": f'inline; filename="{cached.name}"'})
                return
            try:
                page = int((query.get("page") or ["1"])[0])
                dpi = int((query.get("dpi") or ["110"])[0])
                png, total = render_pdf_page_png(raw, page, dpi)
                self._send_bytes(png, "image/png", {"X-Page-Count": str(total), "Access-Control-Expose-Headers": "X-Page-Count"})
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=500)
            return
        if path in ("/", "/health"):
            llm_status = self.llm_client.health()
            lora = find_qwen35_lora_gguf()
            self._send_json({
                "ok": True,
                "service": "apc-ams-ai-backend",
                "model": self.llm_client.model,
                "loraLoaded": bool(lora),
                "loraPath": str(lora) if lora else None,
                "llm": llm_status,
            })
            return

        if path == "/v1/models":
            llm_status = self.llm_client.health()
            if not llm_status.get("online"):
                self._send_json({"object": "list", "data": [], "online": False}, status=503)
                return
            self._send_json({
                "object": "list",
                "data": [{
                    "id": self.llm_client.model,
                    "object": "model",
                    "owned_by": "apc-ams-local",
                }],
            })
            return

        self._send_json({"ok": False, "error": f"Not found: {path}"}, status=404)

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0].rstrip("/")
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json({"ok": False, "error": f"Invalid JSON body: {exc}"}, status=400)
            return

        if path == "/v1/chat/completions":
            try:
                messages = body.get("messages") or []
                data, sec = self.llm_client.chat_completions(
                    messages,
                    temperature=float(body.get("temperature", 0.3)),
                    max_tokens=int(body.get("max_tokens", 1024)),
                    enable_thinking=bool(body.get("enable_thinking", False)),
                    model=self.llm_client.model,
                )
                data["_latencySec"] = sec
                self._send_json(data, status=200)
            except Exception as exc:
                self._send_json({"ok": False, "error": f"LLM backend unavailable: {exc}"}, status=502)
            return

        if path == "/v1/cmo/update":
            try:
                program_code = str(body.get("programCode") or "").strip()
                fetched = fetch_official_cmo_pdf(
                    program_code,
                    source_url=str(body.get("sourceUrl") or ""),
                )
                req_summary_pages = body.get("summaryPages") or fetched.get("summaryPages")
                result = parse_cmo(
                    client=self.llm_client,
                    pdf_bytes=fetched["pdfBytes"],
                    cover_page=int(body.get("coverPage", 1)),
                    summary_pages=req_summary_pages,
                    mode=str(body.get("mode") or "auto"),
                    max_retries=int(body.get("maxRetries", 2)),
                    run_ocr_if_missing=True,
                    include_preview=bool(body.get("includePreview", True)),
                )
                self._send_json(
                    {
                        "ok": True,
                        "source": {
                            "programCode": fetched["programCode"],
                            "filename": fetched["filename"],
                            "sourceUrl": fetched["sourceUrl"],
                            "fetchedFrom": fetched["fetchedFrom"],
                        },
                        **result,
                    },
                    status=200,
                )
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=500)
            return

        if path == "/v1/cmo/parse":
            try:
                pdf_bytes = _b64_decode(body.get("pdfBase64"))
                uploaded_name = save_uploaded_pdf(pdf_bytes) if pdf_bytes else ""
                cover_png = _b64_decode(body.get("coverImageBase64"))
                summary_pngs: list[bytes] = []
                if body.get("summaryImageBase64"):
                    decoded = _b64_decode(body.get("summaryImageBase64"))
                    if decoded:
                        summary_pngs.append(decoded)
                for img_b64 in body.get("summaryImagesBase64") or []:
                    decoded = _b64_decode(img_b64)
                    if decoded:
                        summary_pngs.append(decoded)

                result = parse_cmo(
                    client=self.llm_client,
                    pdf_bytes=pdf_bytes,
                    cover_page=int(body.get("coverPage", 1)),
                    summary_pages=body.get("summaryPages"),
                    cover_png=cover_png,
                    summary_pngs=summary_pngs,
                    cover_text=str(body.get("coverText") or ""),
                    summary_text=str(body.get("summaryText") or ""),
                    mode=str(body.get("mode") or "auto"),
                    max_retries=int(body.get("maxRetries", 2)),
                    run_ocr_if_missing=bool(body.get("runOcr", True)),
                    include_preview=bool(body.get("includePreview", True)),
                )
                source = {"filename": uploaded_name} if uploaded_name else {}
                self._send_json({"ok": True, "source": source, **result}, status=200)
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=500)
            return

        self._send_json({"ok": False, "error": f"Not found: {path}"}, status=404)


def main() -> None:
    ap = argparse.ArgumentParser(description="APC AMS Unified AI Backend Server")
    ap.add_argument("--host", default=API_SERVER_HOST)
    ap.add_argument("--port", type=int, default=API_SERVER_PORT)
    ap.add_argument("--llm-url", default=LLM_SERVER_URL)
    ap.add_argument("--model", default=LLM_MODEL_ALIAS)
    args = ap.parse_args()

    AiBackendHandler.llm_client = LocalLLMClient(base_url=args.llm_url, model=args.model)
    server = ThreadingHTTPServer((args.host, args.port), AiBackendHandler)
    print(f"APC AMS AI Backend listening on http://{args.host}:{args.port} -> LLM {args.llm_url} ({args.model})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AI Backend...", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
