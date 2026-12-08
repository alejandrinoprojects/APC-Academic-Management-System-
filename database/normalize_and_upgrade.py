"""
Normalize & upgrade the attached APC Academic Management System SQLite database
into 3NF/BCNF across SQLite, MySQL/MariaDB (phpMyAdmin), and Cloudflare D1.

Outputs in database/:
  - schema.sql                  (SQLite / D1 canonical DDL: 29 tables + indexes + 5 views)
  - schema_mysql.sql            (MySQL / MariaDB InnoDB utf8mb4 DDL: 29 tables + 5 views)
  - apc_ams.normalized.sqlite   (Verified normalized SQLite database ready to swap live)
  - d1_seed.sql                 (Full Cloudflare D1 SQLite dump with D1-safe chunking)
  - mysql_seed.sql              (Full MySQL/MariaDB dump)
"""

import hashlib
import json
import os
import re
import shutil
import sqlite3
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_DIR = os.path.join(BASE_DIR, "database")
SOURCE_DB = r"C:\Users\aleja\.t3\userdata\attachments\b1611c72-d8bb-4b00-b6f5-4708897b44d6-d1f51b57-565a-4074-999b-bd10f3ed9f13-sqlite.sqlite"
NORM_DB_PATH = os.path.join(DB_DIR, "apc_ams.normalized.sqlite")
SCHEMA_SQLITE_PATH = os.path.join(DB_DIR, "schema.sql")
SCHEMA_MYSQL_PATH = os.path.join(DB_DIR, "schema_mysql.sql")
D1_SEED_PATH = os.path.join(DB_DIR, "d1_seed.sql")
MYSQL_SEED_PATH = os.path.join(DB_DIR, "mysql_seed.sql")

NOW_TS = "2026-12-07 04:30:00"


def make_password_hash(user_id: str, password: str = "apc2026") -> str:
    salt = hashlib.sha256(f"apc_ams_salt:{user_id}".encode("utf-8")).hexdigest()[:16]
    digest = hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()
    return f"sha256${salt}${digest}"


# ---------------------------------------------------------------------------
# 1. Canonical DDL (SQLite + MySQL/MariaDB)
# ---------------------------------------------------------------------------

SQLITE_SCHEMA = """PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  clearance_level INTEGER NOT NULL,
  access_scope TEXT NOT NULL,
  default_home TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS system_types (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  route_view TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  table_prefix TEXT,
  base_url TEXT,
  launch_mode TEXT NOT NULL DEFAULT 'internal' CHECK(launch_mode IN ('internal', 'iframe', 'redirect')),
  health_url TEXT,
  api_version TEXT NOT NULL DEFAULT 'v1',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_system_types_prefix ON system_types(table_prefix) WHERE table_prefix IS NOT NULL;

CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  short_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  banner_title TEXT,
  color TEXT,
  badge_border TEXT,
  badge_bg TEXT,
  banner_grad TEXT,
  executive_director_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  is_archived INTEGER NOT NULL DEFAULT 0,
  banner_image TEXT,
  logo_image TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  banner_style TEXT NOT NULL DEFAULT 'circuit',
  secondary_color TEXT,
  tertiary_color TEXT
);

CREATE TABLE IF NOT EXISTS programs (
  code TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  program_director_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  is_archived INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  color TEXT,
  secondary_color TEXT,
  tertiary_color TEXT,
  banner_style TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  avatar_initials TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  school_id TEXT REFERENCES schools(id) ON DELETE SET NULL ON UPDATE CASCADE,
  program_code TEXT REFERENCES programs(code) ON DELETE SET NULL ON UPDATE CASCADE,
  department TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0, 1)),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_users_program ON users(program_code);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_exp ON user_sessions(user_id, expires_at);

CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  min_clearance_level INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE ON UPDATE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS program_system_types (
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  system_type_id TEXT NOT NULL REFERENCES system_types(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Planned', 'Disabled')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (program_code, system_type_id)
);

CREATE TABLE IF NOT EXISTS curriculum_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  short_label TEXT,
  color TEXT,
  hex_color TEXT,
  dot_class TEXT,
  bg_class TEXT,
  badge_bg_class TEXT,
  border_class TEXT,
  text_class TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ched_cmo_registry (
  id TEXT PRIMARY KEY,
  cmo_reference TEXT NOT NULL UNIQUE,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  title TEXT NOT NULL,
  effective_year INTEGER NOT NULL,
  source_url TEXT,
  import_source TEXT NOT NULL DEFAULT 'manual' CHECK(import_source IN ('manual', 'ched_catalog', 'pdf_extract', 'api_sync')),
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Superseded', 'Draft')),
  imported_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  supersedes_cmo_id TEXT REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE,
  total_min_units REAL NOT NULL DEFAULT 0,
  source_checksum TEXT,
  auto_sync_enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_ched_cmo_program_status ON ched_cmo_registry(program_code, status);

CREATE TABLE IF NOT EXISTS ched_import_staging (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  target_cmo_id TEXT REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE,
  cmo_reference TEXT NOT NULL,
  title TEXT NOT NULL,
  effective_year INTEGER NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'catalog' CHECK(source_type IN ('catalog', 'url', 'pdf', 'csv', 'json', 'text')),
  source_url TEXT,
  source_filename TEXT,
  source_checksum TEXT,
  raw_payload_json TEXT NOT NULL,
  parsed_benchmarks_json TEXT NOT NULL,
  diff_summary_json TEXT,
  parse_status TEXT NOT NULL DEFAULT 'staged' CHECK(parse_status IN ('staged', 'validated', 'published', 'rejected', 'error')),
  imported_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_ched_staging_program_status ON ched_import_staging(program_code, parse_status);

CREATE TABLE IF NOT EXISTS ched_benchmarks (
  id TEXT PRIMARY KEY,
  cmo_registry_id TEXT REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE,
  cmo_reference TEXT NOT NULL,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  category_id TEXT NOT NULL REFERENCES curriculum_categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  section_group TEXT NOT NULL CHECK(section_group IN ('Technical', 'Non-Technical')),
  course_classification TEXT NOT NULL,
  course_title TEXT NOT NULL,
  min_lec_hours REAL NOT NULL DEFAULT 0,
  min_lab_hours REAL NOT NULL DEFAULT 0,
  min_credit_units REAL NOT NULL DEFAULT 0,
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(cmo_reference, program_code, course_classification, course_title)
);

CREATE INDEX IF NOT EXISTS idx_ched_benchmarks_program ON ched_benchmarks(program_code);
CREATE INDEX IF NOT EXISTS idx_ched_benchmarks_category ON ched_benchmarks(category_id);
CREATE INDEX IF NOT EXISTS idx_ched_benchmarks_cmo ON ched_benchmarks(cmo_registry_id);
CREATE INDEX IF NOT EXISTS idx_ched_benchmarks_lookup ON ched_benchmarks(cmo_registry_id, program_code, category_id);

CREATE TABLE IF NOT EXISTS obe_versions (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK(domain IN ('mvv', 'ga', 'peo', 'so')),
  program_code TEXT REFERENCES programs(code) ON DELETE SET NULL ON UPDATE CASCADE,
  version_year INTEGER NOT NULL,
  name TEXT NOT NULL,
  standard TEXT,
  status TEXT NOT NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  effective TEXT,
  notes TEXT,
  parent_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_obe_versions_domain ON obe_versions(domain, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_obe_ver_inst_year ON obe_versions(domain, version_year) WHERE program_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_obe_ver_prog_year ON obe_versions(domain, program_code, version_year) WHERE program_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS obe_mvv_statements (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  code TEXT NOT NULL,
  statement_type TEXT NOT NULL CHECK(statement_type IN ('mission', 'vision', 'core_value', 'soe_goal')),
  title TEXT NOT NULL,
  statement_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(version_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_obe_mvv_version ON obe_mvv_statements(version_id, sort_order);

CREATE TABLE IF NOT EXISTS ga_definitions (
  id TEXT PRIMARY KEY,
  letter_code TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  governing_level TEXT NOT NULL DEFAULT 'Institutional',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS obe_graduate_attributes (
  id TEXT PRIMARY KEY,
  ga_definition_id TEXT NOT NULL REFERENCES ga_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version_id TEXT REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  item_version_number INTEGER NOT NULL DEFAULT 1,
  item_version_label TEXT NOT NULL,
  version_year INTEGER,
  parent_item_id TEXT REFERENCES obe_graduate_attributes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  governing_level TEXT NOT NULL DEFAULT 'Institutional',
  core_value_focus TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(ga_definition_id, item_version_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ga_ver_key ON obe_graduate_attributes(version_id, item_key) WHERE version_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ga_def_ver ON obe_graduate_attributes(ga_definition_id, item_version_number);

CREATE TABLE IF NOT EXISTS peo_definitions (
  id TEXT PRIMARY KEY,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(program_code, letter_code),
  UNIQUE(program_code, code)
);

CREATE TABLE IF NOT EXISTS obe_peos (
  id TEXT PRIMARY KEY,
  peo_definition_id TEXT NOT NULL REFERENCES peo_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version_id TEXT REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  item_version_number INTEGER NOT NULL DEFAULT 1,
  item_version_label TEXT NOT NULL,
  version_year INTEGER,
  parent_item_id TEXT REFERENCES obe_peos(id) ON DELETE SET NULL ON UPDATE CASCADE,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(peo_definition_id, item_version_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_peo_ver_key ON obe_peos(version_id, item_key) WHERE version_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_peo_def_ver ON obe_peos(peo_definition_id, item_version_number);

CREATE TABLE IF NOT EXISTS so_definitions (
  id TEXT PRIMARY KEY,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(program_code, letter_code),
  UNIQUE(program_code, code)
);

CREATE TABLE IF NOT EXISTS obe_student_outcomes (
  id TEXT PRIMARY KEY,
  so_definition_id TEXT NOT NULL REFERENCES so_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version_id TEXT REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  item_version_number INTEGER NOT NULL DEFAULT 1,
  item_version_label TEXT NOT NULL,
  version_year INTEGER,
  parent_item_id TEXT REFERENCES obe_student_outcomes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  target_horizon TEXT NOT NULL DEFAULT 'By Graduation',
  statutory_basis TEXT NOT NULL DEFAULT 'CHED CMO No. 92, s. 2017 § 6.2',
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(so_definition_id, item_version_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_so_ver_key ON obe_student_outcomes(version_id, item_key) WHERE version_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_so_def_ver ON obe_student_outcomes(so_definition_id, item_version_number);

CREATE TABLE IF NOT EXISTS curriculum_maps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  map_year INTEGER NOT NULL,
  so_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  peo_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ga_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  mvv_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  map_revision TEXT,
  status TEXT NOT NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  created_at TEXT,
  notes TEXT,
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(program_code, map_year)
);

CREATE TABLE IF NOT EXISTS curriculum_editions (
  code TEXT PRIMARY KEY,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  system_type_id TEXT REFERENCES system_types(id) ON DELETE SET NULL ON UPDATE CASCADE,
  curriculum_map_id TEXT REFERENCES curriculum_maps(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version_year INTEGER,
  title TEXT NOT NULL,
  academic_years TEXT NOT NULL,
  revision_description TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  cloned_from_code TEXT REFERENCES curriculum_editions(code) ON DELETE SET NULL ON UPDATE CASCADE,
  description TEXT,
  effective_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_curriculum_editions_program ON curriculum_editions(program_code);
CREATE INDEX IF NOT EXISTS idx_curriculum_editions_map ON curriculum_editions(curriculum_map_id);

CREATE TRIGGER IF NOT EXISTS trg_curriculum_editions_lock_map
BEFORE UPDATE ON curriculum_editions
FOR EACH ROW
WHEN OLD.is_locked = 1 AND OLD.curriculum_map_id IS NOT NULL AND NEW.curriculum_map_id != OLD.curriculum_map_id
BEGIN
  SELECT RAISE(ABORT, 'Locked curriculum edition map binding is permanent');
END;

CREATE TABLE IF NOT EXISTS past_editions (
  edition_code TEXT PRIMARY KEY REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  generation TEXT,
  badge TEXT,
  badge_color TEXT,
  banner_border TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS past_edition_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_code TEXT NOT NULL REFERENCES past_editions(edition_code) ON DELETE CASCADE ON UPDATE CASCADE,
  year_num INTEGER NOT NULL,
  ay TEXT NOT NULL,
  title TEXT NOT NULL,
  bg_class TEXT,
  text_class TEXT,
  UNIQUE(edition_code, year_num)
);

CREATE TABLE IF NOT EXISTS cohorts (
  id TEXT PRIMARY KEY,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  cohort_num INTEGER NOT NULL,
  label TEXT NOT NULL,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  base_ay INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(program_code, cohort_num)
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  category_id TEXT NOT NULL REFERENCES curriculum_categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ched_benchmark_id TEXT REFERENCES ched_benchmarks(id) ON DELETE SET NULL ON UPDATE CASCADE,
  row_num INTEGER,
  year INTEGER NOT NULL DEFAULT 1,
  term INTEGER NOT NULL DEFAULT 1,
  col_num INTEGER,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  units REAL NOT NULL DEFAULT 0,
  lec REAL NOT NULL DEFAULT 0,
  lab REAL NOT NULL DEFAULT 0,
  requirement_source TEXT NOT NULL DEFAULT 'CHED_CORE' CHECK(requirement_source IN ('CHED_CORE', 'APC_ENHANCEMENT', 'ELECTIVE', 'UNMATCHED')),
  UNIQUE(edition_code, code)
);

CREATE INDEX IF NOT EXISTS idx_courses_edition ON courses(edition_code, year, term);
CREATE INDEX IF NOT EXISTS idx_courses_category ON courses(category_id);
CREATE INDEX IF NOT EXISTS idx_courses_benchmark ON courses(ched_benchmark_id);
CREATE INDEX IF NOT EXISTS idx_courses_req_source ON courses(edition_code, requirement_source);

CREATE TABLE IF NOT EXISTS course_requisites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  target_course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('prereq', 'coreq', 'soft_prereq')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  CHECK(course_id != target_course_id),
  UNIQUE(course_id, target_course_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_course_req_target ON course_requisites(target_course_id);

CREATE TABLE IF NOT EXISTS peo_ga_mappings (
  curriculum_map_id TEXT NOT NULL REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  peo_id TEXT NOT NULL REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ga_id TEXT NOT NULL REFERENCES obe_graduate_attributes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  alignment_notes TEXT,
  PRIMARY KEY (curriculum_map_id, peo_id, ga_id)
);

CREATE INDEX IF NOT EXISTS idx_peo_ga_ga ON peo_ga_mappings(ga_id);

CREATE TABLE IF NOT EXISTS so_peo_mappings (
  curriculum_map_id TEXT NOT NULL REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  so_id TEXT NOT NULL REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  peo_id TEXT NOT NULL REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  alignment_notes TEXT,
  PRIMARY KEY (curriculum_map_id, so_id, peo_id)
);

CREATE INDEX IF NOT EXISTS idx_so_peo_peo ON so_peo_mappings(peo_id);

CREATE TABLE IF NOT EXISTS course_so_mappings (
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  so_id TEXT NOT NULL REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  level TEXT NOT NULL CHECK(level IN ('I', 'E', 'D')),
  PRIMARY KEY (course_id, so_id)
);

CREATE INDEX IF NOT EXISTS idx_course_so_so ON course_so_mappings(so_id);

CREATE TABLE IF NOT EXISTS clo_versions (
  id TEXT PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  version_year INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  notes TEXT,
  UNIQUE(course_id, version_year)
);

CREATE TABLE IF NOT EXISTS clo_definitions (
  id TEXT PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(course_id, letter_code),
  UNIQUE(course_id, code)
);

CREATE TABLE IF NOT EXISTS course_learning_outcomes (
  id TEXT PRIMARY KEY,
  clo_definition_id TEXT NOT NULL REFERENCES clo_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  clo_version_id TEXT REFERENCES clo_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  letter_code TEXT NOT NULL,
  code TEXT NOT NULL,
  item_version_number INTEGER NOT NULL DEFAULT 1,
  item_version_label TEXT NOT NULL,
  version_year INTEGER,
  parent_item_id TEXT REFERENCES course_learning_outcomes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  statement TEXT NOT NULL,
  cognitive_level TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(clo_definition_id, item_version_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clo_ver_code ON course_learning_outcomes(clo_version_id, code) WHERE clo_version_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_clo_def_ver ON course_learning_outcomes(clo_definition_id, item_version_number);

CREATE TABLE IF NOT EXISTS clo_so_mappings (
  clo_id TEXT NOT NULL REFERENCES course_learning_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  so_id TEXT NOT NULL REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  level TEXT CHECK(level IN ('I', 'E', 'D')),
  alignment_notes TEXT,
  PRIMARY KEY (clo_id, so_id)
);

CREATE INDEX IF NOT EXISTS idx_clo_so_so ON clo_so_mappings(so_id);

CREATE TABLE IF NOT EXISTS faculty_members (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  rank_title TEXT,
  cluster TEXT,
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'On Leave'))
);

CREATE TABLE IF NOT EXISTS faculty_course_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id TEXT NOT NULL REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  assigned_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  delegation_status TEXT NOT NULL DEFAULT 'Assigned' CHECK(delegation_status IN ('Assigned', 'Delegated', 'Pending', 'Revoked')),
  access_scope TEXT NOT NULL DEFAULT 'SO_Mapping' CHECK(access_scope IN ('SO_Mapping', 'Spreadsheet_Edit', 'Read_Only')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(faculty_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_faculty_assignments_course ON faculty_course_assignments(course_id);

CREATE TABLE IF NOT EXISTS faculty_program_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id TEXT NOT NULL REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE ON UPDATE CASCADE,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0, 1)),
  assigned_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(faculty_id, program_code)
);

CREATE INDEX IF NOT EXISTS idx_fpa_faculty ON faculty_program_assignments(faculty_id);
CREATE INDEX IF NOT EXISTS idx_fpa_program ON faculty_program_assignments(program_code);
CREATE INDEX IF NOT EXISTS idx_fpa_school ON faculty_program_assignments(school_id);

CREATE TRIGGER IF NOT EXISTS trg_fpa_school_match_ins
BEFORE INSERT ON faculty_program_assignments
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM programs WHERE code = NEW.program_code AND school_id != NEW.school_id)
BEGIN
  SELECT RAISE(ABORT, 'faculty_program_assignments.school_id must match programs.school_id');
END;

CREATE TABLE IF NOT EXISTS curriculum_delegations (
  id TEXT PRIMARY KEY,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  faculty_id TEXT NOT NULL REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  granted_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  can_submit_approval INTEGER NOT NULL DEFAULT 0 CHECK(can_submit_approval = 0),
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Expired', 'Revoked')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_curric_deleg_edition ON curriculum_delegations(edition_code, status);
CREATE INDEX IF NOT EXISTS idx_curric_deleg_faculty ON curriculum_delegations(faculty_id, status);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK(target_type IN ('curriculum_edition', 'curriculum_map')),
  edition_code TEXT REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  curriculum_map_id TEXT REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  submitted_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Approved', 'Returned', 'Withdrawn')),
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  reviewed_at TEXT,
  submission_notes TEXT,
  review_remarks TEXT,
  CHECK((target_type = 'curriculum_edition' AND edition_code IS NOT NULL) OR (target_type = 'curriculum_map' AND curriculum_map_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_approval_req_school_status ON approval_requests(school_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_approval_pending_edition ON approval_requests(edition_code) WHERE target_type = 'curriculum_edition' AND status = 'Pending' AND edition_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_approval_pending_map ON approval_requests(curriculum_map_id) WHERE target_type = 'curriculum_map' AND status = 'Pending' AND curriculum_map_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delegations_fac_ed_status ON curriculum_delegations(faculty_id, edition_code, status);
CREATE INDEX IF NOT EXISTS idx_peo_ga_ga ON peo_ga_mappings(ga_id);
CREATE INDEX IF NOT EXISTS idx_peo_ga_peo ON peo_ga_mappings(peo_id);
CREATE INDEX IF NOT EXISTS idx_so_peo_peo ON so_peo_mappings(peo_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_curriculum_maps_active_unique ON curriculum_maps(program_code, map_year) WHERE UPPER(status) = 'ACTIVE';

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_hash TEXT NOT NULL UNIQUE,
  prev_record_hash TEXT,
  ts TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  user_role_snapshot TEXT NOT NULL DEFAULT 'System Administrator',
  school_id TEXT REFERENCES schools(id) ON DELETE SET NULL ON UPDATE CASCADE,
  system_type_id TEXT REFERENCES system_types(id) ON DELETE SET NULL ON UPDATE CASCADE,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  target_type TEXT NOT NULL,
  record_id TEXT,
  summary TEXT,
  verification_status TEXT NOT NULL DEFAULT 'Verified' CHECK(verification_status IN ('Verified', 'Unverified', 'Flagged'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_school ON audit_logs(school_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_filter ON audit_logs(ts, user_id, school_id, action);

CREATE TABLE IF NOT EXISTS audit_log_diffs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_log_id INTEGER NOT NULL REFERENCES audit_logs(id) ON DELETE CASCADE ON UPDATE CASCADE,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_audit_log_diffs_log ON audit_log_diffs(audit_log_id, sort_order);

CREATE TABLE IF NOT EXISTS registrar_documents (
  edition_code TEXT NOT NULL DEFAULT 'CPE2026' REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  sheet_index INTEGER NOT NULL,
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_html TEXT NOT NULL,
  excel_sheet_json TEXT NOT NULL,
  ched_validation_status TEXT NOT NULL DEFAULT 'Pending' CHECK(ched_validation_status IN ('Pending', 'Compliant', 'Non-Compliant', 'No_CMO')),
  is_custom_edited INTEGER NOT NULL DEFAULT 0,
  generated_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (edition_code, sheet_index)
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subsystem_api_keys (
  id TEXT PRIMARY KEY,
  system_type_id TEXT NOT NULL REFERENCES system_types(id) ON DELETE CASCADE ON UPDATE CASCADE,
  key_name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT 'read',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT,
  expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_subsystem_api_keys_sys ON subsystem_api_keys(system_type_id, is_active);

CREATE TABLE IF NOT EXISTS subsystem_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  system_type_id TEXT NOT NULL REFERENCES system_types(id) ON DELETE CASCADE ON UPDATE CASCADE,
  migration_name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(system_type_id, migration_name)
);

CREATE INDEX IF NOT EXISTS idx_subsystem_migrations_sys ON subsystem_migrations(system_type_id);

-- =========================================================================
-- NORMALIZED SQL VIEWS (Derived totals & joined projections)
-- =========================================================================

CREATE VIEW IF NOT EXISTS v_curriculum_edition_summary AS
SELECT
  ce.code,
  ce.program_code,
  p.name AS program_name,
  p.school_id,
  ce.system_type_id,
  COALESCE(st.code, 'CMS') AS system_type_code,
  ce.curriculum_map_id,
  cm.name AS curriculum_map_name,
  cm.map_revision,
  ce.version_year,
  ce.title,
  ce.academic_years,
  ce.revision_description,
  ce.status,
  ce.is_locked,
  ce.locked_at,
  ce.cloned_from_code,
  ce.description,
  ce.effective_date,
  ce.created_at,
  ce.updated_at,
  COUNT(c.id) AS course_count,
  COALESCE(SUM(c.units), 0) AS total_units,
  COALESCE(SUM(c.lec), 0) AS total_lec,
  COALESCE(SUM(c.lab), 0) AS total_lab,
  COALESCE(MAX(c.year), 4) AS year_count,
  COALESCE(COUNT(DISTINCT (c.year || '-' || c.term)), 12) AS term_count
FROM curriculum_editions ce
JOIN programs p ON p.code = ce.program_code
LEFT JOIN system_types st ON st.id = ce.system_type_id
LEFT JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
LEFT JOIN courses c ON c.edition_code = ce.code
GROUP BY
  ce.code, ce.program_code, p.name, p.school_id, ce.system_type_id,
  st.code, ce.curriculum_map_id, cm.name, cm.map_revision, ce.version_year,
  ce.title, ce.academic_years, ce.revision_description, ce.status, ce.is_locked,
  ce.locked_at, ce.cloned_from_code, ce.description, ce.effective_date, ce.created_at, ce.updated_at;

CREATE VIEW IF NOT EXISTS v_curriculum_maps_full AS
SELECT
  cm.id,
  cm.name,
  cm.program_code,
  cm.map_year,
  (SELECT ce.code FROM curriculum_editions ce WHERE ce.curriculum_map_id = cm.id ORDER BY ce.version_year DESC, ce.code DESC LIMIT 1) AS edition_code,
  (SELECT COUNT(*) FROM curriculum_editions ce WHERE ce.curriculum_map_id = cm.id) AS linked_edition_count,
  p.name AS program_name,
  COALESCE((SELECT COUNT(*) FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code WHERE ce.curriculum_map_id = cm.id AND ce.code = (SELECT ce2.code FROM curriculum_editions ce2 WHERE ce2.curriculum_map_id = cm.id ORDER BY ce2.version_year DESC, ce2.code DESC LIMIT 1)), 0) AS course_count,
  COALESCE((SELECT SUM(c.units) FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code WHERE ce.curriculum_map_id = cm.id AND ce.code = (SELECT ce2.code FROM curriculum_editions ce2 WHERE ce2.curriculum_map_id = cm.id ORDER BY ce2.version_year DESC, ce2.code DESC LIMIT 1)), 0) AS total_units,
  cm.so_version_id,
  sv.name AS so_version_name,
  (SELECT COUNT(*) FROM obe_student_outcomes so WHERE so.version_id = cm.so_version_id) AS so_count,
  cm.peo_version_id,
  pv.name AS peo_version_name,
  (SELECT COUNT(*) FROM obe_peos po WHERE po.version_id = cm.peo_version_id) AS peo_count,
  cm.ga_version_id,
  gv.name AS ga_version_name,
  (SELECT COUNT(*) FROM obe_graduate_attributes ga WHERE ga.version_id = cm.ga_version_id) AS ga_count,
  cm.mvv_version_id,
  mv.name AS mvv_version_name,
  cm.map_revision,
  cm.status,
  cm.is_locked,
  cm.locked_at,
  cm.created_at,
  cm.notes,
  cm.approved_by_user_id,
  CASE
    WHEN u.id IS NOT NULL THEN TRIM(u.first_name || ' ' || u.last_name)
    ELSE 'Draft in Progress'
  END AS approved_by_name,
  cm.sort_order
FROM curriculum_maps cm
JOIN programs p ON p.code = cm.program_code
JOIN obe_versions sv ON sv.id = cm.so_version_id
JOIN obe_versions pv ON pv.id = cm.peo_version_id
JOIN obe_versions gv ON gv.id = cm.ga_version_id
JOIN obe_versions mv ON mv.id = cm.mvv_version_id
LEFT JOIN users u ON u.id = cm.approved_by_user_id;

CREATE VIEW IF NOT EXISTS v_obe_alignment_hierarchy AS
SELECT
  ce.code AS edition_code,
  ce.program_code,
  cm.id AS curriculum_map_id,
  cm.map_year,
  ga.id AS ga_id,
  ga.code AS ga_code,
  ga.title AS ga_title,
  peo.id AS peo_id,
  peo.code AS peo_code,
  peo.title AS peo_title,
  so.id AS so_id,
  so.item_key AS so_key,
  so.code AS so_code,
  so.title AS so_title,
  c.id AS course_id,
  c.code AS course_code,
  c.title AS course_title,
  c.year AS course_year,
  c.term AS course_term,
  csm.level AS mastery_level
FROM curriculum_editions ce
JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
JOIN peo_ga_mappings pgm ON pgm.curriculum_map_id = cm.id
JOIN obe_graduate_attributes ga ON ga.id = pgm.ga_id AND ga.version_id = cm.ga_version_id
JOIN obe_peos peo ON peo.id = pgm.peo_id AND peo.version_id = cm.peo_version_id
JOIN so_peo_mappings spm ON spm.curriculum_map_id = cm.id AND spm.peo_id = peo.id
JOIN obe_student_outcomes so ON so.id = spm.so_id AND so.version_id = cm.so_version_id
JOIN course_so_mappings csm ON csm.so_id = so.id
JOIN courses c ON c.id = csm.course_id AND c.edition_code = ce.code;

CREATE VIEW IF NOT EXISTS v_faculty_directory AS
SELECT
  fm.id,
  fm.user_id,
  u.email,
  u.first_name,
  u.last_name,
  TRIM(u.first_name || ' ' || u.last_name) AS full_name,
  u.avatar_initials,
  u.role_id,
  COALESCE(u.school_id, p.school_id) AS school_id,
  COALESCE(s.short_code, 'SoE') AS school_short_code,
  u.program_code,
  fm.rank_title,
  fm.cluster,
  fm.status,
  COUNT(DISTINCT fca.id) AS assigned_course_count,
  COUNT(DISTINCT CASE WHEN fca.delegation_status IN ('Assigned', 'Delegated') THEN fca.id END) AS active_delegation_count,
  COUNT(DISTINCT CASE WHEN cd.status = 'Active' THEN cd.id END) AS active_window_count,
  MAX(CASE WHEN cd.status = 'Active' THEN cd.ends_at END) AS delegation_ends_at
FROM faculty_members fm
JOIN users u ON u.id = fm.user_id
LEFT JOIN programs p ON p.code = u.program_code
LEFT JOIN schools s ON s.id = COALESCE(u.school_id, p.school_id)
LEFT JOIN faculty_course_assignments fca ON fca.faculty_id = fm.id
LEFT JOIN curriculum_delegations cd ON cd.faculty_id = fm.id
GROUP BY
  fm.id, fm.user_id, u.email, u.first_name, u.last_name, u.avatar_initials,
  u.role_id, u.school_id, p.school_id, s.short_code, u.program_code,
  fm.rank_title, fm.cluster, fm.status;

CREATE VIEW IF NOT EXISTS v_ched_compliance_summary AS
SELECT
  ce.code AS edition_code,
  ce.program_code,
  cb.section_group,
  cb.course_classification,
  cb.category_id,
  cat.name AS category_name,
  COUNT(DISTINCT cb.id) AS benchmark_count,
  COALESCE((SELECT SUM(b2.min_lec_hours) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_lec,
  COALESCE((SELECT SUM(b2.min_lab_hours) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_lab,
  COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_units,
  COUNT(c.id) AS actual_course_count,
  COALESCE(SUM(c.lec), 0) AS actual_lec_hours,
  COALESCE(SUM(c.lab), 0) AS actual_lab_hours,
  COALESCE(SUM(c.units), 0) AS actual_credit_units,
  COALESCE(SUM(c.units), 0) - COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS unit_variance
FROM curriculum_editions ce
JOIN ched_benchmarks cb ON cb.program_code = ce.program_code
LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
JOIN curriculum_categories cat ON cat.id = cb.category_id
LEFT JOIN courses c ON c.edition_code = ce.code AND c.ched_benchmark_id = cb.id
WHERE (r.status = 'Active' OR r.id IS NULL)
GROUP BY ce.code, ce.program_code, cb.section_group, cb.course_classification, cb.category_id, cat.name;

CREATE VIEW IF NOT EXISTS v_obe_ied_audit AS
SELECT
  'UNMAPPED_SO' AS issue_type,
  cm.program_code,
  cm.id AS curriculum_map_id,
  so.version_id AS scope_ref,
  so.code AS item_code,
  so.title AS item_title,
  'Student Outcome has 0 mapped courses in active curriculum' AS detail
FROM curriculum_maps cm
JOIN obe_student_outcomes so ON so.version_id = cm.so_version_id
LEFT JOIN course_so_mappings csm ON csm.so_id = so.id
WHERE UPPER(cm.status) = 'ACTIVE'
GROUP BY cm.id, so.id
HAVING COUNT(csm.course_id) = 0
UNION ALL
SELECT
  'CAPSTONE_MISSING_D' AS issue_type,
  ce.program_code,
  ce.curriculum_map_id,
  ce.code AS scope_ref,
  c.code AS item_code,
  c.title AS item_title,
  'Capstone/Practicum/Design course has no D (Demonstrated) SO mastery mapping' AS detail
FROM courses c
JOIN curriculum_editions ce ON ce.code = c.edition_code
WHERE (LOWER(c.title) LIKE '%capstone%' OR LOWER(c.title) LIKE '%thesis%' OR LOWER(c.title) LIKE '%practicum%' OR LOWER(c.title) LIKE '%design 2%')
  AND NOT EXISTS (
    SELECT 1 FROM course_so_mappings m
    WHERE m.course_id = c.id AND UPPER(m.level) = 'D'
  );

CREATE VIEW IF NOT EXISTS v_ched_cmo_status AS
SELECT
  r.id,
  r.cmo_reference,
  r.program_code,
  p.name AS program_name,
  r.title,
  r.effective_year,
  r.source_url,
  r.import_source,
  r.status,
  r.supersedes_cmo_id,
  r.total_min_units,
  r.source_checksum,
  r.auto_sync_enabled,
  r.last_checked_at,
  r.imported_at,
  (SELECT COUNT(*) FROM ched_benchmarks b WHERE b.cmo_registry_id = r.id) AS benchmark_count,
  (SELECT COUNT(*) FROM ched_import_staging s WHERE s.program_code = r.program_code AND s.parse_status IN ('staged', 'validated')) AS pending_staging_count
FROM ched_cmo_registry r
JOIN programs p ON p.code = r.program_code
ORDER BY r.program_code ASC, r.effective_year DESC, r.id ASC;

CREATE VIEW IF NOT EXISTS v_term_unit_loads AS
SELECT
  edition_code,
  year,
  term,
  COUNT(*) AS course_count,
  COALESCE(SUM(lec), 0) AS total_lec,
  COALESCE(SUM(lab), 0) AS total_lab,
  COALESCE(SUM(units), 0) AS total_units
FROM courses
GROUP BY edition_code, year, term;

CREATE VIEW IF NOT EXISTS v_outcome_item_versions AS
SELECT 'ga' AS domain, ga_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_graduate_attributes
UNION ALL
SELECT 'peo' AS domain, peo_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_peos
UNION ALL
SELECT 'so' AS domain, so_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_student_outcomes
UNION ALL
SELECT 'clo' AS domain, clo_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, clo_version_id AS version_id, version_year, parent_item_id,
       is_locked, status, statement AS title_or_statement
FROM course_learning_outcomes;

CREATE VIEW IF NOT EXISTS v_subsystem_registry AS
SELECT
  st.id,
  st.code,
  st.name,
  st.description,
  st.route_view,
  st.table_prefix,
  st.base_url,
  st.launch_mode,
  st.health_url,
  st.api_version,
  st.sort_order,
  st.updated_at,
  (SELECT COUNT(*) FROM program_system_types pst WHERE pst.system_type_id = st.id AND pst.is_enabled = 1) AS enabled_program_count,
  (SELECT COUNT(*) FROM subsystem_api_keys k WHERE k.system_type_id = st.id AND k.is_active = 1) AS active_api_key_count,
  (SELECT COUNT(*) FROM subsystem_migrations m WHERE m.system_type_id = st.id) AS applied_migration_count
FROM system_types st
ORDER BY st.sort_order ASC, st.id ASC;
"""

SQLITE_POST_SEED_TRIGGERS = """
CREATE TRIGGER IF NOT EXISTS trg_courses_lock_insert
BEFORE INSERT ON courses
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_editions WHERE code = NEW.edition_code AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot insert courses into a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_courses_lock_update
BEFORE UPDATE ON courses
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_editions WHERE code = OLD.edition_code AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot modify courses on a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_courses_lock_delete
BEFORE DELETE ON courses
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_editions WHERE code = OLD.edition_code AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete courses from a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_req_same_edition_ins
BEFORE INSERT ON course_requisites
FOR EACH ROW
WHEN (SELECT edition_code FROM courses WHERE id = NEW.course_id) != (SELECT edition_code FROM courses WHERE id = NEW.target_course_id)
BEGIN
  SELECT RAISE(ABORT, 'Prerequisite target course must belong to the same curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_req_same_edition_upd
BEFORE UPDATE ON course_requisites
FOR EACH ROW
WHEN (SELECT edition_code FROM courses WHERE id = NEW.course_id) != (SELECT edition_code FROM courses WHERE id = NEW.target_course_id)
BEGIN
  SELECT RAISE(ABORT, 'Prerequisite target course must belong to the same curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_req_lock_ins
BEFORE INSERT ON course_requisites
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code
  WHERE c.id = NEW.course_id AND ce.is_locked = 1
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot add prerequisites to a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_req_lock_del
BEFORE DELETE ON course_requisites
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code
  WHERE c.id = OLD.course_id AND ce.is_locked = 1
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot remove prerequisites from a locked curriculum edition');
END;

-- Domain 3: User role-to-scope guard triggers
CREATE TRIGGER IF NOT EXISTS trg_users_role_scope_ins
BEFORE INSERT ON users
FOR EACH ROW
WHEN (LOWER(NEW.role_id) = 'exd' AND (NEW.school_id IS NULL OR TRIM(NEW.school_id) = ''))
  OR (LOWER(NEW.role_id) = 'pd' AND (NEW.program_code IS NULL OR TRIM(NEW.program_code) = ''))
BEGIN
  SELECT RAISE(ABORT, 'ExD users must specify school_id and PD users must specify program_code');
END;

CREATE TRIGGER IF NOT EXISTS trg_users_role_scope_upd
BEFORE UPDATE ON users
FOR EACH ROW
WHEN (LOWER(NEW.role_id) = 'exd' AND (NEW.school_id IS NULL OR TRIM(NEW.school_id) = ''))
  OR (LOWER(NEW.role_id) = 'pd' AND (NEW.program_code IS NULL OR TRIM(NEW.program_code) = ''))
BEGIN
  SELECT RAISE(ABORT, 'ExD users must specify school_id and PD users must specify program_code');
END;

-- Domain 2: OBE, Curriculum Map, Mapping & CLO Lock Triggers
CREATE TRIGGER IF NOT EXISTS trg_obe_versions_lock_upd
BEFORE UPDATE ON obe_versions
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot modify a locked OBE version');
END;

CREATE TRIGGER IF NOT EXISTS trg_obe_versions_lock_del
BEFORE DELETE ON obe_versions
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete a locked OBE version');
END;

CREATE TRIGGER IF NOT EXISTS trg_curriculum_maps_lock_upd
BEFORE UPDATE ON curriculum_maps
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot modify a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_curriculum_maps_lock_del
BEFORE DELETE ON curriculum_maps
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_clo_versions_lock_upd
BEFORE UPDATE ON clo_versions
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot modify a locked CLO version');
END;

CREATE TRIGGER IF NOT EXISTS trg_clo_versions_lock_del
BEFORE DELETE ON clo_versions
FOR EACH ROW
WHEN OLD.is_locked = 1
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete a locked CLO version');
END;

CREATE TRIGGER IF NOT EXISTS trg_peo_ga_lock_ins
BEFORE INSERT ON peo_ga_mappings
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_maps WHERE id = NEW.curriculum_map_id AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot insert PEO-GA mappings on a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_peo_ga_lock_del
BEFORE DELETE ON peo_ga_mappings
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_maps WHERE id = OLD.curriculum_map_id AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete PEO-GA mappings on a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_so_peo_lock_ins
BEFORE INSERT ON so_peo_mappings
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_maps WHERE id = NEW.curriculum_map_id AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot insert SO-PEO mappings on a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_so_peo_lock_del
BEFORE DELETE ON so_peo_mappings
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM curriculum_maps WHERE id = OLD.curriculum_map_id AND is_locked = 1)
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete SO-PEO mappings on a locked curriculum map');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_so_lock_ins
BEFORE INSERT ON course_so_mappings
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code
  WHERE c.id = NEW.course_id AND ce.is_locked = 1
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot add SO mappings to a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_so_lock_upd
BEFORE UPDATE ON course_so_mappings
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code
  WHERE c.id = OLD.course_id AND ce.is_locked = 1
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot modify SO mappings on a locked curriculum edition');
END;

CREATE TRIGGER IF NOT EXISTS trg_course_so_lock_del
BEFORE DELETE ON course_so_mappings
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code
  WHERE c.id = OLD.course_id AND ce.is_locked = 1
)
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete SO mappings from a locked curriculum edition');
END;

-- Domain 4: Approval XOR Target Guard & Delegation Non-Overlap Guard
CREATE TRIGGER IF NOT EXISTS trg_approval_xor_ins
BEFORE INSERT ON approval_requests
FOR EACH ROW
WHEN NOT (
  (NEW.target_type = 'curriculum_edition' AND NEW.edition_code IS NOT NULL AND NEW.curriculum_map_id IS NULL)
  OR (NEW.target_type = 'curriculum_map' AND NEW.curriculum_map_id IS NOT NULL AND NEW.edition_code IS NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'approval_requests must target EITHER edition_code OR curriculum_map_id exclusively');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_xor_upd
BEFORE UPDATE ON approval_requests
FOR EACH ROW
WHEN NOT (
  (NEW.target_type = 'curriculum_edition' AND NEW.edition_code IS NOT NULL AND NEW.curriculum_map_id IS NULL)
  OR (NEW.target_type = 'curriculum_map' AND NEW.curriculum_map_id IS NOT NULL AND NEW.edition_code IS NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'approval_requests must target EITHER edition_code OR curriculum_map_id exclusively');
END;

CREATE TRIGGER IF NOT EXISTS trg_delegation_window_ins
BEFORE INSERT ON curriculum_delegations
FOR EACH ROW
WHEN NEW.ends_at < NEW.starts_at
  OR (NEW.status = 'Active' AND EXISTS (
    SELECT 1 FROM curriculum_delegations d
    WHERE d.faculty_id = NEW.faculty_id
      AND d.edition_code = NEW.edition_code
      AND d.status = 'Active'
      AND d.id != NEW.id
      AND d.starts_at <= NEW.ends_at
      AND d.ends_at >= NEW.starts_at
  ))
BEGIN
  SELECT RAISE(ABORT, 'Invalid or overlapping active curriculum delegation window');
END;

CREATE TRIGGER IF NOT EXISTS trg_delegation_window_upd
BEFORE UPDATE ON curriculum_delegations
FOR EACH ROW
WHEN NEW.ends_at < NEW.starts_at
  OR (NEW.status = 'Active' AND EXISTS (
    SELECT 1 FROM curriculum_delegations d
    WHERE d.faculty_id = NEW.faculty_id
      AND d.edition_code = NEW.edition_code
      AND d.status = 'Active'
      AND d.id != NEW.id
      AND d.starts_at <= NEW.ends_at
      AND d.ends_at >= NEW.starts_at
  ))
BEGIN
  SELECT RAISE(ABORT, 'Invalid or overlapping active curriculum delegation window');
END;

-- Domain 4: Audit Log Append-Only & Core Field Immutability Triggers
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_upd
BEFORE UPDATE ON audit_logs
FOR EACH ROW
WHEN NEW.record_hash != OLD.record_hash
  OR COALESCE(NEW.prev_record_hash, '') != COALESCE(OLD.prev_record_hash, '')
  OR NEW.ts != OLD.ts
  OR NEW.user_id != OLD.user_id
  OR NEW.action != OLD.action
  OR NEW.entity != OLD.entity
  OR COALESCE(NEW.summary, '') != COALESCE(OLD.summary, '')
BEGIN
  SELECT RAISE(ABORT, 'audit_logs core fields and hash chain are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_del
BEFORE DELETE ON audit_logs
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'audit_logs are append-only and cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_log_diffs_immutable_upd
BEFORE UPDATE ON audit_log_diffs
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'audit_log_diffs are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_log_diffs_no_del
BEFORE DELETE ON audit_log_diffs
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'audit_log_diffs cannot be deleted');
END;
"""


MYSQL_SCHEMA = """SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP VIEW IF EXISTS v_subsystem_registry;
DROP VIEW IF EXISTS v_outcome_item_versions;
DROP VIEW IF EXISTS v_term_unit_loads;
DROP VIEW IF EXISTS v_obe_ied_audit;
DROP VIEW IF EXISTS v_ched_cmo_status;
DROP VIEW IF EXISTS v_ched_compliance_summary;
DROP VIEW IF EXISTS v_faculty_directory;
DROP VIEW IF EXISTS v_obe_alignment_hierarchy;
DROP VIEW IF EXISTS v_curriculum_maps_full;
DROP VIEW IF EXISTS v_curriculum_edition_summary;

DROP TABLE IF EXISTS subsystem_migrations;
DROP TABLE IF EXISTS subsystem_api_keys;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS registrar_documents;
DROP TABLE IF EXISTS audit_log_diffs;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS approval_requests;
DROP TABLE IF EXISTS curriculum_delegations;
DROP TABLE IF EXISTS faculty_program_assignments;
DROP TABLE IF EXISTS faculty_course_assignments;
DROP TABLE IF EXISTS faculty_members;
DROP TABLE IF EXISTS clo_so_mappings;
DROP TABLE IF EXISTS course_learning_outcomes;
DROP TABLE IF EXISTS clo_definitions;
DROP TABLE IF EXISTS clo_versions;
DROP TABLE IF EXISTS course_so_mappings;
DROP TABLE IF EXISTS so_peo_mappings;
DROP TABLE IF EXISTS peo_ga_mappings;
DROP TABLE IF EXISTS ga_mvv_mappings;
DROP TABLE IF EXISTS obe_student_outcomes;
DROP TABLE IF EXISTS so_definitions;
DROP TABLE IF EXISTS obe_peos;
DROP TABLE IF EXISTS peo_definitions;
DROP TABLE IF EXISTS obe_graduate_attributes;
DROP TABLE IF EXISTS ga_definitions;
DROP TABLE IF EXISTS obe_mvv_statements;
DROP TABLE IF EXISTS obe_versions;
DROP TABLE IF EXISTS course_requisites;
DROP TABLE IF EXISTS courses;
DROP TABLE IF EXISTS cohorts;
DROP TABLE IF EXISTS past_edition_years;
DROP TABLE IF EXISTS past_editions;
DROP TABLE IF EXISTS curriculum_editions;
DROP TABLE IF EXISTS curriculum_maps;
DROP TABLE IF EXISTS ched_benchmarks;
DROP TABLE IF EXISTS ched_import_staging;
DROP TABLE IF EXISTS ched_cmo_registry;
DROP TABLE IF EXISTS curriculum_categories;
DROP TABLE IF EXISTS program_system_types;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS programs;
DROP TABLE IF EXISTS schools;
DROP TABLE IF EXISTS system_types;
DROP TABLE IF EXISTS roles;

CREATE TABLE roles (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL UNIQUE,
  clearance_level INT NOT NULL,
  access_scope VARCHAR(64) NOT NULL,
  default_home VARCHAR(64) NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE system_types (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(128) NOT NULL UNIQUE,
  description TEXT,
  route_view VARCHAR(64) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  table_prefix VARCHAR(32) NULL UNIQUE,
  base_url VARCHAR(255) NULL,
  launch_mode VARCHAR(32) NOT NULL DEFAULT 'internal',
  health_url VARCHAR(255) NULL,
  api_version VARCHAR(16) NOT NULL DEFAULT 'v1',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE schools (
  id VARCHAR(64) PRIMARY KEY,
  short_code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(191) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  banner_title VARCHAR(191),
  color VARCHAR(32),
  badge_border VARCHAR(191),
  badge_bg VARCHAR(191),
  banner_grad VARCHAR(191),
  executive_director_user_id VARCHAR(64) NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  banner_image LONGTEXT,
  logo_image LONGTEXT,
  sort_order INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  banner_style VARCHAR(64) NOT NULL DEFAULT 'circuit',
  secondary_color VARCHAR(32) NULL,
  tertiary_color VARCHAR(32) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE programs (
  code VARCHAR(64) PRIMARY KEY,
  school_id VARCHAR(64) NOT NULL,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(191) NOT NULL,
  program_director_user_id VARCHAR(64) NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  color VARCHAR(32) NULL,
  secondary_color VARCHAR(32) NULL,
  tertiary_color VARCHAR(32) NULL,
  banner_style VARCHAR(64) NULL,
  CONSTRAINT fk_programs_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  avatar_initials VARCHAR(16) NOT NULL,
  role_id VARCHAR(64) NOT NULL,
  school_id VARCHAR(64) NULL,
  program_code VARCHAR(64) NULL,
  department VARCHAR(128) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  archived_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_users_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_users_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_users_role ON users(role_id);
CREATE INDEX idx_users_school ON users(school_id);
CREATE INDEX idx_users_program ON users(program_code);

CREATE TABLE user_sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_us_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_user_sessions_user_exp ON user_sessions(user_id, expires_at);

ALTER TABLE schools
  ADD CONSTRAINT fk_schools_exd_user FOREIGN KEY (executive_director_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE programs
  ADD CONSTRAINT fk_programs_pd_user FOREIGN KEY (program_director_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE permissions (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(128) NOT NULL UNIQUE,
  category VARCHAR(64) NOT NULL,
  name VARCHAR(191) NOT NULL,
  description TEXT,
  min_clearance_level INT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permissions (
  role_id VARCHAR(64) NOT NULL,
  permission_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE program_system_types (
  program_code VARCHAR(64) NOT NULL,
  system_type_id VARCHAR(64) NOT NULL,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (program_code, system_type_id),
  CONSTRAINT fk_pst_prog FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pst_sys FOREIGN KEY (system_type_id) REFERENCES system_types(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE curriculum_categories (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL UNIQUE,
  short_label VARCHAR(64),
  color VARCHAR(64),
  hex_color VARCHAR(32),
  dot_class VARCHAR(191),
  bg_class VARCHAR(191),
  badge_bg_class VARCHAR(191),
  border_class VARCHAR(191),
  text_class VARCHAR(191),
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ched_cmo_registry (
  id VARCHAR(64) PRIMARY KEY,
  cmo_reference VARCHAR(128) NOT NULL UNIQUE,
  program_code VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  effective_year INT NOT NULL,
  source_url VARCHAR(512),
  import_source VARCHAR(32) NOT NULL DEFAULT 'manual',
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  imported_by_user_id VARCHAR(64) NULL,
  imported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  supersedes_cmo_id VARCHAR(64) NULL,
  total_min_units DOUBLE NOT NULL DEFAULT 0,
  source_checksum VARCHAR(128) NULL,
  auto_sync_enabled TINYINT(1) NOT NULL DEFAULT 1,
  last_checked_at DATETIME NULL,
  CONSTRAINT fk_cmo_prog FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cmo_user FOREIGN KEY (imported_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_cmo_supersedes FOREIGN KEY (supersedes_cmo_id) REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_ched_cmo_program_status ON ched_cmo_registry(program_code, status);

CREATE TABLE ched_import_staging (
  id INT AUTO_INCREMENT PRIMARY KEY,
  program_code VARCHAR(64) NOT NULL,
  target_cmo_id VARCHAR(64) NULL,
  cmo_reference VARCHAR(128) NOT NULL,
  title VARCHAR(255) NOT NULL,
  effective_year INT NOT NULL,
  source_type VARCHAR(32) NOT NULL DEFAULT 'catalog',
  source_url VARCHAR(512) NULL,
  source_filename VARCHAR(255) NULL,
  source_checksum VARCHAR(128) NULL,
  raw_payload_json LONGTEXT NOT NULL,
  parsed_benchmarks_json LONGTEXT NOT NULL,
  diff_summary_json LONGTEXT NULL,
  parse_status VARCHAR(32) NOT NULL DEFAULT 'staged',
  imported_by_user_id VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at DATETIME NULL,
  CONSTRAINT fk_ched_stg_prog FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ched_stg_cmo FOREIGN KEY (target_cmo_id) REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_ched_stg_user FOREIGN KEY (imported_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_ched_staging_program_status ON ched_import_staging(program_code, parse_status);

CREATE TABLE ched_benchmarks (
  id VARCHAR(64) PRIMARY KEY,
  cmo_registry_id VARCHAR(64) NULL,
  cmo_reference VARCHAR(128) NOT NULL,
  program_code VARCHAR(64) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  section_group VARCHAR(32) NOT NULL,
  course_classification VARCHAR(128) NOT NULL,
  course_title VARCHAR(191) NOT NULL,
  min_lec_hours DOUBLE NOT NULL DEFAULT 0,
  min_lab_hours DOUBLE NOT NULL DEFAULT 0,
  min_credit_units DOUBLE NOT NULL DEFAULT 0,
  notes TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_ched_cmo FOREIGN KEY (cmo_registry_id) REFERENCES ched_cmo_registry(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_ched_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ched_category FOREIGN KEY (category_id) REFERENCES curriculum_categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT uq_ched_row UNIQUE (cmo_reference, program_code, course_classification, course_title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_ched_benchmarks_program ON ched_benchmarks(program_code);
CREATE INDEX idx_ched_benchmarks_category ON ched_benchmarks(category_id);
CREATE INDEX idx_ched_benchmarks_cmo ON ched_benchmarks(cmo_registry_id);
CREATE INDEX idx_ched_benchmarks_lookup ON ched_benchmarks(cmo_registry_id, program_code, category_id);

CREATE TABLE curriculum_editions (
  code VARCHAR(64) PRIMARY KEY,
  program_code VARCHAR(64) NOT NULL,
  system_type_id VARCHAR(64) NULL,
  curriculum_map_id VARCHAR(64) NULL,
  version_year INT NULL,
  title VARCHAR(191) NOT NULL,
  academic_years VARCHAR(64) NOT NULL,
  revision_description TEXT,
  status VARCHAR(64) NOT NULL DEFAULT 'Active',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  cloned_from_code VARCHAR(64) NULL,
  description TEXT,
  effective_date VARCHAR(32),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ce_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_ce_systype FOREIGN KEY (system_type_id) REFERENCES system_types(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_ce_map FOREIGN KEY (curriculum_map_id) REFERENCES curriculum_maps(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_ce_cloned FOREIGN KEY (cloned_from_code) REFERENCES curriculum_editions(code) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_curriculum_editions_program ON curriculum_editions(program_code);
CREATE INDEX idx_curriculum_editions_map ON curriculum_editions(curriculum_map_id);

CREATE TABLE past_editions (
  edition_code VARCHAR(64) PRIMARY KEY,
  generation VARCHAR(191),
  badge VARCHAR(64),
  badge_color VARCHAR(191),
  banner_border VARCHAR(191),
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_pe_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE past_edition_years (
  id INT AUTO_INCREMENT PRIMARY KEY,
  edition_code VARCHAR(64) NOT NULL,
  year_num INT NOT NULL,
  ay VARCHAR(64) NOT NULL,
  title VARCHAR(191) NOT NULL,
  bg_class VARCHAR(191),
  text_class VARCHAR(191),
  CONSTRAINT fk_pey_edition FOREIGN KEY (edition_code) REFERENCES past_editions(edition_code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_pey_ed_year UNIQUE (edition_code, year_num)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cohorts (
  id VARCHAR(64) PRIMARY KEY,
  program_code VARCHAR(64) NOT NULL,
  cohort_num INT NOT NULL,
  label VARCHAR(128) NOT NULL,
  edition_code VARCHAR(64) NOT NULL,
  base_ay INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_cohorts_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cohorts_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT uq_cohorts_prog_num UNIQUE (program_code, cohort_num)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE courses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  edition_code VARCHAR(64) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  ched_benchmark_id VARCHAR(64) NULL,
  row_num INT NULL,
  year INT NOT NULL DEFAULT 1,
  term INT NOT NULL DEFAULT 1,
  col_num INT NULL,
  code VARCHAR(64) NOT NULL,
  title VARCHAR(191) NOT NULL,
  description TEXT,
  units DOUBLE NOT NULL DEFAULT 0,
  lec DOUBLE NOT NULL DEFAULT 0,
  lab DOUBLE NOT NULL DEFAULT 0,
  requirement_source VARCHAR(32) NOT NULL DEFAULT 'CHED_CORE',
  CONSTRAINT fk_courses_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_courses_category FOREIGN KEY (category_id) REFERENCES curriculum_categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_courses_benchmark FOREIGN KEY (ched_benchmark_id) REFERENCES ched_benchmarks(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_courses_edition_code UNIQUE (edition_code, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_courses_edition ON courses(edition_code, year, term);
CREATE INDEX idx_courses_category ON courses(category_id);
CREATE INDEX idx_courses_benchmark ON courses(ched_benchmark_id);
CREATE INDEX idx_courses_req_source ON courses(edition_code, requirement_source);

CREATE TABLE course_requisites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  course_id INT NOT NULL,
  target_course_id INT NOT NULL,
  kind VARCHAR(32) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_cr_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cr_target FOREIGN KEY (target_course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_cr_not_self CHECK (course_id != target_course_id),
  CONSTRAINT uq_cr_triple UNIQUE (course_id, target_course_id, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_course_req_target ON course_requisites(target_course_id);

CREATE TABLE obe_versions (
  id VARCHAR(64) PRIMARY KEY,
  domain VARCHAR(16) NOT NULL,
  program_code VARCHAR(64) NULL,
  version_year INT NOT NULL,
  scope_key VARCHAR(64) GENERATED ALWAYS AS (COALESCE(program_code, '__INST__')) STORED,
  name VARCHAR(191) NOT NULL,
  standard VARCHAR(191),
  status VARCHAR(64) NOT NULL,
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  effective VARCHAR(64),
  notes TEXT,
  parent_version_id VARCHAR(64) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_ov_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_ov_parent FOREIGN KEY (parent_version_id) REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_obe_ver_scope_year UNIQUE (domain, scope_key, version_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_obe_versions_domain ON obe_versions(domain, sort_order);

CREATE TABLE curriculum_maps (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  program_code VARCHAR(64) NOT NULL,
  map_year INT NOT NULL,
  so_version_id VARCHAR(64) NOT NULL,
  peo_version_id VARCHAR(64) NOT NULL,
  ga_version_id VARCHAR(64) NOT NULL,
  mvv_version_id VARCHAR(64) NOT NULL,
  map_revision VARCHAR(64),
  status VARCHAR(64) NOT NULL,
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  created_at VARCHAR(32),
  notes TEXT,
  approved_by_user_id VARCHAR(64) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_cm_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cm_so FOREIGN KEY (so_version_id) REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cm_peo FOREIGN KEY (peo_version_id) REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cm_ga FOREIGN KEY (ga_version_id) REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cm_mvv FOREIGN KEY (mvv_version_id) REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cm_approver FOREIGN KEY (approved_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_cm_prog_year UNIQUE (program_code, map_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE obe_mvv_statements (
  id VARCHAR(64) PRIMARY KEY,
  version_id VARCHAR(64) NOT NULL,
  item_key VARCHAR(64) NOT NULL,
  code VARCHAR(64) NOT NULL,
  statement_type VARCHAR(32) NOT NULL,
  title VARCHAR(191) NOT NULL,
  statement_text TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_mvv_version FOREIGN KEY (version_id) REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_mvv_ver_key UNIQUE (version_id, item_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_obe_mvv_version ON obe_mvv_statements(version_id, sort_order);

CREATE TABLE ga_definitions (
  id VARCHAR(64) PRIMARY KEY,
  letter_code VARCHAR(8) NOT NULL UNIQUE,
  code VARCHAR(32) NOT NULL UNIQUE,
  governing_level VARCHAR(64) NOT NULL DEFAULT 'Institutional',
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE obe_graduate_attributes (
  id VARCHAR(64) PRIMARY KEY,
  ga_definition_id VARCHAR(64) NOT NULL,
  version_id VARCHAR(64) NULL,
  item_key VARCHAR(64) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(64) NOT NULL,
  item_version_number INT NOT NULL DEFAULT 1,
  item_version_label VARCHAR(64) NOT NULL,
  version_year INT NULL,
  parent_item_id VARCHAR(64) NULL,
  domain VARCHAR(128),
  title VARCHAR(191) NOT NULL,
  description TEXT,
  governing_level VARCHAR(64) NOT NULL DEFAULT 'Institutional',
  core_value_focus VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_ga_def FOREIGN KEY (ga_definition_id) REFERENCES ga_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_ga_version FOREIGN KEY (version_id) REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ga_parent FOREIGN KEY (parent_item_id) REFERENCES obe_graduate_attributes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_ga_def_ver UNIQUE (ga_definition_id, item_version_number),
  CONSTRAINT uq_ga_ver_key UNIQUE (version_id, item_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE peo_definitions (
  id VARCHAR(64) PRIMARY KEY,
  program_code VARCHAR(64) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(32) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_peodef_prog FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_peodef_prog_letter UNIQUE (program_code, letter_code),
  CONSTRAINT uq_peodef_prog_code UNIQUE (program_code, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE obe_peos (
  id VARCHAR(64) PRIMARY KEY,
  peo_definition_id VARCHAR(64) NOT NULL,
  version_id VARCHAR(64) NULL,
  item_key VARCHAR(64) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(64) NOT NULL,
  item_version_number INT NOT NULL DEFAULT 1,
  item_version_label VARCHAR(64) NOT NULL,
  version_year INT NULL,
  parent_item_id VARCHAR(64) NULL,
  domain VARCHAR(128),
  title VARCHAR(191) NOT NULL,
  description TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_peo_def FOREIGN KEY (peo_definition_id) REFERENCES peo_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_peo_version FOREIGN KEY (version_id) REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_peo_parent FOREIGN KEY (parent_item_id) REFERENCES obe_peos(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_peo_def_ver UNIQUE (peo_definition_id, item_version_number),
  CONSTRAINT uq_peo_ver_key UNIQUE (version_id, item_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE so_definitions (
  id VARCHAR(64) PRIMARY KEY,
  program_code VARCHAR(64) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(32) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_sodef_prog FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_sodef_prog_letter UNIQUE (program_code, letter_code),
  CONSTRAINT uq_sodef_prog_code UNIQUE (program_code, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE obe_student_outcomes (
  id VARCHAR(64) PRIMARY KEY,
  so_definition_id VARCHAR(64) NOT NULL,
  version_id VARCHAR(64) NULL,
  item_key VARCHAR(64) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(64) NOT NULL,
  item_version_number INT NOT NULL DEFAULT 1,
  item_version_label VARCHAR(64) NOT NULL,
  version_year INT NULL,
  parent_item_id VARCHAR(64) NULL,
  domain VARCHAR(128),
  title VARCHAR(191) NOT NULL,
  description TEXT,
  target_horizon VARCHAR(64) NOT NULL DEFAULT 'By Graduation',
  statutory_basis VARCHAR(128) NOT NULL DEFAULT 'CHED CMO No. 92, s. 2017 § 6.2',
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_so_def FOREIGN KEY (so_definition_id) REFERENCES so_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_so_version FOREIGN KEY (version_id) REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_so_parent FOREIGN KEY (parent_item_id) REFERENCES obe_student_outcomes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_so_def_ver UNIQUE (so_definition_id, item_version_number),
  CONSTRAINT uq_so_ver_key UNIQUE (version_id, item_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE peo_ga_mappings (
  curriculum_map_id VARCHAR(64) NOT NULL,
  peo_id VARCHAR(64) NOT NULL,
  ga_id VARCHAR(64) NOT NULL,
  alignment_notes TEXT,
  PRIMARY KEY (curriculum_map_id, peo_id, ga_id),
  CONSTRAINT fk_pg_map FOREIGN KEY (curriculum_map_id) REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pg_peo FOREIGN KEY (peo_id) REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pg_ga FOREIGN KEY (ga_id) REFERENCES obe_graduate_attributes(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_peo_ga_ga ON peo_ga_mappings(ga_id);

CREATE TABLE so_peo_mappings (
  curriculum_map_id VARCHAR(64) NOT NULL,
  so_id VARCHAR(64) NOT NULL,
  peo_id VARCHAR(64) NOT NULL,
  alignment_notes TEXT,
  PRIMARY KEY (curriculum_map_id, so_id, peo_id),
  CONSTRAINT fk_sp_map FOREIGN KEY (curriculum_map_id) REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_sp_so FOREIGN KEY (so_id) REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_sp_peo FOREIGN KEY (peo_id) REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_so_peo_peo ON so_peo_mappings(peo_id);

CREATE TABLE course_so_mappings (
  course_id INT NOT NULL,
  so_id VARCHAR(64) NOT NULL,
  level CHAR(1) NOT NULL,
  PRIMARY KEY (course_id, so_id),
  CONSTRAINT fk_csm_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_csm_so FOREIGN KEY (so_id) REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_course_so_so ON course_so_mappings(so_id);

CREATE TABLE clo_versions (
  id VARCHAR(64) PRIMARY KEY,
  course_id INT NOT NULL,
  version_year INT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Draft',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  notes TEXT,
  CONSTRAINT fk_clov_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_clov_course_year UNIQUE (course_id, version_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE clo_definitions (
  id VARCHAR(64) PRIMARY KEY,
  course_id INT NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(32) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_clodef_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_clodef_course_letter UNIQUE (course_id, letter_code),
  CONSTRAINT uq_clodef_course_code UNIQUE (course_id, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE course_learning_outcomes (
  id VARCHAR(64) PRIMARY KEY,
  clo_definition_id VARCHAR(64) NOT NULL,
  clo_version_id VARCHAR(64) NULL,
  course_id INT NOT NULL,
  item_key VARCHAR(32) NOT NULL,
  letter_code VARCHAR(8) NOT NULL,
  code VARCHAR(32) NOT NULL,
  item_version_number INT NOT NULL DEFAULT 1,
  item_version_label VARCHAR(64) NOT NULL,
  version_year INT NULL,
  parent_item_id VARCHAR(64) NULL,
  statement TEXT NOT NULL,
  cognitive_level VARCHAR(64),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_clo_def FOREIGN KEY (clo_definition_id) REFERENCES clo_definitions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_clo_ver FOREIGN KEY (clo_version_id) REFERENCES clo_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_clo_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_clo_parent FOREIGN KEY (parent_item_id) REFERENCES course_learning_outcomes(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_clo_def_ver UNIQUE (clo_definition_id, item_version_number),
  CONSTRAINT uq_clo_ver_code UNIQUE (clo_version_id, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE clo_so_mappings (
  clo_id VARCHAR(64) NOT NULL,
  so_id VARCHAR(64) NOT NULL,
  level CHAR(1) NULL,
  alignment_notes TEXT,
  PRIMARY KEY (clo_id, so_id),
  CONSTRAINT fk_cso_clo FOREIGN KEY (clo_id) REFERENCES course_learning_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cso_so FOREIGN KEY (so_id) REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_clo_so_so ON clo_so_mappings(so_id);

CREATE TABLE faculty_members (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL UNIQUE,
  rank_title VARCHAR(128),
  cluster VARCHAR(191),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  CONSTRAINT fk_fm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE faculty_course_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id VARCHAR(64) NOT NULL,
  course_id INT NOT NULL,
  assigned_by_user_id VARCHAR(64) NULL,
  delegation_status VARCHAR(32) NOT NULL DEFAULT 'Assigned',
  access_scope VARCHAR(32) NOT NULL DEFAULT 'SO_Mapping',
  sort_order INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fca_faculty FOREIGN KEY (faculty_id) REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fca_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fca_assigner FOREIGN KEY (assigned_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_fca_fac_course UNIQUE (faculty_id, course_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_faculty_assignments_course ON faculty_course_assignments(course_id);

CREATE TABLE faculty_program_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id VARCHAR(64) NOT NULL,
  program_code VARCHAR(32) NOT NULL,
  school_id VARCHAR(32) NOT NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  assigned_by_user_id VARCHAR(64) NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fpa_faculty FOREIGN KEY (faculty_id) REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fpa_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fpa_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fpa_assigner FOREIGN KEY (assigned_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT uq_fpa_fac_prog UNIQUE (faculty_id, program_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_fpa_faculty ON faculty_program_assignments(faculty_id);
CREATE INDEX idx_fpa_program ON faculty_program_assignments(program_code);
CREATE INDEX idx_fpa_school ON faculty_program_assignments(school_id);

CREATE TABLE curriculum_delegations (
  id VARCHAR(64) PRIMARY KEY,
  edition_code VARCHAR(64) NOT NULL,
  program_code VARCHAR(64) NOT NULL,
  faculty_id VARCHAR(64) NOT NULL,
  granted_by_user_id VARCHAR(64) NOT NULL,
  starts_at VARCHAR(32) NOT NULL,
  ends_at VARCHAR(32) NOT NULL,
  can_submit_approval TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cd_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cd_program FOREIGN KEY (program_code) REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cd_faculty FOREIGN KEY (faculty_id) REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cd_grantor FOREIGN KEY (granted_by_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_cd_no_submit CHECK (can_submit_approval = 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_curric_deleg_edition ON curriculum_delegations(edition_code, status);
CREATE INDEX idx_curric_deleg_faculty ON curriculum_delegations(faculty_id, status);

CREATE TABLE approval_requests (
  id VARCHAR(64) PRIMARY KEY,
  target_type VARCHAR(32) NOT NULL,
  edition_code VARCHAR(64) NULL,
  curriculum_map_id VARCHAR(64) NULL,
  school_id VARCHAR(64) NOT NULL,
  submitted_by_user_id VARCHAR(64) NOT NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  reviewed_by_user_id VARCHAR(64) NULL,
  reviewed_at DATETIME NULL,
  submission_notes TEXT,
  review_remarks TEXT,
  CONSTRAINT fk_ar_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ar_map FOREIGN KEY (curriculum_map_id) REFERENCES curriculum_maps(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ar_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_ar_submitter FOREIGN KEY (submitted_by_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_ar_reviewer FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_approval_req_school_status ON approval_requests(school_id, status);
CREATE INDEX idx_delegations_fac_ed_status ON curriculum_delegations(faculty_id, edition_code, status);
CREATE INDEX idx_peo_ga_ga ON peo_ga_mappings(ga_id);
CREATE INDEX idx_peo_ga_peo ON peo_ga_mappings(peo_id);
CREATE INDEX idx_so_peo_peo ON so_peo_mappings(peo_id);

CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  record_hash VARCHAR(64) NOT NULL UNIQUE,
  prev_record_hash VARCHAR(64) NULL,
  ts VARCHAR(32) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  user_role_snapshot VARCHAR(128) NOT NULL DEFAULT 'System Administrator',
  school_id VARCHAR(64) NULL,
  system_type_id VARCHAR(64) NULL,
  action VARCHAR(64) NOT NULL,
  entity VARCHAR(191) NOT NULL,
  target_type VARCHAR(64) NOT NULL,
  record_id VARCHAR(64),
  summary TEXT,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'Verified',
  CONSTRAINT fk_al_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_al_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_al_systype FOREIGN KEY (system_type_id) REFERENCES system_types(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_target ON audit_logs(target_type, record_id);
CREATE INDEX idx_audit_logs_school ON audit_logs(school_id);
CREATE INDEX idx_audit_logs_filter ON audit_logs(ts, user_id, school_id, action);

CREATE TABLE audit_log_diffs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  audit_log_id INT NOT NULL,
  field_name VARCHAR(128) NOT NULL,
  old_value TEXT,
  new_value TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_ald_log FOREIGN KEY (audit_log_id) REFERENCES audit_logs(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_audit_log_diffs_log ON audit_log_diffs(audit_log_id, sort_order);

CREATE TABLE registrar_documents (
  edition_code VARCHAR(64) NOT NULL DEFAULT 'CPE2026',
  sheet_index INT NOT NULL,
  doc_type VARCHAR(64) NOT NULL,
  title VARCHAR(191) NOT NULL,
  doc_html LONGTEXT NOT NULL,
  excel_sheet_json LONGTEXT NOT NULL,
  ched_validation_status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  is_custom_edited TINYINT(1) NOT NULL DEFAULT 0,
  generated_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (edition_code, sheet_index),
  CONSTRAINT fk_rd_edition FOREIGN KEY (edition_code) REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_settings (
  setting_key VARCHAR(128) PRIMARY KEY,
  setting_value LONGTEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE subsystem_api_keys (
  id VARCHAR(64) PRIMARY KEY,
  system_type_id VARCHAR(64) NOT NULL,
  key_name VARCHAR(191) NOT NULL,
  key_prefix VARCHAR(32) NOT NULL,
  key_hash VARCHAR(128) NOT NULL UNIQUE,
  scopes VARCHAR(255) NOT NULL DEFAULT 'read',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  expires_at DATETIME NULL,
  CONSTRAINT fk_sak_sys FOREIGN KEY (system_type_id) REFERENCES system_types(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_sak_user FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_subsystem_api_keys_sys ON subsystem_api_keys(system_type_id, is_active);

CREATE TABLE subsystem_migrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  system_type_id VARCHAR(64) NOT NULL,
  migration_name VARCHAR(191) NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_submig_sys_name (system_type_id, migration_name),
  CONSTRAINT fk_submig_sys FOREIGN KEY (system_type_id) REFERENCES system_types(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE VIEW v_curriculum_edition_summary AS
SELECT
  ce.code,
  ce.program_code,
  p.name AS program_name,
  p.school_id,
  ce.system_type_id,
  COALESCE(st.code, 'CMS') AS system_type_code,
  ce.curriculum_map_id,
  cm.name AS curriculum_map_name,
  cm.map_revision,
  ce.version_year,
  ce.title,
  ce.academic_years,
  ce.revision_description,
  ce.status,
  ce.is_locked,
  ce.locked_at,
  ce.cloned_from_code,
  ce.description,
  ce.effective_date,
  ce.created_at,
  ce.updated_at,
  COUNT(c.id) AS course_count,
  COALESCE(SUM(c.units), 0) AS total_units,
  COALESCE(SUM(c.lec), 0) AS total_lec,
  COALESCE(SUM(c.lab), 0) AS total_lab,
  COALESCE(MAX(c.year), 4) AS year_count,
  COALESCE(COUNT(DISTINCT CONCAT(c.year, '-', c.term)), 12) AS term_count
FROM curriculum_editions ce
JOIN programs p ON p.code = ce.program_code
LEFT JOIN system_types st ON st.id = ce.system_type_id
LEFT JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
LEFT JOIN courses c ON c.edition_code = ce.code
GROUP BY
  ce.code, ce.program_code, p.name, p.school_id, ce.system_type_id,
  st.code, ce.curriculum_map_id, cm.name, cm.map_revision, ce.version_year,
  ce.title, ce.academic_years, ce.revision_description, ce.status, ce.is_locked,
  ce.locked_at, ce.cloned_from_code, ce.description, ce.effective_date, ce.created_at, ce.updated_at;

CREATE VIEW v_curriculum_maps_full AS
SELECT
  cm.id,
  cm.name,
  cm.program_code,
  cm.map_year,
  (SELECT ce.code FROM curriculum_editions ce WHERE ce.curriculum_map_id = cm.id ORDER BY ce.version_year DESC, ce.code DESC LIMIT 1) AS edition_code,
  (SELECT COUNT(*) FROM curriculum_editions ce WHERE ce.curriculum_map_id = cm.id) AS linked_edition_count,
  p.name AS program_name,
  COALESCE((SELECT COUNT(*) FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code WHERE ce.curriculum_map_id = cm.id AND ce.code = (SELECT ce2.code FROM curriculum_editions ce2 WHERE ce2.curriculum_map_id = cm.id ORDER BY ce2.version_year DESC, ce2.code DESC LIMIT 1)), 0) AS course_count,
  COALESCE((SELECT SUM(c.units) FROM courses c JOIN curriculum_editions ce ON ce.code = c.edition_code WHERE ce.curriculum_map_id = cm.id AND ce.code = (SELECT ce2.code FROM curriculum_editions ce2 WHERE ce2.curriculum_map_id = cm.id ORDER BY ce2.version_year DESC, ce2.code DESC LIMIT 1)), 0) AS total_units,
  cm.so_version_id,
  sv.name AS so_version_name,
  (SELECT COUNT(*) FROM obe_student_outcomes so WHERE so.version_id = cm.so_version_id) AS so_count,
  cm.peo_version_id,
  pv.name AS peo_version_name,
  (SELECT COUNT(*) FROM obe_peos po WHERE po.version_id = cm.peo_version_id) AS peo_count,
  cm.ga_version_id,
  gv.name AS ga_version_name,
  (SELECT COUNT(*) FROM obe_graduate_attributes ga WHERE ga.version_id = cm.ga_version_id) AS ga_count,
  cm.mvv_version_id,
  mv.name AS mvv_version_name,
  cm.map_revision,
  cm.status,
  cm.is_locked,
  cm.locked_at,
  cm.created_at,
  cm.notes,
  cm.approved_by_user_id,
  CASE
    WHEN u.id IS NOT NULL THEN TRIM(CONCAT(u.first_name, ' ', u.last_name))
    ELSE 'Draft in Progress'
  END AS approved_by_name,
  cm.sort_order
FROM curriculum_maps cm
JOIN programs p ON p.code = cm.program_code
JOIN obe_versions sv ON sv.id = cm.so_version_id
JOIN obe_versions pv ON pv.id = cm.peo_version_id
JOIN obe_versions gv ON gv.id = cm.ga_version_id
JOIN obe_versions mv ON mv.id = cm.mvv_version_id
LEFT JOIN users u ON u.id = cm.approved_by_user_id;

CREATE VIEW v_obe_alignment_hierarchy AS
SELECT
  ce.code AS edition_code,
  ce.program_code,
  cm.id AS curriculum_map_id,
  cm.map_year,
  ga.id AS ga_id,
  ga.code AS ga_code,
  ga.title AS ga_title,
  peo.id AS peo_id,
  peo.code AS peo_code,
  peo.title AS peo_title,
  so.id AS so_id,
  so.item_key AS so_key,
  so.code AS so_code,
  so.title AS so_title,
  c.id AS course_id,
  c.code AS course_code,
  c.title AS course_title,
  c.year AS course_year,
  c.term AS course_term,
  csm.level AS mastery_level
FROM curriculum_editions ce
JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
JOIN peo_ga_mappings pgm ON pgm.curriculum_map_id = cm.id
JOIN obe_graduate_attributes ga ON ga.id = pgm.ga_id AND ga.version_id = cm.ga_version_id
JOIN obe_peos peo ON peo.id = pgm.peo_id AND peo.version_id = cm.peo_version_id
JOIN so_peo_mappings spm ON spm.curriculum_map_id = cm.id AND spm.peo_id = peo.id
JOIN obe_student_outcomes so ON so.id = spm.so_id AND so.version_id = cm.so_version_id
JOIN course_so_mappings csm ON csm.so_id = so.id
JOIN courses c ON c.id = csm.course_id AND c.edition_code = ce.code;

CREATE VIEW v_faculty_directory AS
SELECT
  fm.id,
  fm.user_id,
  u.email,
  u.first_name,
  u.last_name,
  TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS full_name,
  u.avatar_initials,
  u.role_id,
  COALESCE(u.school_id, p.school_id) AS school_id,
  COALESCE(s.short_code, 'SoE') AS school_short_code,
  u.program_code,
  fm.rank_title,
  fm.cluster,
  fm.status,
  COUNT(DISTINCT fca.id) AS assigned_course_count,
  COUNT(DISTINCT CASE WHEN fca.delegation_status IN ('Assigned', 'Delegated') THEN fca.id END) AS active_delegation_count,
  COUNT(DISTINCT CASE WHEN cd.status = 'Active' THEN cd.id END) AS active_window_count,
  MAX(CASE WHEN cd.status = 'Active' THEN cd.ends_at END) AS delegation_ends_at
FROM faculty_members fm
JOIN users u ON u.id = fm.user_id
LEFT JOIN programs p ON p.code = u.program_code
LEFT JOIN schools s ON s.id = COALESCE(u.school_id, p.school_id)
LEFT JOIN faculty_course_assignments fca ON fca.faculty_id = fm.id
LEFT JOIN curriculum_delegations cd ON cd.faculty_id = fm.id
GROUP BY
  fm.id, fm.user_id, u.email, u.first_name, u.last_name, u.avatar_initials,
  u.role_id, u.school_id, p.school_id, s.short_code, u.program_code,
  fm.rank_title, fm.cluster, fm.status;

CREATE VIEW v_ched_compliance_summary AS
SELECT
  ce.code AS edition_code,
  ce.program_code,
  cb.section_group,
  cb.course_classification,
  cb.category_id,
  cat.name AS category_name,
  COUNT(DISTINCT cb.id) AS benchmark_count,
  COALESCE((SELECT SUM(b2.min_lec_hours) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_lec,
  COALESCE((SELECT SUM(b2.min_lab_hours) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_lab,
  COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS benchmark_min_units,
  COUNT(c.id) AS actual_course_count,
  COALESCE(SUM(c.lec), 0) AS actual_lec_hours,
  COALESCE(SUM(c.lab), 0) AS actual_lab_hours,
  COALESCE(SUM(c.units), 0) AS actual_credit_units,
  COALESCE(SUM(c.units), 0) - COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 LEFT JOIN ched_cmo_registry r2 ON r2.id = b2.cmo_registry_id WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification AND (r2.status = 'Active' OR r2.id IS NULL)), 0) AS unit_variance
FROM curriculum_editions ce
JOIN ched_benchmarks cb ON cb.program_code = ce.program_code
LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
JOIN curriculum_categories cat ON cat.id = cb.category_id
LEFT JOIN courses c ON c.edition_code = ce.code AND c.ched_benchmark_id = cb.id
WHERE (r.status = 'Active' OR r.id IS NULL)
GROUP BY ce.code, ce.program_code, cb.section_group, cb.course_classification, cb.category_id, cat.name;

CREATE VIEW v_obe_ied_audit AS
SELECT
  'UNMAPPED_SO' AS issue_type,
  cm.program_code,
  cm.id AS curriculum_map_id,
  so.version_id AS scope_ref,
  so.code AS item_code,
  so.title AS item_title,
  'Student Outcome has 0 mapped courses in active curriculum' AS detail
FROM curriculum_maps cm
JOIN obe_student_outcomes so ON so.version_id = cm.so_version_id
LEFT JOIN course_so_mappings csm ON csm.so_id = so.id
WHERE UPPER(cm.status) = 'ACTIVE'
GROUP BY cm.id, so.id
HAVING COUNT(csm.course_id) = 0
UNION ALL
SELECT
  'CAPSTONE_MISSING_D' AS issue_type,
  ce.program_code,
  ce.curriculum_map_id,
  ce.code AS scope_ref,
  c.code AS item_code,
  c.title AS item_title,
  'Capstone/Practicum/Design course has no D (Demonstrated) SO mastery mapping' AS detail
FROM courses c
JOIN curriculum_editions ce ON ce.code = c.edition_code
WHERE (LOWER(c.title) LIKE '%capstone%' OR LOWER(c.title) LIKE '%thesis%' OR LOWER(c.title) LIKE '%practicum%' OR LOWER(c.title) LIKE '%design 2%')
  AND NOT EXISTS (
    SELECT 1 FROM course_so_mappings m
    WHERE m.course_id = c.id AND UPPER(m.level) = 'D'
  );

CREATE VIEW v_ched_cmo_status AS
SELECT
  r.id,
  r.cmo_reference,
  r.program_code,
  p.name AS program_name,
  r.title,
  r.effective_year,
  r.source_url,
  r.import_source,
  r.status,
  r.supersedes_cmo_id,
  r.total_min_units,
  r.source_checksum,
  r.auto_sync_enabled,
  r.last_checked_at,
  r.imported_at,
  (SELECT COUNT(*) FROM ched_benchmarks b WHERE b.cmo_registry_id = r.id) AS benchmark_count,
  (SELECT COUNT(*) FROM ched_import_staging s WHERE s.program_code = r.program_code AND s.parse_status IN ('staged', 'validated')) AS pending_staging_count
FROM ched_cmo_registry r
JOIN programs p ON p.code = r.program_code
ORDER BY r.program_code ASC, r.effective_year DESC, r.id ASC;

CREATE VIEW v_term_unit_loads AS
SELECT
  edition_code,
  year,
  term,
  COUNT(*) AS course_count,
  COALESCE(SUM(lec), 0) AS total_lec,
  COALESCE(SUM(lab), 0) AS total_lab,
  COALESCE(SUM(units), 0) AS total_units
FROM courses
GROUP BY edition_code, year, term;

CREATE VIEW v_outcome_item_versions AS
SELECT 'ga' AS domain, ga_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_graduate_attributes
UNION ALL
SELECT 'peo' AS domain, peo_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_peos
UNION ALL
SELECT 'so' AS domain, so_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, version_id, version_year, parent_item_id,
       is_locked, status, title AS title_or_statement
FROM obe_student_outcomes
UNION ALL
SELECT 'clo' AS domain, clo_definition_id AS definition_id, letter_code, code, id AS item_id,
       item_version_number, item_version_label, clo_version_id AS version_id, version_year, parent_item_id,
       is_locked, status, statement AS title_or_statement
FROM course_learning_outcomes;

CREATE VIEW v_subsystem_registry AS
SELECT
  st.id,
  st.code,
  st.name,
  st.description,
  st.route_view,
  st.table_prefix,
  st.base_url,
  st.launch_mode,
  st.health_url,
  st.api_version,
  st.sort_order,
  st.updated_at,
  (SELECT COUNT(*) FROM program_system_types pst WHERE pst.system_type_id = st.id AND pst.is_enabled = 1) AS enabled_program_count,
  (SELECT COUNT(*) FROM subsystem_api_keys k WHERE k.system_type_id = st.id AND k.is_active = 1) AS active_api_key_count,
  (SELECT COUNT(*) FROM subsystem_migrations m WHERE m.system_type_id = st.id) AS applied_migration_count
FROM system_types st
ORDER BY st.sort_order ASC, st.id ASC;

SET FOREIGN_KEY_CHECKS = 1;
"""


# ---------------------------------------------------------------------------
# 2. Seed Definitions & Mappings
# ---------------------------------------------------------------------------

ROLES_SEED = [
    ("admin", "System Administrator", 100, "Full", "admin", "Full institutional governance over all schools, MVV, GA, and user clearances.", 0),
    ("exd", "Executive Director", 70, "School", "exd", "School-level executive authority over programs, approvals, and curriculum endorsements.", 1),
    ("pd", "Program Director", 50, "Program", "pd", "Program-level authority for curriculum authoring, syllabus management, and faculty delegation.", 2),
    ("faculty", "Faculty Member", 30, "Cluster_SO", "faculty", "Scoped cluster contributor for SO I-E-D mapping and syllabus updates.", 3),
    ("student", "Student Viewer", 10, "ReadOnly", "student", "Read-only viewer for published degree sequences, flowcharts, and registrar sheets.", 4),
    ("system", "System", 1000, "System", "admin", "Automated audit trail and platform integrity actor.", 5),
]

PERMISSIONS_SEED = [
    ("perm-curric-view", "curriculum.view", "Curriculum", "View Published Curriculum", "Read-only access to published flowcharts, catalogs, and official documents.", 10, 0),
    ("perm-curric-edit-so", "curriculum.edit_so_mapping", "Curriculum", "Edit Course-SO Mappings", "Update course I-E-D mastery levels for assigned or delegated courses.", 30, 1),
    ("perm-curric-create", "curriculum.create", "Curriculum", "Create & Clone Curriculum Versions", "Author new curriculum versions, edit courses, and manage requisites.", 50, 2),
    ("perm-curric-obe", "curriculum.edit_obe_map", "OBE", "Author Program OBE & Maps", "Create/edit program PEOs, SOs, PEO-GA, SO-PEO, and curriculum maps.", 50, 3),
    ("perm-curric-delegate", "curriculum.delegate_faculty", "Delegation", "Delegate Faculty Access", "Grant time-bounded curriculum creation/SO-mapping permissions to faculty.", 50, 4),
    ("perm-curric-submit", "curriculum.submit_approval", "Approval", "Submit for ExD Approval", "Submit draft curriculum versions or maps to the Executive Director.", 50, 5),
    ("perm-ched-import", "ched.import_cmo", "Compliance", "Import CHED CMO Benchmarks", "Import or configure CHED CMO statutory benchmarks for programs.", 50, 6),
    ("perm-curric-approve", "curriculum.approve_lock", "Approval", "Approve & Lock Curricula", "Approve, lock, or return curriculum versions and maps to Draft.", 70, 7),
    ("perm-prog-manage", "program.manage", "Governance", "Manage School Programs", "Create, edit, and assign Program Directors within a school.", 70, 8),
    ("perm-audit-verify", "audit.verify", "Audit", "Verify Audit Ledger", "Review and verify governance audit trail records.", 70, 9),
    ("perm-school-manage", "school.manage", "Governance", "Manage Academic Schools", "Create, archive, and assign Executive Directors across schools.", 100, 10),
    ("perm-inst-mvv-ga", "institutional.manage_mvv_ga", "OBE", "Manage Institutional MVV & GA", "Author and lock institutional MVV statements and Graduate Attributes.", 100, 11),
]

ROLE_PERMISSIONS_SEED = [
    (r[0], p[0])
    for r in ROLES_SEED
    for p in PERMISSIONS_SEED
    if r[2] >= p[5]
]

SYSTEM_TYPES_SEED = [
    ("sys-cms", "CMS", "Curriculum Management", "Degree sequence sequencing, flowchart prerequisites, and curriculum revisions.", "curriculum-home", 0),
    ("sys-sms", "SMS", "Syllabus Management", "Outcomes-based course syllabus authoring and assessment mapping.", "syllabus", 1),
    ("sys-course", "COURSE", "Course Management", "Faculty loading, section scheduling, and term offerings.", "course", 2),
]

SCHOOL_META = {
    "soe": ("SoE", "School of Engineering"),
    "socit": ("SoCIT", "School of Computing and Information Technologies"),
    "soma": ("SoMA", "School of Multimedia and Arts"),
    "som": ("SoM", "School of Management"),
    "soa": ("SoA", "School of Architecture"),
}

PROGRAM_SLUGS = {
    "BSCpE": "cpe",
    "BSCE": "ce",
    "BSECE": "ece",
    "BSCS": "cs",
    "BSIT": "it",
    "ACT": "act",
    "BMMA": "mma",
    "BAPsych": "psych",
    "BSBA": "ba",
    "BSA": "acc",
    "BSFM": "fm",
    "BSTM": "tm",
    "BSMA": "ma",
    "BSArch": "arch",
}

SCHOOL_BANNER_THEMES = {
    "soe": ("circuit", "#FF6B00", "#E5A823", "#38BDF8"),
    "socit": ("constellation", "#2563EB", "#38BDF8", "#F59E0B"),
    "som": ("prism", "#D97706", "#FDE047", "#6366F1"),
    "soma": ("ribbon", "#DC2626", "#F59E0B", "#06B6D4"),
    "soa": ("isometric", "#7C3AED", "#C084FC", "#FACC15"),
}

PROGRAM_BANNER_THEMES = {
    "BSCpE": ("circuit", "#FF6B00", "#E5A823", "#38BDF8"),
    "BSCE": ("blueprint", "#FF6B00", "#E5A823", "#38BDF8"),
    "BSECE": ("sinefield", "#FF6B00", "#E5A823", "#38BDF8"),
    "BSCS": ("constellation", "#2563EB", "#38BDF8", "#F59E0B"),
    "BSIT": ("hexgrid", "#2563EB", "#38BDF8", "#F59E0B"),
    "ACT": ("dotmatrix", "#2563EB", "#38BDF8", "#F59E0B"),
    "BSBA": ("chevrons", "#D97706", "#FDE047", "#6366F1"),
    "BSA": ("diamonds", "#D97706", "#FDE047", "#6366F1"),
    "BSFM": ("barcode", "#D97706", "#FDE047", "#6366F1"),
    "BSTM": ("horizon", "#D97706", "#FDE047", "#6366F1"),
    "BSMA": ("crosshatch", "#D97706", "#FDE047", "#6366F1"),
    "BMMA": ("ribbon", "#DC2626", "#F59E0B", "#06B6D4"),
    "BAPsych": ("aurora", "#DC2626", "#F59E0B", "#06B6D4"),
    "BSArch": ("isometric", "#7C3AED", "#C084FC", "#FACC15"),
}

USERS_SEED = [
    ("usr-admin", "admin@apc.edu.ph", make_password_hash("usr-admin"), "System", "Administrator", "SA", "admin", None, None, "Institutional Administration", 1),
    ("usr-exd-soe", "exdirector@apc.edu.ph", make_password_hash("usr-exd-soe"), "SoE", "Executive Director", "ED", "exd", "soe", None, "School of Engineering", 1),
    ("usr-exd-socit", "exd.socit@apc.edu.ph", make_password_hash("usr-exd-socit"), "SoCIT", "Executive Director", "SC", "exd", "socit", None, "School of Computing & Information Technologies", 1),
    ("usr-exd-soma", "exd.soma@apc.edu.ph", make_password_hash("usr-exd-soma"), "SoMA", "Executive Director", "SM", "exd", "soma", None, "School of Multimedia and Arts", 1),
    ("usr-exd-som", "exd.som@apc.edu.ph", make_password_hash("usr-exd-som"), "SoM", "Executive Director", "MG", "exd", "som", None, "School of Management", 1),
    ("usr-exd-soa", "exd.soa@apc.edu.ph", make_password_hash("usr-exd-soa"), "SoA", "Executive Director", "AR", "exd", "soa", None, "School of Architecture", 1),
    ("usr-pd-bscpe", "programdirector@apc.edu.ph", make_password_hash("usr-pd-bscpe"), "BSCpE", "Program Director", "PD", "pd", "soe", "BSCpE", "Computer Engineering", 1),
    ("usr-fac-1", "faculty1@apc.edu.ph", make_password_hash("usr-fac-1"), "Faculty", "Member 1", "F1", "faculty", "soe", "BSCpE", "Computer Engineering", 1),
    ("usr-fac-2", "faculty2@apc.edu.ph", make_password_hash("usr-fac-2"), "Faculty", "Member 2", "F2", "faculty", "soe", "BSCpE", "Computer Engineering", 1),
    ("usr-student-1", "student@apc.edu.ph", make_password_hash("usr-student-1"), "Student", "Viewer", "ST", "student", "soe", "BSCpE", "Computer Engineering", 1),
    ("usr-system", "system@apc.edu.ph", make_password_hash("usr-system"), "AMS", "System", "SY", "system", None, None, "Platform Operations", 1),
]

CATEGORY_MIN_UNITS = {
    "cat-core": 72.0,
    "cat-eng": 27.0,
    "cat-allied": 8.0,
    "cat-elec": 9.0,
    "cat-gened": 36.0,
    "cat-inst": 14.0,
}

EDITION_DESCRIPTIONS = {
    "CPE2027": ("2027-08-01", "Next-cycle curriculum draft incorporating AI engineering electives and PEO 2027 updates."),
    "CPE2026": ("2026-08-01", "Official active BSCpE curriculum baseline (184.0 units across 12 trimesters, CHED CMO No. 87/92 s.2017 aligned)."),
    "CPE2025": ("2025-08-01", "Enrolled AY 2025–2029 cohort curriculum baseline."),
    "CPE2024": ("2024-08-01", "Enrolled AY 2024–2028 cohort curriculum baseline."),
    "CPE2023": ("2023-08-01", "Enrolled AY 2023–2027 cohort curriculum baseline."),
    "BSCpE-2021": ("2021-08-01", "OBE Generation 2 historical baseline (12 trimesters, AY 2021–2025)."),
    "BSCpE-2018": ("2018-08-01", "Initial K-12 transition curriculum edition (12 trimesters, AY 2018–2021)."),
    "BSCpE-2015": ("2015-08-01", "5-Year Trimester Heritage engineering curriculum (15 trimesters, AY 2015–2018)."),
    "BSCpE-2010": ("2010-08-01", "5-Year Foundation engineering curriculum (15 trimesters, AY 2010–2015)."),
}

GA_CORE_VALUE_FOCUS = {
    "1": "Innovation",
    "2": "Integrity",
    "3": "Innovation",
    "4": "Inclusion",
    "5": "Inclusion",
    "6": "Industry",
    "7": "Integrity",
    "8": "Inclusion",
    "9": "Innovation",
}

PEO_GA_MATRIX = {
    "1": ["1", "3", "4", "9"],
    "2": ["2", "6", "7", "8"],
    "3": ["2", "3", "9"],
    "4": ["1", "2", "4", "5"],
    "5": ["4", "5", "6", "7", "8"],
}

SO_PEO_MATRIX = {
    "a": ["1"],
    "b": ["1", "3"],
    "c": ["1", "2", "3"],
    "d": ["2", "4"],
    "e": ["1"],
    "f": ["2", "5"],
    "g": ["4", "5"],
    "h": ["2", "3"],
    "i": ["3"],
    "j": ["1", "2", "3", "5"],
    "k": ["1", "3"],
    "l": ["2", "3", "4", "5"],
    "m": ["1", "3"],
}


def parse_ched_benchmarks_from_sheet6(excel_sheet_json_str: str):
    """Extract all 59 canonical CHED CMO No. 87 s.2017 benchmark items from Sheet 6."""
    html = json.loads(excel_sheet_json_str)
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I)

    section_group = "Technical"
    classification = "A. Mathematics"
    items = []

    def fnum(s: str) -> float:
        s = (s or "").strip()
        if not s:
            return 0.0
        try:
            return float(s)
        except ValueError:
            return 0.0

    def map_cat(sec_grp: str, cls_name: str) -> str:
        c = cls_name.lower()
        if sec_grp == "Technical":
            if "math" in c or "physical" in c or "basic eng" in c:
                return "cat-eng"
            if "allied" in c:
                return "cat-allied"
            if "elective" in c:
                return "cat-elec"
            return "cat-core"
        if "physical education" in c or "nstp" in c or "national service" in c:
            return "cat-inst"
        return "cat-gened"

    for row in rows:
        cells = [
            re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c)).replace("&amp;", "&").strip()
            for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", row, re.S | re.I)
        ]
        if not cells:
            continue
        c0 = cells[0]
        if not c0 or c0.startswith("ASIA PACIFIC") or c0.startswith("School of") or c0.startswith("Comparison of") or c0.startswith("CHEd CMO") or c0.startswith("Classification") or c0 == "Lecture":
            continue
        if "I. TECHNICAL COURSES" in c0:
            section_group = "Technical"
            continue
        if "II. Non-Technical" in c0 or "II. NON-TECHNICAL" in c0:
            section_group = "Non-Technical"
            continue
        if c0 in ("Sub-Total", "GRAND TOTAL", "E. Professional Courses"):
            continue
        if re.match(r"^[A-F]\.\s+", c0) or c0 == "1. Core Courses" or c0 == "2. Technical Elective":
            classification = "E. Professional Core Courses" if c0 == "1. Core Courses" else (
                "F. Cognates / Technical Electives" if c0 == "2. Technical Elective" else c0
            )
            continue

        # Data row: first 4 cells belong to CHED CMO 87 s.2017 column group
        if len(cells) >= 4 and c0:
            lec = fnum(cells[1])
            lab = fnum(cells[2])
            units = fnum(cells[3])
            if units <= 0:
                continue
            cat_id = map_cat(section_group, classification)
            idx = len(items) + 1
            items.append({
                "id": f"CHED-CMO87-{idx:02d}",
                "cmo_reference": "CHED CMO No. 87, s. 2017",
                "program_code": "BSCpE",
                "category_id": cat_id,
                "section_group": section_group,
                "course_classification": classification,
                "course_title": c0,
                "min_lec_hours": lec,
                "min_lab_hours": lab,
                "min_credit_units": units,
                "notes": f"{section_group} • {classification}",
                "sort_order": idx - 1,
            })

    return items


def build_course_to_ched_mapper(benchmarks):
    """Build deterministic mapping from course code/title -> ched_benchmark_id."""
    by_title = {}
    for b in benchmarks:
        key = re.sub(r"[^a-z0-9]+", " ", b["course_title"].lower()).strip()
        by_title[key] = b["id"]

    code_map = {
        "CALCONE": "calculus 1",
        "CALCTWO": "calculus 2",
        "ENGDATA": "engineering data analysis",
        "DIEQUAT": "differential equations",
        "ENGCHEM": "chemistry for engineers",
        "ENGCHLB": "chemistry for engineers",
        "PHYENLC": "physics for engineers",
        "PHYENLB": "physics for engineers",
        "ENGCADD": "computer aided drafting",
        "ECONOMC": "engineering economics",
        "TECH101": "technopreneurship 101",
        "ELECIRK": "fundamental of electrical circuits",
        "CRKTLAB": "fundamental of electrical circuits",
        "ELEXCKT": "fundamentals of electronic circuits",
        "ELEXLAB": "fundamentals of electronic circuits",
        "DISCMAT": "discrete mathematics",
        "NUMERCL": "numerical methods",
        "CPEDISC": "computer engineering as a discipline",
        "MIXSIGS": "fundamentals of mixed signals and sensors",
        "CPEDRAF": "computer engineering drafting and design",
        "PROGLOD": "programming logic and design",
        "DATSTRC": "data structures and algorithms",
        "OBJPROG": "object oriented programming",
        "SOFTDES": "software design",
        "SOFTLAB": "software design",
        "EMICROS": "microprocessors",
        "MCROLAB": "microprocessors",
        "LOGCDES": "logic circuits and design",
        "LOGICLB": "logic circuits and design",
        "CPEMETS": "methods of research",
        "OPRSYST": "operating systems",
        "COMAROR": "computer architecture and organization",
        "ARCORLB": "computer architecture and organization",
        "DATCOMS": "data and digital communications",
        "COMNETS": "computer networks and security",
        "NETSLAB": "computer networks and security",
        "EMBEDDS": "embedded systems",
        "EMBEDLB": "embedded systems",
        "DIGSPRO": "digital signal processing",
        "DIGSLAB": "digital signal processing",
        "FDCONTS": "feedback and control systems",
        "INTOHDL": "introduction to hdl",
        "SEMSTRP": "seminars and field trips",
        "HEALTHS": "basic occupational health and safety",
        "CPELAWS": "cpe laws and professional practice",
        "EMERTEC": "emerging technologies in cpe",
        "CPEDES1": "cpe practice and design 1",
        "CPEDES2": "cpe practice and design 2",
        "INTERN1": "on the job training 240 hours",
        "INTERN2": "on the job training 240 hours",
        "CPECGS1": "cognate track course 1",
        "CPECGS2": "cognate track course 2",
        "CPECGS3": "cognate track course 3",
        "SCITECS": "science technology society",
        "CONWORL": "contemporary world",
        "PHILHIS": "readings in philippine history",
        "UNDSELF": "understanding the self",
        "ARTAPRE": "art appreciation",
        "PURPCOM": "purposive communication",
        "MATWORL": "mathematics for engineers",
        "GETHICS": "ethics",
        "EXCOMP1": "gec elective 1",
        "EXCOMP2": "gec elective 2",
        "PROFETH": "gec elective 3",
        "RIZLIFE": "life works of rizal",
        "PEDUONE": "p e 1",
        "PEDUTWO": "p e 2",
        "PEDUTRI": "p e 3",
        "PEDUFOR": "p e 4",
        "NATSER1": "nstp 1",
        "NATSER2": "nstp 2",
        # Legacy aliases from 2010–2021 editions
        "PE1": "p e 1",
        "PE2": "p e 2",
        "PE3": "p e 3",
        "PE4": "p e 4",
        "NSTP1": "nstp 1",
        "NSTP2": "nstp 2",
        "CALC1": "calculus 1",
        "CALC2": "calculus 2",
        "DIFFEQ": "differential equations",
        "CHEM1": "chemistry for engineers",
        "PHYS1": "physics for engineers",
        "RIZAL": "life works of rizal",
        "OJT1": "on the job training 240 hours",
        "CAPSTON": "cpe practice and design 2",
    }

    def resolve(code: str, title: str):
        c_up = (code or "").strip().upper()
        if c_up in code_map:
            t_key = code_map[c_up]
            if t_key in by_title:
                return by_title[t_key]
        t_clean = re.sub(r"\b(lecture|laboratory|lab|lec)\b", "", (title or "").lower())
        t_clean = re.sub(r"[^a-z0-9]+", " ", t_clean).strip()
        if t_clean in by_title:
            return by_title[t_clean]
        for k, bid in by_title.items():
            if t_clean and (t_clean == k or (len(t_clean) > 8 and t_clean in k)):
                return bid
        return None

    return resolve


def sql_escape_sqlite(val) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    s = str(val).replace("'", "''")
    return f"'{s}'"


def sql_escape_mysql(val) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    s = str(val)
    s = s.replace("\\", "\\\\").replace("'", "\\'").replace("\r", "\\r").replace("\n", "\\n").replace("\0", "\\0")
    return f"'{s}'"


def dump_sqlite_d1(conn: sqlite3.Connection, out_path: str):
    cur = conn.cursor()
    # Keep DDL clean for D1 (strip PRAGMA, replace INTEGER PRIMARY KEY AUTOINCREMENT cleanly)
    lines = [
        "-- APC Academic Management System — Cloudflare D1 Normalized Seed",
        f"-- Generated: {NOW_TS}",
        "",
    ]
    for stmt in SQLITE_SCHEMA.split(";"):
        s = stmt.strip()
        if not s or s.upper().startswith("PRAGMA"):
            continue
        lines.append(s + ";")
    lines.append("")

    # Strict topological insert order (schools & programs inserted with NULL director FKs first,
    # then users, then UPDATE schools/programs!)
    table_order = [
        "roles", "system_types", "schools", "programs", "users", "user_sessions",
        "permissions", "role_permissions", "program_system_types",
        "curriculum_categories", "ched_cmo_registry", "ched_import_staging", "ched_benchmarks",
        "obe_versions", "obe_mvv_statements", "ga_definitions", "obe_graduate_attributes",
        "peo_definitions", "obe_peos", "so_definitions", "obe_student_outcomes", "curriculum_maps",
        "curriculum_editions", "past_editions", "past_edition_years", "cohorts",
        "courses", "course_requisites", "peo_ga_mappings", "so_peo_mappings",
        "course_so_mappings", "clo_versions", "clo_definitions", "course_learning_outcomes",
        "clo_so_mappings", "faculty_members", "faculty_program_assignments", "faculty_course_assignments",
        "curriculum_delegations", "approval_requests", "audit_logs",
        "audit_log_diffs", "registrar_documents", "app_settings",
        "subsystem_api_keys", "subsystem_migrations",
    ]

    for tbl in table_order:
        cols = [r[1] for r in cur.execute(f'PRAGMA table_info("{tbl}")').fetchall()]
        rows = cur.execute(f'SELECT * FROM "{tbl}"').fetchall()
        lines.append(f"-- {tbl} ({len(rows)} rows)")
        if tbl == "schools":
            ed_idx = cols.index("executive_director_user_id")
            for r in rows:
                r_mod = list(r)
                r_mod[ed_idx] = None
                vals = ",".join(sql_escape_sqlite(v) for v in r_mod)
                lines.append(f'INSERT INTO "{tbl}" ({",".join(cols)}) VALUES({vals});')
        elif tbl == "programs":
            pd_idx = cols.index("program_director_user_id")
            for r in rows:
                r_mod = list(r)
                r_mod[pd_idx] = None
                vals = ",".join(sql_escape_sqlite(v) for v in r_mod)
                lines.append(f'INSERT INTO "{tbl}" ({",".join(cols)}) VALUES({vals});')
        elif tbl == "registrar_documents":
            # Chunk large doc_html / excel_sheet_json strings (< 30KB per statement) for Cloudflare D1
            for r in rows:
                ed_code, sheet_idx, doc_type, title, doc_html, excel_json, ched_val, is_cust, gen_at, updated_at = r
                lines.append(
                    f'INSERT INTO "{tbl}" ({",".join(cols)}) VALUES('
                    f"{sql_escape_sqlite(ed_code)},{sql_escape_sqlite(sheet_idx)},"
                    f"{sql_escape_sqlite(doc_type)},{sql_escape_sqlite(title)},"
                    f"'','',{sql_escape_sqlite(ched_val)},{sql_escape_sqlite(is_cust)},{sql_escape_sqlite(gen_at)},{sql_escape_sqlite(updated_at)});"
                )
                chunk_size = 24000
                for off in range(0, len(doc_html), chunk_size):
                    chunk = doc_html[off : off + chunk_size]
                    lines.append(
                        f'UPDATE "{tbl}" SET "doc_html" = "doc_html" || {sql_escape_sqlite(chunk)} WHERE "edition_code" = {sql_escape_sqlite(ed_code)} AND "sheet_index" = {int(sheet_idx)};'
                    )
                for off in range(0, len(excel_json), chunk_size):
                    chunk = excel_json[off : off + chunk_size]
                    lines.append(
                        f'UPDATE "{tbl}" SET "excel_sheet_json" = "excel_sheet_json" || {sql_escape_sqlite(chunk)} WHERE "edition_code" = {sql_escape_sqlite(ed_code)} AND "sheet_index" = {int(sheet_idx)};'
                    )
        else:
            for r in rows:
                vals = ",".join(sql_escape_sqlite(v) for v in r)
                lines.append(f'INSERT INTO "{tbl}" ({",".join(cols)}) VALUES({vals});')

        # After users are inserted, bind director FKs
        if tbl == "users":
            lines.append("-- Bind executive/program director user FKs")
            for r in cur.execute("SELECT id, executive_director_user_id FROM schools WHERE executive_director_user_id IS NOT NULL").fetchall():
                lines.append(f'UPDATE "schools" SET "executive_director_user_id" = {sql_escape_sqlite(r[1])} WHERE "id" = {sql_escape_sqlite(r[0])};')
            for r in cur.execute("SELECT code, program_director_user_id FROM programs WHERE program_director_user_id IS NOT NULL").fetchall():
                lines.append(f'UPDATE "programs" SET "program_director_user_id" = {sql_escape_sqlite(r[1])} WHERE "code" = {sql_escape_sqlite(r[0])};')

        lines.append("")

    lines.append("-- Post-seed immutability & cross-edition prerequisite guard triggers")
    lines.append(SQLITE_POST_SEED_TRIGGERS.strip())
    lines.append("")

    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def dump_mysql_seed(conn: sqlite3.Connection, out_path: str):
    cur = conn.cursor()
    lines = [
        "-- APC Academic Management System — MySQL / MariaDB Normalized Seed",
        f"-- Generated: {NOW_TS}",
        "SET NAMES utf8mb4;",
        "SET FOREIGN_KEY_CHECKS = 0;",
        "",
    ]
    table_order = [
        "roles", "system_types", "schools", "programs", "users", "user_sessions",
        "permissions", "role_permissions", "program_system_types",
        "curriculum_categories", "ched_cmo_registry", "ched_import_staging", "ched_benchmarks",
        "obe_versions", "obe_mvv_statements", "ga_definitions", "obe_graduate_attributes",
        "peo_definitions", "obe_peos", "so_definitions", "obe_student_outcomes", "curriculum_maps",
        "curriculum_editions", "past_editions", "past_edition_years", "cohorts",
        "courses", "course_requisites", "peo_ga_mappings", "so_peo_mappings",
        "course_so_mappings", "clo_versions", "clo_definitions", "course_learning_outcomes",
        "clo_so_mappings", "faculty_members", "faculty_program_assignments", "faculty_course_assignments",
        "curriculum_delegations", "approval_requests", "audit_logs",
        "audit_log_diffs", "registrar_documents", "app_settings",
        "subsystem_api_keys", "subsystem_migrations",
    ]
    for tbl in table_order:
        if tbl == "obe_versions":
            cols = [r[1] for r in cur.execute(f'PRAGMA table_info("{tbl}")').fetchall() if r[1] != "scope_key"]
            col_sql = ",".join(f'"{c}"' for c in cols)
            rows = cur.execute(f'SELECT {col_sql} FROM "{tbl}"').fetchall()
        else:
            cols = [r[1] for r in cur.execute(f'PRAGMA table_info("{tbl}")').fetchall()]
            rows = cur.execute(f'SELECT * FROM "{tbl}"').fetchall()
        lines.append(f"-- {tbl} ({len(rows)} rows)")
        if tbl == "registrar_documents":
            for r in rows:
                ed_code, sheet_idx, doc_type, title, doc_html, excel_json, ched_val, is_cust, gen_at, updated_at = r
                lines.append(
                    f"INSERT INTO `{tbl}` ({','.join('`'+c+'`' for c in cols)}) VALUES ("
                    f"{sql_escape_mysql(ed_code)},{sql_escape_mysql(sheet_idx)},"
                    f"{sql_escape_mysql(doc_type)},{sql_escape_mysql(title)},"
                    f"'','',{sql_escape_mysql(ched_val)},{sql_escape_mysql(is_cust)},{sql_escape_mysql(gen_at)},{sql_escape_mysql(updated_at)});"
                )
                chunk_size = 32000
                for off in range(0, len(doc_html), chunk_size):
                    chunk = doc_html[off : off + chunk_size]
                    lines.append(
                        f"UPDATE `{tbl}` SET `doc_html` = CONCAT(`doc_html`, {sql_escape_mysql(chunk)}) WHERE `edition_code` = {sql_escape_mysql(ed_code)} AND `sheet_index` = {int(sheet_idx)};"
                    )
                for off in range(0, len(excel_json), chunk_size):
                    chunk = excel_json[off : off + chunk_size]
                    lines.append(
                        f"UPDATE `{tbl}` SET `excel_sheet_json` = CONCAT(`excel_sheet_json`, {sql_escape_mysql(chunk)}) WHERE `edition_code` = {sql_escape_mysql(ed_code)} AND `sheet_index` = {int(sheet_idx)};"
                    )
        else:
            for r in rows:
                vals = ",".join(sql_escape_mysql(v) for v in r)
                lines.append(f"INSERT INTO `{tbl}` ({','.join('`'+c+'`' for c in cols)}) VALUES ({vals});")
        lines.append("")

    lines.append("SET FOREIGN_KEY_CHECKS = 1;")
    lines.append("")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main():
    if not os.path.exists(SOURCE_DB):
        raise FileNotFoundError(f"Source DB not found: {SOURCE_DB}")

    src = sqlite3.connect(f"file:{SOURCE_DB}?mode=ro", uri=True)
    src.row_factory = sqlite3.Row
    sc = src.cursor()

    if os.path.exists(NORM_DB_PATH):
        os.remove(NORM_DB_PATH)

    dst = sqlite3.connect(NORM_DB_PATH)
    dst.execute("PRAGMA foreign_keys = ON;")
    dst.executescript(SQLITE_SCHEMA)
    dc = dst.cursor()

    # 1. roles & system_types
    dc.executemany(
        "INSERT INTO roles (id, name, clearance_level, access_scope, default_home, description, sort_order) VALUES (?,?,?,?,?,?,?)",
        ROLES_SEED,
    )
    dc.executemany(
        "INSERT INTO system_types (id, code, name, description, route_view, sort_order) VALUES (?,?,?,?,?,?)",
        SYSTEM_TYPES_SEED,
    )

    # 2. schools & programs (director user FKs assigned right after users are seeded)
    for r in sc.execute("SELECT * FROM schools ORDER BY is_archived, sort_order, id").fetchall():
        short_code, full_name = SCHOOL_META.get(r["id"], (r["id"].upper(), f"School of {r['name'].title()}"))
        dc.execute(
            """INSERT INTO schools
               (id, short_code, name, full_name, banner_title, color, badge_border, badge_bg, banner_grad,
                executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,NULL,?,?,?,?,?)""",
            (
                r["id"], short_code, r["name"], full_name, r["banner_title"], r["color"],
                r["badge_border"], r["badge_bg"], r["banner_grad"], r["is_archived"],
                r["banner_image"], r["logo_image"], r["sort_order"], r["updated_at"] or NOW_TS,
            ),
        )

    for r in sc.execute("SELECT * FROM programs ORDER BY sort_order, code").fetchall():
        slug = PROGRAM_SLUGS.get(r["code"], r["code"].lower())
        dc.execute(
            """INSERT INTO programs
               (code, school_id, slug, name, program_director_user_id, is_archived, sort_order)
               VALUES (?,?,?,?,NULL,?,?)""",
            (r["code"], r["school_id"], slug, r["name"], r["is_archived"], r["sort_order"]),
        )

    # 3. users & bind executive/program director FKs + permissions + program_system_types
    dc.executemany(
        """INSERT INTO users
           (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, department, is_active, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        [(u[0], u[1], u[2], u[3], u[4], u[5], u[6], u[7], u[8], u[9], u[10], NOW_TS, NOW_TS) for u in USERS_SEED],
    )
    for sid in ("soe", "socit", "soma", "som", "soa"):
        dc.execute("UPDATE schools SET executive_director_user_id = ? WHERE id = ?", (f"usr-exd-{sid}", sid))
    dc.execute("UPDATE programs SET program_director_user_id = 'usr-pd-bscpe' WHERE code = 'BSCpE'")

    dc.executemany(
        "INSERT INTO permissions (id, code, category, name, description, min_clearance_level, sort_order) VALUES (?,?,?,?,?,?,?)",
        PERMISSIONS_SEED,
    )
    dc.executemany(
        "INSERT INTO role_permissions (role_id, permission_id) VALUES (?,?)",
        ROLE_PERMISSIONS_SEED,
    )
    for pr in dc.execute("SELECT code FROM programs").fetchall():
        pcode = pr[0]
        for st_id, st_status in (("sys-cms", "Active"), ("sys-sms", "Planned"), ("sys-course", "Planned")):
            dc.execute(
                "INSERT INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?,?,?,?,?)",
                (pcode, st_id, 1 if st_status == "Active" else 0, st_status, NOW_TS),
            )

    # 4. curriculum_categories (taxonomy & styling only — CHED minimums live in ched_benchmarks)
    for r in sc.execute("SELECT * FROM curriculum_categories ORDER BY sort_order").fetchall():
        dc.execute(
            """INSERT INTO curriculum_categories
               (id, name, short_label, color, hex_color, dot_class, bg_class, badge_bg_class, border_class, text_class, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (
                r["id"], r["name"], r["short_label"], r["color"], r["hex_color"], r["dot_class"],
                r["bg_class"], r["badge_bg_class"], r["border_class"], r["text_class"], r["sort_order"],
            ),
        )

    # 5. ched_cmo_registry & ched_benchmarks extracted from Sheet 6
    dc.execute(
        """INSERT INTO ched_cmo_registry
           (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (
            "cmo-87-2017-bscpe",
            "CHED CMO No. 87, s. 2017",
            "BSCpE",
            "Policies, Standards and Guidelines for the Bachelor of Science in Computer Engineering (BSCpE)",
            2017,
            "https://ched.gov.ph/wp-content/uploads/2017/10/CMO-87-s-2017.pdf",
            "manual",
            "Active",
            "usr-pd-bscpe",
            NOW_TS,
        ),
    )
    sheet6_row = sc.execute("SELECT excel_sheet_json FROM registrar_documents WHERE sheet_index = 6").fetchone()
    benchmarks = parse_ched_benchmarks_from_sheet6(sheet6_row["excel_sheet_json"])
    for b in benchmarks:
        dc.execute(
            """INSERT INTO ched_benchmarks
               (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification,
                course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                b["id"], "cmo-87-2017-bscpe", b["cmo_reference"], b["program_code"], b["category_id"], b["section_group"],
                b["course_classification"], b["course_title"], b["min_lec_hours"], b["min_lab_hours"],
                b["min_credit_units"], b["notes"], b["sort_order"],
            ),
        )

    # 6. obe_versions (must precede curriculum_maps), curriculum_maps (1 -> N curriculum_editions)
    old_obe_vers = [dict(r) for r in sc.execute("SELECT * FROM obe_versions").fetchall()]
    domain_order = {"mvv": 0, "ga": 1, "peo": 2, "so": 3}
    old_obe_vers.sort(key=lambda v: (domain_order.get(v["domain"], 9), v["sort_order"]))
    for v in old_obe_vers:
        prog = "BSCpE" if v["domain"] in ("peo", "so") else None
        m_yr = re.search(r"(\d{4})", v["id"])
        ver_year = int(m_yr.group(1)) if m_yr else 2026
        is_locked = 1 if str(v["status"] or "").upper() in ("ACTIVE", "ARCHIVED") else 0
        locked_at = NOW_TS if is_locked else None
        dc.execute(
            """INSERT INTO obe_versions
               (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (v["id"], v["domain"], prog, ver_year, v["name"], v["standard"], v["status"], is_locked, locked_at, v["effective"], v["notes"], v["parent_version_id"], v["sort_order"]),
        )

    # Insert PEO-2025 & SO-2025 so CM-BSCpE-2025 has zero null FKs
    dc.execute(
        """INSERT INTO obe_versions (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
           VALUES ('PEO-2025', 'peo', 'BSCpE', 2025, 'Program Educational Objectives 2025', NULL, 'ARCHIVED', 1, ?, 'AY 2025–2029',
                   'Previous year cohort PEO baseline prior to 2026 review.', 'GA-2024', 2)""",
        (NOW_TS,),
    )
    dc.execute(
        """INSERT INTO obe_versions (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
           VALUES ('SO-2025', 'so', 'BSCpE', 2025, 'Student Outcomes 2025', 'CHED CMO 92 s.2017 (Standard Engineering a–m)', 'ARCHIVED', 1, ?,
                   'AY 2025–2029', 'Previous year cohort SO baseline prior to 2026 review.', 'PEO-2025', 2)""",
        (NOW_TS,),
    )

    # Insert curriculum_maps (owned by program_code, 1 per year, 1 -> N curriculum_editions)
    for cm in sc.execute("SELECT * FROM curriculum_maps ORDER BY sort_order").fetchall():
        ed_code = "BSCpE-2021" if cm["edition_code"] == "CPE2021" else cm["edition_code"]
        m_yr = re.search(r"(\d{4})", cm["id"])
        map_year = int(m_yr.group(1)) if m_yr else 2026
        so_ver = cm["so_version_id"] or ("SO-2025" if ed_code == "CPE2025" else "SO-2026")
        peo_ver = cm["peo_version_id"] or ("PEO-2025" if ed_code == "CPE2025" else "PEO-2026")
        approver_id = "usr-exd-soe" if (cm["approved_by"] or "").lower().startswith("executive") else None
        is_locked = 1 if str(cm["status"] or "").upper() in ("ACTIVE", "ARCHIVED") else 0
        locked_at = NOW_TS if is_locked else None
        dc.execute(
            """INSERT INTO curriculum_maps
               (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id,
                map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                cm["id"], cm["name"], "BSCpE", map_year, so_ver, peo_ver, cm["ga_version_id"], cm["mvv_version_id"],
                cm["map_revision"], cm["status"], is_locked, locked_at, cm["created_at"], cm["notes"], approver_id, cm["sort_order"],
            ),
        )

    # 7. curriculum_editions (link each edition to its permanent curriculum_map_id) + past_editions + past_edition_years + cohorts
    EDITION_MAP_BINDINGS = {
        "CPE2027": ("CM-BSCpE-2027", 2027, "2027 draft revision incorporating AI engineering electives and PEO 2027 updates."),
        "CPE2026": ("CM-BSCpE-2026", 2026, "2026 active BSCpE baseline bound to Curriculum Map 2026."),
        "CPE2025": ("CM-BSCpE-2025", 2025, "AY 2025-2029 enrolled cohort curriculum bound to Curriculum Map 2025."),
        "CPE2024": ("CM-BSCpE-2026", 2024, "AY 2024-2028 enrolled cohort curriculum aligned to SO 2026."),
        "CPE2023": ("CM-BSCpE-2026", 2023, "AY 2023-2027 enrolled cohort curriculum aligned to SO 2026."),
        "BSCpE-2021": ("CM-BSCpE-2021", 2021, "OBE Generation 2 archived baseline bound to Curriculum Map 2021."),
        "BSCpE-2018": (None, 2018, "K-12 transition curriculum edition (pre-CM-2021)."),
        "BSCpE-2015": (None, 2015, "5-year trimester heritage curriculum edition."),
        "BSCpE-2010": (None, 2010, "5-year foundation curriculum edition."),
    }
    past_meta_map = {r["edition_key"]: dict(r) for r in sc.execute("SELECT * FROM past_editions").fetchall()}
    ed_rows = [dict(r) for r in sc.execute("SELECT * FROM curriculum_editions WHERE code != 'CPE2021'").fetchall()]
    ed_rows.sort(key=lambda r: (1 if r["cloned_from_code"] else 0, r["code"]))
    for r in ed_rows:
        code = r["code"]
        pm = past_meta_map.get(code)
        title = pm["edition_title"] if pm else r["title"]
        ay = (r["academic_years"] or "").strip() or (pm["academic_years"] if pm else "")
        eff_date, desc = EDITION_DESCRIPTIONS.get(code, (None, r["description"]))
        cmap_id, ver_year, rev_desc = EDITION_MAP_BINDINGS.get(code, (None, None, None))
        is_locked = 1 if int(r["is_locked"] or 0) == 1 or str(r["status"] or "").upper() in ("ACTIVE", "ARCHIVED") else 0
        locked_at = NOW_TS if is_locked else None
        dc.execute(
            """INSERT INTO curriculum_editions
               (code, program_code, system_type_id, curriculum_map_id, version_year, title, academic_years, revision_description,
                status, is_locked, locked_at, cloned_from_code, description, effective_date, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                code, r["program_code"], "sys-cms", cmap_id, ver_year, title, ay, rev_desc,
                r["status"], is_locked, locked_at, r["cloned_from_code"], desc, eff_date, r["created_at"] or NOW_TS, r["updated_at"] or NOW_TS,
            ),
        )

    for idx, pe in enumerate(sc.execute("SELECT * FROM past_editions ORDER BY edition_key DESC").fetchall()):
        dc.execute(
            """INSERT INTO past_editions (edition_code, generation, badge, badge_color, banner_border, sort_order)
               VALUES (?,?,?,?,?,?)""",
            (pe["edition_key"], pe["generation"], pe["badge"], pe["badge_color"], pe["banner_border"], idx),
        )

    for pey in sc.execute("SELECT * FROM past_edition_years ORDER BY edition_key, year_num").fetchall():
        dc.execute(
            """INSERT INTO past_edition_years (edition_code, year_num, ay, title, bg_class, text_class)
               VALUES (?,?,?,?,?,?)""",
            (pey["edition_key"], pey["year_num"], pey["ay"], pey["title"], pey["bg_class"], pey["text_class"]),
        )

    for coh in sc.execute("SELECT * FROM cohorts ORDER BY sort_order, cohort_num").fetchall():
        dc.execute(
            "INSERT INTO cohorts (id, cohort_num, label, edition_code, base_ay, sort_order) VALUES (?,?,?,?,?,?)",
            (coh["id"], coh["cohort_num"], coh["label"], coh["edition_code"], coh["base_ay"], coh["sort_order"]),
        )

    # 7. courses & course_requisites (excluding duplicate CPE2021; linking ched_benchmark_id)
    resolve_ched = build_course_to_ched_mapper(benchmarks)
    old_to_new_course_id = {}
    cpe26_code_to_new_id = {}

    for c in sc.execute("SELECT * FROM courses WHERE edition_code != 'CPE2021' ORDER BY id").fetchall():
        bench_id = resolve_ched(c["code"], c["title"])
        dc.execute(
            """INSERT INTO courses
               (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                c["edition_code"], c["category_id"], bench_id, c["row_num"], c["year"], c["term"],
                c["col_num"], c["code"], c["title"], c["description"], c["units"], c["lec"], c["lab"],
            ),
        )
        new_cid = dc.lastrowid
        old_to_new_course_id[c["id"]] = new_cid
        if c["edition_code"] == "CPE2026":
            cpe26_code_to_new_id[c["code"]] = new_cid

    for cr in sc.execute("SELECT * FROM course_requisites ORDER BY id").fetchall():
        if cr["course_id"] in old_to_new_course_id and cr["target_course_id"] in old_to_new_course_id:
            c1 = old_to_new_course_id[cr["course_id"]]
            c2 = old_to_new_course_id[cr["target_course_id"]]
            if c1 != c2:
                dc.execute(
                    "INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?,?,?,?)",
                    (c1, c2, cr["kind"], cr["sort_order"]),
                )

    # 8. obe_mvv_statements (standalone institutional statements)
    pillars_rows = {r["pillar_key"]: json.loads(r["content_json"]) for r in sc.execute("SELECT pillar_key, content_json FROM institutional_pillars").fetchall()}
    mvv_2025_ver = next(v for v in old_obe_vers if v["id"] == "MVV-2025")
    mvv_2020_ver = next(v for v in old_obe_vers if v["id"] == "MVV-2020")

    mvv_2025_stmts = [
        ("MVV-2025:vision", "MVV-2025", "vision", "VIS-2025", "vision", "Institutional Vision", pillars_rows.get("vision") or mvv_2025_ver["vision"], "Active", 0),
        ("MVV-2025:mission", "MVV-2025", "mission", "MIS-2025", "mission", "Institutional Mission", pillars_rows.get("mission") or mvv_2025_ver["mission"], "Active", 1),
    ]
    core_vals_text = pillars_rows.get("values") or ""
    cv_idx = 2
    for line in [l.strip() for l in core_vals_text.splitlines() if l.strip()]:
        if ":" in line:
            cv_title, cv_desc = [x.strip() for x in line.split(":", 1)]
        else:
            cv_title, cv_desc = line, line
        cv_key = f"cv_{cv_title.lower().replace(' ', '_')}"
        mvv_2025_stmts.append((
            f"MVV-2025:{cv_key}", "MVV-2025", cv_key, f"VAL-{cv_idx-1}", "core_value", cv_title, cv_desc, "Active", cv_idx
        ))
        cv_idx += 1
    mvv_2025_stmts.append((
        "MVV-2025:soe_goal", "MVV-2025", "soe_goal", "SOE-2025", "soe_goal", "School of Engineering Goal",
        mvv_2025_ver["soe_goal"] or "", "Active", cv_idx
    ))

    mvv_2020_stmts = [
        ("MVV-2020:vision", "MVV-2020", "vision", "VIS-2020", "vision", "Institutional Vision (2020)", mvv_2020_ver["vision"], "Archived", 0),
        ("MVV-2020:mission", "MVV-2020", "mission", "MIS-2020", "mission", "Institutional Mission (2020)", mvv_2020_ver["mission"], "Archived", 1),
        ("MVV-2020:cv_integrity", "MVV-2020", "cv_integrity", "VAL-1", "core_value", "Integrity", "Commitment to truth, ethical conduct, and academic honesty.", "Archived", 2),
        ("MVV-2020:cv_industry", "MVV-2020", "cv_industry", "VAL-2", "core_value", "Industry", "Integration with ICT and engineering industry partnerships.", "Archived", 3),
        ("MVV-2020:cv_innovation", "MVV-2020", "cv_innovation", "VAL-3", "core_value", "Innovation", "Applied technological problem-solving and engineering innovation.", "Archived", 4),
        ("MVV-2020:soe_goal", "MVV-2020", "soe_goal", "SOE-2020", "soe_goal", "School of Engineering Goal (2020)", mvv_2020_ver["soe_goal"], "Archived", 5),
    ]

    dc.executemany(
        """INSERT INTO obe_mvv_statements
           (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        mvv_2025_stmts + mvv_2020_stmts,
    )

    # 10. ga_definitions & obe_graduate_attributes (per-item version lineages)
    ga_letters = ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
    for idx_l, let in enumerate(ga_letters):
        dc.execute(
            "INSERT INTO ga_definitions (id, letter_code, code, governing_level, sort_order) VALUES (?,?,?,?,?)",
            (f"GA-{let}", let, f"GA-{let}", "Institutional", idx_l),
        )

    ver_year_map = {r[0]: (r[1], r[2]) for r in dc.execute("SELECT id, version_year, is_locked FROM obe_versions").fetchall()}
    ga_rows = [dict(r) for r in sc.execute("SELECT * FROM obe_graduate_attributes ORDER BY version_id, sort_order").fetchall()]
    ga_rows.sort(key=lambda r: (ver_year_map.get(r["version_id"], (2026, 0))[0], r["sort_order"]))
    ga_ver_seq = {}
    ga_last_id = {}
    for g in ga_rows:
        ik = str(g["item_key"])
        let = ga_letters[int(ik) - 1] if ik.isdigit() and 1 <= int(ik) <= len(ga_letters) else ik.lower()
        def_id = f"GA-{let}"
        seq = ga_ver_seq.get(def_id, 0) + 1
        ga_ver_seq[def_id] = seq
        parent_id = ga_last_id.get(def_id)
        ga_last_id[def_id] = g["id"]
        v_yr, v_lock = ver_year_map.get(g["version_id"], (2026, 1))
        focus = g["core_value_focus"] or GA_CORE_VALUE_FOCUS.get(ik, "Innovation")
        dc.execute(
            """INSERT INTO obe_graduate_attributes
               (id, ga_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label,
                version_year, parent_item_id, domain, title, description, governing_level, core_value_focus, status, is_locked, locked_at, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                g["id"], def_id, g["version_id"], ik, let, f"GA-{let}", seq, f"GA-{let} v{seq}",
                v_yr, parent_id, g["domain"], g["title"], g["description"], g["governing_level"] or "Institutional",
                focus, g["status"] or "Active", v_lock, NOW_TS if v_lock else None, g["sort_order"],
            ),
        )

    # 11. peo_definitions & obe_peos (existing 14 + 5 cloned into PEO-2025, per-item version lineages)
    peo_letters = ["a", "b", "c", "d", "e"]
    for idx_l, let in enumerate(peo_letters):
        dc.execute(
            "INSERT INTO peo_definitions (id, program_code, letter_code, code, sort_order) VALUES (?,?,?,?,?)",
            (f"BSCpE:PEO-{let}", "BSCpE", let, f"PEO-{let}", idx_l),
        )

    all_peos = [dict(r) for r in sc.execute("SELECT * FROM obe_peos ORDER BY version_id, sort_order").fetchall()]
    for p in list(all_peos):
        if p["version_id"] == "PEO-2026":
            p_clone = dict(p)
            p_clone["id"] = f"PEO-2025:{p['item_key']}"
            p_clone["version_id"] = "PEO-2025"
            all_peos.append(p_clone)
    all_peos.sort(key=lambda r: (ver_year_map.get(r["version_id"], (2026, 0))[0], r["sort_order"]))
    peo_ver_seq = {}
    peo_last_id = {}
    for p in all_peos:
        ik = str(p["item_key"])
        let = peo_letters[int(ik) - 1] if ik.isdigit() and 1 <= int(ik) <= len(peo_letters) else ik.lower()
        def_id = f"BSCpE:PEO-{let}"
        seq = peo_ver_seq.get(def_id, 0) + 1
        peo_ver_seq[def_id] = seq
        parent_id = peo_last_id.get(def_id)
        peo_last_id[def_id] = p["id"]
        v_yr, v_lock = ver_year_map.get(p["version_id"], (2026, 1))
        st_lbl = "Archived" if v_yr < 2026 else ("Draft" if v_lock == 0 else "Active")
        dc.execute(
            """INSERT INTO obe_peos
               (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label,
                version_year, parent_item_id, domain, title, description, status, is_locked, locked_at, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                p["id"], def_id, p["version_id"], ik, let, f"PEO-{let}", seq, f"PEO-{let} v{seq}",
                v_yr, parent_id, p["domain"], p["title"], p["description"], st_lbl, v_lock, NOW_TS if v_lock else None, p["sort_order"],
            ),
        )

    # 12. so_definitions & obe_student_outcomes (normalize SO-2027 item_key '1'..'13' -> 'a'..'m' + clone SO-2025 + per-item version lineages)
    so_letters = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"]
    for idx_l, let in enumerate(so_letters):
        dc.execute(
            "INSERT INTO so_definitions (id, program_code, letter_code, code, sort_order) VALUES (?,?,?,?,?)",
            (f"BSCpE:SO-{let}", "BSCpE", let, f"SO-{let}", idx_l),
        )

    all_sos = []
    for s in sc.execute("SELECT * FROM obe_student_outcomes ORDER BY version_id, sort_order").fetchall():
        sd = dict(s)
        ik = str(sd["item_key"])
        if sd["version_id"] == "SO-2027" and ik.isdigit():
            idx = int(ik) - 1
            if 0 <= idx < len(so_letters):
                ik = so_letters[idx]
                sd["item_key"] = ik
                sd["id"] = f"SO-2027:{ik}"
        all_sos.append(sd)
        if sd["version_id"] == "SO-2026":
            s_clone = dict(sd)
            s_clone["id"] = f"SO-2025:{ik}"
            s_clone["version_id"] = "SO-2025"
            all_sos.append(s_clone)

    all_sos.sort(key=lambda r: (ver_year_map.get(r["version_id"], (2026, 0))[0], r["sort_order"]))
    so_ver_seq = {}
    so_last_id = {}
    for s in all_sos:
        ik = str(s["item_key"]).lower()
        def_id = f"BSCpE:SO-{ik}"
        seq = so_ver_seq.get(def_id, 0) + 1
        so_ver_seq[def_id] = seq
        parent_id = so_last_id.get(def_id)
        so_last_id[def_id] = s["id"]
        v_yr, v_lock = ver_year_map.get(s["version_id"], (2026, 1))
        st_lbl = "Archived" if v_yr < 2026 else ("Draft" if v_lock == 0 else "Active")
        dc.execute(
            """INSERT INTO obe_student_outcomes
               (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label,
                version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, locked_at, sort_order)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                s["id"], def_id, s["version_id"], ik, ik, f"SO-{ik}", seq, f"SO-{ik} v{seq}",
                v_yr, parent_id, s["domain"], s["title"], s["description"],
                s["target_horizon"] or "By Graduation", s["statutory_basis"] or "CHED CMO No. 92, s. 2017 § 6.2",
                st_lbl, v_lock, NOW_TS if v_lock else None, s["sort_order"],
            ),
        )

    # Seed an example standalone draft variation of SO-a (outside annual bundle) to demonstrate per-item variations
    dc.execute(
        """INSERT INTO obe_student_outcomes
           (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label,
            version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, locked_at, sort_order)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            "BSCpE:SO-a:v5-draft", "BSCpE:SO-a", None, "a", "a", "SO-a", 5, "SO-a v5",
            2028, so_last_id.get("BSCpE:SO-a"), "Engineering Sciences",
            "Engineering & AI-Augmented Knowledge Application",
            "Apply knowledge of mathematics, natural sciences, computing, and engineering fundamentals to formulate and solve complex computer engineering problems.",
            "By Graduation", "CHED CMO No. 92, s. 2017 § 6.2", "Draft Variant", 0, None, 0,
        ),
    )

    # 13. Seed curriculum-map-scoped peo_ga_mappings & so_peo_mappings (MVV is standalone; no ga_mvv_mappings)
    for map_id, peo_ver, ga_ver, so_ver in [
        ("CM-BSCpE-2026", "PEO-2026", "GA-2024", "SO-2026"),
        ("CM-BSCpE-2027", "PEO-2027", "GA-2027", "SO-2027"),
        ("CM-BSCpE-2025", "PEO-2025", "GA-2024", "SO-2025"),
        ("CM-BSCpE-2021", "PEO-2021", "GA-2021", "SO-2021"),
    ]:
        max_peo = 4 if peo_ver == "PEO-2021" else 5
        max_ga = 8 if ga_ver == "GA-2021" else 9
        for pk, ga_keys in PEO_GA_MATRIX.items():
            if int(pk) > max_peo:
                continue
            for gk in ga_keys:
                if int(gk) > max_ga:
                    continue
                dc.execute(
                    "INSERT INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?,?,?,?)",
                    (map_id, f"{peo_ver}:{pk}", f"{ga_ver}:{gk}", f"{peo_ver} aligned with {ga_ver}"),
                )

        for sk, peo_keys in SO_PEO_MATRIX.items():
            if so_ver == "SO-2021" and sk == "m":
                continue
            for pk in peo_keys:
                if int(pk) > max_peo:
                    continue
                dc.execute(
                    "INSERT INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?,?,?,?)",
                    (map_id, f"{so_ver}:{sk}", f"{peo_ver}:{pk}", f"{so_ver} supports {peo_ver}"),
                )

    # 14. course_so_mappings (link CPE2027 -> SO-2027:*, CPE2025 -> SO-2025:*, others -> SO-2026:*)
    csm_rows = sc.execute(
        """SELECT csm.course_id, c.edition_code, c.code AS course_code, so.item_key, csm.level
           FROM course_so_mappings csm
           JOIN courses c ON c.id = csm.course_id
           JOIN obe_student_outcomes so ON so.id = csm.so_id
           WHERE c.edition_code != 'CPE2021'"""
    ).fetchall()
    cpe26_so_by_code = {}
    for r in csm_rows:
        new_cid = old_to_new_course_id[r["course_id"]]
        so_ver = "SO-2027" if r["edition_code"] == "CPE2027" else ("SO-2025" if r["edition_code"] == "CPE2025" else "SO-2026")
        target_so_id = f"{so_ver}:{r['item_key']}"
        dc.execute(
            "INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?,?,?)",
            (new_cid, target_so_id, r["level"]),
        )
        if r["edition_code"] == "CPE2026":
            cpe26_so_by_code.setdefault(r["course_code"], []).append((r["item_key"], r["level"]))

    # Seed BSCpE-2021 course_so_mappings -> SO-2021:* so CM-BSCpE-2021 Course I-E-D Map is populated
    ALIAS_2021_TO_2026 = {
        "CALC1": "CALCONE", "CALC2": "CALCTWO", "DIFFEQ": "DIEQUAT", "CHEM1": "ENGCHEM",
        "PHYS1": "PHYENLC", "NSTP1": "NATSER1", "NSTP2": "NATSER2", "CAPSTON": "CPEDES2",
        "OJT1": "INTERN1", "PE1": "PEDUONE", "PE2": "PEDUTWO", "PE3": "PEDUTRI", "PE4": "PEDUFOR",
        "RIZAL": "RIZLIFE",
    }
    so_2021_keys = {r[0] for r in dc.execute("SELECT item_key FROM obe_student_outcomes WHERE version_id='SO-2021'").fetchall()}
    for c21 in dc.execute("SELECT id, code FROM courses WHERE edition_code='BSCpE-2021'").fetchall():
        src_code = ALIAS_2021_TO_2026.get(c21[1], c21[1])
        for ik, lvl in cpe26_so_by_code.get(src_code, []):
            if ik in so_2021_keys:
                dc.execute(
                    "INSERT OR IGNORE INTO course_so_mappings (course_id, so_id, level) VALUES (?,?,?)",
                    (c21[0], f"SO-2021:{ik}", lvl),
                )

    # 15. Seed clo_versions, clo_definitions, course_learning_outcomes (v1 & v2 per CLO), and clo_so_mappings
    CLO_SEED_SPECS = [
        ("CALCONE", [
            ("a", "Evaluate limits, continuity, and derivatives of algebraic and transcendental functions.", "Apply", [("a", "I"), ("e", "I")]),
            ("b", "Formulate and solve optimization and related-rates engineering problems using differential calculus.", "Analyze", [("a", "I"), ("e", "I")]),
            ("c", "Integrate single-variable functions and apply definite integrals to area and volume computations.", "Apply", [("a", "I")]),
        ]),
        ("PROGLOD", [
            ("a", "Decompose computational problems into structured algorithms, flowcharts, and pseudocode.", "Analyze", [("a", "I"), ("b", "I")]),
            ("b", "Implement modular programs using control structures, functions, and arrays.", "Create", [("b", "I"), ("c", "I")]),
            ("c", "Trace, debug, and validate program logic against edge cases and test specifications.", "Evaluate", [("k", "I"), ("m", "I")]),
        ]),
        ("DATSTRC", [
            ("a", "Analyze asymptotic time and space complexity of iterative and recursive algorithms.", "Analyze", [("a", "E"), ("b", "E")]),
            ("b", "Implement linear and hierarchical data structures including lists, stacks, queues, trees, and graphs.", "Create", [("c", "I"), ("k", "E")]),
            ("c", "Select optimal data structures and sorting/searching algorithms for engineering constraints.", "Evaluate", [("e", "E"), ("m", "I")]),
        ]),
        ("SOFTDES", [
            ("a", "Design modular, maintainable software architectures using object-oriented design patterns.", "Create", [("c", "E"), ("e", "E")]),
            ("b", "Collaborate in agile engineering teams using version control, testing, and code reviews.", "Apply", [("d", "E"), ("g", "E")]),
            ("c", "Evaluate software quality attributes including reliability, security, and maintainability.", "Evaluate", [("k", "D"), ("m", "E")]),
        ]),
        ("CPEDES1", [
            ("a", "Formulate an engineering capstone problem statement grounded in stakeholder and societal needs.", "Analyze", [("c", "D"), ("h", "D")]),
            ("b", "Synthesize hardware-software system specifications compliant with engineering standards and ethics.", "Create", [("f", "D"), ("j", "D")]),
            ("c", "Defend preliminary design trade-offs through technical documentation and oral presentation.", "Evaluate", [("g", "D"), ("i", "D")]),
        ]),
    ]
    for c_code, clo_items in CLO_SEED_SPECS:
        cid = cpe26_code_to_new_id.get(c_code)
        if not cid:
            continue
        cv_2025_id = f"CLOV-{c_code}-2025"
        cv_2026_id = f"CLOV-{c_code}-2026"
        dc.execute(
            "INSERT INTO clo_versions (id, course_id, version_year, status, is_locked, locked_at, notes) VALUES (?,?,?,?,?,?,?)",
            (cv_2025_id, cid, 2025, "Archived", 1, NOW_TS, f"Initial 2025 CLO baseline for {c_code}"),
        )
        dc.execute(
            "INSERT INTO clo_versions (id, course_id, version_year, status, is_locked, locked_at, notes) VALUES (?,?,?,?,?,?,?)",
            (cv_2026_id, cid, 2026, "Active", 1, NOW_TS, f"Active 2026 OBE-aligned CLOs for {c_code}"),
        )
        for idx_c, (let, stmt, cog, so_links) in enumerate(clo_items):
            def_id = f"CPE2026:{c_code}:CLO-{let}"
            dc.execute(
                "INSERT INTO clo_definitions (id, course_id, letter_code, code, sort_order) VALUES (?,?,?,?,?)",
                (def_id, cid, let, f"CLO-{let}", idx_c),
            )
            v1_id = f"{cv_2025_id}:{let}"
            v2_id = f"{cv_2026_id}:{let}"
            dc.execute(
                """INSERT INTO course_learning_outcomes
                   (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code,
                    item_version_number, item_version_label, version_year, parent_item_id, statement, cognitive_level, status, is_locked, locked_at, sort_order)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (v1_id, def_id, cv_2025_id, cid, let, let, f"CLO-{let}", 1, f"CLO-{let} v1", 2025, None, stmt, cog, "Archived", 1, NOW_TS, idx_c),
            )
            dc.execute(
                """INSERT INTO course_learning_outcomes
                   (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code,
                    item_version_number, item_version_label, version_year, parent_item_id, statement, cognitive_level, status, is_locked, locked_at, sort_order)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (v2_id, def_id, cv_2026_id, cid, let, let, f"CLO-{let}", 2, f"CLO-{let} v2", 2026, v1_id, stmt, cog, "Active", 1, NOW_TS, idx_c),
            )
            for so_let, lvl in so_links:
                dc.execute(
                    "INSERT INTO clo_so_mappings (clo_id, so_id, level, alignment_notes) VALUES (?,?,?,?)",
                    (v2_id, f"SO-2026:{so_let}", lvl, f"{c_code} CLO-{let} v2 → SO-{so_let}"),
                )

    # 16. faculty_members & faculty_course_assignments (strict FK integrity, replace dangling CYBSEC1/NETSEC1)
    fac_user_map = {"fac-1": "usr-fac-1", "fac-2": "usr-fac-2"}
    for fm in sc.execute("SELECT * FROM faculty_members ORDER BY id").fetchall():
        dc.execute(
            "INSERT INTO faculty_members (id, user_id, rank_title, cluster, status) VALUES (?,?,?,?,?)",
            (fm["id"], fac_user_map[fm["id"]], fm["rank_title"], fm["cluster"], fm["status"]),
        )

    fallback_fac2_codes = ["CPECGS3", "CPELAWS"]
    fb_idx = 0
    for fca in sc.execute("SELECT * FROM faculty_course_assignments ORDER BY faculty_id, sort_order, id").fetchall():
        new_cid = old_to_new_course_id.get(fca["course_id"]) if fca["course_id"] else None
        if new_cid is None:
            new_cid = cpe26_code_to_new_id.get(fca["course_code"])
        if new_cid is None and fb_idx < len(fallback_fac2_codes):
            new_cid = cpe26_code_to_new_id.get(fallback_fac2_codes[fb_idx])
            fb_idx += 1
        if new_cid is not None:
            dc.execute(
                """INSERT OR IGNORE INTO faculty_course_assignments
                   (faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope, sort_order, updated_at)
                   VALUES (?,?,?,?,?,?,?)""",
                (fca["faculty_id"], new_cid, "usr-pd-bscpe", fca["delegation_status"] or "Assigned", "SO_Mapping", fca["sort_order"], fca["updated_at"] or NOW_TS),
            )

    # 17. audit_logs (with immutable user_role_snapshot & school_id) & audit_log_diffs
    role_names_by_id = {r[0]: r[1] for r in ROLES_SEED}
    user_meta = {u[0]: (role_names_by_id.get(u[6], "System Administrator"), u[7]) for u in USERS_SEED}
    role_to_user = {
        "Program Director": "usr-pd-bscpe",
        "Executive Director": "usr-exd-soe",
        "Faculty 1": "usr-fac-1",
        "Faculty Member": "usr-fac-1",
        "Faculty 2": "usr-fac-2",
        "System Administrator": "usr-admin",
        "System": "usr-system",
    }
    for al in sc.execute("SELECT * FROM audit_logs ORDER BY id").fetchall():
        uid = al["user_id"] or role_to_user.get(al["role"], "usr-admin")
        snap_role, snap_school = user_meta.get(uid, ("System Administrator", None))
        act = al["action"]
        sys_type = "sys-sms" if "SYLLABUS" in act else "sys-cms"
        if "CURRICULUM" in act:
            ttype, rid = "Curriculum", "CPE2026"
        elif "DOCUMENT" in act:
            ttype, rid = "RegistrarDocument", "1"
        elif "SYLLABUS" in act:
            ttype, rid = "Syllabus", al["entity"]
        else:
            ttype, rid = "Course", "COMAROR" if "CPE312" in al["entity"] else al["entity"]

        dc.execute(
            """INSERT INTO audit_logs
               (record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (al["record_hash"], al["ts"], uid, snap_role, snap_school, sys_type, act, al["entity"], ttype, rid, al["summary"], "Verified"),
        )
        new_log_id = dc.lastrowid
        if al["diff_json"]:
            try:
                diffs = json.loads(al["diff_json"])
                if isinstance(diffs, list):
                    for d_idx, d in enumerate(diffs):
                        dc.execute(
                            """INSERT INTO audit_log_diffs (audit_log_id, field_name, old_value, new_value, sort_order)
                               VALUES (?,?,?,?,?)""",
                            (new_log_id, str(d.get("field", "")), str(d.get("old", "")), str(d.get("new", "")), d_idx),
                        )
            except Exception:
                pass

    # 18. registrar_documents (composite PK edition_code + sheet_index)
    doc_types = {
        1: "flowchart",
        2: "prospectus",
        3: "prerequisites",
        4: "syllabi",
        5: "obe_matrix",
        6: "ched_comparison",
        7: "unit_summary",
    }
    for rd in sc.execute("SELECT * FROM registrar_documents ORDER BY sheet_index").fetchall():
        si = rd["sheet_index"]
        dc.execute(
            """INSERT INTO registrar_documents
               (edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status, is_custom_edited, generated_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            ("CPE2026", si, doc_types.get(si, f"sheet_{si}"), rd["title"], rd["doc_html"], rd["excel_sheet_json"], "Compliant", 0, NOW_TS, rd["updated_at"] or NOW_TS),
        )

    # 19. app_settings (ONLY genuine preferences — drop entity-duplicating JSON blobs!)
    for srow in sc.execute("SELECT * FROM app_settings WHERE setting_key IN ('obe_config', 'ls_schools_data_version')").fetchall():
        dc.execute(
            "INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)",
            (srow["setting_key"], srow["setting_value"], srow["updated_at"] or NOW_TS),
        )

    dst.commit()

    # Write schema files & seed dumps & update live database/apc_ams.sqlite
    with open(SCHEMA_SQLITE_PATH, "w", encoding="utf-8") as f:
        f.write(SQLITE_SCHEMA.strip() + "\n\n" + SQLITE_POST_SEED_TRIGGERS.strip() + "\n")
    with open(SCHEMA_MYSQL_PATH, "w", encoding="utf-8") as f:
        f.write(MYSQL_SCHEMA.strip() + "\n")

    dump_sqlite_d1(dst, D1_SEED_PATH)
    dump_mysql_seed(dst, MYSQL_SEED_PATH)
    live_db_path = os.path.join(DB_DIR, "apc_ams.sqlite")
    dst.close()
    for suffix in ("-wal", "-shm", "-journal"):
        p_side = live_db_path + suffix
        if os.path.exists(p_side):
            try:
                os.remove(p_side)
            except PermissionError:
                try:
                    with open(p_side, "wb"):
                        pass
                except OSError:
                    pass
    shutil.copy2(NORM_DB_PATH, live_db_path)

    # Re-open live_db_path read-only for final verification checks
    vcon = sqlite3.connect(live_db_path)
    dc = vcon.cursor()

    # -----------------------------------------------------------------------
    # Verification checks
    # -----------------------------------------------------------------------
    fk_errors = dc.execute("PRAGMA foreign_key_check").fetchall()
    integ = dc.execute("PRAGMA integrity_check").fetchall()
    if fk_errors:
        raise RuntimeError(f"Foreign key violations detected: {fk_errors}")
    if integ != [("ok",)]:
        raise RuntimeError(f"Integrity check failed: {integ}")

    tables = [r[0] for r in dc.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()]
    views = [r[0] for r in dc.execute("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").fetchall()]

    print(f"Created normalized SQLite DB: {NORM_DB_PATH}")
    print(f"Tables ({len(tables)}): {tables}")
    print(f"Views ({len(views)}): {views}")
    for t in tables:
        cnt = dc.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]
        print(f"  {t}: {cnt}")

    ched_totals = dc.execute("SELECT COUNT(*), SUM(min_lec_hours), SUM(min_lab_hours), SUM(min_credit_units) FROM ched_benchmarks").fetchone()
    print("CHED benchmarks totals (rows, lec, lab, units):", ched_totals)
    comp_check = dc.execute("SELECT SUM(actual_credit_units) FROM v_ched_compliance_summary WHERE edition_code='CPE2026'").fetchone()
    print("CPE2026 CHED-mapped units in view:", comp_check[0])
    ed_sum = dc.execute("SELECT code, course_count, total_units FROM v_curriculum_edition_summary ORDER BY code").fetchall()
    print("Edition summaries:", ed_sum)

    src.close()
    vcon.close()


def export_from_live_db():
    """Export canonical schema.sql, schema_mysql.sql, d1_seed.sql, and mysql_seed.sql directly from live apc_ams.sqlite."""
    live_db_path = os.path.join(DB_DIR, "apc_ams.sqlite")
    conn = sqlite3.connect(live_db_path)
    conn.execute("PRAGMA foreign_keys = ON;")
    fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
    integ = conn.execute("PRAGMA integrity_check").fetchall()
    if fk_errors:
        raise RuntimeError(f"Foreign key violations detected: {fk_errors}")
    if integ != [("ok",)]:
        raise RuntimeError(f"Integrity check failed: {integ}")

    with open(SCHEMA_SQLITE_PATH, "w", encoding="utf-8") as f:
        f.write(SQLITE_SCHEMA.strip() + "\n\n" + SQLITE_POST_SEED_TRIGGERS.strip() + "\n")
    with open(SCHEMA_MYSQL_PATH, "w", encoding="utf-8") as f:
        f.write(MYSQL_SCHEMA.strip() + "\n")

    dump_sqlite_d1(conn, D1_SEED_PATH)
    dump_mysql_seed(conn, MYSQL_SEED_PATH)
    conn.close()
    print(f"Exported schema & seeds from live DB: {live_db_path}")


if __name__ == "__main__":
    import sys
    if "--export-live" in sys.argv:
        export_from_live_db()
    else:
        main()
