# APC Academic Management System — Normalized Database Schema (3NF / BCNF)

This repository uses a unified **44-table, 9-view, 8-trigger** relational schema deployed across three targets:

- **SQLite (Primary local runtime)**: `database/apc_ams.sqlite` (foreign keys enforced via `PRAGMA foreign_keys = ON`)
- **MySQL / MariaDB (XAMPP / phpMyAdmin)**: `database/schema_mysql.sql` + `database/mysql_seed.sql`
- **Cloudflare D1 (Edge SQLite)**: `database/schema.sql` + `database/d1_seed.sql`

> **Full Vector ERD:** See [APC_AMS_ERD.svg](APC_AMS_ERD.svg) for the complete auto-generated SVG diagram of all 43 tables, every column/PK/FK/UK/type, all 84 foreign-key relationships, 8 SQL views, 1 trigger, and subsystem extension namespaces (regenerated live via `python database/generate_erd_svg.py`).

All DDL and seed scripts are generated deterministically by `database/normalize_and_upgrade.py` (use `python database/normalize_and_upgrade.py --export-live` to sync DDL and seed dumps from the live SQLite database).

---

## Core Architecture & Governance Rules

1. **Schools, Programs & Procedural SVG Banner Themes (5 Schools, 14 Programs)**:
   - `schools` stores normalized SVG banner appearance columns (`banner_style`, `color`, `secondary_color`, `tertiary_color`) and drag-and-drop ordering (`sort_order`), replacing legacy logo uploads and `app_settings` theme JSON blobs.
   - `programs` stores normalized per-program SVG banner columns (`banner_style`, `color`, `secondary_color`, `tertiary_color`) and `sort_order` (nullable theme columns inherit parent school colors automatically).
   - All 5 schools (`SoE`, `SoCIT`, `SoM`, `SoMA`, `SoA`) and 14 degree programs (`BSCpE`, `BSCE`, `BSECE`, `BSCS`, `BSIT`, `ACT`, `BSBA`, `BSA`, `BSFM`, `BSTM`, `BSMA`, `BMMA`, `BAPsych`, `BSArch`) are active with 42 `program_system_types` bindings (3 subsystems per program).
2. **OBE Hierarchy (`GA → PEO → SO → Course`, standalone `MVV`, SMS-ready `CLO`)**:
   - `obe_mvv_statements` is standalone institutional context (no `ga_mvv_mappings`).
   - `curriculum_maps` belongs to a `program_code` (1 per program per year) and binds `mvv_version_id`, `ga_version_id`, `peo_version_id`, and `so_version_id`.
   - `peo_ga_mappings` and `so_peo_mappings` are scoped by `curriculum_map_id`.
   - `course_so_mappings` maps `courses` to `obe_student_outcomes` with `I`/`E`/`D` mastery levels.
   - `clo_versions`, `clo_definitions`, `course_learning_outcomes`, and `clo_so_mappings` provide SMS-ready CLO-to-SO mapping.
3. **Curriculum Map `(1) → (N)` Curriculum Editions & Annual Lock**:
   - `curriculum_editions.curriculum_map_id` binds each curriculum version to a `curriculum_maps` record.
   - Once `is_locked = 1`, `obe_versions`, `curriculum_maps`, and `curriculum_editions` are immutable (enforced by API + SQLite trigger `trg_curriculum_editions_lock_map`).
4. **Cumulative Hierarchical RBAC & Time-Bounded Delegations**:
   - `roles` (`admin 100 > exd 70 > pd 50 > faculty 30 > student 10`), `permissions`, and `role_permissions`.
   - `curriculum_delegations` grants time-bounded (`starts_at`–`ends_at`) PD curriculum-creation rights to faculty with `can_submit_approval = 0`.
   - `approval_requests` tracks single-stage PD → ExD submit/approve/return workflows (`/ams_api/v1/versions` returns synchronized `approvalRequests`, `curriculumEditions`, and `curriculumMaps`).
5. **CHED CMO Registry, Import Staging & Auto-Update**:
   - `ched_cmo_registry` tracks all 14 active APC program CMOs (plus superseded lineage via `supersedes_cmo_id`, `total_min_units`, `source_checksum`, `auto_sync_enabled`, `last_checked_at`).
   - `ched_import_staging` stages uploaded/fetched CHED CMO updates with before-vs-after diffs before atomic publish & superseding (`database/ched_catalog.json` + `/ams_api/v1/benchmarks`).
   - `courses.requirement_source` explicitly classifies subjects (`CHED_CORE`, `APC_ENHANCEMENT`, `ELECTIVE`, `UNMATCHED`), and SQLite triggers block locked-edition course/requisite mutations and cross-edition prerequisites.
   - `registrar_documents` uses composite PK `(edition_code, sheet_index)` with `ched_validation_status`.
   - `audit_logs` freezes `user_role_snapshot` and `school_id` at write time.
6. **Subsystem Integration Registry, Scoped API Keys & Prefixed Extension Tables**:
   - `system_types` registers each top-level subsystem (`sys-cms`, `sys-sms`, `sys-course`, and future modules) with `table_prefix` (`sms_`, `crs_`), `base_url`, `launch_mode` (`internal` | `iframe` | `redirect`), `health_url`, and `api_version`.
   - `subsystem_api_keys` stores SHA-256 hashed scoped keys (`read`, `write:clos`, `write:audit`, `admin:subsystems`) used by external subsystem backends against `/ams_api/v1/*`.
   - `subsystem_migrations` tracks checksum-verified prefixed DDL migrations applied via `database/apply_subsystem_migrations.py` (`database/subsystems/<code_lower>/*.sql`). External teams may freely create prefixed tables (`sms_*`, `crs_*`) referencing canonical AMS core PKs (`courses(id)`, `programs(code)`, `users(id)`, `obe_student_outcomes(id)`, etc.), while core AMS writes go exclusively through `/ams_api/v1/*`. See [SUBSYSTEM_INTEGRATION.md](../docs/SUBSYSTEM_INTEGRATION.md).

---

## Entity-Relationship Diagram (Core Domain)

```mermaid
erDiagram
  roles ||--o{ users : "assigns"
  roles ||--o{ role_permissions : "grants"
  permissions ||--o{ role_permissions : "mapped_to"

  schools ||--o{ programs : "houses"
  users |o--o{ schools : "executive_director"
  users |o--o{ programs : "program_director"
  programs ||--o{ program_system_types : "enables"
  system_types ||--o{ program_system_types : "typed_as"
  system_types ||--o{ subsystem_api_keys : "authenticates"
  system_types ||--o{ subsystem_migrations : "owns_prefixed_tables"

  schools {
    text id PK
    text short_code UK
    text name
    text color
    text secondary_color
    text tertiary_color
    text banner_style
    int sort_order
    int is_archived
  }

  programs {
    text code PK
    text school_id FK
    text slug UK
    text name
    text color
    text secondary_color
    text tertiary_color
    text banner_style
    int sort_order
    int is_archived
  }

  programs ||--o{ curriculum_maps : "defines"
  obe_versions ||--o{ curriculum_maps : "binds_mvv_ga_peo_so"
  curriculum_maps |o--o{ curriculum_editions : "governs"
  curriculum_editions ||--o{ courses : "contains"
  curriculum_categories ||--o{ courses : "classifies"
  ched_benchmarks |o--o{ courses : "validates"
  courses ||--o{ course_requisites : "requires"
  courses ||--o{ course_so_mappings : "maps_IED"

  curriculum_editions ||--o{ approval_requests : "submitted_for"
  curriculum_maps ||--o{ approval_requests : "submitted_for"
  curriculum_editions ||--o{ curriculum_delegations : "delegated_window"
  faculty_members ||--o{ curriculum_delegations : "receives"
  faculty_members ||--o{ faculty_course_assignments : "assigned"
  courses ||--o{ faculty_course_assignments : "assigned_to"
  users ||--o| faculty_members : "profile"
```

---

## Derived SQL Views (9)

| View | Purpose |
| :--- | :--- |
| `v_curriculum_edition_summary` | Aggregates `course_count`, `total_units`, `total_lec`, `total_lab`, `year_count`, and `term_count` per edition with `curriculum_map_id` and lock metadata. |
| `v_curriculum_maps_full` | Joins `curriculum_maps` with `programs`, `obe_versions`, `users`, and counts `linked_edition_count`, `so_count`, `peo_count`, `ga_count`. |
| `v_obe_alignment_hierarchy` | Traverses the full `GA → PEO → SO → Course (I/E/D)` cascade per `(edition_code, curriculum_map_id)`. |
| `v_faculty_directory` | Joins `faculty_members`, `users`, `programs`, `schools`, `faculty_course_assignments`, and active `curriculum_delegations`. |
| `v_ched_compliance_summary` | Compares active-CMO `ched_benchmarks` minimum lec/lab/units per section & classification against actual mapped `courses`. |
| `v_ched_cmo_status` | Summarizes `ched_cmo_registry` per program with benchmark counts, pending `ched_import_staging` updates, and auto-sync timestamps. |
| `v_term_unit_loads` | Aggregates `course_count`, `total_lec`, `total_lab`, and `total_units` per `(edition_code, year, term)`. |
| `v_outcome_item_versions` | Unified per-item version lineage across `ga_definitions`, `peo_definitions`, `so_definitions`, and `clo_definitions` (`GA-a v1..`, `PEO-a v1..`, `SO-a v1..`, `CLO-a v1..`). |
| `v_subsystem_registry` | Joins `system_types` with enabled `program_system_types`, active `subsystem_api_keys`, and applied `subsystem_migrations`. |
