"""
Generate a self-contained, interactive HTML Entity-Relationship Diagram (ERD)
highlighting the 4-member team database delegation split and all discussed schema,
constraint, and seed gaps, with live click-to-highlight Crow's Foot connections.

Outputs:
  - database/APC_AMS_ERD_Interactive.html
"""

import json
import os
import sqlite3

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "database", "apc_ams.sqlite")
OUT_HTML = os.path.join(BASE_DIR, "database", "APC_AMS_ERD_Interactive.html")

# 4-Member Team Domain Split (from delegation plan)
DOMAINS = [
    {
        "id": "d1_lead",
        "code": "D1",
        "owner": "Lead (You)",
        "title": "1. Lead — CHED Standards, Curriculums & Core Schema",
        "accent": "#0F766E",
        "accentLight": "#14B8A6",
        "columns": [
            ["ched_import_staging", "ched_cmo_registry", "ched_benchmarks"],
            ["curriculum_categories", "cohorts", "registrar_documents"],
            ["curriculum_editions", "past_editions", "past_edition_years"],
            ["courses", "course_requisites"],
        ],
    },
    {
        "id": "d3_member3",
        "code": "D3",
        "owner": "Member 3",
        "title": "3. Member 3 — Users, Roles, Schools/Programs & Subsystems",
        "accent": "#B45309",
        "accentLight": "#F59E0B",
        "columns": [
            ["roles", "permissions", "role_permissions"],
            ["users", "user_sessions", "app_settings"],
            ["schools", "programs", "system_types"],
            ["program_system_types", "subsystem_api_keys", "subsystem_migrations"],
        ],
    },
    {
        "id": "d4_member4",
        "code": "D4",
        "owner": "Member 4",
        "title": "4. Member 4 — Approvals, Faculty Delegation & Audit Logs",
        "accent": "#6D28D9",
        "accentLight": "#A78BFA",
        "columns": [
            ["faculty_members", "faculty_program_assignments", "faculty_course_assignments"],
            ["curriculum_delegations", "approval_requests"],
            ["audit_logs", "audit_log_diffs"],
        ],
    },
    {
        "id": "d2_member2",
        "code": "D2",
        "owner": "Member 2",
        "title": "2. Member 2 — OBE Hierarchy & Curriculum Mapping",
        "accent": "#4338CA",
        "accentLight": "#818CF8",
        "columns": [
            ["obe_versions", "obe_mvv_statements", "curriculum_maps"],
            ["ga_definitions", "peo_definitions", "so_definitions"],
            ["obe_graduate_attributes", "obe_peos"],
            ["obe_student_outcomes", "peo_ga_mappings", "so_peo_mappings"],
            ["course_so_mappings", "clo_versions", "clo_definitions"],
            ["course_learning_outcomes", "clo_so_mappings"],
        ],
    },
]

# All planned tables & columns across Domains 1-4 are now LIVE in apc_ams.sqlite!
PLANNED_TABLES = {}

PLANNED_FKS = []

PLANNED_COLUMNS = {}

# Exact gaps discussed in the 4-domain delegation review (Domains 1-4 core schema/security/OBE gaps resolved!)
TABLE_GAPS = {
    "ched_import_staging": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "Live CHED staging table wired to /ams_api/v1/benchmarks (file/text parse, diff, auto-check & publish).",
        "items": [
            "DONE: Stages multi-program CMO imports with SHA-256 checksums and before/after unit diffs.",
            "DONE: Auto-Check & Publish workflow supersedes older CMOs safely without mutating locked editions.",
        ],
    },
    "ched_cmo_registry": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "All 14 APC programs seeded + supersedes_cmo_id, total_min_units, checksum & auto_sync_enabled added.",
        "items": [
            "DONE: 14 Active CMOs + 1 Superseded historical CMO (BMMA CMO 51 -> CMO 22 lineage).",
            "DONE: Supports one-click catalog sync, browser PDF/WASM OCR import, and remote CHED feed auto-check.",
        ],
    },
    "ched_benchmarks": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "Populated across all 14 APC programs with composite lookup index and active-CMO compliance view.",
        "items": [
            "DONE: All 14 programs have active CHED minimum unit benchmarks; v_ched_compliance_summary filters Active CMOs only.",
        ],
    },
    "courses": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "Explicit requirement_source column backfilled across all programs + locked-edition INSERT/UPDATE/DELETE triggers active.",
        "items": [
            "DONE: requirement_source (CHED_CORE | APC_ENHANCEMENT | ELECTIVE | UNMATCHED) backfilled across all 14 programs.",
            "DONE: Triggers block mutations on locked editions (is_locked = 1).",
        ],
    },
    "course_requisites": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "Self-loop CHECK, cross-edition triggers, and locked-edition triggers enforced in SQLite.",
        "items": [
            "DONE: Blocks self-prerequisites, cross-edition targets, and edits on locked curriculum editions.",
        ],
    },
    "registrar_documents": {
        "severity": "seed_gap",
        "badge": "MULTI-EDITION",
        "summary": "Currently holds 7 sheets for 2026 only; expand/index for multi-program & multi-edition docs.",
        "items": [
            "Verify composite key (edition_code, sheet_index) and expand generated PDF/Excel packs for non-BSCpE programs.",
        ],
    },
    "obe_versions": {
        "severity": "resolved",
        "badge": "LOCK GUARD",
        "summary": "Database lock triggers (trg_obe_versions_lock_upd/del) enforce immutability once is_locked = 1.",
        "items": [
            "DONE: BEFORE UPDATE / BEFORE DELETE triggers abort mutations on locked OBE versions.",
            "DONE: Active GA, PEO, and SO versions seeded across all 14 APC programs.",
        ],
    },
    "curriculum_maps": {
        "severity": "resolved",
        "badge": "LOCK + UNIQUE",
        "summary": "Database lock triggers (trg_curriculum_maps_lock_upd/del) + partial unique index on active (program_code, map_year).",
        "items": [
            "DONE: BEFORE UPDATE / BEFORE DELETE triggers block edits on locked maps (is_locked = 1).",
            "DONE: idx_curriculum_maps_active_unique enforces one ACTIVE map per (program_code, map_year).",
        ],
    },
    "peo_ga_mappings": {
        "severity": "resolved",
        "badge": "LOCK + INDEX",
        "summary": "Locked-map INSERT/DELETE triggers active plus reverse lookup indexes on (ga_id) and (peo_id).",
        "items": [
            "DONE: trg_peo_ga_lock_ins / trg_peo_ga_lock_del block edits on locked parent curriculum_maps.",
            "DONE: Added idx_peo_ga_ga(ga_id) and idx_peo_ga_peo(peo_id) for reverse OBE traceability.",
        ],
    },
    "so_peo_mappings": {
        "severity": "resolved",
        "badge": "LOCK + INDEX",
        "summary": "Locked-map INSERT/DELETE triggers active plus reverse PEO lookup index idx_so_peo_peo(peo_id).",
        "items": [
            "DONE: trg_so_peo_lock_ins / trg_so_peo_lock_del block edits on locked parent curriculum_maps.",
            "DONE: Added idx_so_peo_peo(peo_id) for PEO-to-SO coverage audits.",
        ],
    },
    "course_so_mappings": {
        "severity": "resolved",
        "badge": "I-E-D AUDIT",
        "summary": "Locked-edition INSERT/UPDATE/DELETE triggers active + live v_obe_ied_audit view exposed via /ams_api/v1/obe.",
        "items": [
            "DONE: v_obe_ied_audit flags UNMAPPED_SO and CAPSTONE_MISSING_D gaps automatically.",
            "DONE: trg_course_so_lock_ins/upd/del block edits when the linked course's edition is locked.",
        ],
    },
    "clo_versions": {
        "severity": "resolved",
        "badge": "MULTI-PROGRAM",
        "summary": "DB lock triggers (trg_clo_versions_lock_upd/del) active + multi-program starter CLOs seeded across 9 programs.",
        "items": [
            "DONE: BEFORE UPDATE / BEFORE DELETE triggers back is_locked = 1 in SQLite/D1.",
            "DONE: Expanded starter CLOs & CLO-SO mappings to BSCS, BSIT, BSCE, BSECE, BSBA, BSA, BMMA, and BSArch.",
        ],
    },
    "user_sessions": {
        "severity": "resolved",
        "badge": "LIVE SESSIONS",
        "summary": "Live server-side session table with SHA-256 token_hash, expiry, and logout revocation wired in PHP & Worker APIs.",
        "items": [
            "DONE: user_sessions(id, user_id, token_hash UK, ip_address, user_agent, expires_at, revoked_at, created_at).",
            "DONE: Indexed on (user_id, expires_at); wired to /auth (login, switch, verify_session, logout) and X-APC-Session-Token.",
        ],
    },
    "users": {
        "severity": "resolved",
        "badge": "HARDENED",
        "summary": "Lifecycle columns (last_login_at, must_change_password, archived_at), bcrypt auto-upgrade, and role-scope triggers live.",
        "items": [
            "DONE: Added last_login_at, must_change_password, and archived_at columns.",
            "DONE: PHP auth transparently upgrades legacy sha256$ hashes to PASSWORD_BCRYPT on password login.",
            "DONE: trg_users_role_scope_ins/upd enforce school_id for ExD users and program_code for PD users.",
        ],
    },
    "schools": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "SVG banner columns & all 5 schools normalized; strict ExD school-scope RBAC enforced.",
        "items": [
            "DONE: Normalized banner_style, secondary_color, tertiary_color, sort_order & all 5 active schools.",
            "DONE: ExD mutations strictly scoped to own school_id in API & UI.",
        ],
    },
    "programs": {
        "severity": "resolved",
        "badge": "RESOLVED",
        "summary": "All 14 APC programs, banner theme inheritance columns, and strict PD program-scope RBAC active.",
        "items": [
            "DONE: All 14 programs active with nullable theme columns inheriting parent school colors.",
            "DONE: PD mutations strictly scoped to own program_code.",
        ],
    },
    "subsystem_migrations": {
        "severity": "seed_gap",
        "badge": "AWAITING TEAMS",
        "summary": "0 applied migrations — ready for SMS (sms_*) and Course Management (crs_*) SQL files.",
        "items": [
            "Other groups drop SQL files in database/subsystems/{sms,course}/ and run apply_subsystem_migrations.py.",
        ],
    },
    "faculty_members": {
        "severity": "resolved",
        "badge": "15 FACULTY",
        "summary": "All 5 schools populated (15 faculty rows) + multi-school faculty_program_assignments bridge active.",
        "items": [
            "DONE: Faculty records span SoA, SoCIT, SoE, SoM, and SoMA.",
            "DONE: faculty_program_assignments supports faculty teaching across multiple schools and programs.",
        ],
    },
    "faculty_program_assignments": {
        "severity": "resolved",
        "badge": "MULTI-SCHOOL",
        "summary": "Normalized M:N bridge scoping faculty access to assigned programs across one or more schools.",
        "items": [
            "DONE: Enforces program-to-school consistency trigger and powers strict API & UI Faculty RBAC.",
        ],
    },
    "curriculum_delegations": {
        "severity": "resolved",
        "badge": "SEEDED + GUARDED",
        "summary": "Seeded with active multi-school delegation windows + date-window & non-overlap triggers enforced.",
        "items": [
            "DONE: trg_delegation_window_ins/upd block ends_at < starts_at and overlapping active (faculty_id, edition_code) windows.",
            "DONE: Added idx_delegations_fac_ed_status(faculty_id, edition_code, status) + 3 active delegation seed rows.",
        ],
    },
    "approval_requests": {
        "severity": "resolved",
        "badge": "SEEDED + GUARDED",
        "summary": "Seeded with 6 multi-school PD -> ExD records + XOR target triggers & duplicate-pending partial unique indexes.",
        "items": [
            "DONE: trg_approval_xor_ins/upd enforce exclusive edition_code XOR curriculum_map_id targets.",
            "DONE: idx_approval_pending_edition & idx_approval_pending_map block duplicate Pending requests.",
            "DONE: Seeded realistic Approved, Pending, and Returned approval history across SoE, SoCIT, SoM, SoA, and SoMA.",
        ],
    },
    "audit_logs": {
        "severity": "resolved",
        "badge": "HASH CHAIN",
        "summary": "SHA-256 hash chain (prev_record_hash), append-only immutability triggers, composite filter index, and ?verify_chain=1 endpoint live.",
        "items": [
            "DONE: prev_record_hash backfilled & chained across all audit inserts; GET /audit?verify_chain=1 validates chain integrity.",
            "DONE: trg_audit_logs_immutable_upd & trg_audit_logs_no_del block core field/hash tampering and deletes while allowing verification_status updates.",
            "DONE: Added idx_audit_logs_filter(ts, user_id, school_id, action).",
        ],
    },
    "audit_log_diffs": {
        "severity": "resolved",
        "badge": "IMMUTABLE",
        "summary": "Append-only BEFORE UPDATE and BEFORE DELETE triggers active matching audit_logs.",
        "items": [
            "DONE: trg_audit_log_diffs_immutable_upd & trg_audit_log_diffs_no_del prevent field-level audit diff tampering.",
        ],
    },
}


def introspect_live():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    names = [
        r[0]
        for r in cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
    ]
    tables = {}
    fks = []
    for tbl in names:
        cols_raw = cur.execute(f'PRAGMA table_info("{tbl}")').fetchall()
        fks_raw = cur.execute(f'PRAGMA foreign_key_list("{tbl}")').fetchall()
        idx_raw = cur.execute(f'PRAGMA index_list("{tbl}")').fetchall()
        cnt = cur.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0]

        pk_cols = [c[1] for c in cols_raw if c[5] > 0]
        uk_single = set()
        for idx in idx_raw:
            if idx[2] == 1 and idx[3] != "pk":
                info = cur.execute(f'PRAGMA index_info("{idx[1]}")').fetchall()
                if len(info) == 1 and info[0][2]:
                    uk_single.add(info[0][2])

        col_nn = {c[1]: bool(c[3]) for c in cols_raw}
        fk_set = set()
        for fk in fks_raw:
            fc, tt, tc, on_del = fk[3], fk[2], fk[4], fk[6]
            fk_set.add(fc)
            opt_p = not col_nn.get(fc, False)
            uniq_c = (fc in uk_single) or (len(pk_cols) == 1 and pk_cols[0] == fc)
            p_card = "0..1" if opt_p else "1"
            c_card = "0..1" if uniq_c else "0..N"
            if tbl == tt:
                lbl = "0..1:0..N (self)"
            elif c_card == "0..1":
                lbl = f"{p_card}:0..1"
            else:
                lbl = f"{p_card}:N" if p_card == "1" else "0..1:N"
            fks.append({
                "from_table": tbl, "from_col": fc,
                "to_table": tt, "to_col": tc,
                "parent_card": p_card, "child_card": c_card,
                "label": lbl, "on_delete": on_del or "NO ACTION", "planned": False,
            })

        cols = []
        for c in cols_raw:
            cname = c[1]
            ctype = {"INTEGER": "INT", "REAL": "REAL", "TEXT": "TEXT"}.get((c[2] or "TEXT").upper(), (c[2] or "TEXT").upper()[:6])
            cols.append({
                "name": cname, "type": ctype,
                "pk": c[5] > 0, "fk": cname in fk_set, "uk": cname in uk_single,
                "notnull": bool(c[3]), "planned": False,
            })
        for pc in PLANNED_COLUMNS.get(tbl, []):
            cols.append({
                "name": pc["name"], "type": pc["type"],
                "pk": False, "fk": pc["name"].endswith("_id"), "uk": False,
                "notnull": False, "planned": True, "note": pc["note"],
            })

        tables[tbl] = {"name": tbl, "planned": False, "count": cnt, "cols": cols}

    conn.close()

    # Merge planned gap tables & FKs
    for k, v in PLANNED_TABLES.items():
        tables[k] = v

    # Deduplicate FKs
    seen = set()
    uniq_fks = []
    for fk in fks + PLANNED_FKS:
        key = (fk["from_table"], fk["from_col"], fk["to_table"], fk["to_col"])
        if key not in seen and fk["from_table"] in tables and fk["to_table"] in tables:
            seen.add(key)
            uniq_fks.append(fk)

    return tables, uniq_fks


def build_html():
    tables, fks = introspect_live()
    payload = {
        "domains": DOMAINS,
        "tables": tables,
        "fks": fks,
        "gaps": TABLE_GAPS,
    }
    data_json = json.dumps(payload, separators=(",", ":"))

    html_doc = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>APC AMS — Interactive Crow's Foot ERD &amp; 4-Domain Gap Explorer</title>
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; height: 100%; width: 100%; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    background: var(--background, #0b1220);
    color: var(--foreground, #e2e8f0);
    font-size: 13px;
  }}
  body.theme-light {{
    --bg-app: #f1f5f9;
    --bg-surface: #ffffff;
    --bg-muted: #f8fafc;
    --bg-toolbar: #002855;
    --fg-toolbar: #ffffff;
    --border-col: #cbd5e1;
    --fg-main: #0f172a;
    --fg-muted: #475569;
    --lane-alpha: 0.94;
    --card-bg: #ffffff;
    --row-alt: #f8fafc;
    --shadow: 0 3px 10px rgba(15,23,42,0.08);
  }}
  body.theme-dark {{
    --bg-app: var(--background, #0b1220);
    --bg-surface: var(--card, #111a2e);
    --bg-muted: #16213a;
    --bg-toolbar: #081529;
    --fg-toolbar: #f8fafc;
    --border-col: var(--border, #26344f);
    --fg-main: var(--foreground, #e2e8f0);
    --fg-muted: var(--muted-foreground, #94a3b8);
    --lane-alpha: 0.14;
    --card-bg: var(--card, #111a2e);
    --row-alt: rgba(255,255,255,0.03);
    --shadow: 0 4px 16px rgba(0,0,0,0.35);
  }}
  .mono {{ font-family: "Cascadia Code", Consolas, ui-monospace, monospace; }}

  /* Layout */
  .app {{ display: flex; flex-direction: column; height: 100vh; width: 100vw; background: var(--bg-app); color: var(--fg-main); }}
  .topbar {{
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    padding: 8px 14px; background: var(--bg-toolbar); color: var(--fg-toolbar);
    border-bottom: 3px solid #E5A823; z-index: 30; flex-shrink: 0;
  }}
  .brand {{ font-weight: 900; font-size: 13.5px; letter-spacing: 0.03em; margin-right: 6px; white-space: nowrap; }}
  .brand span {{ color: #E5A823; }}
  .sep {{ width: 1px; height: 20px; background: rgba(255,255,255,0.18); margin: 0 2px; }}
  .btn {{
    border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.08);
    color: #f8fafc; padding: 4px 9px; border-radius: 5px; font-size: 11.5px;
    font-weight: 600; cursor: pointer; transition: all 0.14s; white-space: nowrap;
  }}
  .btn:hover {{ background: rgba(255,255,255,0.18); }}
  .btn.active {{ background: #E5A823; color: #001f42; border-color: #E5A823; font-weight: 800; }}
  .btn.gap-btn.active {{ background: #ef4444; color: #ffffff; border-color: #fca5a5; }}
  .search {{
    background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.25);
    color: #ffffff; padding: 4px 9px; border-radius: 5px; font-size: 12px; width: 175px; outline: none;
  }}
  .search::placeholder {{ color: rgba(255,255,255,0.55); }}
  .search:focus {{ border-color: #E5A823; background: rgba(255,255,255,0.15); }}
  .spacer {{ flex: 1; min-width: 8px; }}
  .zoom-val {{ font-size: 11px; min-width: 38px; text-align: center; opacity: 0.85; }}

  .workspace {{ display: flex; flex: 1; min-height: 0; position: relative; overflow: hidden; }}
  .viewport {{
    flex: 1; position: relative; overflow: hidden; cursor: grab;
    background-image: radial-gradient(rgba(148,163,184,0.18) 1px, transparent 1px);
    background-size: 24px 24px;
  }}
  .viewport.dragging {{ cursor: grabbing; }}
  .stage {{ position: absolute; top: 0; left: 0; transform-origin: 0 0; }}
  #edgesSvg {{ position: absolute; top: 0; left: 0; pointer-events: none; overflow: visible; z-index: 4; }}
  #edgesSvg path.hit {{ pointer-events: stroke; cursor: pointer; }}
  #labelsLayer {{ position: absolute; top: 0; left: 0; pointer-events: none; z-index: 15; }}

  /* Domain Swimlanes */
  .lane {{
    position: absolute; border-radius: 10px; border: 2px solid; z-index: 1;
    transition: opacity 0.2s;
  }}
  .lane-hdr {{
    height: 36px; border-radius: 8px 8px 0 0; padding: 0 16px;
    display: flex; align-items: center; justify-content: space-between;
    color: #ffffff; font-weight: 800; font-size: 13px; letter-spacing: 0.04em;
  }}
  .lane-owner {{
    font-size: 11px; padding: 2px 9px; border-radius: 99px;
    background: rgba(255,255,255,0.18); font-weight: 700; letter-spacing: 0.03em;
  }}

  /* Table Cards */
  .tbl-card {{
    position: absolute; width: 310px; border-radius: 7px;
    background: var(--card-bg); border: 1.5px solid var(--border-col);
    box-shadow: var(--shadow); z-index: 6; cursor: pointer;
    transition: opacity 0.18s, transform 0.16s, box-shadow 0.16s, border-color 0.16s;
    user-select: none;
  }}
  .tbl-card:hover {{ border-color: #E5A823; z-index: 9; }}
  .tbl-card.dimmed {{ opacity: 0.18; filter: grayscale(0.5); }}
  .tbl-card.selected {{
    border: 2.5px solid #E5A823 !important; z-index: 14;
    box-shadow: 0 0 0 4px rgba(229,168,35,0.28), 0 10px 28px rgba(0,0,0,0.28);
  }}
  .tbl-card.neighbor-parent {{ border: 2px solid #38bdf8 !important; z-index: 11; }}
  .tbl-card.neighbor-child {{ border: 2px solid #fbbf24 !important; z-index: 11; }}
  .tbl-card.planned-card {{ border: 2px dashed #ef4444 !important; }}
  body.gaps-on .tbl-card.has-gap {{
    border: 2px dashed #f59e0b;
    box-shadow: 0 0 0 3px rgba(245,158,11,0.18), var(--shadow);
  }}
  body.gaps-on .tbl-card.gap-missing_table {{
    border: 2px dashed #ef4444;
    box-shadow: 0 0 0 3px rgba(239,68,68,0.24), var(--shadow);
  }}
  body.gaps-on .tbl-card.gap-resolved {{
    border: 2px solid #10b981;
  }}

  .tbl-hdr {{
    height: 34px; border-radius: 5px 5px 0 0; padding: 0 10px;
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    color: #ffffff; font-weight: 800; font-size: 12.5px;
  }}
  .tbl-hdr-right {{ display: flex; align-items: center; gap: 5px; flex-shrink: 0; }}
  .cnt-pill {{
    font-size: 10px; padding: 1px 6px; border-radius: 4px;
    background: rgba(255,255,255,0.22); color: #ffffff; font-weight: 700;
  }}
  .gap-pill {{
    font-size: 9px; padding: 1px 6px; border-radius: 99px; font-weight: 800;
    letter-spacing: 0.03em; display: none; white-space: nowrap;
  }}
  body.gaps-on .gap-pill {{ display: inline-block; }}
  .gap-pill.sev-missing_table {{ background: #ef4444; color: #fff; }}
  .gap-pill.sev-schema_gap {{ background: #f59e0b; color: #1c1917; }}
  .gap-pill.sev-seed_gap {{ background: #fb923c; color: #1c1917; }}
  .gap-pill.sev-constraint_gap {{ background: #eab308; color: #1c1917; }}
  .gap-pill.sev-resolved {{ background: #10b981; color: #052e16; }}

  .col-row {{
    height: 22px; padding: 0 8px; display: flex; align-items: center; gap: 6px;
    font-size: 11px; border-top: 1px solid rgba(148,163,184,0.12);
    transition: background 0.12s;
  }}
  .col-row:nth-child(even) {{ background: var(--row-alt); }}
  .col-row:hover {{ background: rgba(229,168,35,0.16); }}
  .col-row.col-active {{ background: rgba(56,189,248,0.22) !important; font-weight: 800; }}
  .col-row.col-planned {{
    background: rgba(245,158,11,0.13) !important;
    border-top: 1px dashed rgba(245,158,11,0.55);
  }}
  body:not(.gaps-on) .col-row.col-planned {{ display: none; }}
  .kbadge {{
    font-size: 8.5px; font-weight: 800; padding: 1px 4px; border-radius: 3px;
    min-width: 24px; text-align: center; flex-shrink: 0;
  }}
  .kb-pk {{ background: #fef3c7; color: #92400e; }}
  .kb-fk {{ background: #dbeafe; color: #1e40af; }}
  .kb-pkfk {{ background: #fde68a; color: #92400e; }}
  .kb-uk {{ background: #e0e7ff; color: #3730a3; }}
  .kb-new {{ background: #ef4444; color: #ffffff; }}
  .kb-none {{ visibility: hidden; }}
  .cname {{ flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg-main); }}
  .cname .nn {{ color: #ef4444; font-weight: 800; margin-left: 1px; }}
  .ctype {{ font-size: 9.5px; color: var(--fg-muted); flex-shrink: 0; }}

  /* Edge labels */
  .edge-lbl {{
    position: absolute; transform: translate(-50%, -50%);
    padding: 1px 7px; border-radius: 99px; font-size: 9.5px; font-weight: 800;
    white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.25);
  }}
  .edge-flow {{ stroke-dasharray: 8 5; animation: dashflow 0.9s linear infinite; }}
  @keyframes dashflow {{ to {{ stroke-dashoffset: -26; }} }}

  /* Right Inspector Panel */
  .inspector {{
    width: 340px; flex-shrink: 0; background: var(--bg-surface);
    border-left: 1px solid var(--border-col); display: flex; flex-direction: column;
    overflow: hidden; z-index: 20;
  }}
  .insp-hdr {{
    padding: 12px 14px; border-bottom: 1px solid var(--border-col);
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
  }}
  .insp-title {{ font-weight: 800; font-size: 13.5px; }}
  .insp-body {{ flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 12px; }}
  .sec-lbl {{
    font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
    color: var(--fg-muted); margin-bottom: 5px;
  }}
  .card-box {{
    background: var(--bg-muted); border: 1px solid var(--border-col);
    border-radius: 7px; padding: 10px;
  }}
  .gap-box {{
    background: rgba(245,158,11,0.1); border: 1px dashed #f59e0b;
    border-radius: 7px; padding: 10px;
  }}
  .gap-box.sev-missing_table {{ background: rgba(239,68,68,0.12); border-color: #ef4444; }}
  .gap-box.sev-resolved {{ background: rgba(16,185,129,0.1); border: 1px solid #10b981; }}
  .gap-box ul {{ margin: 6px 0 0 16px; padding: 0; }}
  .gap-box li {{ margin-bottom: 4px; line-height: 1.4; font-size: 11.5px; }}
  .rel-item {{
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    padding: 6px 8px; border-radius: 5px; border: 1px solid var(--border-col);
    background: var(--bg-surface); margin-bottom: 5px; cursor: pointer;
    font-size: 11px; transition: border-color 0.12s, background 0.12s;
  }}
  .rel-item:hover {{ border-color: #E5A823; background: rgba(229,168,35,0.1); }}
  .rel-card {{
    font-size: 9.5px; font-weight: 800; padding: 1px 6px; border-radius: 99px; flex-shrink: 0;
  }}
  .rc-in {{ background: rgba(56,189,248,0.18); color: #38bdf8; }}
  .rc-out {{ background: rgba(251,191,36,0.2); color: #f59e0b; }}
  .rc-plan {{ background: rgba(239,68,68,0.2); color: #f87171; }}
  body.theme-light .rc-in {{ color: #0369a1; }}
  body.theme-light .rc-out {{ color: #b45309; }}
  body.theme-light .rc-plan {{ color: #b91c1c; }}

  .gap-list-item {{
    padding: 7px 9px; border-radius: 6px; border: 1px solid var(--border-col);
    margin-bottom: 6px; cursor: pointer; background: var(--bg-surface);
    transition: border-color 0.12s;
  }}
  .gap-list-item:hover {{ border-color: #f59e0b; }}

  .statusbar {{
    height: 28px; padding: 0 14px; background: var(--bg-surface);
    border-top: 1px solid var(--border-col); display: flex; align-items: center;
    justify-content: space-between; font-size: 11px; color: var(--fg-muted); flex-shrink: 0;
  }}
  .legend-inline {{ display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }}
  .dot {{ width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-right: 4px; }}
  @media (max-width: 900px) {{
    .inspector {{ width: 270px; }}
  }}
</style>
</head>
<body class="theme-dark gaps-on">
<div class="app">
  <header class="topbar">
    <div class="brand">APC AMS <span>INTERACTIVE ERD</span></div>
    <div class="sep"></div>
    <button class="btn active" data-dom="all">All</button>
    <button class="btn" data-dom="d1_lead">D1 Lead</button>
    <button class="btn" data-dom="d2_member2">D2 OBE</button>
    <button class="btn" data-dom="d3_member3">D3 Users</button>
    <button class="btn" data-dom="d4_member4">D4 Audit</button>
    <div class="sep"></div>
    <button id="btnToggleGaps" class="btn gap-btn active">Highlight Gaps</button>
    <button id="btnGapsOnly" class="btn">Gaps Only</button>
    <button id="btnAllEdges" class="btn">All 88 FKs</button>
    <button id="btnDepth" class="btn">1-Hop</button>
    <div class="spacer"></div>
    <input id="searchBox" class="search" style="width:155px" type="search" placeholder="Search table / col..." />
    <div class="sep"></div>
    <button id="btnZoomOut" class="btn">-</button>
    <span id="zoomLabel" class="zoom-val mono">60%</span>
    <button id="btnZoomIn" class="btn">+</button>
    <button id="btnFit" class="btn">Fit</button>
    <button id="btnTheme" class="btn">Light</button>
  </header>

  <div class="workspace">
    <div id="viewport" class="viewport">
      <div id="stage" class="stage">
        <svg id="edgesSvg"></svg>
        <div id="lanesLayer"></div>
        <div id="cardsLayer"></div>
        <div id="labelsLayer"></div>
      </div>
    </div>

    <aside class="inspector">
      <div class="insp-hdr">
        <div id="inspTitle" class="insp-title">4-Domain Gap Overview</div>
        <button id="btnClearSel" class="btn" style="background:var(--bg-muted);color:var(--fg-main);border-color:var(--border-col);display:none;">Clear</button>
      </div>
      <div id="inspBody" class="insp-body"></div>
    </aside>
  </div>

  <footer class="statusbar">
    <div id="hoverInfo" class="mono">Click any table or column to highlight all Crow's Foot connections. Drag canvas to pan, scroll to zoom.</div>
    <div class="legend-inline">
      <span><i class="dot" style="background:#38bdf8"></i>Parent &rarr; Selected</span>
      <span><i class="dot" style="background:#f59e0b"></i>Selected &rarr; Child</span>
      <span><i class="dot" style="background:#ef4444"></i>Planned Gap FK</span>
      <span class="mono">|| = 1 | |o = 0..1 | o&lt; = 0..N</span>
    </div>
  </footer>
</div>

<script>
const SCHEMA = {data_json};

// Sync with Antigravity host theme if embedded
(function detectHostTheme() {{
  if (document.documentElement.classList.contains('light')) {{
    document.body.classList.remove('theme-dark');
    document.body.classList.add('theme-light');
    const b = document.getElementById('btnTheme');
    if (b) b.textContent = 'Dark';
  }}
  window.addEventListener('themechange', () => {{
    const isLight = document.documentElement.classList.contains('light');
    document.body.classList.toggle('theme-light', isLight);
    document.body.classList.toggle('theme-dark', !isLight);
    const b = document.getElementById('btnTheme');
    if (b) b.textContent = isLight ? 'Dark' : 'Light';
    renderEdges();
  }});
}})();

const CARD_W = 310;
const COL_GAP = 96;
const CARD_GAP_Y = 26;
const HDR_H = 34;
const ROW_H = 22;
const LANE_PAD_X = 34;
const LANE_PAD_TOP = 50;
const LANE_PAD_BOT = 28;
const LANE_GAP_X = 64;
const LANE_GAP_Y = 60;
const OUTER_PAD = 40;

const state = {{
  selectedTable: null,
  selectedCol: null,
  hoveredEdgeIdx: -1,
  activeDomain: 'all',
  gapsOn: true,
  gapsOnly: false,
  showAllEdges: false,
  depth: 1,
  search: '',
  scale: 0.56,
  tx: 24,
  ty: 20,
}};

const tableDomain = {{}};
const cardPos = {{}}; // tbl -> {{x, y, w, h, colIdx}}
const lanePos = {{}};
const domById = {{}};
SCHEMA.domains.forEach(d => {{ domById[d.id] = d; }});

function visibleCols(tblName) {{
  const t = SCHEMA.tables[tblName];
  if (!t) return [];
  return state.gapsOn ? t.cols : t.cols.filter(c => !c.planned);
}}

function cardHeight(tblName) {{
  return HDR_H + visibleCols(tblName).length * ROW_H + 6;
}}

function computeLayout() {{
  const sizes = {{}};
  for (const d of SCHEMA.domains) {{
    const ncols = d.columns.length;
    const w = LANE_PAD_X * 2 + ncols * CARD_W + (ncols - 1) * COL_GAP;
    let maxH = 140;
    for (const col of d.columns) {{
      const h = col.reduce((acc, t) => acc + cardHeight(t), 0) + Math.max(0, col.length - 1) * CARD_GAP_Y;
      if (h > maxH) maxH = h;
    }}
    sizes[d.id] = {{ w, h: LANE_PAD_TOP + maxH + LANE_PAD_BOT }};
  }}

  // Row 1: D1 Lead (4 cols) + D4 Member 4 (3 cols)
  const r1y = OUTER_PAD;
  const d1x = OUTER_PAD;
  const d4x = d1x + sizes.d1_lead.w + LANE_GAP_X;
  const r1h = Math.max(sizes.d1_lead.h, sizes.d4_member4.h);

  // Row 2: D3 Member 3 (4 cols) + D2 Member 2 (6 cols -> put Row 2 = D3 + spacer? Better: Row 1 = D1 (4) + D3 (4)? Let's balance!)
  // Actually:
  //   Row 1: D1 Lead (4 cols) + D3 Member 3 (4 cols) -> total 8 cols!
  //   Row 2: D2 Member 2 (6 cols) + D4 Member 4 (3 cols -> 2 cols or 3 cols -> total 9 cols, almost identical width!)
  const r1w = sizes.d1_lead.w + LANE_GAP_X + sizes.d3_member3.w;
  const r2w = sizes.d2_member2.w + LANE_GAP_X + sizes.d4_member4.w;
  const fullW = Math.max(r1w, r2w);

  const d3x = d1x + sizes.d1_lead.w + LANE_GAP_X;
  const r1Height = Math.max(sizes.d1_lead.h, sizes.d3_member3.h);

  const r2y = r1y + r1Height + LANE_GAP_Y;
  const d2x = OUTER_PAD;
  const d4x2 = d2x + sizes.d2_member2.w + LANE_GAP_X;
  const r2Height = Math.max(sizes.d2_member2.h, sizes.d4_member4.h);

  lanePos.d1_lead = {{ x: d1x, y: r1y, w: sizes.d1_lead.w, h: r1Height }};
  lanePos.d3_member3 = {{ x: d3x, y: r1y, w: fullW - sizes.d1_lead.w - LANE_GAP_X, h: r1Height }};
  lanePos.d2_member2 = {{ x: d2x, y: r2y, w: sizes.d2_member2.w, h: r2Height }};
  lanePos.d4_member4 = {{ x: d4x2, y: r2y, w: fullW - sizes.d2_member2.w - LANE_GAP_X, h: r2Height }};

  for (const d of SCHEMA.domains) {{
    const lp = lanePos[d.id];
    const ncols = d.columns.length;
    const baseW = ncols * CARD_W + (ncols - 1) * COL_GAP;
    const extra = Math.max(0, (lp.w - LANE_PAD_X * 2) - baseW);
    const effGap = ncols > 1 ? COL_GAP + extra / (ncols - 1) : COL_GAP;
    d.columns.forEach((col, ci) => {{
      const cx = lp.x + LANE_PAD_X + ci * (CARD_W + effGap);
      let cy = lp.y + LANE_PAD_TOP;
      col.forEach(tbl => {{
        const h = cardHeight(tbl);
        cardPos[tbl] = {{ x: cx, y: cy, w: CARD_W, h, colIdx: ci }};
        tableDomain[tbl] = d;
        cy += h + CARD_GAP_Y;
      }});
    }});
  }}

  const totalW = OUTER_PAD * 2 + fullW;
  const totalH = r2y + r2Height + OUTER_PAD;
  const stage = document.getElementById('stage');
  stage.style.width = totalW + 'px';
  stage.style.height = totalH + 'px';
  const svg = document.getElementById('edgesSvg');
  svg.setAttribute('width', totalW);
  svg.setAttribute('height', totalH);
  return {{ totalW, totalH }};
}}

function colAnchorY(tblName, colName) {{
  const p = cardPos[tblName];
  if (!p) return 0;
  const cols = visibleCols(tblName);
  const idx = cols.findIndex(c => c.name === colName);
  if (idx < 0) return p.y + HDR_H / 2;
  return p.y + HDR_H + idx * ROW_H + ROW_H / 2;
}}

function renderDOM() {{
  const lanesEl = document.getElementById('lanesLayer');
  const cardsEl = document.getElementById('cardsLayer');
  lanesEl.innerHTML = '';
  cardsEl.innerHTML = '';

  for (const d of SCHEMA.domains) {{
    const lp = lanePos[d.id];
    const el = document.createElement('div');
    el.className = 'lane';
    el.dataset.domain = d.id;
    el.style.left = lp.x + 'px';
    el.style.top = lp.y + 'px';
    el.style.width = lp.w + 'px';
    el.style.height = lp.h + 'px';
    el.style.borderColor = d.accent;
    el.style.background = `color-mix(in srgb, ${{d.accent}} 7%, transparent)`;
    const count = d.columns.reduce((s, c) => s + c.length, 0);
    el.innerHTML = `<div class="lane-hdr" style="background:${{d.accent}}"><span>${{d.title}} (${{count}})</span><span class="lane-owner">${{d.owner}}</span></div>`;
    lanesEl.appendChild(el);
  }}

  for (const [tblName, t] of Object.entries(SCHEMA.tables)) {{
    const p = cardPos[tblName];
    if (!p) continue;
    const dom = tableDomain[tblName];
    const gap = SCHEMA.gaps[tblName];
    const card = document.createElement('div');
    card.className = 'tbl-card' + (t.planned ? ' planned-card' : '') + (gap ? ' has-gap gap-' + gap.severity : '');
    card.id = 'card-' + tblName;
    card.dataset.table = tblName;
    card.dataset.domain = dom.id;
    card.style.left = p.x + 'px';
    card.style.top = p.y + 'px';

    const hdrBg = t.planned ? '#991b1b' : dom.accent;
    const gapHtml = gap ? `<span class="gap-pill sev-${{gap.severity}}">${{gap.badge}}</span>` : '';
    const cntTxt = t.planned ? 'NEW' : (t.count + 'r');

    let rowsHtml = '';
    for (const c of t.cols) {{
      let kbClass = 'kb-none', kbTxt = '';
      if (c.planned && !t.planned) {{ kbClass = 'kb-new'; kbTxt = '+NEW'; }}
      else if (c.pk && c.fk) {{ kbClass = 'kb-pkfk'; kbTxt = 'PK,FK'; }}
      else if (c.pk) {{ kbClass = 'kb-pk'; kbTxt = 'PK'; }}
      else if (c.fk) {{ kbClass = 'kb-fk'; kbTxt = 'FK'; }}
      else if (c.uk) {{ kbClass = 'kb-uk'; kbTxt = 'UK'; }}
      const nn = (c.notnull && !c.pk) ? '<span class="nn">*</span>' : '';
      rowsHtml += `<div class="col-row mono${{c.planned ? ' col-planned' : ''}}" data-table="${{tblName}}" data-col="${{c.name}}" title="${{c.note || (tblName + '.' + c.name + ' (' + c.type + ')')}}">
        <span class="kbadge ${{kbClass}}">${{kbTxt || '·'}}</span>
        <span class="cname">${{c.name}}${{nn}}</span>
        <span class="ctype">${{c.type}}</span>
      </div>`;
    }}

    card.innerHTML = `<div class="tbl-hdr mono" style="background:${{hdrBg}}">
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${{tblName}}</span>
      <span class="tbl-hdr-right">${{gapHtml}}<span class="cnt-pill">${{cntTxt}}</span></span>
    </div><div class="tbl-body">${{rowsHtml}}</div>`;

    card.addEventListener('click', (ev) => {{
      ev.stopPropagation();
      const colRow = ev.target.closest('.col-row');
      const colName = colRow ? colRow.dataset.col : null;
      if (state.selectedTable === tblName && state.selectedCol === colName) {{
        selectTable(null, null);
      }} else {{
        selectTable(tblName, colName);
      }}
    }});
    cardsEl.appendChild(card);
  }}
}}

function getRelatedGraph(rootTable, rootCol, maxDepth) {{
  const nodes = new Set([rootTable]);
  const parents = new Set();
  const children = new Set();
  const edgeIndices = new Set();
  const activeCols = new Set();

  let frontier = new Set([rootTable]);
  for (let d = 0; d < maxDepth; d++) {{
    const next = new Set();
    SCHEMA.fks.forEach((fk, idx) => {{
      if (fk.planned && !state.gapsOn) return;
      if (d === 0 && rootCol) {{
        // If user clicked a specific column that participates in FKs, prioritize its exact edges
        const colHasFk = SCHEMA.fks.some(f => (!f.planned || state.gapsOn) && ((f.from_table === rootTable && f.from_col === rootCol) || (f.to_table === rootTable && f.to_col === rootCol)));
        if (colHasFk) {{
          const match = (fk.from_table === rootTable && fk.from_col === rootCol) || (fk.to_table === rootTable && fk.to_col === rootCol);
          if (!match) return;
        }}
      }}
      if (frontier.has(fk.from_table)) {{
        edgeIndices.add(idx);
        nodes.add(fk.to_table);
        if (d === 0) parents.add(fk.to_table);
        next.add(fk.to_table);
        activeCols.add(fk.from_table + '.' + fk.from_col);
        activeCols.add(fk.to_table + '.' + fk.to_col);
      }}
      if (frontier.has(fk.to_table)) {{
        edgeIndices.add(idx);
        nodes.add(fk.from_table);
        if (d === 0) children.add(fk.from_table);
        next.add(fk.from_table);
        activeCols.add(fk.from_table + '.' + fk.from_col);
        activeCols.add(fk.to_table + '.' + fk.to_col);
      }}
    }});
    frontier = next;
  }}
  return {{ nodes, parents, children, edgeIndices, activeCols }};
}}

function cfEndSvg(x, y, dir, kind, color) {{
  const d = dir;
  const bg = document.body.classList.contains('theme-light') ? '#ffffff' : '#0b1220';
  let out = `<line x1="${{x}}" y1="${{y}}" x2="${{x + d*18}}" y2="${{y}}" stroke="${{color}}" stroke-width="2"/>`;
  if (kind === '1') {{
    out += `<line x1="${{x + d*6}}" y1="${{y-6}}" x2="${{x + d*6}}" y2="${{y+6}}" stroke="${{color}}" stroke-width="2"/>`;
    out += `<line x1="${{x + d*11}}" y1="${{y-6}}" x2="${{x + d*11}}" y2="${{y+6}}" stroke="${{color}}" stroke-width="2"/>`;
  }} else if (kind === '0..1') {{
    out += `<line x1="${{x + d*6}}" y1="${{y-6}}" x2="${{x + d*6}}" y2="${{y+6}}" stroke="${{color}}" stroke-width="2"/>`;
    out += `<circle cx="${{x + d*14}}" cy="${{y}}" r="3.6" fill="${{bg}}" stroke="${{color}}" stroke-width="2"/>`;
  }} else {{
    out += `<path d="M ${{x + d*11}} ${{y}} L ${{x + d*1}} ${{y-6.5}} M ${{x + d*11}} ${{y}} L ${{x + d*1}} ${{y+6.5}}" stroke="${{color}}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
    out += `<circle cx="${{x + d*16}}" cy="${{y}}" r="3.6" fill="${{bg}}" stroke="${{color}}" stroke-width="2"/>`;
  }}
  return out;
}}

function buildEdgePath(fk, idx) {{
  const fp = cardPos[fk.from_table], tp = cardPos[fk.to_table];
  if (!fp || !tp) return null;
  const yc = colAnchorY(fk.from_table, fk.from_col);
  const yp = colAnchorY(fk.to_table, fk.to_col);

  if (fk.from_table === fk.to_table) {{
    const rx = fp.x + fp.w;
    const lx = rx + 34;
    return {{
      d: `M ${{rx+18}} ${{yp}} L ${{lx}} ${{yp}} L ${{lx}} ${{yc}} L ${{rx+18}} ${{yc}}`,
      px: rx, pDir: 1, py: yp, cx: rx, cDir: 1, cy: yc,
      mx: lx, my: (yp + yc) / 2,
    }};
  }}

  // Pick nearest facing edges
  let px, pDir, cx, cDir;
  const pRight = tp.x + tp.w, cRight = fp.x + fp.w;
  if (pRight + 24 <= fp.x) {{
    px = pRight; pDir = 1; cx = fp.x; cDir = -1;
  }} else if (cRight + 24 <= tp.x) {{
    px = tp.x; pDir = -1; cx = cRight; cDir = 1;
  }} else {{
    px = pRight; pDir = 1; cx = cRight; cDir = 1;
  }}

  const x1 = px + pDir * 18;
  const x2 = cx + cDir * 18;
  const stagger = ((idx % 7) - 3) * 7;
  let midX;
  if (pDir !== cDir) {{
    midX = (x1 + x2) / 2 + stagger;
  }} else {{
    midX = Math.max(x1, x2) + 20 + Math.abs(stagger);
  }}
  return {{
    d: `M ${{x1}} ${{yp}} L ${{midX}} ${{yp}} L ${{midX}} ${{yc}} L ${{x2}} ${{yc}}`,
    px, pDir, py: yp, cx, cDir, cy: yc,
    mx: midX, my: (yp + yc) / 2,
  }};
}}

function renderEdges() {{
  const svg = document.getElementById('edgesSvg');
  const lblLayer = document.getElementById('labelsLayer');
  const isLight = document.body.classList.contains('theme-light');
  const graph = state.selectedTable ? getRelatedGraph(state.selectedTable, state.selectedCol, state.depth) : null;

  // Update card highlight states
  document.querySelectorAll('.col-row.col-active').forEach(el => el.classList.remove('col-active'));
  document.querySelectorAll('.tbl-card').forEach(card => {{
    const tbl = card.dataset.table;
    const domId = card.dataset.domain;
    const t = SCHEMA.tables[tbl];
    const gap = SCHEMA.gaps[tbl];
    const hidePlanned = t.planned && !state.gapsOn;
    card.style.display = hidePlanned ? 'none' : '';

    let visibleFilter = true;
    if (state.activeDomain !== 'all' && domId !== state.activeDomain) visibleFilter = false;
    if (state.gapsOnly && !gap) visibleFilter = false;
    if (state.search) {{
      const q = state.search.toLowerCase();
      const matchTbl = tbl.toLowerCase().includes(q) || (gap && (gap.badge + ' ' + gap.summary).toLowerCase().includes(q));
      const matchCol = t.cols.some(c => c.name.toLowerCase().includes(q));
      if (!matchTbl && !matchCol) visibleFilter = false;
    }}

    card.classList.remove('dimmed', 'selected', 'neighbor-parent', 'neighbor-child');
    if (graph) {{
      if (tbl === state.selectedTable) card.classList.add('selected');
      else if (graph.parents.has(tbl)) card.classList.add('neighbor-parent');
      else if (graph.children.has(tbl)) card.classList.add('neighbor-child');
      else if (!graph.nodes.has(tbl)) card.classList.add('dimmed');
    }} else if (!visibleFilter) {{
      card.classList.add('dimmed');
    }}
  }});

  if (graph) {{
    graph.activeCols.forEach(key => {{
      const [t, c] = key.split('.');
      const el = document.querySelector(`.col-row[data-table="${{t}}"][data-col="${{c}}"]`);
      if (el) el.classList.add('col-active');
    }});
  }}

  let svgHtml = '';
  let lblHtml = '';

  SCHEMA.fks.forEach((fk, idx) => {{
    if (fk.planned && !state.gapsOn) return;
    const sameDom = tableDomain[fk.from_table].id === tableDomain[fk.to_table].id;
    const isActive = graph ? graph.edgeIndices.has(idx) : false;
    const isHovered = state.hoveredEdgeIdx === idx;

    // In overview mode, show intra-domain + planned FKs (or all 88 if toggled)
    if (!graph && !state.showAllEdges && !sameDom && !fk.planned) return;
    if (!graph && state.activeDomain !== 'all') {{
      if (tableDomain[fk.from_table].id !== state.activeDomain && tableDomain[fk.to_table].id !== state.activeDomain) return;
    }}

    const geom = buildEdgePath(fk, idx);
    if (!geom) return;

    let color = sameDom ? tableDomain[fk.from_table].accentLight : (isLight ? '#64748b' : '#94a3b8');
    let width = 1.6;
    let opacity = graph ? 0.08 : (sameDom ? 0.62 : 0.32);
    let cls = '';

    if (fk.planned) {{
      color = '#ef4444';
      opacity = graph ? (isActive ? 0.98 : 0.1) : 0.85;
      cls = 'edge-flow';
    }}
    if (isActive) {{
      if (!fk.planned) {{
        const isIncomingParent = fk.from_table === state.selectedTable;
        color = isIncomingParent ? '#38bdf8' : '#f59e0b';
      }}
      width = 2.6;
      opacity = 0.98;
      cls = 'edge-flow';
    }}
    if (isHovered) {{
      width = 3.4;
      opacity = 1;
    }}

    const halo = isLight ? '#f1f5f9' : '#0b1220';
    svgHtml += `<g data-edge="${{idx}}">`;
    if (isActive || isHovered || !graph) {{
      svgHtml += `<path d="${{geom.d}}" fill="none" stroke="${{halo}}" stroke-width="${{width + 3.2}}" opacity="${{opacity * 0.7}}"/>`;
    }}
    svgHtml += `<path d="${{geom.d}}" fill="none" stroke="${{color}}" stroke-width="${{width}}" opacity="${{opacity}}" class="${{cls}}"/>`;
    svgHtml += `<path d="${{geom.d}}" fill="none" stroke="transparent" stroke-width="14" class="hit" data-edge="${{idx}}"/>`;
    if (isActive || isHovered || (!graph && (sameDom || fk.planned))) {{
      svgHtml += `<g opacity="${{opacity}}">${{cfEndSvg(geom.px, geom.py, geom.pDir, fk.parent_card, color)}}${{cfEndSvg(geom.cx, geom.cy, geom.cDir, fk.child_card, color)}}</g>`;
    }}
    svgHtml += `</g>`;

    if (isActive || isHovered || (!graph && fk.planned)) {{
      const bgPill = fk.planned ? '#991b1b' : (isActive ? '#0f172a' : (isLight ? '#ffffff' : '#1e293b'));
      const fgPill = fk.planned ? '#ffffff' : (isActive ? color : color);
      lblHtml += `<div class="edge-lbl mono" style="left:${{geom.mx}}px;top:${{geom.my}}px;background:${{bgPill}};color:${{fgPill}};border:1.2px solid ${{color}}">${{fk.label}}</div>`;
    }}
  }});

  svg.innerHTML = svgHtml;
  lblLayer.innerHTML = lblHtml;

  // Bind hover/click on edge hit paths
  svg.querySelectorAll('path.hit').forEach(p => {{
    const idx = Number(p.dataset.edge);
    p.addEventListener('mouseenter', () => {{
      state.hoveredEdgeIdx = idx;
      const fk = SCHEMA.fks[idx];
      document.getElementById('hoverInfo').textContent =
        `${{fk.to_table}}.${{fk.to_col}} [${{fk.parent_card}}]  ───o<  [${{fk.child_card}}] ${{fk.from_table}}.${{fk.from_col}}   (${{fk.label}}, ON DELETE ${{fk.on_delete}})`;
      renderEdges();
    }});
    p.addEventListener('mouseleave', () => {{
      state.hoveredEdgeIdx = -1;
      renderEdges();
    }});
    p.addEventListener('click', (ev) => {{
      ev.stopPropagation();
      const fk = SCHEMA.fks[idx];
      selectTable(fk.from_table, fk.from_col);
    }});
  }});
}}

function renderInspector() {{
  const titleEl = document.getElementById('inspTitle');
  const bodyEl = document.getElementById('inspBody');
  const clearBtn = document.getElementById('btnClearSel');

  if (!state.selectedTable) {{
    clearBtn.style.display = 'none';
    titleEl.textContent = '4-Domain Gap Overview';
    let html = `<div class="card-box" style="font-size:11.5px;line-height:1.45">
      <strong>44 live tables + 1 planned gap table</strong> across 4 team domains. Click any table below (or on the diagram) to illuminate every incoming &amp; outgoing Crow's Foot connection.
    </div>`;

    const orderedDomains = [...SCHEMA.domains].sort((a, b) => a.code.localeCompare(b.code));
    for (const d of orderedDomains) {{
      const dTables = d.columns.flat().filter(t => SCHEMA.gaps[t]);
      html += `<div><div class="sec-lbl" style="color:${{d.accentLight}}">${{d.owner}} — ${{d.code}} (${{dTables.length}} flagged)</div>`;
      dTables.forEach(t => {{
        const g = SCHEMA.gaps[t];
        html += `<div class="gap-list-item" onclick="jumpToTable('${{t}}')">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px">
            <strong class="mono" style="font-size:11.5px">${{t}}</strong>
            <span class="gap-pill sev-${{g.severity}}" style="display:inline-block">${{g.badge}}</span>
          </div>
          <div style="font-size:11px;color:var(--fg-muted);line-height:1.35">${{g.summary}}</div>
        </div>`;
      }});
      html += `</div>`;
    }}
    bodyEl.innerHTML = html;
    return;
  }}

  clearBtn.style.display = 'inline-block';
  const tbl = state.selectedTable;
  const t = SCHEMA.tables[tbl];
  const dom = tableDomain[tbl];
  const gap = SCHEMA.gaps[tbl];
  titleEl.innerHTML = `<span class="mono">${{tbl}}</span>`;

  const incoming = SCHEMA.fks.filter(fk => (!fk.planned || state.gapsOn) && fk.from_table === tbl);
  const outgoing = SCHEMA.fks.filter(fk => (!fk.planned || state.gapsOn) && fk.to_table === tbl);

  let html = `<div class="card-box" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between">
    <div><div class="sec-lbl" style="margin:0">Assigned Owner</div><strong style="color:${{dom.accentLight}}">${{dom.owner}}</strong> <span style="color:var(--fg-muted)">(${{dom.code}})</span></div>
    <div class="mono" style="text-align:right"><div><strong>${{t.planned ? 'PLANNED' : t.count + ' rows'}}</strong></div><div style="font-size:10.5px;color:var(--fg-muted)">${{t.cols.length}} cols</div></div>
  </div>`;

  if (gap) {{
    html += `<div class="gap-box sev-${{gap.severity}}">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
        <strong style="font-size:11.5px">Database Gap Checklist</strong>
        <span class="gap-pill sev-${{gap.severity}}" style="display:inline-block">${{gap.badge}}</span>
      </div>
      <div style="font-size:11.5px;margin-top:4px;color:var(--fg-main)">${{gap.summary}}</div>
      <ul>${{gap.items.map(i => `<li>${{i}}</li>`).join('')}}</ul>
    </div>`;
  }}

  html += `<div><div class="sec-lbl">Parents Referenced by ${{tbl}} (${{incoming.length}})</div>`;
  if (!incoming.length) html += `<div style="font-size:11px;color:var(--fg-muted)">None (root entity)</div>`;
  incoming.forEach(fk => {{
    html += `<div class="rel-item" onclick="jumpToTable('${{fk.to_table}}')">
      <span class="mono"><strong>${{fk.from_col}}</strong> &rarr; ${{fk.to_table}}.${{fk.to_col}}</span>
      <span class="rel-card ${{fk.planned ? 'rc-plan' : 'rc-in'}} mono">${{fk.label}}</span>
    </div>`;
  }});
  html += `</div>`;

  html += `<div><div class="sec-lbl">Child Tables Linking to ${{tbl}} (${{outgoing.length}})</div>`;
  if (!outgoing.length) html += `<div style="font-size:11px;color:var(--fg-muted)">None (leaf entity)</div>`;
  outgoing.forEach(fk => {{
    html += `<div class="rel-item" onclick="jumpToTable('${{fk.from_table}}')">
      <span class="mono"><strong>${{fk.from_table}}</strong>.${{fk.from_col}} &rarr; ${{fk.to_col}}</span>
      <span class="rel-card ${{fk.planned ? 'rc-plan' : 'rc-out'}} mono">${{fk.label}}</span>
    </div>`;
  }});
  html += `</div>`;

  bodyEl.innerHTML = html;
}}

function selectTable(tbl, col = null) {{
  state.selectedTable = tbl;
  state.selectedCol = col;
  renderEdges();
  renderInspector();
  if (tbl) {{
    document.getElementById('hoverInfo').textContent =
      `Selected: ${{tbl}}${{col ? '.' + col : ''}} — showing ${{state.depth}}-hop Crow's Foot connections. Click empty canvas or Clear to reset.`;
  }} else {{
    document.getElementById('hoverInfo').textContent =
      `Click any table or column to highlight all Crow's Foot connections. Drag canvas to pan, scroll to zoom.`;
  }}
}}

window.jumpToTable = function(tbl) {{
  const p = cardPos[tbl];
  if (!p) return;
  if (SCHEMA.tables[tbl].planned && !state.gapsOn) {{
    state.gapsOn = true;
    document.body.classList.add('gaps-on');
    document.getElementById('btnToggleGaps').classList.add('active');
    computeLayout(); renderDOM();
  }}
  const vp = document.getElementById('viewport');
  state.scale = Math.max(state.scale, 0.72);
  state.tx = vp.clientWidth / 2 - (p.x + p.w / 2) * state.scale;
  state.ty = vp.clientHeight / 2 - (p.y + p.h / 2) * state.scale;
  applyTransform();
  selectTable(tbl, null);
}};

function applyTransform() {{
  document.getElementById('stage').style.transform = `translate(${{state.tx}}px, ${{state.ty}}px) scale(${{state.scale}})`;
  document.getElementById('zoomLabel').textContent = Math.round(state.scale * 100) + '%';
}}

function fitToView(targetDomain = 'all') {{
  const vp = document.getElementById('viewport');
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const d of SCHEMA.domains) {{
    if (targetDomain !== 'all' && d.id !== targetDomain) continue;
    const lp = lanePos[d.id];
    minX = Math.min(minX, lp.x);
    minY = Math.min(minY, lp.y);
    maxX = Math.max(maxX, lp.x + lp.w);
    maxY = Math.max(maxY, lp.y + lp.h);
  }}
  const bw = (maxX - minX) + 60, bh = (maxY - minY) + 60;
  const s = Math.min(vp.clientWidth / bw, vp.clientHeight / bh, 1.0);
  state.scale = Math.max(0.18, s);
  state.tx = (vp.clientWidth - (maxX - minX) * state.scale) / 2 - minX * state.scale;
  state.ty = (vp.clientHeight - (maxY - minY) * state.scale) / 2 - minY * state.scale;
  applyTransform();
}}

// Pan & zoom interactions
(function initPanZoom() {{
  const vp = document.getElementById('viewport');
  let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0, moved = false;
  vp.addEventListener('mousedown', (e) => {{
    if (e.target.closest('.tbl-card')) return;
    dragging = true; moved = false;
    sx = e.clientX; sy = e.clientY; stx = state.tx; sty = state.ty;
    vp.classList.add('dragging');
  }});
  window.addEventListener('mousemove', (e) => {{
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    state.tx = stx + dx; state.ty = sty + dy;
    applyTransform();
  }});
  window.addEventListener('mouseup', () => {{
    if (dragging && !moved && state.selectedTable) selectTable(null, null);
    dragging = false; vp.classList.remove('dragging');
  }});
  vp.addEventListener('wheel', (e) => {{
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const next = Math.min(1.6, Math.max(0.18, state.scale * factor));
    const ratio = next / state.scale;
    state.tx = mx - (mx - state.tx) * ratio;
    state.ty = my - (my - state.ty) * ratio;
    state.scale = next;
    applyTransform();
  }}, {{ passive: false }});
}})();

// Toolbar bindings
document.querySelectorAll('[data-dom]').forEach(btn => {{
  btn.addEventListener('click', () => {{
    document.querySelectorAll('[data-dom]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.activeDomain = btn.dataset.dom;
    renderEdges();
    fitToView(state.activeDomain);
  }});
}});

document.getElementById('btnToggleGaps').addEventListener('click', (e) => {{
  state.gapsOn = !state.gapsOn;
  e.currentTarget.classList.toggle('active', state.gapsOn);
  document.body.classList.toggle('gaps-on', state.gapsOn);
  computeLayout();
  renderDOM();
  renderEdges();
  renderInspector();
}});

document.getElementById('btnGapsOnly').addEventListener('click', (e) => {{
  state.gapsOnly = !state.gapsOnly;
  e.currentTarget.classList.toggle('active', state.gapsOnly);
  if (state.gapsOnly && !state.gapsOn) document.getElementById('btnToggleGaps').click();
  renderEdges();
}});

document.getElementById('btnAllEdges').addEventListener('click', (e) => {{
  state.showAllEdges = !state.showAllEdges;
  e.currentTarget.classList.toggle('active', state.showAllEdges);
  renderEdges();
}});

document.getElementById('btnDepth').addEventListener('click', (e) => {{
  state.depth = state.depth === 1 ? 2 : 1;
  e.currentTarget.textContent = `${{state.depth}}-Hop`;
  e.currentTarget.classList.toggle('active', state.depth === 2);
  renderEdges();
}});

document.getElementById('searchBox').addEventListener('input', (e) => {{
  state.search = e.target.value.trim();
  renderEdges();
}});

document.getElementById('btnZoomIn').addEventListener('click', () => {{ state.scale = Math.min(1.6, state.scale * 1.18); applyTransform(); }});
document.getElementById('btnZoomOut').addEventListener('click', () => {{ state.scale = Math.max(0.18, state.scale * 0.85); applyTransform(); }});
document.getElementById('btnFit').addEventListener('click', () => fitToView(state.activeDomain));
document.getElementById('btnClearSel').addEventListener('click', () => selectTable(null, null));
document.getElementById('btnTheme').addEventListener('click', (e) => {{
  const toLight = document.body.classList.contains('theme-dark');
  document.body.classList.toggle('theme-light', toLight);
  document.body.classList.toggle('theme-dark', !toLight);
  e.currentTarget.textContent = toLight ? 'Dark' : 'Light';
  renderEdges();
}});

// Initial boot
computeLayout();
renderDOM();
renderEdges();
renderInspector();
setTimeout(() => {{
  const params = new URLSearchParams(window.location.search);
  const initialTbl = params.get('select') || (window.location.hash ? window.location.hash.slice(1) : '');
  if (initialTbl && SCHEMA.tables[initialTbl]) {{
    window.jumpToTable(initialTbl);
  }} else {{
    fitToView('all');
  }}
}}, 30);
window.addEventListener('resize', () => fitToView(state.activeDomain));
</script>
</body>
</html>
"""
    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html_doc)
    planned_cnt = sum(1 for t in tables.values() if t.get("planned"))
    print(f"Generated {OUT_HTML}: {len(tables)} tables ({len(tables) - planned_cnt} live + {planned_cnt} planned), {len(fks)} FKs, {len(TABLE_GAPS)} gap annotations, {len(html_doc):,} bytes")


if __name__ == "__main__":
    build_html()
