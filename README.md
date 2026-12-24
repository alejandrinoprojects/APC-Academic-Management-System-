# APC Academic Management System — React + Vite + TypeScript

Centralized Curriculum Management & Academic Architecture Suite for Asia Pacific College (React + Vite + TypeScript frontend, PHP + MySQL/SQLite & Cloudflare Workers/D1 API, and local Qwen3.5-2B CHED CMO AI extraction backend).

## Project Structure

```text
apc-ams-react/
├── ai_backend/              # Unified Qwen3.5-2B + RapidOCR CHED CMO parsing backend (:8091)
├── ams_api/                 # Standalone PHP API (/ams_api/v1/*, MySQL + SQLite parity)
├── database/                # SQLite DB, MySQL & D1 schemas/seeds, ERD generators, PDF cache
├── docs_build/              # System design documents, ERDs/CFDs/DFDs, interactive diagram viewer
├── scripts/                 # Shared 3-host orchestrator, async gateway, MySQL sync script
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
```

## Hosting Modes (All Backed by XAMPP MySQL / phpMyAdmin `apc_ams`)

Copy `.env.host.example` to `.env.host` if you need custom MySQL credentials, ports, or a named Cloudflare Tunnel token.

### 1. Localhost Dev (Vite HMR + MySQL / phpMyAdmin)

```powershell
.\start_localhost_dev.bat      # or: npm run host:dev
# Pass -NoAi to skip local Qwen3.5-2B LLM / AI backend startup
```

- **App (HMR)**: `http://127.0.0.1:5173`
- **phpMyAdmin**: `http://127.0.0.1/phpmyadmin/` (also proxied at `http://127.0.0.1:5173/phpmyadmin/`)
- **PHP API (MySQL)**: `http://127.0.0.1:8080/ams_api/v1/health`
- **AI Backend**: proxied at `/ai_api/*` -> `http://127.0.0.1:8091`

### 2. Tailscale Host (Site + phpMyAdmin over HTTPS)

```powershell
.\start_tailscale.bat          # or: npm run host:tailscale
# Pass -Rebuild to force a fresh Vite dist/ build, or -Funnel for Tailscale Funnel
```

- Serves built `dist/` + `/ams_api/*` + `/ai_api/*` via async gateway (`:8088`) on `https://<machine>.ts.net/`
- Serves phpMyAdmin via XAMPP Apache (`:80`) on `https://<machine>.ts.net/phpmyadmin/`

### 3. Cloudflare Tunnel (Public HTTPS, App + AI API Only)

```powershell
.\start_cloudflare_tunnel.bat  # or: npm run host:cloudflare
```

- Launches a zero-config Quick Tunnel (`https://<random>.trycloudflare.com`) pointing to the async gateway (`:8088`).
- If `CLOUDFLARE_TUNNEL_TOKEN` or `CLOUDFLARE_TUNNEL_NAME` is set in `.env.host`, launches your named tunnel instead.
- `/phpmyadmin` is intentionally **not** exposed on the Cloudflare Tunnel gateway.

### Utility Commands

```powershell
.\stop_hosts.bat               # Stop all local servers & gracefully shut down XAMPP MySQL/Apache
npm run db:sync-mysql          # Recreate & seed XAMPP MySQL `apc_ams` from database/schema_mysql.sql + mysql_seed.sql
npm run typecheck              # Strict TypeScript check
npm run build                  # Build production bundle to dist/
npm run cf:deploy              # Build and deploy Cloudflare Worker + D1
```
