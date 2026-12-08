# APC Academic Management System — React + Vite + TypeScript

Standalone 1-to-1 React + Vite + TypeScript replica of `APC-Academic-Management-System-`.

## Project Structure

```text
apc-ams-react/
├── ams_api/                 # Standalone PHP API (/ams_api/v1/*)
├── database/                # SQLite DB, D1 seed SQL, schemas, PDF cache
├── src/worker.js            # Cloudflare Worker entrypoint (D1 + Static Assets)
├── public/                  # Static files copied verbatim to dist/
│   ├── assets/              # APC seals, banners, icons, registrar Excel baseline
│   ├── js/apc_subsystem_sdk.js
│   ├── subsystems/demo/
│   └── _headers             # Cloudflare immutable asset & no-cache HTML rules
└── web/                     # React + TypeScript application source
    ├── main.tsx             # Entrypoint + QueryClientProvider
    ├── App.tsx              # Root router wrapper
    ├── config/              # Environment constants & RBAC role metadata
    ├── styles/              # Tailwind v3.4 entry + 1-to-1 apc_styles.css
    ├── types/               # Shared domain & DB TypeScript interfaces
    ├── api/                 # Typed fetch client, query keys, bootstrap & REST endpoints
    ├── store/               # Zustand client UI stores (auth, nav, theme, modals, toast)
    ├── hooks/               # Reusable hooks (usePermissions, useProgramContext)
    ├── lib/                 # Pure utilities & domain logic (cn, cohort generators)
    ├── router/              # 1-to-1 URL slug registry & lazy-loaded AppRouter
    ├── components/
    │   ├── layout/          # AppShell, Sidebar, TopBarNav
    │   ├── ui/              # Reusable UI primitives (ToastContainer, etc.)
    │   └── modals/          # Centralized ModalHost & ported modals/drawers
    └── features/            # Vertical domain slices (15 feature modules)
        ├── auth/            # Login landing & auth modal
        ├── home/            # Admin / ExD / PD landing views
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
        ├── ai-agent/        # Personal AI agent drawer (Jan.ai client)
        └── subsystem-host/  # Sandboxed iframe host + postMessage bridge
```

## Development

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
