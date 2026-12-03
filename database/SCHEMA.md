# APC Academic Management System — Normalized Database Schema (3NF / BCNF)

This repository uses a unified **29-table, 5-view** relational schema deployed across three targets:

- **SQLite (Primary local runtime)**: `database/apc_ams.sqlite` (foreign keys enforced via `PRAGMA foreign_keys = ON`)
- **MySQL / MariaDB (XAMPP / phpMyAdmin)**: `database/schema_mysql.sql` + `database/mysql_seed.sql`
- **Cloudflare D1 (Edge SQLite)**: `database/schema.sql` + `database/d1_seed.sql`

All DDL and seed scripts are generated deterministically by `database/normalize_and_upgrade.py`.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    roles ||--o{ users : "assigns role"
    schools ||--o{ programs : "houses"
    schools ||--o{ users : "affiliates"
    programs ||--o{ users : "assigns PD/faculty"
    schools ||--o| users : "executive_director"
    programs ||--o| users : "program_director"

    programs ||--o{ curriculum_editions : "owns"
    system_types ||--o{ curriculum_editions : "classifies"
    curriculum_editions ||--o| curriculum_editions : "cloned_from"
    curriculum_editions ||--o{ cohorts : "tracks"
    curriculum_editions ||--o| past_editions : "archives"
    past_editions ||--o{ past_edition_years : "defines AY"
    curriculum_editions ||--o{ registrar_documents : "generates"

    curriculum_categories ||--o{ ched_benchmarks : "groups"
    programs ||--o{ ched_benchmarks : "mandates"
    curriculum_editions ||--o{ courses : "contains"
    curriculum_categories ||--o{ courses : "categorizes"
    ched_benchmarks ||--o{ courses : "benchmarks"
    courses ||--o{ course_requisites : "course"
    courses ||--o{ course_requisites : "target"

    programs ||--o{ obe_versions : "scopes"
    obe_versions ||--o| obe_versions : "parent_version"
    obe_versions ||--o{ obe_mvv_statements : "contains"
    obe_versions ||--o{ obe_graduate_attributes : "contains"
    obe_versions ||--o{ obe_peos : "contains"
    obe_versions ||--o{ obe_student_outcomes : "contains"

    obe_graduate_attributes ||--o{ ga_mvv_mappings : "maps to MVV"
    obe_mvv_statements ||--o{ ga_mvv_mappings : "supports GA"
    obe_peos ||--o{ peo_ga_mappings : "maps to GA"
    obe_graduate_attributes ||--o{ peo_ga_mappings : "supported by PEO"
    obe_student_outcomes ||--o{ so_peo_mappings : "maps to PEO"
    obe_peos ||--o{ so_peo_mappings : "attained via SO"
    courses ||--o{ course_so_mappings : "addresses SO"
    obe_student_outcomes ||--o{ course_so_mappings : "mapped in course"

    curriculum_editions ||--o{ curriculum_maps : "edition"
    obe_versions ||--o{ curriculum_maps : "so_version"
    obe_versions ||--o{ curriculum_maps : "peo_version"
    obe_versions ||--o{ curriculum_maps : "ga_version"
    obe_versions ||--o{ curriculum_maps : "mvv_version"
    users ||--o{ curriculum_maps : "approved_by"

    users ||--|| faculty_members : "profile"
    faculty_members ||--o{ faculty_course_assignments : "assigned"
    courses ||--o{ faculty_course_assignments : "course"
    users ||--o{ faculty_course_assignments : "assigned_by"

    users ||--o{ audit_logs : "actor"
    system_types ||--o{ audit_logs : "module"
    audit_logs ||--o{ audit_log_diffs : "field changes"
```

---

## Tables (29)

### 1. Identity, RBAC & System Classification
| Table | PK | Purpose & Key Columns |
| :--- | :--- | :--- |
| `roles` | `id` | Normalized RBAC definitions (`clearance_level`, `access_scope`, `default_home`, `description`, `sort_order`). 6 roles seeded. |
| `users` | `id` | Authenticated accounts & personas (`email` UNIQUE, `password_hash`, `first_name`, `last_name`, `avatar_initials`, `role_id` FK -> `roles`, `school_id` FK -> `schools`, `program_code` FK -> `programs`, `is_active`). 11 users seeded. |
| `system_types` | `id` | Governance subsystems (`code` UNIQUE: `CMS`, `SMS`, `COURSE`; `name`, `description`, `route_view`, `sort_order`). |

### 2. Academic Structure
| Table | PK | Purpose & Key Columns |
| :--- | :--- | :--- |
| `schools` | `id` | Academic schools (`short_code` UNIQUE, `name`, `full_name`, `banner_title`, `color`, `badge_border`, `badge_bg`, `banner_grad`, `executive_director_user_id` -> `users.id`, `is_archived`, `banner_image`, `logo_image`). |
| `programs` | `code` | Degree programs (`school_id` FK -> `schools`, `slug` UNIQUE, `name`, `program_director_user_id` -> `users.id`, `is_archived`). |
| `cohorts` | `id` | Active curriculum cohorts (`cohort_num` UNIQUE, `label`, `edition_code` FK -> `curriculum_editions`, `base_ay`). |

### 3. Curriculum Editions, Courses & CHED Benchmarks
| Table | PK | Purpose & Key Columns |
| :--- | :--- | :--- |
| `curriculum_categories` | `id` | Course categories (`name`, `short_label`, CSS styling classes, `min_units`). |
| `curriculum_editions` | `code` | Curriculum editions (`program_code` FK -> `programs`, `system_type_id` FK -> `system_types`, `title`, `academic_years`, `status`, `is_locked`, `cloned_from_code` self-FK, `description`, `effective_date`). Derived unit/course totals live in `v_curriculum_edition_summary`. |
| `past_editions` | `edition_code` | Presentation metadata for archived curricula (`generation`, `badge`, `badge_color`, `banner_border`, `sort_order`; FK -> `curriculum_editions`). |
| `past_edition_years` | `id` | Year banner styling per archived edition (`edition_code` FK -> `past_editions`, `year_num`, `ay`, `title`, `bg_class`, `text_class`). Year unit totals are computed dynamically from `courses`. |
| `ched_benchmarks` | `id` | Normalized CHED CMO No. 87, s. 2017 benchmark items (`cmo_reference`, `program_code` FK -> `programs`, `category_id` FK -> `curriculum_categories`, `section_group`, `course_classification`, `course_title`, `min_lec_hours`, `min_lab_hours`, `min_credit_units`). 59 items totaling `142.0` lec hrs, `312.0` lab hrs, `166.0` credit units. |
| `courses` | `id` | Catalog courses per edition (`edition_code` FK -> `curriculum_editions`, `category_id` FK -> `curriculum_categories`, `ched_benchmark_id` FK -> `ched_benchmarks`, `row_num`, `year`, `term`, `col_num`, `code`, `title`, `description`, `units`, `lec`, `lab`). |
| `course_requisites` | `id` | Normalized prerequisite/corequisite/soft-requisite DAG edges (`course_id` FK -> `courses`, `target_course_id` FK -> `courses`, `kind`). |

### 4. OBE Versioning & Alignment Matrices
| Table | PK | Purpose & Key Columns |
| :--- | :--- | :--- |
| `obe_versions` | `id` | Versioned snapshots for domains `so`, `peo`, `ga`, `mvv` (`program_code` FK -> `programs`, `name`, `standard`, `status`, `effective`, `parent_version_id` self-FK). |
| `obe_mvv_statements` | `id` | Institutional Mission, Vision & Core Values statements (`version_id` FK -> `obe_versions`, `item_key`, `code`, `statement_type`, `title`, `statement_text`, `status`). Replaces legacy `institutional_pillars`. |
| `obe_graduate_attributes` | `id` | Graduate Attributes per GA version (`version_id` FK -> `obe_versions`, `item_key`, `code`, `domain`, `title`, `description`, `governing_level`, `core_value_focus`, `status`). |
| `obe_peos` | `id` | Program Educational Objectives per PEO version (`version_id` FK -> `obe_versions`, `item_key`, `code`, `domain`, `title`, `description`). |
| `obe_student_outcomes` | `id` | Student Outcomes per SO version (`version_id` FK -> `obe_versions`, `item_key` `'a'..'m'`, `code`, `domain`, `title`, `description`, `target_horizon`, `statutory_basis`). |
| `ga_mvv_mappings` | `(ga_id, statement_id)` | M:N alignment between Graduate Attributes and MVV statements (`alignment_notes`). |
| `peo_ga_mappings` | `(peo_id, ga_id)` | M:N alignment between PEOs and Graduate Attributes (`alignment_notes`). |
| `so_peo_mappings` | `(so_id, peo_id)` | M:N alignment between Student Outcomes and PEOs (`alignment_notes`). |
| `course_so_mappings` | `(course_id, so_id)` | M:N course-to-SO I/R/D mastery levels (`level` in `I`, `R`, `D`). |
| `curriculum_maps` | `id` | Governance bindings connecting one `curriculum_edition` to four `obe_versions` (`so_version_id`, `peo_version_id`, `ga_version_id`, `mvv_version_id`), plus `approved_by_user_id` FK -> `users`. |

### 5. Faculty Delegation, Registrar & Audit Trail
| Table | PK | Purpose & Key Columns |
| :--- | :--- | :--- |
| `faculty_members` | `id` | Faculty profile extensions referencing `users.id` (`rank_title`, `cluster`, `status`). |
| `faculty_course_assignments` | `id` | Normalized faculty-to-course delegation links (`faculty_id` FK -> `faculty_members`, `course_id` FK -> `courses`, `assigned_by_user_id` FK -> `users`, `delegation_status`, `access_scope`). |
| `registrar_documents` | `sheet_index` | Official registrar workbook sheets (`edition_code` FK -> `curriculum_editions`, `doc_type`, `title`, `doc_html`, `excel_sheet_json`). |
| `audit_logs` | `id` | Immutable governance audit ledger (`record_hash`, `ts`, `user_id` FK -> `users`, `system_type_id` FK -> `system_types`, `action`, `entity`, `target_type`, `record_id`, `summary`, `verification_status`). |
| `audit_log_diffs` | `id` | Normalized atomic field-level diffs (`audit_log_id` FK -> `audit_logs`, `field_name`, `old_value`, `new_value`, `sort_order`). Replaces JSON `diff_json`. |
| `app_settings` | `setting_key` | Runtime configuration (`obe_config`, `ls_schools_data_version`). |

---

## Derived SQL Views (5)

| View | Purpose |
| :--- | :--- |
| `v_curriculum_edition_summary` | Aggregates `course_count`, `total_units`, `total_lec`, `total_lab`, `year_count`, and `term_count` per edition with program & system type info. |
| `v_curriculum_maps_full` | Joins `curriculum_maps` with `curriculum_editions`, all 4 `obe_versions` names/item counts, and `users` (`approved_by_name`). |
| `v_faculty_directory` | Joins `faculty_members`, `users`, `programs`, `schools`, and `faculty_course_assignments` for assigned course & active delegation counts. |
| `v_ched_compliance_summary` | Compares `ched_benchmarks` minimum lec/lab/units per section & classification against actual mapped `courses` and computes `unit_variance`. |
| `v_term_unit_loads` | Aggregates `course_count`, `total_lec`, `total_lab`, and `total_units` per `(edition_code, year, term)`. |

---

## Normalization Summary (1NF -> 2NF -> 3NF -> BCNF)

1. **1NF (Atomic Values & No Repeating Groups)**:
   - Replaced `audit_logs.diff_json` serialized JSON arrays with child table `audit_log_diffs`.
   - Removed entity-duplicating JSON blobs from `app_settings` (`school_metadata`, `program_to_school_map`, `archived_soe_programs`); derived dynamically from `schools` and `programs`.
   - Normalized `SO-2027` keys from `'1'..'13'` to `'a'..'m'` to match canonical SO key constraints.
2. **2NF (Elimination of Partial Dependencies)**:
   - Removed redundant string attributes stored alongside FKs (`course_so_mappings.so_version_label`, `faculty_course_assignments.course_code`, `peo_ga_mappings`, `so_peo_mappings`, `ga_mvv_mappings` duplicate version labels, and registrar redundant headers derived from `curriculum_editions`).
   - Bound `faculty_course_assignments` directly via `course_id` FK to `courses.id` (eliminating dangling course codes) and `assigned_by_user_id` FK to `users.id`.
3. **3NF & BCNF (Elimination of Transitive Dependencies & Derived Columns)**:
   - Extracted `roles` from `users`, unifying director, faculty, and actor identities via `users.id` (`schools.executive_director_user_id`, `programs.program_director_user_id`, `faculty_members.user_id`, `curriculum_maps.approved_by_user_id`, `audit_logs.user_id`).
   - Consolidated `institutional_pillars` into versioned `obe_mvv_statements` under `obe_versions` so MVV governance uses the same version lineage as GA/PEO/SO.
   - Removed duplicate alias edition `CPE2021` (identical copy of `BSCpE-2021`).
   - Removed stored derived counts/sums (`course_count`, `total_units`, `so_count`, `peo_count`, `ga_count`, `yearHeaders.units`, `past_editions.total_units/total_courses`) and moved them into SQL views (`v_curriculum_edition_summary`, `v_curriculum_maps_full`, `v_term_unit_loads`).
   - Added 59 CHED CMO No. 87, s. 2017 benchmark definitions in `ched_benchmarks` linked via `courses.ched_benchmark_id` and summarized via `v_ched_compliance_summary`.
