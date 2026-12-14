"""
Verified design data for the APC Academic Management System (AMS) &
Curriculum Management System (CMS) System Design Document.

Introspects database/apc_ams.sqlite directly so that every table, column,
key designation, constraint, and foreign key matches the live database.
"""

import os
import re
import sqlite3

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(ROOT_DIR, "database", "apc_ams.sqlite")
SCHEMA_PATH = os.path.join(ROOT_DIR, "database", "schema.sql")

AMS_TABLES = [
    "roles", "permissions", "role_permissions", "users", "user_sessions",
    "schools", "programs", "faculty_members", "faculty_program_assignments",
    "system_types", "program_system_types", "subsystem_api_keys", "subsystem_migrations",
    "audit_logs", "audit_log_diffs", "app_settings",
]

CMS_TABLES = [
    "obe_versions", "obe_mvv_statements", "ga_definitions", "obe_graduate_attributes",
    "peo_definitions", "obe_peos", "so_definitions", "obe_student_outcomes",
    "curriculum_maps", "peo_ga_mappings", "so_peo_mappings",
    "curriculum_categories", "curriculum_editions", "past_editions", "past_edition_years",
    "cohorts", "courses", "course_requisites", "course_so_mappings",
    "faculty_course_assignments", "curriculum_delegations", "approval_requests",
    "ched_cmo_registry", "ched_import_staging", "ched_benchmarks", "registrar_documents",
    "clo_versions", "clo_definitions", "course_learning_outcomes", "clo_so_mappings",
]

ALL_TABLES = AMS_TABLES + CMS_TABLES

TABLE_DESCRIPTIONS = {
    "roles": "Defines hierarchical user roles, clearance levels, and default landing scopes for RBAC.",
    "permissions": "Catalogs granular functional permissions with minimum clearance thresholds.",
    "role_permissions": "Associative table mapping roles to their granted permissions.",
    "users": "Stores authenticated user accounts, credentials, role assignments, and school/program scopes.",
    "user_sessions": "Tracks active and revoked bearer login sessions for authenticated users.",
    "schools": "Stores institutional schools (colleges), banner themes, and assigned Executive Directors.",
    "programs": "Stores degree programs belonging to schools, banner themes, and assigned Program Directors.",
    "faculty_members": "Stores academic profile metadata for users who hold faculty rank and cluster assignments.",
    "faculty_program_assignments": "Maps faculty members to one or more degree programs within matching schools.",
    "system_types": "Registers AMS modules and external subsystems (CMS, SMS, COURSE) with launch and API metadata.",
    "program_system_types": "Controls per-program enablement and status of registered subsystems.",
    "subsystem_api_keys": "Stores SHA-256 hashed scoped API keys used by external subsystem backends.",
    "subsystem_migrations": "Tracks checksum-verified prefixed DDL migrations applied for external subsystems.",
    "audit_logs": "Maintains a tamper-evident, hash-chained central audit trail across AMS and subsystems.",
    "audit_log_diffs": "Stores field-level before/after value diffs linked to an audit log entry.",
    "app_settings": "Stores global platform key-value configuration settings.",
    "obe_versions": "Stores versioned Outcomes-Based Education (OBE) statement sets across MVV, GA, PEO, and SO domains.",
    "obe_mvv_statements": "Stores institutional Mission, Vision, Core Value, and School Goal statements per MVV version.",
    "ga_definitions": "Defines canonical institutional Graduate Attribute identifiers (GA-a .. GA-n).",
    "obe_graduate_attributes": "Stores versioned Graduate Attribute statements linked to GA definitions and OBE versions.",
    "peo_definitions": "Defines canonical Program Educational Objective identifiers per program.",
    "obe_peos": "Stores versioned Program Educational Objective statements linked to PEO definitions.",
    "so_definitions": "Defines canonical Student Outcome identifiers per program.",
    "obe_student_outcomes": "Stores versioned Student Outcome statements mapped to courses and PEOs.",
    "curriculum_maps": "Binds a program's yearly curriculum map to specific MVV, GA, PEO, and SO versions.",
    "peo_ga_mappings": "Maps Program Educational Objectives to Graduate Attributes within a curriculum map.",
    "so_peo_mappings": "Maps Student Outcomes to Program Educational Objectives within a curriculum map.",
    "curriculum_categories": "Classifies courses into CHED/institutional subject categories (e.g., Professional Core, General Education).",
    "curriculum_editions": "Stores versioned curriculum editions per program with lock status and map binding.",
    "past_editions": "Stores display and generation metadata for historical/legacy curriculum editions.",
    "past_edition_years": "Stores year-level academic-year labels for legacy curriculum editions.",
    "cohorts": "Maps student intake cohorts to their governing curriculum edition and base academic year.",
    "courses": "Stores courses (subjects) within a curriculum edition by year, term, units, hours, and CHED source.",
    "course_requisites": "Defines prerequisite, corequisite, and soft-prerequisite links between courses in the same edition.",
    "course_so_mappings": "Maps courses to Student Outcomes with mastery level (I = Introduced, E = Enabled, D = Demonstrated).",
    "faculty_course_assignments": "Assigns faculty members to specific courses with SO-mapping or spreadsheet access scope.",
    "curriculum_delegations": "Grants time-bounded curriculum editing windows from a Program Director to a faculty member.",
    "approval_requests": "Tracks single-stage PD-to-ExD submission, approval, return, or withdrawal of editions or maps.",
    "ched_cmo_registry": "Registers active and superseded CHED Memorandum Orders (CMOs) per degree program.",
    "ched_import_staging": "Stages parsed/uploaded CHED CMO updates and before/after diffs prior to publication.",
    "ched_benchmarks": "Stores minimum lecture, laboratory, and credit unit requirements per CMO classification.",
    "registrar_documents": "Stores generated registrar curriculum sheets (HTML/JSON) and their CHED validation status.",
    "clo_versions": "Stores versioned Course Learning Outcome (CLO) statement sets per program and academic year.",
    "clo_definitions": "Defines canonical Course Learning Outcome identifiers per course and program.",
    "course_learning_outcomes": "Stores versioned Course Learning Outcome statements linked to courses and CLO definitions.",
    "clo_so_mappings": "Maps Course Learning Outcomes (CLOs) to Student Outcomes (SOs) within a curriculum edition.",
}

# Explicit logical type/size overrides & concise descriptions for key fields
COL_DESC_OVERRIDES = {
    ("roles", "id"): ("VARCHAR", "20", "Unique role identifier (admin, exd, pd, faculty, student, system)."),
    ("roles", "clearance_level"): ("INT", "-", "Numeric privilege rank (100=Admin, 70=ExD, 50=PD, 30=Faculty, 10=Student)."),
    ("permissions", "code"): ("VARCHAR", "60", "Dot-notation permission key (e.g., curriculum.create, school.manage)."),
    ("users", "password_hash"): ("VARCHAR", "255", "Salted SHA-256 password hash; plaintext is never stored."),
    ("user_sessions", "token_hash"): ("CHAR", "64", "SHA-256 hash of the bearer session token."),
    ("schools", "executive_director_user_id"): ("VARCHAR", "36", "References users.id; Executive Director overseeing this school."),
    ("programs", "program_director_user_id"): ("VARCHAR", "36", "References users.id; Program Director managing this program."),
    ("system_types", "launch_mode"): ("VARCHAR", "20", "Integration launch mode: internal, iframe, or redirect."),
    ("system_types", "table_prefix"): ("VARCHAR", "20", "Owned table namespace prefix for external subsystems (e.g., sms_, crs_)."),
    ("subsystem_api_keys", "key_hash"): ("CHAR", "64", "SHA-256 hash of the subsystem API key."),
    ("subsystem_api_keys", "scopes"): ("VARCHAR", "100", "Comma-separated API scopes (read, write:clos, write:audit, admin:subsystems)."),
    ("audit_logs", "record_hash"): ("CHAR", "64", "Tamper-evident hash computed over prev_record_hash and event fields."),
    ("audit_logs", "prev_record_hash"): ("CHAR", "64", "Hash of the preceding audit_logs entry (GENESIS for the first entry)."),
    ("audit_logs", "user_role_snapshot"): ("VARCHAR", "50", "Role name frozen at the moment the audit entry was recorded."),
    ("obe_versions", "domain"): ("VARCHAR", "10", "OBE domain: mvv, ga, peo, or so."),
    ("curriculum_maps", "map_year"): ("INT", "-", "Target academic year; unique per program_code and map_year."),
    ("curriculum_editions", "is_locked"): ("TINYINT", "1", "Immutability flag: 1 locks edition courses, requisites, and map binding."),
    ("courses", "requirement_source"): ("VARCHAR", "20", "CHED classification: CHED_CORE, APC_ENHANCEMENT, ELECTIVE, or UNMATCHED."),
    ("course_requisites", "kind"): ("VARCHAR", "20", "Requisite relationship: prereq, coreq, or soft_prereq."),
    ("course_so_mappings", "level"): ("CHAR", "1", "OBE mastery level: I (Introduced), E (Enabled), or D (Demonstrated)."),
    ("curriculum_delegations", "can_submit_approval"): ("TINYINT", "1", "Always 0; delegated faculty can edit but cannot submit for approval."),
    ("approval_requests", "target_type"): ("VARCHAR", "30", "Target entity type: curriculum_edition or curriculum_map (XOR enforced)."),
    ("ched_cmo_registry", "status"): ("VARCHAR", "20", "Lifecycle status: Active, Superseded, or Draft."),
    ("ched_import_staging", "parse_status"): ("VARCHAR", "20", "Staging status: staged, validated, published, rejected, or error."),
    ("registrar_documents", "ched_validation_status"): ("VARCHAR", "20", "Compliance state: Pending, Compliant, Non-Compliant, or No_CMO."),
}


def _logical_type(col_name: str, sqlite_type: str):
    st = (sqlite_type or "TEXT").upper()
    if st == "INTEGER":
        if col_name.startswith("is_") or col_name in ("must_change_password", "can_submit_approval", "auto_sync_enabled"):
            return "TINYINT", "1"
        return "INT", "-"
    if st == "REAL":
        return "DECIMAL", "5,1"
    # TEXT mappings by naming convention
    if col_name.endswith("_hash") or col_name == "checksum":
        return "CHAR", "64"
    if col_name.endswith("_at") or col_name in ("ts", "effective_date"):
        return "DATETIME" if col_name != "effective_date" else "DATE", "-"
    if col_name.endswith("_json") or col_name in ("description", "notes", "statement_text", "alignment_notes", "submission_notes", "review_remarks", "doc_html", "setting_value"):
        return "TEXT", "-"
    if col_name == "level":
        return "CHAR", "1"
    if col_name in ("id", "user_id", "school_id", "faculty_id", "role_id", "system_type_id", "edition_code", "program_code", "code"):
        return "VARCHAR", "36"
    return "VARCHAR", "120"


def _human_desc(table: str, col: str, fk_target: str | None) -> str:
    if (table, col) in COL_DESC_OVERRIDES:
        return COL_DESC_OVERRIDES[(table, col)][2]
    if fk_target:
        return f"Foreign key referencing {fk_target}."
    label = col.replace("_", " ")
    return f"Stores {label} for the {table.replace('_', ' ')} record."


def load_data_dictionary():
    conn = sqlite3.connect(DB_PATH)
    schema_sql = open(SCHEMA_PATH, encoding="utf-8").read()
    dd = {}
    for tbl in ALL_TABLES:
        cols = conn.execute(f"PRAGMA table_info({tbl})").fetchall()
        fks = conn.execute(f"PRAGMA foreign_key_list({tbl})").fetchall()
        fk_map = {r[3]: f"{r[2]}.{r[4]}" for r in fks}

        # Extract UNIQUE columns from index_list
        unique_cols = set()
        for idx in conn.execute(f"PRAGMA index_list({tbl})").fetchall():
            if idx[2] == 1:  # unique
                idx_cols = [c[2] for c in conn.execute(f"PRAGMA index_info({idx[1]})").fetchall()]
                if len(idx_cols) == 1:
                    unique_cols.add(idx_cols[0])

        # Extract CHECK clauses from CREATE TABLE block
        m = re.search(rf"CREATE TABLE IF NOT EXISTS {tbl}\s*\((.*?)\r?\n\);", schema_sql, re.DOTALL)
        tbl_ddl = m.group(1) if m else ""

        rows = []
        for cid, name, ctype, notnull, dflt_val, pk in cols:
            fk_target = fk_map.get(name)
            key_parts = []
            if pk > 0:
                key_parts.append("PK")
            if fk_target:
                key_parts.append("FK")
            key_str = ", ".join(key_parts)

            cons = []
            if notnull or pk > 0:
                cons.append("NOT NULL")
            else:
                cons.append("NULL allowed")
            if name in unique_cols and pk == 0:
                cons.append("UNIQUE")
            if dflt_val is not None:
                cons.append(f"DEFAULT {dflt_val}")
            if "AUTOINCREMENT" in tbl_ddl and pk > 0 and ctype.upper() == "INTEGER":
                cons.append("AUTO_INCREMENT")
            # Check inline CHECK for this column
            col_line_m = re.search(rf"^\s*{re.escape(name)}\s+[^\n]*CHECK\s*\(([^)]+)\)", tbl_ddl, re.MULTILINE)
            if col_line_m:
                cons.append(f"CHECK ({col_line_m.group(1).strip()})")

            if (tbl, name) in COL_DESC_OVERRIDES:
                ltype, lsize, desc = COL_DESC_OVERRIDES[(tbl, name)]
            else:
                ltype, lsize = _logical_type(name, ctype)
                desc = _human_desc(tbl, name, fk_target)

            rows.append((name, ltype, lsize, key_str, ", ".join(cons), desc))
        dd[tbl] = (TABLE_DESCRIPTIONS[tbl], rows)
    conn.close()
    return dd


DD = load_data_dictionary()

# ---------------------------------------------------------------------------
# DFD Suite 1: AMS Coordinator Only (A01 .. A24)
# ---------------------------------------------------------------------------
AMS_NODES = {
    "ADM": "System Administrator",
    "EXD": "Executive Director",
    "PD": "Program Director",
    "FAC": "Faculty Member",
    "STU": "Student Viewer",
    "SUBS": "External Subsystem Applications",
    "P1": "1.0 Authenticate and Manage Sessions",
    "P2": "2.0 Manage RBAC, Schools, Programs and Faculty",
    "P3": "3.0 Coordinate Subsystems and SSO Handoff",
    "P4": "4.0 Record and Verify Central Audit Trail",
    "D1": "D1 Users, Roles and Sessions",
    "D2": "D2 Schools, Programs and Faculty",
    "D3": "D3 Subsystem Registry and API Keys",
    "D4": "D4 Central Audit Log",
}

AMS_FLOWS = [
    ("A01", "ADM", "P1", "Admin login credentials", "email, password"),
    ("A02", "EXD", "P1", "ExD login credentials", "email, password"),
    ("A03", "PD", "P1", "PD login credentials", "email, password"),
    ("A04", "FAC", "P1", "Faculty login credentials", "email, password"),
    ("A05", "STU", "P1", "Student login credentials", "email, password"),
    ("A06", "P1", "ADM", "Admin session token", "session id, token_hash, role_id, clearance_level, expires_at"),
    ("A07", "P1", "EXD", "ExD session token", "session id, token_hash, role_id, school_id, expires_at"),
    ("A08", "P1", "PD", "PD session token", "session id, token_hash, role_id, program_code, expires_at"),
    ("A09", "P1", "FAC", "Faculty session token", "session id, token_hash, role_id, access_scope, expires_at"),
    ("A10", "P1", "STU", "Student session token", "session id, token_hash, role_id, access_scope, expires_at"),
    ("A11", "D1", "P1", "Account and role credentials", "user_id, email, password_hash, role_id, is_active, clearance_level"),
    ("A12", "P1", "D1", "Session record", "id, user_id, token_hash, ip_address, user_agent, expires_at, revoked_at"),
    ("A13", "P1", "P4", "Authentication audit event", "user_id, user_role_snapshot, action, entity, record_id, summary, ts"),
    ("A14", "ADM", "P2", "User, RBAC, school and program updates", "user_id, role_id, permission_id, school_id, short_code, executive_director_user_id, program_code, program_director_user_id"),
    ("A15", "EXD", "P2", "School program and faculty assignments", "program_code, program_director_user_id, faculty_id, school_id, is_primary"),
    ("A16", "P2", "ADM", "Organization and RBAC confirmation", "user_id, role_id, school_id, program_code, is_archived"),
    ("A17", "P2", "EXD", "School directory and faculty roster", "school_id, program_code, faculty_id, rank_title, cluster, status"),
    ("A18", "P2", "D1", "User and role updates", "user_id, email, first_name, last_name, role_id, school_id, program_code, is_active"),
    ("A19", "P2", "D2", "School, program and faculty records", "school_id, short_code, program_code, faculty_id, rank_title, cluster, is_primary"),
    ("A20", "D2", "P2", "Existing school and program directory", "school_id, short_code, program_code, name, is_archived"),
    ("A21", "P2", "P4", "Governance audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, diffs"),
    ("A22", "ADM", "P3", "Subsystem registration and key request", "system_type_id, code, name, base_url, launch_mode, table_prefix, key_name, scopes"),
    ("A23", "PD", "P3", "Program subsystem toggle and launch", "program_code, system_type_id, is_enabled, user_id, edition_code"),
    ("A24", "P3", "PD", "Signed SSO handoff and launch context", "base_url, launch_mode, handoffToken, schoolId, programCode, role"),
    ("A25", "P3", "ADM", "Registered subsystem and API key confirmation", "system_type_id, code, key_prefix, scopes, applied_migration_count"),
    ("A26", "P3", "D3", "Subsystem, enablement and key records", "system_type_id, program_code, is_enabled, key_hash, scopes, migration_name, checksum"),
    ("A27", "D3", "P3", "Active subsystem and key metadata", "system_type_id, base_url, launch_mode, key_hash, scopes, is_active"),
    ("A28", "SUBS", "P3", "Scoped API request and subsystem audit", "X-API-Key, system_type_id, action, entity, target_type, record_id, summary, diffs"),
    ("A29", "P3", "SUBS", "Verified school, program and handoff context", "school_id, program_code, faculty_id, user_id, role_id, clearance_level"),
    ("A30", "P3", "P4", "Subsystem coordination audit event", "user_id, system_type_id, action, entity, record_id, summary, diffs"),
    ("A31", "P4", "D4", "Hash-chained audit entry and diffs", "record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, field_name, old_value, new_value"),
    ("A32", "D4", "P4", "Previous tip hash and audit history", "id, record_hash, prev_record_hash, ts, action, entity, verification_status"),
    ("A33", "ADM", "P4", "Audit trail query", "ts, user_id, school_id, system_type_id, action"),
    ("A34", "EXD", "P4", "School audit verification request", "school_id, ts, action"),
    ("A35", "P4", "ADM", "Central audit report and chain status", "id, record_hash, ts, user_id, user_role_snapshot, action, entity, verification_status"),
    ("A36", "P4", "EXD", "School audit report and chain status", "id, record_hash, ts, user_id, school_id, action, summary, verification_status"),
]

AMS_CONTEXT = [
    ("ADM", "Admin login credentials; User, RBAC, school and program updates; Subsystem registration and key request; Audit trail query",
            "Admin session token; Organization and RBAC confirmation; Registered subsystem and API key confirmation; Central audit report and chain status"),
    ("EXD", "ExD login credentials; School program and faculty assignments; School audit verification request",
            "ExD session token; School directory and faculty roster; School audit report and chain status"),
    ("PD", "PD login credentials; Program subsystem toggle and launch",
           "PD session token; Signed SSO handoff and launch context"),
    ("FAC", "Faculty login credentials", "Faculty session token"),
    ("STU", "Student login credentials", "Student session token"),
    ("SUBS", "Scoped API request and subsystem audit", "Verified school, program and handoff context"),
]

# ---------------------------------------------------------------------------
# DFD Suite 2: CMS Core Only (C01 .. C34)
# ---------------------------------------------------------------------------
CMS_NODES = {
    "ADM": "System Administrator",
    "EXD": "Executive Director",
    "PD": "Program Director",
    "FAC": "Faculty Member",
    "STU": "Student Viewer",
    "CHED": "CHED (CMO Portal)",
    "AMS": "AMS Coordinator Platform",
    "P1": "1.0 Manage OBE Hierarchy and Curriculum Maps",
    "P2": "2.0 Author Editions, Courses, Requisites and Cohorts",
    "P3": "3.0 Manage Course Assignments and Delegations",
    "P4": "4.0 Review, Approve and Lock Curriculum",
    "P5": "5.0 Scrape, Parse CHED CMOs and Generate Outputs",
    "D1": "D1 OBE Versions and Curriculum Maps",
    "D2": "D2 Editions, Courses, Requisites and Cohorts",
    "D3": "D3 Course Assignments, Delegations and Approvals",
    "D4": "D4 CHED CMO Registry, Staging and Benchmarks",
    "D5": "D5 Registrar Documents",
}

CMS_FLOWS = [
    ("C01", "AMS", "P1", "Verified user, school and program context", "user_id, role_id, clearance_level, school_id, program_code"),
    ("C02", "ADM", "P1", "Institutional MVV and GA versions", "obe_versions.id, domain, version_year, statement_text, ga_definition_id, title"),
    ("C03", "PD", "P1", "Program PEO, SO and curriculum map data", "program_code, map_year, mvv_version_id, ga_version_id, peo_version_id, so_version_id, peo_id, ga_id, so_id"),
    ("C04", "P1", "D1", "OBE versions, outcomes and map bindings", "obe_versions.id, obe_mvv_statements.id, obe_graduate_attributes.id, obe_peos.id, obe_student_outcomes.id, curriculum_maps.id, peo_ga_mappings, so_peo_mappings"),
    ("C05", "D1", "P1", "Saved OBE versions and curriculum maps", "curriculum_maps.id, map_year, status, is_locked, so_version_id, peo_version_id, ga_version_id, mvv_version_id"),
    ("C06", "P1", "PD", "OBE alignment hierarchy and map status", "curriculum_map_id, peo_id, ga_id, so_id, status, is_locked"),
    ("C07", "P1", "ADM", "Institutional OBE version confirmation", "obe_versions.id, domain, version_year, status, is_locked"),
    ("C08", "PD", "P2", "Curriculum edition, course and requisite data", "edition_code, curriculum_map_id, title, academic_years, course_id, code, units, lec, lab, target_course_id, kind, so_id, level, cohort_num"),
    ("C09", "FAC", "P2", "Course SO mastery and delegated edits", "course_id, so_id, level, title, description, units, lec, lab"),
    ("C10", "P2", "D2", "Edition, course, requisite and cohort records", "curriculum_editions.code, courses.id, category_id, ched_benchmark_id, requirement_source, course_requisites.kind, course_so_mappings.level, cohorts.id"),
    ("C11", "D2", "P2", "Saved edition and course structure", "edition_code, is_locked, course_id, code, year, term, units, requirement_source"),
    ("C12", "D1", "P2", "Active map and student outcomes", "curriculum_map_id, so_id, code, title"),
    ("C13", "P2", "PD", "Edition validation and curriculum matrix", "edition_code, status, is_locked, total_units, prerequisite_check"),
    ("C14", "P2", "FAC", "Course matrix and SO mapping view", "edition_code, course_id, code, title, so_id, level"),
    ("C15", "STU", "P2", "Approved curriculum view request", "program_code, edition_code, cohort_num"),
    ("C16", "P2", "STU", "Published curriculum flowchart and catalog", "edition_code, title, academic_years, code, title, units, year, term, target_course_id"),
    ("C17", "PD", "P3", "Faculty course assignment and delegation window", "faculty_id, course_id, access_scope, edition_code, starts_at, ends_at, can_submit_approval"),
    ("C18", "P3", "D3", "Assignment and delegation records", "faculty_course_assignments.id, delegation_status, access_scope, curriculum_delegations.id, starts_at, ends_at, status"),
    ("C19", "D3", "P3", "Active delegation windows", "faculty_id, edition_code, starts_at, ends_at, status"),
    ("C20", "P3", "FAC", "Assigned courses and delegation notice", "course_id, edition_code, access_scope, starts_at, ends_at, status"),
    ("C21", "PD", "P4", "Edition or map approval submission", "target_type, edition_code, curriculum_map_id, submission_notes"),
    ("C22", "D2", "P4", "Edition courses and lock state", "edition_code, status, is_locked, course_count, total_units"),
    ("C23", "D3", "P4", "Pending approval requests", "id, target_type, edition_code, curriculum_map_id, submitted_by_user_id, status"),
    ("C24", "P4", "EXD", "Curriculum review package", "request_id, target_type, edition_code, curriculum_map_id, school_id, submission_notes"),
    ("C25", "EXD", "P4", "Approval decision and lock action", "request_id, status, review_remarks, reviewed_by_user_id"),
    ("C26", "P4", "D3", "Updated approval decision record", "id, status, reviewed_by_user_id, reviewed_at, review_remarks"),
    ("C27", "P4", "D2", "Edition status and immutability lock", "edition_code, status, is_locked, locked_at"),
    ("C28", "P4", "D1", "Curriculum map lock update", "curriculum_map_id, status, is_locked, locked_at, approved_by_user_id"),
    ("C29", "P4", "PD", "Approval outcome notification", "request_id, target_type, status, review_remarks, is_locked"),
    ("C30", "P5", "CHED", "CMO portal scrape request", "program_code, source_url"),
    ("C30b", "CHED", "P5", "Scraped CMO HTML pages and PDF files", "cmo_reference, program_code, title, effective_year, source_url, raw_payload_json"),
    ("C31", "ADM", "P5", "CMO staging publish or reject decision", "staging_id, parse_status, target_cmo_id, supersedes_cmo_id"),
    ("C32", "PD", "P5", "Compliance check and registrar export request", "edition_code, program_code, sheet_index, doc_type"),
    ("C33", "P5", "D4", "Staged and published CMO benchmarks", "ched_cmo_registry.id, ched_import_staging.id, parsed_benchmarks_json, diff_summary_json, ched_benchmarks.id, min_credit_units"),
    ("C34", "D4", "P5", "Active CMO benchmarks and diffs", "cmo_reference, section_group, course_classification, min_lec_hours, min_lab_hours, min_credit_units"),
    ("C35", "D2", "P5", "Edition courses for CHED check", "edition_code, course_id, category_id, ched_benchmark_id, units, lec, lab, requirement_source"),
    ("C36", "P5", "D5", "Generated registrar document sheets", "edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status"),
    ("C37", "D5", "P5", "Stored registrar sheets", "edition_code, sheet_index, title, ched_validation_status, is_custom_edited"),
    ("C38", "P5", "PD", "CHED compliance report and registrar sheets", "cmo_reference, unit_variance, ched_validation_status, sheet_index, doc_html, excel_sheet_json"),
    ("C39", "P5", "ADM", "Staged CMO diff summary", "staging_id, cmo_reference, diff_summary_json, parse_status"),
    ("C40", "P5", "AMS", "CMS audit events", "user_id, user_role_snapshot, school_id, action, entity, target_type, record_id, summary"),
]

CMS_CONTEXT = [
    ("ADM", "Institutional MVV and GA versions; CMO staging publish or reject decision",
            "Institutional OBE version confirmation; Staged CMO diff summary"),
    ("EXD", "Approval decision and lock action", "Curriculum review package"),
    ("PD", "Program PEO, SO and curriculum map data; Curriculum edition, course and requisite data; Faculty course assignment and delegation window; Edition or map approval submission; Compliance check and registrar export request",
           "OBE alignment hierarchy and map status; Edition validation and curriculum matrix; Approval outcome notification; CHED compliance report and registrar sheets"),
    ("FAC", "Course SO mastery and delegated edits",
            "Course matrix and SO mapping view; Assigned courses and delegation notice"),
    ("STU", "Approved curriculum view request", "Published curriculum flowchart and catalog"),
    ("CHED", "Scraped CMO HTML pages and PDF files", "CMO portal scrape request"),
    ("AMS", "Verified user, school and program context", "CMS audit events"),
]

# ---------------------------------------------------------------------------
# DFD Suite 3: Combined AMS + CMS Enterprise System (F01 .. F50)
# ---------------------------------------------------------------------------
COMBINED_NODES = {
    "ADM": "System Administrator",
    "EXD": "Executive Director",
    "PD": "Program Director",
    "FAC": "Faculty Member",
    "STU": "Student Viewer",
    "CHED": "CHED (CMO Portal)",
    "SUBS": "External Subsystem Applications",
    "P1": "1.0 Authenticate and Manage Sessions",
    "P2": "2.0 Manage RBAC, Schools, Programs and Faculty",
    "P3": "3.0 Coordinate Subsystems and SSO Handoff",
    "P4": "4.0 Manage OBE, Editions and Delegations",
    "P5": "5.0 Review, Approve and Lock Curriculum",
    "P6": "6.0 Scrape, Parse and Manage CHED Compliance",
    "P7": "7.0 Generate Registrar Docs, Reports and Audit",
    "D1": "D1 Users, Roles and Sessions",
    "D2": "D2 Schools, Programs and Faculty",
    "D3": "D3 Subsystem Registry and Keys",
    "D4": "D4 OBE Versions and Curriculum Maps",
    "D5": "D5 Editions, Courses and Cohorts",
    "D6": "D6 Delegations and Approval Requests",
    "D7": "D7 CHED CMO Registry and Benchmarks",
    "D8": "D8 Registrar Documents",
    "D9": "D9 Central Audit Log",
}

COMBINED_FLOWS = [
    # 1.0 Auth
    ("F01", "ADM", "P1", "Admin login credentials", "email, password"),
    ("F02", "EXD", "P1", "ExD login credentials", "email, password"),
    ("F03", "PD", "P1", "PD login credentials", "email, password"),
    ("F04", "FAC", "P1", "Faculty login credentials", "email, password"),
    ("F05", "STU", "P1", "Student login credentials", "email, password"),
    ("F06", "P1", "ADM", "Admin session token", "session id, token_hash, role_id, clearance_level, expires_at"),
    ("F07", "P1", "EXD", "ExD session token", "session id, token_hash, role_id, school_id, expires_at"),
    ("F08", "P1", "PD", "PD session token", "session id, token_hash, role_id, program_code, expires_at"),
    ("F09", "P1", "FAC", "Faculty session token", "session id, token_hash, role_id, access_scope, expires_at"),
    ("F10", "P1", "STU", "Student session token", "session id, token_hash, role_id, access_scope, expires_at"),
    ("F11", "D1", "P1", "Account and permission record", "user_id, email, password_hash, role_id, permission_id, is_active"),
    ("F12", "P1", "D1", "Session record", "id, user_id, token_hash, ip_address, user_agent, expires_at, revoked_at"),
    ("F13", "P1", "D9", "Login audit event", "user_id, user_role_snapshot, action, entity, record_id, summary, ts"),
    # 2.0 RBAC, Schools, Programs, Faculty
    ("F14", "ADM", "P2", "User, RBAC, school and program updates", "user_id, role_id, school_id, short_code, executive_director_user_id, program_code, program_director_user_id"),
    ("F15", "EXD", "P2", "Program director and faculty assignments", "program_code, program_director_user_id, faculty_id, school_id, is_primary"),
    ("F16", "P2", "ADM", "Organization and RBAC confirmation", "user_id, role_id, school_id, program_code, is_archived"),
    ("F17", "P2", "EXD", "School directory and faculty roster", "school_id, program_code, faculty_id, rank_title, cluster, status"),
    ("F18", "P2", "D1", "User and role updates", "user_id, email, role_id, school_id, program_code, is_active"),
    ("F19", "P2", "D2", "School, program and faculty records", "school_id, short_code, program_code, faculty_id, rank_title, cluster, is_primary"),
    ("F20", "P2", "D9", "Governance audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, ts"),
    # 3.0 Subsystems
    ("F21", "ADM", "P3", "Subsystem registration and key request", "system_type_id, code, name, base_url, launch_mode, table_prefix, key_name, scopes"),
    ("F22", "PD", "P3", "Program subsystem toggle and launch", "program_code, system_type_id, is_enabled, user_id, edition_code"),
    ("F23", "P3", "ADM", "Subsystem and API key confirmation", "system_type_id, code, key_prefix, scopes, applied_migration_count"),
    ("F24", "P3", "PD", "Signed SSO handoff and launch context", "base_url, launch_mode, handoffToken, schoolId, programCode, editionCode"),
    ("F25", "P3", "D3", "Subsystem, enablement and key records", "system_type_id, program_code, is_enabled, key_hash, scopes, migration_name"),
    ("F26", "D3", "P3", "Active subsystem and key metadata", "system_type_id, base_url, launch_mode, key_hash, scopes, is_active"),
    ("F27", "SUBS", "P3", "Scoped API request and subsystem audit", "X-API-Key, system_type_id, action, entity, target_type, record_id, summary"),
    ("F28", "P3", "SUBS", "Curriculum, OBE and handoff payload", "edition_code, program_code, course_id, so_id, handoffToken, role"),
    ("F29", "D5", "P3", "Course catalog for subsystem API", "edition_code, course_id, code, title, units, lec, lab"),
    ("F30", "P3", "D9", "Subsystem audit event", "user_id, system_type_id, action, entity, record_id, summary, ts"),
    # 4.0 OBE, Editions & Delegations
    ("F31", "PD", "P4", "OBE map, edition, course and delegation data", "program_code, map_year, edition_code, course_id, code, units, target_course_id, kind, so_id, level, faculty_id, starts_at, ends_at"),
    ("F32", "FAC", "P4", "Course SO mastery and delegated edits", "course_id, so_id, level, title, description, units, lec, lab"),
    ("F33", "STU", "P4", "Approved curriculum view request", "program_code, edition_code, cohort_num"),
    ("F34", "P4", "PD", "Curriculum matrix and delegation status", "edition_code, curriculum_map_id, status, is_locked, total_units"),
    ("F35", "P4", "FAC", "Assigned courses and delegation notice", "course_id, edition_code, access_scope, starts_at, ends_at, status"),
    ("F36", "P4", "STU", "Published curriculum flowchart and catalog", "edition_code, title, academic_years, code, title, units, target_course_id"),
    ("F37", "P4", "D4", "OBE versions, outcomes and map bindings", "obe_versions.id, obe_graduate_attributes.id, obe_peos.id, obe_student_outcomes.id, curriculum_maps.id, peo_ga_mappings, so_peo_mappings"),
    ("F38", "P4", "D5", "Edition, course, requisite and cohort records", "edition_code, courses.id, category_id, requirement_source, course_requisites.kind, course_so_mappings.level, cohorts.id"),
    ("F39", "P4", "D6", "Course assignment and delegation records", "faculty_id, course_id, access_scope, curriculum_delegations.id, starts_at, ends_at, status"),
    ("F40", "D2", "P4", "Program and faculty reference data", "program_code, school_id, faculty_id, rank_title, cluster, status"),
    ("F41", "P4", "D9", "Curriculum authoring audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, ts"),
    # 5.0 Review, Approve & Lock
    ("F42", "PD", "P5", "Edition or map approval submission", "target_type, edition_code, curriculum_map_id, submission_notes"),
    ("F43", "EXD", "P5", "Approval decision and lock action", "request_id, status, review_remarks, reviewed_by_user_id"),
    ("F44", "P5", "EXD", "Curriculum review package", "request_id, target_type, edition_code, curriculum_map_id, school_id, submission_notes"),
    ("F45", "P5", "PD", "Approval outcome notification", "request_id, target_type, status, review_remarks, is_locked"),
    ("F46", "D5", "P5", "Edition courses for review", "edition_code, status, is_locked, units, lec, lab"),
    ("F47", "D6", "P5", "Pending approval requests", "id, target_type, edition_code, curriculum_map_id, submitted_by_user_id, status"),
    ("F48", "P5", "D6", "Approval decision record", "id, status, reviewed_by_user_id, reviewed_at, review_remarks"),
    ("F49", "P5", "D5", "Edition status and immutability lock", "edition_code, status, is_locked, locked_at"),
    ("F50", "P5", "D4", "Curriculum map lock update", "curriculum_map_id, status, is_locked, locked_at, approved_by_user_id"),
    ("F51", "P5", "D9", "Approval audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, ts"),
    # 6.0 CHED Compliance
    ("F52", "P6", "CHED", "CMO portal scrape request", "program_code, source_url, auto_sync_enabled"),
    ("F52b", "CHED", "P6", "Scraped CMO HTML pages and PDF files", "cmo_reference, program_code, title, effective_year, source_url, raw_payload_json"),
    ("F53", "ADM", "P6", "CMO staging publish or reject decision", "staging_id, parse_status, target_cmo_id, supersedes_cmo_id"),
    ("F54", "PD", "P6", "CHED compliance check request", "edition_code, program_code"),
    ("F55", "P6", "ADM", "Staged CMO diff summary", "staging_id, cmo_reference, diff_summary_json, parse_status"),
    ("F56", "P6", "PD", "CHED compliance report", "cmo_reference, edition_code, section_group, course_classification, min_credit_units, actual_units"),
    ("F57", "P6", "D7", "CMO registry, staging and benchmarks", "ched_cmo_registry.id, ched_import_staging.id, parsed_benchmarks_json, ched_benchmarks.id, min_credit_units"),
    ("F58", "D7", "P6", "Active CMO benchmarks", "cmo_reference, program_code, section_group, min_lec_hours, min_lab_hours, min_credit_units"),
    ("F59", "D5", "P6", "Edition courses for compliance check", "edition_code, course_id, category_id, ched_benchmark_id, units, lec, lab, requirement_source"),
    ("F60", "P6", "D9", "CHED compliance audit event", "user_id, user_role_snapshot, action, entity, record_id, summary, ts"),
    # 7.0 Registrar Docs, Reports & Audit
    ("F61", "PD", "P7", "Registrar document and report request", "edition_code, sheet_index, doc_type"),
    ("F62", "EXD", "P7", "School compliance and audit report request", "school_id, program_code, ts, action"),
    ("F63", "ADM", "P7", "Central audit verification request", "ts, user_id, school_id, system_type_id, action"),
    ("F64", "P7", "PD", "Registrar sheets and unit load report", "edition_code, sheet_index, doc_html, excel_sheet_json, ched_validation_status"),
    ("F65", "P7", "EXD", "School status and audit report", "school_id, program_code, edition_code, status, ched_validation_status, record_hash, verification_status"),
    ("F66", "P7", "ADM", "Central audit report and chain status", "id, record_hash, prev_record_hash, ts, user_id, system_type_id, action, verification_status"),
    ("F67", "D2", "P7", "School and program directory", "school_id, short_code, program_code, name"),
    ("F68", "D5", "P7", "Edition and course totals", "edition_code, title, status, code, units, lec, lab, year, term"),
    ("F69", "D6", "P7", "Approval status history", "edition_code, curriculum_map_id, status, submitted_at, reviewed_at"),
    ("F70", "D7", "P7", "CMO validation reference", "cmo_reference, program_code, total_min_units, status"),
    ("F71", "P7", "D8", "Generated registrar sheets", "edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status"),
    ("F72", "D8", "P7", "Stored registrar sheets", "edition_code, sheet_index, title, ched_validation_status, is_custom_edited"),
    ("F73", "D9", "P7", "Audit log and field diffs", "id, record_hash, prev_record_hash, ts, user_id, user_role_snapshot, action, field_name, old_value, new_value"),
]

COMBINED_CONTEXT = [
    ("ADM", "Admin login credentials; User, RBAC, school and program updates; Subsystem registration and key request; CMO staging publish or reject decision; Central audit verification request",
            "Admin session token; Organization and RBAC confirmation; Subsystem and API key confirmation; Staged CMO diff summary; Central audit report and chain status"),
    ("EXD", "ExD login credentials; Program director and faculty assignments; Approval decision and lock action; School compliance and audit report request",
            "ExD session token; School directory and faculty roster; Curriculum review package; School status and audit report"),
    ("PD", "PD login credentials; Program subsystem toggle and launch; OBE map, edition, course and delegation data; Edition or map approval submission; CHED compliance check request; Registrar document and report request",
           "PD session token; Signed SSO handoff and launch context; Curriculum matrix and delegation status; Approval outcome notification; CHED compliance report; Registrar sheets and unit load report"),
    ("FAC", "Faculty login credentials; Course SO mastery and delegated edits",
            "Faculty session token; Assigned courses and delegation notice"),
    ("STU", "Student login credentials; Approved curriculum view request",
            "Student session token; Published curriculum flowchart and catalog"),
    ("CHED", "Scraped CMO HTML pages and PDF files", "CMO portal scrape request"),
    ("SUBS", "Scoped API request and subsystem audit", "Curriculum, OBE and handoff payload"),
]


# Concise display labels for Context Diagrams (full lists appear in Word tables)
AMS_CONTEXT_SHORT = [
    ("ADM", "Login credentials\nUser, RBAC & school updates\nSubsystem & key requests\nAudit trail queries",
            "Session token\nOrg & RBAC confirmation\nSubsystem & key confirmation\nCentral audit report"),
    ("EXD", "Login credentials\nSchool & faculty assignments\nSchool audit requests",
            "Session token\nSchool & faculty roster\nSchool audit report"),
    ("PD", "Login credentials\nSubsystem toggle & launch",
           "Session token\nSigned SSO handoff context"),
    ("FAC", "Login credentials", "Session token"),
    ("STU", "Login credentials", "Session token"),
    ("SUBS", "Scoped API requests\nSubsystem audit events", "Verified school, program\n& handoff context"),
]

CMS_CONTEXT_SHORT = [
    ("ADM", "Institutional MVV & GA\nCMO publish/reject decision",
            "OBE version confirmation\nStaged CMO diff summary"),
    ("EXD", "Approval decision & lock", "Curriculum review package"),
    ("PD", "PEO, SO & map data\nEditions, courses & requisites\nAssignments & delegations\nApprovals & CHED/export reqs",
           "OBE hierarchy & map status\nEdition validation & matrix\nApproval outcome\nCHED report & registrar sheets"),
    ("FAC", "Course SO mastery\nDelegated edits",
            "Course SO matrix\nAssigned tasks & delegation"),
    ("STU", "Approved curriculum request", "Published flowchart & catalog"),
    ("CHED", "Scraped CMO HTML\npages & PDFs", "CMO portal\nscrape request"),
    ("AMS", "Verified user & scope context", "CMS audit events"),
]

COMBINED_CONTEXT_SHORT = [
    ("ADM", "Login credentials\nUser, RBAC & org updates\nSubsystem & CMO decisions\nCentral audit queries",
            "Session token\nOrg & subsystem confirmation\nStaged CMO diff summary\nCentral audit report"),
    ("EXD", "Login credentials\nPD & faculty assignments\nApproval decision & lock\nSchool report requests",
            "Session token\nSchool & faculty roster\nCurriculum review package\nSchool status & audit report"),
    ("PD", "Login credentials\nSubsystem toggle & launch\nOBE, editions & delegations\nApprovals, CHED & export reqs",
           "Session token\nSigned SSO handoff context\nCurriculum matrix & status\nCHED & registrar outputs"),
    ("FAC", "Login credentials\nCourse SO & delegated edits",
            "Session token\nAssigned courses & delegation"),
    ("STU", "Login credentials\nCurriculum view request",
            "Session token\nPublished flowchart & catalog"),
    ("CHED", "Scraped CMO HTML\npages & PDFs", "CMO portal\nscrape request"),
    ("SUBS", "Scoped API requests\nSubsystem audit events", "Curriculum, OBE &\nhandoff payload"),
]

# Canonical 1-to-1 Data Store IDs for all 42 SQLite tables (D01..D42)
TABLE_STORE_IDS = {tbl: f"D{i + 1:02d}" for i, tbl in enumerate(ALL_TABLES)}

# Level 0 Grouped Store -> Exact Database Tables traceability
L0_STORE_TABLES = [
    ("AMS / Combined D1", "Users, Roles and Sessions", ["roles", "permissions", "role_permissions", "users", "user_sessions"]),
    ("AMS / Combined D2", "Schools, Programs and Faculty", ["schools", "programs", "faculty_members", "faculty_program_assignments", "app_settings"]),
    ("AMS / Combined D3", "Subsystem Registry and API Keys", ["system_types", "program_system_types", "subsystem_api_keys", "subsystem_migrations"]),
    ("AMS D4 / Combined D9", "Central Audit Log", ["audit_logs", "audit_log_diffs"]),
    ("CMS D1 / Combined D4", "OBE Versions and Curriculum Maps", ["obe_versions", "obe_mvv_statements", "ga_definitions", "obe_graduate_attributes", "peo_definitions", "obe_peos", "so_definitions", "obe_student_outcomes", "curriculum_maps", "peo_ga_mappings", "so_peo_mappings"]),
    ("CMS D2 / Combined D5", "Editions, Courses, Requisites and Cohorts", ["curriculum_categories", "curriculum_editions", "past_editions", "past_edition_years", "cohorts", "courses", "course_requisites", "course_so_mappings"]),
    ("CMS D3 / Combined D6", "Assignments, Delegations and Approvals", ["faculty_course_assignments", "curriculum_delegations", "approval_requests"]),
    ("CMS D4 / Combined D7", "CHED CMO Registry, Staging and Benchmarks", ["ched_cmo_registry", "ched_import_staging", "ched_benchmarks"]),
    ("CMS D5 / Combined D8", "Registrar Documents", ["registrar_documents"]),
]

STORE_TABLE_SUBTITLES = {
    ("AMS", "D1"): "roles, permissions, role_permissions, users, user_sessions",
    ("AMS", "D2"): "schools, programs, faculty_members, faculty_program_assignments, app_settings",
    ("AMS", "D3"): "system_types, program_system_types, subsystem_api_keys, subsystem_migrations",
    ("AMS", "D4"): "audit_logs, audit_log_diffs",
    ("CMS", "D1"): "obe_versions, obe_mvv_statements, ga/peo/so_definitions, obe_graduate_attributes, obe_peos, obe_student_outcomes, curriculum_maps, peo_ga_mappings, so_peo_mappings",
    ("CMS", "D2"): "curriculum_categories, curriculum_editions, past_editions, past_edition_years, cohorts, courses, course_requisites, course_so_mappings, clo_versions, clo_definitions, course_learning_outcomes, clo_so_mappings",
    ("CMS", "D3"): "faculty_course_assignments, curriculum_delegations, approval_requests",
    ("CMS", "D4"): "ched_cmo_registry, ched_import_staging, ched_benchmarks",
    ("CMS", "D5"): "registrar_documents",
    ("COMBINED", "D1"): "roles, permissions, role_permissions, users, user_sessions",
    ("COMBINED", "D2"): "schools, programs, faculty_members, faculty_program_assignments, app_settings",
    ("COMBINED", "D3"): "system_types, program_system_types, subsystem_api_keys, subsystem_migrations",
    ("COMBINED", "D4"): "obe_versions, obe_mvv_statements, ga/peo/so_definitions, obe_graduate_attributes, obe_peos, obe_student_outcomes, curriculum_maps, peo_ga_mappings, so_peo_mappings",
    ("COMBINED", "D5"): "curriculum_categories, curriculum_editions, past_editions, past_edition_years, cohorts, courses, course_requisites, course_so_mappings, clo_versions, clo_definitions, course_learning_outcomes, clo_so_mappings",
    ("COMBINED", "D6"): "faculty_course_assignments, curriculum_delegations, approval_requests",
    ("COMBINED", "D7"): "ched_cmo_registry, ched_import_staging, ched_benchmarks",
    ("COMBINED", "D8"): "registrar_documents",
    ("COMBINED", "D9"): "audit_logs, audit_log_diffs",
}

# ---------------------------------------------------------------------------
# Level 1 DFD Suites (AMS Processes 1.0 - 4.0) - Connected to DB Tables D01..D16
# ---------------------------------------------------------------------------
AMS_L1_SUITES = [
    {
        "fname": "02_dfd_ams_level1_p1_auth_sessions.png",
        "title": "AMS Level 1 DFD - Process 1.0: Authenticate and Manage Sessions",
        "parent_pid": "1.0",
        "nodes": {
            "ADM": "System Administrator",
            "EXD": "Executive Director",
            "PD": "Program Director",
            "FAC": "Faculty Member",
            "STU": "Student Viewer",
            "P1_1": "1.1 Verify User Credentials",
            "P1_2": "1.2 Resolve Cumulative RBAC",
            "P1_3": "1.3 Issue and Revoke Bearer Sessions",
            "D01": "D01 roles",
            "D02": "D02 permissions",
            "D03": "D03 role_permissions",
            "D04": "D04 users",
            "D05": "D05 user_sessions",
            "D14": "D14 audit_logs",
        },
        "flows": [
            ("A1.1", "ADM", "P1_1", "Admin credentials", "email, password"),
            ("A1.2", "EXD", "P1_1", "ExD credentials", "email, password"),
            ("A1.3", "PD", "P1_1", "PD credentials", "email, password"),
            ("A1.4", "FAC", "P1_1", "Faculty credentials", "email, password"),
            ("A1.5", "STU", "P1_1", "Student credentials", "email, password"),
            ("A1.6", "D04", "P1_1", "Account hash record", "id, email, password_hash, is_active"),
            ("A1.7", "P1_1", "P1_2", "Verified user identity", "user_id, role_id, school_id, program_code"),
            ("A1.8", "D01", "P1_2", "Role clearance record", "id, clearance_level, access_scope"),
            ("A1.9", "D03", "P1_2", "Role permission links", "role_id, permission_id"),
            ("A1.10", "D02", "P1_2", "Permission definitions", "id, code, min_clearance_level"),
            ("A1.11", "P1_2", "P1_3", "Authorized role claims", "user_id, role_id, clearance_level, school_id, program_code"),
            ("A1.12", "P1_3", "D05", "Bearer session record", "id, user_id, token_hash, ip_address, user_agent, expires_at, revoked_at"),
            ("A1.13", "P1_3", "ADM", "Admin session token", "session id, token_hash, role_id, clearance_level, expires_at"),
            ("A1.14", "P1_3", "EXD", "ExD session token", "session id, token_hash, role_id, school_id, expires_at"),
            ("A1.15", "P1_3", "PD", "PD session token", "session id, token_hash, role_id, program_code, expires_at"),
            ("A1.16", "P1_3", "FAC", "Faculty session token", "session id, token_hash, role_id, access_scope, expires_at"),
            ("A1.17", "P1_3", "STU", "Student session token", "session id, token_hash, role_id, access_scope, expires_at"),
            ("A1.18", "P1_3", "D14", "Session audit event", "user_id, user_role_snapshot, action, entity, record_id, summary, ts"),
        ],
    },
    {
        "fname": "03_dfd_ams_level1_p2_rbac_schools_programs.png",
        "title": "AMS Level 1 DFD - Process 2.0: Manage RBAC, Schools, Programs and Faculty",
        "parent_pid": "2.0",
        "nodes": {
            "ADM": "System Administrator",
            "EXD": "Executive Director",
            "P2_1": "2.1 Manage Users and Role Permissions",
            "P2_2": "2.2 Manage Schools and Programs",
            "P2_3": "2.3 Manage Faculty Program Assignments",
            "D01": "D01 roles",
            "D03": "D03 role_permissions",
            "D04": "D04 users",
            "D06": "D06 schools",
            "D07": "D07 programs",
            "D08": "D08 faculty_members",
            "D09": "D09 faculty_program_assignments",
            "D14": "D14 audit_logs",
            "D16": "D16 app_settings",
        },
        "flows": [
            ("A2.1", "ADM", "P2_1", "User and RBAC updates", "user_id, email, first_name, last_name, role_id, permission_id, is_active"),
            ("A2.2", "D01", "P2_1", "Role definitions", "id, clearance_level, access_scope"),
            ("A2.3", "P2_1", "D04", "Saved user records", "id, email, role_id, school_id, program_code, is_active"),
            ("A2.4", "P2_1", "D03", "Saved role permissions", "role_id, permission_id"),
            ("A2.5", "P2_1", "D16", "Platform configuration", "setting_key, setting_value, updated_at"),
            ("A2.6", "P2_1", "D14", "User RBAC audit event", "user_id, user_role_snapshot, action, entity, record_id, summary, ts"),
            ("A2.7", "P2_1", "P2_2", "Director eligibility check", "user_id, role_id, school_id, program_code"),
            ("A2.8", "ADM", "P2_2", "School and program definitions", "school_id, short_code, name, executive_director_user_id, program_code, slug, is_archived"),
            ("A2.9", "EXD", "P2_2", "Program director assignment", "program_code, program_director_user_id, school_id"),
            ("A2.10", "D06", "P2_2", "Existing schools", "id, short_code, name, is_archived"),
            ("A2.11", "P2_2", "D06", "Updated school records", "id, short_code, name, executive_director_user_id, sort_order"),
            ("A2.12", "P2_2", "D07", "Updated program records", "code, school_id, slug, name, program_director_user_id"),
            ("A2.13", "P2_2", "ADM", "Organization and RBAC confirmation", "user_id, role_id, school_id, program_code, is_archived"),
            ("A2.14", "P2_2", "D14", "School/program audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, ts"),
            ("A2.15", "P2_2", "P2_3", "Valid program-school pairs", "program_code, school_id"),
            ("A2.16", "EXD", "P2_3", "Faculty roster assignment", "faculty_id, user_id, rank_title, cluster, program_code, school_id, is_primary"),
            ("A2.17", "P2_3", "D08", "Faculty profile records", "id, user_id, rank_title, cluster, status"),
            ("A2.18", "P2_3", "D09", "Faculty program mappings", "faculty_id, program_code, school_id, is_primary, assigned_by_user_id"),
            ("A2.19", "P2_3", "EXD", "School directory and faculty roster", "school_id, program_code, faculty_id, rank_title, cluster, status"),
            ("A2.20", "P2_3", "D14", "Faculty assignment audit event", "user_id, user_role_snapshot, school_id, action, entity, record_id, summary, ts"),
        ],
    },
    {
        "fname": "04_dfd_ams_level1_p3_subsystems_handoff.png",
        "title": "AMS Level 1 DFD - Process 3.0: Coordinate Subsystems and SSO Handoff",
        "parent_pid": "3.0",
        "nodes": {
            "ADM": "System Administrator",
            "PD": "Program Director",
            "SUBS": "External Subsystem Applications",
            "P3_1": "3.1 Register Subsystems and Enablement",
            "P3_2": "3.2 Validate Scoped API Keys",
            "P3_3": "3.3 Issue Signed SSO Handoff and Context",
            "D10": "D10 system_types",
            "D11": "D11 program_system_types",
            "D12": "D12 subsystem_api_keys",
            "D13": "D13 subsystem_migrations",
            "D14": "D14 audit_logs",
        },
        "flows": [
            ("A3.1", "ADM", "P3_1", "Subsystem registration request", "id, code, name, base_url, launch_mode, table_prefix, migration_name"),
            ("A3.2", "PD", "P3_1", "Program subsystem toggle", "program_code, system_type_id, is_enabled, status"),
            ("A3.3", "P3_1", "D10", "Registered subsystem record", "id, code, name, route_view, table_prefix, base_url, launch_mode"),
            ("A3.4", "P3_1", "D11", "Program enablement record", "program_code, system_type_id, is_enabled, status"),
            ("A3.5", "P3_1", "D13", "Applied migration record", "system_type_id, migration_name, checksum, applied_at"),
            ("A3.6", "P3_1", "ADM", "Registered subsystem confirmation", "id, code, launch_mode, table_prefix"),
            ("A3.7", "P3_1", "P3_2", "Active subsystem target", "system_type_id, code, table_prefix"),
            ("A3.8", "ADM", "P3_2", "Scoped API key request", "system_type_id, key_name, scopes, expires_at"),
            ("A3.9", "SUBS", "P3_2", "Scoped API request and audit", "X-API-Key, system_type_id, action, entity, target_type, record_id, summary"),
            ("A3.10", "D12", "P3_2", "Active API key hash and scopes", "key_hash, scopes, is_active, expires_at"),
            ("A3.11", "P3_2", "D12", "New key hash and last_used_at", "id, system_type_id, key_prefix, key_hash, last_used_at"),
            ("A3.12", "P3_2", "ADM", "Issued API key confirmation", "key_prefix, scopes, is_active"),
            ("A3.13", "P3_2", "D14", "Subsystem API audit event", "user_id, system_type_id, action, entity, record_id, summary, ts"),
            ("A3.14", "P3_2", "P3_3", "Verified caller context", "system_type_id, scopes"),
            ("A3.15", "PD", "P3_3", "Subsystem launch request", "user_id, program_code, edition_code, system_type_id"),
            ("A3.16", "D10", "P3_3", "Subsystem launch metadata", "base_url, launch_mode, table_prefix"),
            ("A3.17", "P3_3", "PD", "Signed SSO handoff and launch context", "base_url, launch_mode, handoffToken, schoolId, programCode, role"),
            ("A3.18", "P3_3", "SUBS", "Verified school, program and handoff context", "school_id, program_code, user_id, role_id, clearance_level, handoffToken"),
        ],
    },
    {
        "fname": "05_dfd_ams_level1_p4_central_audit.png",
        "title": "AMS Level 1 DFD - Process 4.0: Record and Verify Central Audit Trail",
        "parent_pid": "4.0",
        "nodes": {
            "ADM": "System Administrator",
            "EXD": "Executive Director",
            "UPSTREAM": "Upstream AMS Processes (1.0 - 3.0)",
            "P4_1": "4.1 Hash-Chain Audit Event",
            "P4_2": "4.2 Record Field-Level Diffs",
            "P4_3": "4.3 Verify Chain and Generate Audit Report",
            "D14": "D14 audit_logs",
            "D15": "D15 audit_log_diffs",
        },
        "flows": [
            ("A4.1", "UPSTREAM", "P4_1", "Incoming AMS and subsystem events", "user_id, user_role_snapshot, school_id, system_type_id, action, entity, record_id, summary, diffs"),
            ("A4.2", "D14", "P4_1", "Latest tip record hash", "prev_record_hash"),
            ("A4.3", "P4_1", "D14", "Hash-chained audit log entry", "record_hash, prev_record_hash, ts, user_id, user_role_snapshot, action, verification_status"),
            ("A4.4", "P4_1", "P4_2", "Audit log ID and field changes", "audit_log_id, field_name, old_value, new_value"),
            ("A4.5", "P4_2", "D15", "Audit field diff rows", "audit_log_id, field_name, old_value, new_value, sort_order"),
            ("A4.6", "P4_2", "P4_3", "Committed audit event notice", "audit_log_id, record_hash"),
            ("A4.7", "ADM", "P4_3", "Central audit trail query", "ts, user_id, school_id, system_type_id, action"),
            ("A4.8", "EXD", "P4_3", "School audit verification request", "school_id, ts, action"),
            ("A4.9", "D14", "P4_3", "Audit hash chain records", "id, record_hash, prev_record_hash, ts, user_id, action, verification_status"),
            ("A4.10", "D15", "P4_3", "Audit field diff records", "audit_log_id, field_name, old_value, new_value"),
            ("A4.11", "P4_3", "ADM", "Central audit report and chain status", "id, record_hash, ts, user_id, user_role_snapshot, action, entity, verification_status"),
            ("A4.12", "P4_3", "EXD", "School audit report and chain status", "id, record_hash, ts, user_id, school_id, action, summary, verification_status"),
        ],
    },
]

# ---------------------------------------------------------------------------
# Level 1 DFD Suites (CMS Processes 1.0 - 5.0) - Connected to DB Tables D17..D42
# ---------------------------------------------------------------------------
CMS_L1_SUITES = [
    {
        "fname": "02_dfd_cms_level1_p1_obe_maps.png",
        "title": "CMS Level 1 DFD - Process 1.0: Manage OBE Hierarchy and Curriculum Maps",
        "parent_pid": "1.0",
        "nodes": {
            "AMS": "AMS Coordinator Platform",
            "ADM": "System Administrator",
            "PD": "Program Director",
            "P1_1": "1.1 Manage Institutional MVV and GA",
            "P1_2": "1.2 Manage Program PEO and SO Versions",
            "P1_3": "1.3 Bind Curriculum Map and Alignment",
            "D17": "D17 obe_versions",
            "D18": "D18 obe_mvv_statements",
            "D19": "D19 ga_definitions",
            "D20": "D20 obe_graduate_attributes",
            "D21": "D21 peo_definitions",
            "D22": "D22 obe_peos",
            "D23": "D23 so_definitions",
            "D24": "D24 obe_student_outcomes",
            "D25": "D25 curriculum_maps",
            "D26": "D26 peo_ga_mappings",
            "D27": "D27 so_peo_mappings",
        },
        "flows": [
            ("C1.1", "AMS", "P1_1", "Verified admin identity", "user_id, role_id, clearance_level"),
            ("C1.2", "ADM", "P1_1", "Institutional MVV and GA versions", "obe_versions.id, domain, version_year, statement_text, ga_definition_id, title"),
            ("C1.3", "P1_1", "D17", "OBE version records", "id, domain, version_year, name, status, is_locked"),
            ("C1.4", "P1_1", "D18", "MVV statement records", "id, version_id, statement_type, title, statement_text"),
            ("C1.5", "P1_1", "D19", "GA canonical definitions", "id, letter_code, code, governing_level"),
            ("C1.6", "P1_1", "D20", "Versioned GA items", "id, ga_definition_id, version_id, code, title, description"),
            ("C1.7", "P1_1", "ADM", "Institutional OBE version confirmation", "obe_versions.id, domain, version_year, status, is_locked"),
            ("C1.8", "P1_1", "P1_2", "Published institutional GA version", "ga_version_id, mvv_version_id"),
            ("C1.9", "PD", "P1_2", "Program PEO and SO statements", "program_code, peo_definition_id, so_definition_id, code, title, description"),
            ("C1.10", "P1_2", "D21", "PEO canonical definitions", "id, program_code, letter_code, code"),
            ("C1.11", "P1_2", "D22", "Versioned PEO items", "id, peo_definition_id, version_id, code, title, description"),
            ("C1.12", "P1_2", "D23", "SO canonical definitions", "id, program_code, letter_code, code"),
            ("C1.13", "P1_2", "D24", "Versioned SO items", "id, so_definition_id, version_id, code, title, description"),
            ("C1.14", "P1_2", "P1_3", "Active program outcome versions", "peo_version_id, so_version_id"),
            ("C1.15", "D17", "P1_3", "Active MVV, GA, PEO and SO versions", "id, domain, version_year, is_locked"),
            ("C1.16", "PD", "P1_3", "Curriculum map and alignment links", "program_code, map_year, peo_id, ga_id, so_id, alignment_notes"),
            ("C1.17", "P1_3", "D25", "Curriculum map record", "id, program_code, map_year, mvv_version_id, ga_version_id, peo_version_id, so_version_id"),
            ("C1.18", "P1_3", "D26", "PEO-to-GA alignment rows", "curriculum_map_id, peo_id, ga_id, alignment_notes"),
            ("C1.19", "P1_3", "D27", "SO-to-PEO alignment rows", "curriculum_map_id, so_id, peo_id, alignment_notes"),
            ("C1.20", "P1_3", "PD", "OBE alignment hierarchy and map status", "curriculum_map_id, peo_id, ga_id, so_id, status, is_locked"),
        ],
    },
    {
        "fname": "03_dfd_cms_level1_p2_editions_courses.png",
        "title": "CMS Level 1 DFD - Process 2.0: Author Editions, Courses, Requisites and Cohorts",
        "parent_pid": "2.0",
        "nodes": {
            "PD": "Program Director",
            "FAC": "Faculty Member",
            "STU": "Student Viewer",
            "P2_1": "2.1 Create or Clone Editions and Cohorts",
            "P2_2": "2.2 Author Courses and Prerequisites",
            "P2_3": "2.3 Map Course-to-SO Mastery and CLOs",
            "D24": "D24 obe_student_outcomes",
            "D25": "D25 curriculum_maps",
            "D28": "D28 curriculum_categories",
            "D29": "D29 curriculum_editions",
            "D30": "D30 past_editions",
            "D31": "D31 past_edition_years",
            "D32": "D32 cohorts",
            "D33": "D33 courses",
            "D34": "D34 course_requisites",
            "D35": "D35 course_so_mappings",
            "D43": "D43 clo_versions",
            "D44": "D44 clo_definitions",
            "D45": "D45 course_learning_outcomes",
            "D46": "D46 clo_so_mappings",
        },
        "flows": [
            ("C2.1", "PD", "P2_1", "Edition and cohort parameters", "edition_code, program_code, curriculum_map_id, cloned_from_code, title, academic_years, cohort_num"),
            ("C2.2", "D25", "P2_1", "Governing curriculum map", "id, so_version_id, status"),
            ("C2.3", "P2_1", "D29", "Saved curriculum edition", "code, program_code, curriculum_map_id, title, academic_years, status, is_locked"),
            ("C2.4", "P2_1", "D30", "Legacy edition metadata", "edition_code, generation, badge"),
            ("C2.5", "P2_1", "D31", "Legacy year labels", "edition_code, year_num, ay, title"),
            ("C2.6", "P2_1", "D32", "Student intake cohort record", "id, program_code, cohort_num, edition_code, base_ay"),
            ("C2.7", "P2_1", "P2_2", "Unlocked edition scope", "edition_code, is_locked, program_code"),
            ("C2.8", "PD", "P2_2", "Course and requisite definitions", "course_id, code, title, category_id, year, term, units, lec, lab, target_course_id, kind"),
            ("C2.9", "STU", "P2_2", "Approved curriculum view request", "program_code, edition_code, cohort_num"),
            ("C2.10", "D28", "P2_2", "Subject category definitions", "id, name, short_label"),
            ("C2.11", "D33", "P2_2", "Existing courses", "id, edition_code, code, title, units, lec, lab"),
            ("C2.12", "P2_2", "D33", "Updated course records", "id, edition_code, category_id, code, title, units, requirement_source"),
            ("C2.13", "P2_2", "D34", "Updated prerequisite links", "course_id, target_course_id, kind, sort_order"),
            ("C2.14", "P2_2", "PD", "Edition validation and curriculum matrix", "edition_code, status, is_locked, total_units"),
            ("C2.15", "P2_2", "STU", "Published curriculum flowchart and catalog", "edition_code, title, academic_years, code, title, units, year, term, target_course_id"),
            ("C2.16", "P2_2", "P2_3", "Edition course IDs for SO mapping", "edition_code, course_id, code"),
            ("C2.17", "FAC", "P2_3", "Course SO mastery and CLO edits", "course_id, so_id, level, clo_id, statement_text"),
            ("C2.18", "PD", "P2_3", "PD SO mastery and CLO updates", "course_id, so_id, level, clo_id, version_id"),
            ("C2.19", "D24", "P2_3", "Target student outcomes", "id, code, title"),
            ("C2.20", "P2_3", "D35", "Course-to-SO mastery mappings", "course_id, so_id, level"),
            ("C2.21", "P2_3", "FAC", "Course matrix, CLO and SO mapping view", "edition_code, course_id, code, so_id, level, clo_id"),
            ("C2.22", "P2_3", "D43", "CLO version records", "id, program_code, version_year, status, is_locked"),
            ("C2.23", "P2_3", "D44", "Canonical CLO definitions", "id, course_code, code, program_code"),
            ("C2.24", "P2_3", "D45", "Course learning outcome statements", "id, clo_definition_id, version_id, course_id, statement_text"),
            ("C2.25", "P2_3", "D46", "CLO-to-SO alignment rows", "clo_id, so_id, edition_code, alignment_notes"),
        ],
    },
    {
        "fname": "04_dfd_cms_level1_p3_delegations.png",
        "title": "CMS Level 1 DFD - Process 3.0: Manage Course Assignments and Delegations",
        "parent_pid": "3.0",
        "nodes": {
            "PD": "Program Director",
            "FAC": "Faculty Member",
            "P3_1": "3.1 Assign Faculty Course Scopes",
            "P3_2": "3.2 Grant Time-Bounded Delegation",
            "P3_3": "3.3 Enforce and Expire Delegation Window",
            "D29": "D29 curriculum_editions",
            "D33": "D33 courses",
            "D36": "D36 faculty_course_assignments",
            "D37": "D37 curriculum_delegations",
        },
        "flows": [
            ("C3.1", "PD", "P3_1", "Course assignment scope", "faculty_id, course_id, access_scope, delegation_status"),
            ("C3.2", "D33", "P3_1", "Target edition course", "id, edition_code, code, title"),
            ("C3.3", "P3_1", "D36", "Faculty course assignment record", "id, faculty_id, course_id, access_scope, delegation_status"),
            ("C3.4", "P3_1", "P3_2", "Assigned faculty list", "faculty_id, course_id, access_scope"),
            ("C3.5", "PD", "P3_2", "Delegation window grant", "edition_code, program_code, faculty_id, starts_at, ends_at, can_submit_approval"),
            ("C3.6", "D29", "P3_2", "Target edition lock check", "code, program_code, is_locked"),
            ("C3.7", "D37", "P3_2", "Existing active delegations", "faculty_id, edition_code, starts_at, ends_at, status"),
            ("C3.8", "P3_2", "D37", "Validated delegation window", "id, edition_code, program_code, faculty_id, starts_at, ends_at, status"),
            ("C3.9", "P3_2", "P3_3", "Active delegation window metadata", "id, faculty_id, edition_code, ends_at"),
            ("C3.10", "D37", "P3_3", "Scheduled delegation records", "id, starts_at, ends_at, status"),
            ("C3.11", "P3_3", "D37", "Expired or revoked status update", "id, status, updated_at"),
            ("C3.12", "P3_3", "FAC", "Assigned courses and delegation notice", "course_id, edition_code, access_scope, starts_at, ends_at, status"),
        ],
    },
    {
        "fname": "05_dfd_cms_level1_p4_approvals_locking.png",
        "title": "CMS Level 1 DFD - Process 4.0: Review, Approve and Lock Curriculum",
        "parent_pid": "4.0",
        "nodes": {
            "PD": "Program Director",
            "EXD": "Executive Director",
            "P4_1": "4.1 Submit Edition or Map",
            "P4_2": "4.2 Review and Record ExD Decision",
            "P4_3": "4.3 Apply Immutability Lock",
            "D25": "D25 curriculum_maps",
            "D29": "D29 curriculum_editions",
            "D38": "D38 approval_requests",
        },
        "flows": [
            ("C4.1", "PD", "P4_1", "Edition or map submission", "target_type, edition_code, curriculum_map_id, submission_notes"),
            ("C4.2", "D29", "P4_1", "Edition readiness summary", "code, status, is_locked"),
            ("C4.3", "P4_1", "D38", "New pending approval request", "id, target_type, edition_code, curriculum_map_id, submitted_by_user_id, status"),
            ("C4.4", "P4_1", "P4_2", "Submitted review package", "request_id, target_type, edition_code, curriculum_map_id, school_id, submission_notes"),
            ("C4.5", "D38", "P4_2", "Pending approval queue", "id, target_type, edition_code, curriculum_map_id, status"),
            ("C4.6", "P4_2", "EXD", "Curriculum review package", "request_id, target_type, edition_code, curriculum_map_id, school_id, submission_notes"),
            ("C4.7", "EXD", "P4_2", "Approval decision and remarks", "request_id, status, review_remarks, reviewed_by_user_id"),
            ("C4.8", "P4_2", "D38", "Recorded ExD decision", "id, status, reviewed_by_user_id, reviewed_at, review_remarks"),
            ("C4.9", "P4_2", "P4_3", "Approved lock trigger", "target_type, edition_code, curriculum_map_id, reviewed_by_user_id"),
            ("C4.10", "P4_3", "D29", "Edition status and immutability lock", "code, status, is_locked, locked_at"),
            ("C4.11", "P4_3", "D25", "Curriculum map immutability lock", "id, status, is_locked, locked_at, approved_by_user_id"),
            ("C4.12", "P4_3", "PD", "Approval outcome notification", "request_id, target_type, status, review_remarks, is_locked"),
        ],
    },
    {
        "fname": "06_dfd_cms_level1_p5_ched_registrar.png",
        "title": "CMS Level 1 DFD - Process 5.0: Scrape, Parse CHED CMOs and Generate Outputs",
        "parent_pid": "5.0",
        "nodes": {
            "CHED": "CHED (CMO Portal)",
            "ADM": "System Administrator",
            "PD": "Program Director",
            "AMS": "AMS Coordinator Platform",
            "P5_1": "5.1 Scrape CHED Portal and Parse CMO PDF/OCR",
            "P5_2": "5.2 Publish Benchmarks and Compute Variance",
            "P5_3": "5.3 Generate and Store Registrar Sheets",
            "D33": "D33 courses",
            "D39": "D39 ched_cmo_registry",
            "D40": "D40 ched_import_staging",
            "D41": "D41 ched_benchmarks",
            "D42": "D42 registrar_documents",
        },
        "flows": [
            ("C5.1", "P5_1", "CHED", "CMO portal scrape request", "program_code, source_url, auto_sync_enabled"),
            ("C5.1b", "CHED", "P5_1", "Scraped CMO HTML pages and PDF files", "cmo_reference, program_code, title, effective_year, source_url, raw_payload_json"),
            ("C5.2", "P5_1", "D40", "Staged CMO diff record", "id, program_code, cmo_reference, parsed_benchmarks_json, diff_summary_json, parse_status"),
            ("C5.3", "P5_1", "ADM", "Staged CMO diff summary", "staging_id, cmo_reference, diff_summary_json, parse_status"),
            ("C5.4", "P5_1", "P5_2", "Validated staging payload", "staging_id, program_code, cmo_reference"),
            ("C5.5", "ADM", "P5_2", "Publish or reject decision", "staging_id, parse_status, target_cmo_id, supersedes_cmo_id"),
            ("C5.6", "P5_2", "D39", "Published CMO registry record", "id, cmo_reference, program_code, status, supersedes_cmo_id, total_min_units"),
            ("C5.7", "D41", "P5_2", "Active CMO benchmarks", "cmo_reference, section_group, course_classification, min_lec_hours, min_lab_hours, min_credit_units"),
            ("C5.8", "P5_2", "D41", "Published benchmark rows", "id, cmo_registry_id, program_code, category_id, min_credit_units"),
            ("C5.9", "PD", "P5_2", "Compliance check request", "edition_code, program_code"),
            ("C5.10", "D33", "P5_2", "Edition courses for CHED check", "id, edition_code, category_id, ched_benchmark_id, units, lec, lab, requirement_source"),
            ("C5.11", "P5_2", "P5_3", "Validated CHED status and variance", "edition_code, cmo_reference, unit_variance, ched_validation_status"),
            ("C5.12", "PD", "P5_3", "Registrar export request", "edition_code, sheet_index, doc_type"),
            ("C5.13", "P5_3", "D42", "Generated registrar sheets", "edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status"),
            ("C5.14", "D42", "P5_3", "Stored registrar sheets", "edition_code, sheet_index, title, ched_validation_status, is_custom_edited"),
            ("C5.15", "P5_3", "PD", "CHED compliance report and registrar sheets", "cmo_reference, unit_variance, ched_validation_status, sheet_index, doc_html, excel_sheet_json"),
            ("C5.16", "P5_3", "AMS", "CMS audit events", "user_id, user_role_snapshot, school_id, action, entity, target_type, record_id, summary"),
        ],
    },
]


def load_all_fks():
    conn = sqlite3.connect(DB_PATH)
    fks = []
    for tbl in ALL_TABLES:
        for row in conn.execute(f"PRAGMA foreign_key_list({tbl})").fetchall():
            fks.append((tbl, row[3], row[2], row[4]))
    conn.close()
    return fks


def _build_combined_master_sections():
    ams_titles = {
        "1.0": "1.0 Authenticate and Manage Sessions",
        "2.0": "2.0 Administer Schools, Programs and Faculty",
        "3.0": "3.0 Coordinate External Subsystems and SSO",
        "4.0": "4.0 Record and Verify Central Audit Trail",
    }
    cms_map = {
        "1.0": ("5.0", "5.0 Manage OBE Hierarchy and Curriculum Maps"),
        "2.0": ("6.0", "6.0 Author Editions, Courses, Requisites and Cohorts"),
        "3.0": ("7.0", "7.0 Manage Course Assignments and Delegations"),
        "4.0": ("8.0", "8.0 Review, Approve and Lock Curriculum"),
        "5.0": ("9.0", "9.0 Scrape, Parse CHED CMOs and Generate Outputs"),
    }
    sections = []
    for s in AMS_L1_SUITES:
        pid = s["parent_pid"]
        sections.append({
            "parent_pid": pid,
            "parent_title": ams_titles[pid],
            "nodes": dict(s["nodes"]),
            "flows": list(s["flows"]),
        })
    for s in CMS_L1_SUITES:
        old_pid = s["parent_pid"]
        new_pid, new_title = cms_map[old_pid]
        old_prefix = old_pid.split(".")[0]
        new_prefix = new_pid.split(".")[0]
        nodes = {}
        key_remap = {}
        for k, v in s["nodes"].items():
            if k in ("SUBS", "AMS"):
                continue
            if k.startswith("P") and "_" in k:
                nk = f"P{new_prefix}_{k.split('_', 1)[1]}"
                nv = f"{new_prefix}.{k.split('_', 1)[1]} {v.split(' ', 1)[1]}"
                nodes[nk] = nv
                key_remap[k] = nk
            else:
                nodes[k] = v
                key_remap[k] = k
        flows = []
        for fid, src, dst, lbl, elems in s["flows"]:
            if src in ("SUBS", "AMS") or dst in ("SUBS", "AMS"):
                continue
            flows.append((fid, key_remap[src], key_remap[dst], lbl, elems))
        sections.append({
            "parent_pid": new_pid,
            "parent_title": new_title,
            "nodes": nodes,
            "flows": flows,
        })
    return sections


COMBINED_MASTER_SECTIONS = _build_combined_master_sections()


def build_master_dfd_graph(scope: str):
    """
    Build a single unified, 100%-connected DFD graph for:
      - 'AMS'      (4 parent processes, 12 subprocesses, 6 entities, D01..D16)
      - 'CMS'      (5 parent processes, 15 subprocesses, 7 entities, D17..D46)
      - 'COMBINED' (9 parent processes, 27 subprocesses, 7 entities, D01..D46)
    Every entity, subprocess, and physical DB table appears ONCE with real inter-process connections.
    """
    ams_titles = {
        "1.0": "1.0 Authenticate and Manage Sessions",
        "2.0": "2.0 Administer Schools, Programs and Faculty",
        "3.0": "3.0 Coordinate External Subsystems and SSO",
        "4.0": "4.0 Record and Verify Central Audit Trail",
    }
    cms_titles = {
        "1.0": "1.0 Manage OBE Hierarchy and Curriculum Maps",
        "2.0": "2.0 Author Editions, Courses, Requisites, CLOs and Cohorts",
        "3.0": "3.0 Manage Course Assignments and Delegations",
        "4.0": "4.0 Review, Approve and Lock Curriculum",
        "5.0": "5.0 Scrape, Parse CHED CMOs and Generate Outputs",
    }
    comb_cms_map = {
        "1.0": ("5.0", "5.0 Manage OBE Hierarchy and Curriculum Maps"),
        "2.0": ("6.0", "6.0 Author Editions, Courses, Requisites, CLOs and Cohorts"),
        "3.0": ("7.0", "7.0 Manage Course Assignments and Delegations"),
        "4.0": ("8.0", "8.0 Review, Approve and Lock Curriculum"),
        "5.0": ("9.0", "9.0 Scrape, Parse CHED CMOs and Generate Outputs"),
    }

    nodes = {}
    flows = []
    parent_groups = []

    if scope == "AMS":
        entities = ["ADM", "EXD", "PD", "FAC", "STU", "SUBS"]
        audit_redirect = {"A1.18", "A2.6", "A2.14", "A2.20", "A3.13"}
        for s in AMS_L1_SUITES:
            pid = s["parent_pid"]
            procs = sorted([k for k in s["nodes"] if k.startswith("P") and "_" in k], key=lambda k: int(k.split("_")[1]))
            parent_groups.append((pid, ams_titles[pid], procs))
            for k, v in s["nodes"].items():
                if k not in ("UP", "UPSTREAM"):
                    nodes[k] = v
            for fid, src, dst, lbl, elems in s["flows"]:
                if fid == "A4.1" or src in ("UP", "UPSTREAM") or dst in ("UP", "UPSTREAM"):
                    continue
                if fid in audit_redirect and dst == "D14":
                    dst = "P4_1"
                flows.append((fid, src, dst, lbl, elems))
        flows.extend([
            ("A1.19", "P1_3", "P2_1", "Authenticated admin/ExD session", "user_id, role_id, school_id, clearance_level"),
            ("A1.20", "P1_3", "P3_1", "Authenticated PD/admin session", "user_id, role_id, program_code, clearance_level"),
        ])
    elif scope == "CMS":
        entities = ["AMS", "ADM", "EXD", "PD", "FAC", "STU", "CHED"]
        for s in CMS_L1_SUITES:
            pid = s["parent_pid"]
            procs = sorted([k for k in s["nodes"] if k.startswith("P") and "_" in k], key=lambda k: int(k.split("_")[1]))
            parent_groups.append((pid, cms_titles[pid], procs))
            for k, v in s["nodes"].items():
                nodes[k] = v
            for fid, src, dst, lbl, elems in s["flows"]:
                flows.append((fid, src, dst, lbl, elems))
        flows.extend([
            ("C1.21", "P1_3", "P2_1", "Active curriculum map binding", "curriculum_map_id, program_code, so_version_id"),
            ("C2.26", "P2_2", "P3_1", "Edition courses for assignment", "edition_code, course_id, code, title"),
            ("C2.27", "P2_1", "P4_1", "Edition readiness for approval", "edition_code, program_code, status, is_locked"),
            ("C2.28", "P2_2", "P5_2", "Edition courses for CHED check", "edition_code, course_id, units, lec, lab, category_id"),
            ("C4.13", "P4_3", "P5_3", "Locked edition for registrar export", "edition_code, status, is_locked, locked_at"),
        ])
    elif scope == "COMBINED":
        entities = ["ADM", "EXD", "PD", "FAC", "STU", "CHED", "SUBS"]
        audit_redirect = {"A1.18", "A2.6", "A2.14", "A2.20", "A3.13"}
        for s in AMS_L1_SUITES:
            pid = s["parent_pid"]
            procs = sorted([k for k in s["nodes"] if k.startswith("P") and "_" in k], key=lambda k: int(k.split("_")[1]))
            parent_groups.append((pid, ams_titles[pid], procs))
            for k, v in s["nodes"].items():
                if k not in ("UP", "UPSTREAM"):
                    nodes[k] = v
            for fid, src, dst, lbl, elems in s["flows"]:
                if fid == "A4.1" or src in ("UP", "UPSTREAM") or dst in ("UP", "UPSTREAM"):
                    continue
                if fid in audit_redirect and dst == "D14":
                    dst = "P4_1"
                flows.append((fid, src, dst, lbl, elems))
        for s in CMS_L1_SUITES:
            old_pid = s["parent_pid"]
            new_pid, new_title = comb_cms_map[old_pid]
            new_prefix = new_pid.split(".")[0]
            key_remap = {}
            procs = []
            for k, v in s["nodes"].items():
                if k in ("SUBS", "AMS"):
                    continue
                if k.startswith("P") and "_" in k:
                    sub = k.split("_", 1)[1]
                    nk = f"P{new_prefix}_{sub}"
                    nv = f"{new_prefix}.{sub} {v.split(' ', 1)[1]}"
                    nodes[nk] = nv
                    key_remap[k] = nk
                    procs.append(nk)
                else:
                    nodes[k] = v
                    key_remap[k] = k
            procs.sort(key=lambda k: int(k.split("_")[1]))
            parent_groups.append((new_pid, new_title, procs))
            for fid, src, dst, lbl, elems in s["flows"]:
                if src in ("SUBS", "AMS") or dst in ("SUBS", "AMS"):
                    continue
                flows.append((fid, key_remap[src], key_remap[dst], lbl, elems))
        flows.extend([
            ("A1.19", "P1_3", "P2_1", "Authenticated admin/ExD session", "user_id, role_id, school_id, clearance_level"),
            ("A1.20", "P1_3", "P3_1", "Authenticated PD/admin session", "user_id, role_id, program_code, clearance_level"),
            ("C1.21", "P5_3", "P6_1", "Active curriculum map binding", "curriculum_map_id, program_code, so_version_id"),
            ("C2.26", "P6_2", "P7_1", "Edition courses for assignment", "edition_code, course_id, code, title"),
            ("C2.27", "P6_1", "P8_1", "Edition readiness for approval", "edition_code, program_code, status, is_locked"),
            ("C2.28", "P6_2", "P9_2", "Edition courses for CHED check", "edition_code, course_id, units, lec, lab, category_id"),
            ("C4.13", "P8_3", "P9_3", "Locked edition for registrar export", "edition_code, status, is_locked, locked_at"),
            ("M01", "P1_3", "P5_1", "Verified admin/PD OBE session", "user_id, role_id, clearance_level, program_code"),
            ("M02", "P2_2", "P6_1", "Verified school & program scope", "school_id, program_code, name"),
            ("M03", "P2_3", "P7_1", "Verified faculty program roster", "faculty_id, program_code, school_id"),
            ("M04", "P5_3", "P4_1", "OBE map governance audit event", "user_id, action, entity, record_id, summary"),
            ("M05", "P6_2", "P4_1", "Curriculum edition & course audit", "user_id, action, entity, record_id, summary"),
            ("M06", "P7_2", "P4_1", "Delegation grant audit event", "user_id, action, entity, record_id, summary"),
            ("M07", "P8_3", "P4_1", "Approval & lock audit event", "user_id, action, entity, record_id, summary"),
            ("M08", "P9_3", "P4_1", "CHED & registrar audit event", "user_id, action, entity, record_id, summary"),
        ])
    else:
        raise ValueError(f"Unknown Master DFD scope: {scope}")

    stores = sorted([k for k in nodes if k.startswith("D") and len(k) == 3 and k[1:].isdigit()], key=lambda k: int(k[1:]))
    return {
        "scope": scope,
        "parent_groups": parent_groups,
        "entities": entities,
        "stores": stores,
        "nodes": nodes,
        "flows": flows,
    }


AMS_MASTER_DFD = build_master_dfd_graph("AMS")
CMS_MASTER_DFD = build_master_dfd_graph("CMS")
COMBINED_MASTER_DFD = build_master_dfd_graph("COMBINED")


def verify_all():
    assert len(AMS_TABLES) == 16, f"Expected 16 AMS tables, got {len(AMS_TABLES)}"
    assert len(CMS_TABLES) == 30, f"Expected 30 CMS tables, got {len(CMS_TABLES)}"
    assert len(DD) == 46, f"Expected 46 DD tables, got {len(DD)}"

    all_fks = load_all_fks()
    assert len(all_fks) == 94, f"Expected 94 FKs, got {len(all_fks)}"

    conn = sqlite3.connect(DB_PATH)
    for tbl in ALL_TABLES:
        db_cols = [r[1] for r in conn.execute(f"PRAGMA table_info({tbl})").fetchall()]
        dd_cols = [r[0] for r in DD[tbl][1]]
        assert db_cols == dd_cols, f"Column mismatch in {tbl}: {db_cols} != {dd_cols}"
    conn.close()

    for suite_name, nodes, flows, ctx in [
        ("AMS", AMS_NODES, AMS_FLOWS, AMS_CONTEXT),
        ("CMS", CMS_NODES, CMS_FLOWS, CMS_CONTEXT),
        ("COMBINED", COMBINED_NODES, COMBINED_FLOWS, COMBINED_CONTEXT),
    ]:
        ctx_ents = {e for e, _, _ in ctx}
        flow_ents = {
            x for _, s, t, _, _ in flows for x in (s, t)
            if not (len(x) >= 2 and x[0] in ("P", "D") and x[1:].isdigit())
        }
        assert ctx_ents == flow_ents, f"{suite_name} entity mismatch: ctx={ctx_ents} vs dfd={flow_ents}"
        for fid, s, t, lbl, elems in flows:
            assert s in nodes and t in nodes, f"{suite_name} {fid} bad endpoint {s}->{t}"
            assert elems.strip(), f"{suite_name} {fid} empty elements"

    covered_table_stores = set()
    for suite in AMS_L1_SUITES + CMS_L1_SUITES:
        nodes, flows = suite["nodes"], suite["flows"]
        for k, v in nodes.items():
            if k.startswith("D") and len(k) == 3 and k[1:].isdigit():
                covered_table_stores.add(k)
        for fid, s, t, lbl, elems in flows:
            assert s in nodes and t in nodes, f"{suite['fname']} {fid} bad endpoint {s}->{t}"
            assert elems.strip(), f"{suite['fname']} {fid} empty elements"

    expected_stores = {f"D{i:02d}" for i in range(1, 47)}
    assert covered_table_stores == expected_stores, f"Missing DB tables in L1 DFDs: {sorted(expected_stores - covered_table_stores)}"

    master_stores = {k for sec in COMBINED_MASTER_SECTIONS for k in sec["nodes"] if k.startswith("D") and len(k) == 3 and k[1:].isdigit()}
    assert master_stores == expected_stores, f"Missing DB tables in COMBINED_MASTER_SECTIONS: {sorted(expected_stores - master_stores)}"

    for g, exp_stores in [
        (AMS_MASTER_DFD, {f"D{i:02d}" for i in range(1, 17)}),
        (CMS_MASTER_DFD, {f"D{i:02d}" for i in range(17, 47)}),
        (COMBINED_MASTER_DFD, expected_stores),
    ]:
        gnodes, gflows = g["nodes"], g["flows"]
        adj = {k: set() for k in gnodes}
        for fid, s, t, lbl, elems in gflows:
            assert s in gnodes and t in gnodes, f"{g['scope']} Master DFD {fid} bad endpoint {s}->{t}"
            assert elems.strip(), f"{g['scope']} Master DFD {fid} empty elements"
            adj[s].add(t)
            adj[t].add(s)
        assert set(g["stores"]) == exp_stores, f"{g['scope']} Master DFD missing stores"
        for ds in exp_stores:
            assert len(adj[ds]) >= 1, f"{g['scope']} Master DFD store {ds} has 0 flows"
        # BFS connectivity check: must be 1 single connected component
        start = next(iter(gnodes))
        seen = {start}
        q = [start]
        while q:
            cur = q.pop()
            for nxt in adj[cur]:
                if nxt not in seen:
                    seen.add(nxt)
                    q.append(nxt)
        assert seen == set(gnodes), f"{g['scope']} Master DFD disconnected nodes: {sorted(set(gnodes) - seen)}"

    print(
        f"Verified 46 tables (16 AMS + 30 CMS), {len(all_fks)} FKs, 100% L1 DB table coverage ({len(covered_table_stores)}/46), "
        f"1-component Master DFDs (AMS={len(AMS_MASTER_DFD['flows'])}, CMS={len(CMS_MASTER_DFD['flows'])}, Combined={len(COMBINED_MASTER_DFD['flows'])} flows)."
    )


if __name__ == "__main__":
    verify_all()
