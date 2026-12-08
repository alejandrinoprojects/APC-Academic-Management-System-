SET NAMES utf8mb4;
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
