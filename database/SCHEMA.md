# APC Academic Management System — Normalized Database Schema (3NF / BCNF)

This repository uses a unified **41-table, 7-view** relational schema deployed across three targets:

- **SQLite (Primary local runtime)**: `database/apc_ams.sqlite` (foreign keys enforced via `PRAGMA foreign_keys = ON`)
- **MySQL / MariaDB (XAMPP / phpMyAdmin)**: `database/schema_mysql.sql` + `database/mysql_seed.sql`
- **Cloudflare D1 (Edge SQLite)**: `database/schema.sql` + `database/d1_seed.sql`

All DDL and seed scripts are generated deterministically by `database/normalize_and_upgrade.py`.

---

## Core Architecture & Governance Rules

1. **OBE Hierarchy (`GA → PEO → SO → Course`, standalone `MVV`, SMS-ready `CLO`)**:
   - `obe_mvv_statements` is standalone institutional context (no `ga_mvv_mappings`).
   - `curriculum_maps` belongs to a `program_code` (1 per program per year) and binds `mvv_version_id`, `ga_version_id`, `peo_version_id`, and `so_version_id`.
   - `peo_ga_mappings` and `so_peo_mappings` are scoped by `curriculum_map_id`.
   - `course_so_mappings` maps `courses` to `obe_student_outcomes` with `I`/`E`/`D` mastery levels.
   - `clo_versions`, `course_learning_outcomes`, and `clo_so_mappings` provide SMS-ready CLO-to-SO mapping.
2. **Curriculum Map `(1) → (N)` Curriculum Editions & Annual Lock**:
   - `curriculum_editions.curriculum_map_id` binds each curriculum version to a `curriculum_maps` record.
   - Once `is_locked = 1`, `obe_versions`, `curriculum_maps`, and `curriculum_editions` are immutable (enforced by API + SQLite trigger `trg_curriculum_editions_lock_map`).
3. **Cumulative Hierarchical RBAC & Time-Bounded Delegations**:
   - `roles` (`admin 100 > exd 70 > pd 50 > faculty 30 > student 10`), `permissions`, and `role_permissions`.
   - `curriculum_delegations` grants time-bounded (`starts_at`–`ends_at`) PD curriculum-creation rights to faculty with `can_submit_approval = 0`.
   - `approval_requests` tracks single-stage PD → ExD submit/approve/return workflows.
4. **CHED CMO Registry & Multi-Edition Official Documents**:
   - `ched_cmo_registry` + `ched_benchmarks` store per-program CHED CMO minimums (no hardcoded `min_units` on `curriculum_categories`).
   - `registrar_documents` uses composite PK `(edition_code, sheet_index)` with `ched_validation_status`.
   - `audit_logs` freezes `user_role_snapshot` and `school_id` at write time.

---

## Derived SQL Views (7)

| View | Purpose |
| :--- | :--- |
| `v_curriculum_edition_summary` | Aggregates `course_count`, `total_units`, `total_lec`, `total_lab`, `year_count`, and `term_count` per edition with `curriculum_map_id` and lock metadata. |
| `v_curriculum_maps_full` | Joins `curriculum_maps` with `programs`, `obe_versions`, `users`, and counts `linked_edition_count`, `so_count`, `peo_count`, `ga_count`. |
| `v_obe_alignment_hierarchy` | Traverses the full `GA → PEO → SO → Course (I/E/D)` cascade per `(edition_code, curriculum_map_id)`. |
| `v_faculty_directory` | Joins `faculty_members`, `users`, `programs`, `schools`, `faculty_course_assignments`, and active `curriculum_delegations`. |
| `v_ched_compliance_summary` | Compares `ched_benchmarks` minimum lec/lab/units per section & classification against actual mapped `courses`. |
| `v_term_unit_loads` | Aggregates `course_count`, `total_lec`, `total_lab`, and `total_units` per `(edition_code, year, term)`. |
| `v_outcome_item_versions` | Unified per-item version lineage across `ga_definitions`, `peo_definitions`, `so_definitions`, and `clo_definitions` (`GA-a v1..`, `PEO-a v1..`, `SO-a v1..`, `CLO-a v1..`). |
