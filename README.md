# APC Academic Management System — React + Vite + TypeScript

Centralized Curriculum Management & Academic Architecture Suite for Asia Pacific College (React + Vite + TypeScript frontend, PHP/SQLite & Cloudflare Workers/D1 API, and local Qwen3.5-2B CHED CMO AI extraction backend).

## Project Structure

```text
apc-ams-react/
├── ai_backend/              # Unified Qwen3.5-2B + RapidOCR CHED CMO parsing backend (:8091)
├── ams_api/                 # Standalone PHP API (/ams_api/v1/*)
├── database/                # SQLite DB, D1/MySQL schemas & seeds, ERD generators, PDF cache
├── docs_build/              # System design documents, ERDs/CFDs/DFDs, interactive diagram viewer
├── src/worker.js            # Cloudflare Worker entrypoint (D1 + Static Assets)
├── public/                  # Static files copied verbatim to dist/
│   ├── assets/              # APC seal, favicon, login background, registrar Excel baseline
│   ├── js/apc_subsystem_sdk.js
│   ├── subsystems/demo/
│   └── _headers             # Cloudflare immutable asset & no-cache HTML rules
└── web/                     # React + TypeScript application source
    ├── main.tsx             # Entrypoint + QueryClientProvider
    ├── App.tsx              # Root router wrapper
    ├── config/              # Environment constants & RBAC role metadata
    ├── styles/              # Tailwind v3.4 entry + apc_styles.css
    ├── types/               # Shared domain & DB TypeScript interfaces
    ├── api/                 # Typed fetch client, query keys, bootstrap, REST & AI endpoints
    ├── store/               # Zustand client UI stores (auth, nav, theme, modals, toast)
    ├── hooks/               # Reusable hooks (usePermissions, useProgramContext)
    ├── lib/                 # Pure utilities & domain logic (cn, cohort generators)
    ├── router/              # URL slug registry & lazy-loaded AppRouter
    ├── components/
    │   ├── layout/          # AppShell, Sidebar
    │   ├── ui/              # Reusable UI primitives (ToastContainer)
    │   └── modals/          # Centralized ModalHost & modals/drawers
    └── features/            # Vertical domain slices (15 feature modules)
        ├── auth/            # Login landing & auth modal
        ├── home/            # Admin / ExD / PD / Faculty landing views
        ├── schools/         # Schools, programs, faculty, pillars, banner themes
        ├── curriculum/      # Home, create, map, catalog, syllabus, course detail
        ├── spreadsheet/     # Tabular matrix, batch edits, SheetJS import/export
        ├── flowchart/       # SVG pan/zoom prerequisite graph, table, past flowcharts
        ├── obe/             # MVV/GA/PEO/SO/CO matrices & flow graph links
        ├── versioning/      # Revisions, approvals, ExD review workflow
        ├── ched/            # CMO registry, local PDF/OCR parser, compliance
        ├── dashboard/       # Unit load & compliance analytics
        ├── delegation/      # Faculty task delegations
        ├── registrar/       # Registrar PDF sheets & exports
        ├── audit/           # Audit trail & diff viewer
        ├── ai-agent/        # Personal AI agent drawer
        └── subsystem-host/  # Sandboxed iframe host + postMessage bridge
```

## Development

### Full Local Stack (Web + PHP API + Local LLM + AI Backend)

```powershell
.\start_server.bat
```

### Web + PHP API Only

```powershell
# 1. Start local PHP + SQLite API on :8080 (or run `npm run cf:dev` for Wrangler)
.\START_PHP_SERVER.bat

# 2. Start Vite dev server on :5173 (proxies /ams_api and /api -> :8080)
npm run dev
```

## Build & Deploy

```powershell
npm run typecheck
npm run build        # Outputs to dist/
npm run cf:deploy    # Builds and deploys Cloudflare Worker + Assets
```
