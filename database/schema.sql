PRAGMA foreign_keys = ON;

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
  sort_order INTEGER NOT NULL DEFAULT 0
);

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
  executive_director_user_id TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  banner_image TEXT,
  logo_image TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS programs (
  code TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  program_director_user_id TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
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
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (NOT (school_id IS NOT NULL AND program_code IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_users_program ON users(program_code);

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
  min_units REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ched_benchmarks (
  id TEXT PRIMARY KEY,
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

CREATE TABLE IF NOT EXISTS curriculum_editions (
  code TEXT PRIMARY KEY,
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  system_type_id TEXT REFERENCES system_types(id) ON DELETE SET NULL ON UPDATE CASCADE,
  title TEXT NOT NULL,
  academic_years TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  cloned_from_code TEXT REFERENCES curriculum_editions(code) ON DELETE SET NULL ON UPDATE CASCADE,
  description TEXT,
  effective_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_curriculum_editions_program ON curriculum_editions(program_code);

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
  cohort_num INTEGER NOT NULL UNIQUE,
  label TEXT NOT NULL,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  base_ay INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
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
  UNIQUE(edition_code, code)
);

CREATE INDEX IF NOT EXISTS idx_courses_edition ON courses(edition_code, year, term);
CREATE INDEX IF NOT EXISTS idx_courses_category ON courses(category_id);
CREATE INDEX IF NOT EXISTS idx_courses_benchmark ON courses(ched_benchmark_id);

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

CREATE TABLE IF NOT EXISTS obe_versions (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK(domain IN ('mvv', 'ga', 'peo', 'so')),
  program_code TEXT REFERENCES programs(code) ON DELETE SET NULL ON UPDATE CASCADE,
  name TEXT NOT NULL,
  standard TEXT,
  status TEXT NOT NULL,
  effective TEXT,
  notes TEXT,
  parent_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_obe_versions_domain ON obe_versions(domain, sort_order);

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

CREATE TABLE IF NOT EXISTS obe_graduate_attributes (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  code TEXT NOT NULL,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  governing_level TEXT NOT NULL DEFAULT 'Institutional',
  core_value_focus TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(version_id, item_key)
);

CREATE TABLE IF NOT EXISTS obe_peos (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  code TEXT NOT NULL,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(version_id, item_key)
);

CREATE TABLE IF NOT EXISTS obe_student_outcomes (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  item_key TEXT NOT NULL,
  code TEXT NOT NULL,
  domain TEXT,
  title TEXT NOT NULL,
  description TEXT,
  target_horizon TEXT NOT NULL DEFAULT 'By Graduation',
  statutory_basis TEXT NOT NULL DEFAULT 'CHED CMO No. 92, s. 2017 § 6.2',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(version_id, item_key)
);

CREATE TABLE IF NOT EXISTS ga_mvv_mappings (
  ga_id TEXT NOT NULL REFERENCES obe_graduate_attributes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  statement_id TEXT NOT NULL REFERENCES obe_mvv_statements(id) ON DELETE CASCADE ON UPDATE CASCADE,
  alignment_notes TEXT,
  PRIMARY KEY (ga_id, statement_id)
);

CREATE INDEX IF NOT EXISTS idx_ga_mvv_stmt ON ga_mvv_mappings(statement_id);

CREATE TABLE IF NOT EXISTS peo_ga_mappings (
  peo_id TEXT NOT NULL REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ga_id TEXT NOT NULL REFERENCES obe_graduate_attributes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  alignment_notes TEXT,
  PRIMARY KEY (peo_id, ga_id)
);

CREATE INDEX IF NOT EXISTS idx_peo_ga_ga ON peo_ga_mappings(ga_id);

CREATE TABLE IF NOT EXISTS so_peo_mappings (
  so_id TEXT NOT NULL REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  peo_id TEXT NOT NULL REFERENCES obe_peos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  alignment_notes TEXT,
  PRIMARY KEY (so_id, peo_id)
);

CREATE INDEX IF NOT EXISTS idx_so_peo_peo ON so_peo_mappings(peo_id);

CREATE TABLE IF NOT EXISTS course_so_mappings (
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  so_id TEXT NOT NULL REFERENCES obe_student_outcomes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  level TEXT NOT NULL CHECK(level IN ('I', 'E', 'D')),
  PRIMARY KEY (course_id, so_id)
);

CREATE INDEX IF NOT EXISTS idx_course_so_so ON course_so_mappings(so_id);

CREATE TABLE IF NOT EXISTS curriculum_maps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  so_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  peo_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ga_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  mvv_version_id TEXT NOT NULL REFERENCES obe_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  map_revision TEXT,
  status TEXT NOT NULL,
  created_at TEXT,
  notes TEXT,
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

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

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_hash TEXT NOT NULL UNIQUE,
  ts TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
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
  sheet_index INTEGER PRIMARY KEY,
  edition_code TEXT NOT NULL DEFAULT 'CPE2026' REFERENCES curriculum_editions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_html TEXT NOT NULL,
  excel_sheet_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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
  ce.title,
  ce.academic_years,
  ce.status,
  ce.is_locked,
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
LEFT JOIN courses c ON c.edition_code = ce.code
GROUP BY
  ce.code, ce.program_code, p.name, p.school_id, ce.system_type_id,
  st.code, ce.title, ce.academic_years, ce.status, ce.is_locked,
  ce.cloned_from_code, ce.description, ce.effective_date, ce.created_at, ce.updated_at;

CREATE VIEW IF NOT EXISTS v_curriculum_maps_full AS
SELECT
  cm.id,
  cm.name,
  cm.edition_code,
  ce.program_code,
  ce.title AS curriculum_title,
  ce.academic_years,
  (SELECT COUNT(*) FROM courses c WHERE c.edition_code = cm.edition_code) AS course_count,
  (SELECT COALESCE(SUM(c.units), 0) FROM courses c WHERE c.edition_code = cm.edition_code) AS total_units,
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
  cm.created_at,
  cm.notes,
  cm.approved_by_user_id,
  CASE
    WHEN u.id IS NOT NULL THEN TRIM(u.first_name || ' ' || u.last_name)
    ELSE 'Draft in Progress'
  END AS approved_by_name,
  cm.sort_order
FROM curriculum_maps cm
JOIN curriculum_editions ce ON ce.code = cm.edition_code
JOIN obe_versions sv ON sv.id = cm.so_version_id
JOIN obe_versions pv ON pv.id = cm.peo_version_id
JOIN obe_versions gv ON gv.id = cm.ga_version_id
JOIN obe_versions mv ON mv.id = cm.mvv_version_id
LEFT JOIN users u ON u.id = cm.approved_by_user_id;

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
  COUNT(fca.id) AS assigned_course_count,
  SUM(CASE WHEN fca.delegation_status IN ('Assigned', 'Delegated') THEN 1 ELSE 0 END) AS active_delegation_count
FROM faculty_members fm
JOIN users u ON u.id = fm.user_id
LEFT JOIN programs p ON p.code = u.program_code
LEFT JOIN schools s ON s.id = COALESCE(u.school_id, p.school_id)
LEFT JOIN faculty_course_assignments fca ON fca.faculty_id = fm.id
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
  COALESCE((SELECT SUM(b2.min_lec_hours) FROM ched_benchmarks b2 WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification), 0) AS benchmark_min_lec,
  COALESCE((SELECT SUM(b2.min_lab_hours) FROM ched_benchmarks b2 WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification), 0) AS benchmark_min_lab,
  COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification), 0) AS benchmark_min_units,
  COUNT(c.id) AS actual_course_count,
  COALESCE(SUM(c.lec), 0) AS actual_lec_hours,
  COALESCE(SUM(c.lab), 0) AS actual_lab_hours,
  COALESCE(SUM(c.units), 0) AS actual_credit_units,
  COALESCE(SUM(c.units), 0) - COALESCE((SELECT SUM(b2.min_credit_units) FROM ched_benchmarks b2 WHERE b2.program_code = ce.program_code AND b2.section_group = cb.section_group AND b2.course_classification = cb.course_classification), 0) AS unit_variance
FROM curriculum_editions ce
JOIN ched_benchmarks cb ON cb.program_code = ce.program_code
JOIN curriculum_categories cat ON cat.id = cb.category_id
LEFT JOIN courses c ON c.edition_code = ce.code AND c.ched_benchmark_id = cb.id
GROUP BY ce.code, ce.program_code, cb.section_group, cb.course_classification, cb.category_id, cat.name;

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
