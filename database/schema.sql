PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  banner_title TEXT,
  color TEXT,
  badge_border TEXT,
  badge_bg TEXT,
  banner_grad TEXT,
  director TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  banner_image TEXT,
  logo_image TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS programs (
  code TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  name TEXT NOT NULL,
  director TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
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
  min_units REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS curriculum_editions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  program_code TEXT NOT NULL DEFAULT 'BSCpE' REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  title TEXT NOT NULL,
  academic_years TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  is_locked INTEGER NOT NULL DEFAULT 0,
  total_units REAL NOT NULL DEFAULT 0,
  course_count INTEGER NOT NULL DEFAULT 0,
  alias_of_code TEXT REFERENCES curriculum_editions(code) ON DELETE SET NULL ON UPDATE CASCADE,
  cloned_from_code TEXT REFERENCES curriculum_editions(code) ON DELETE SET NULL ON UPDATE CASCADE,
  is_independent INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS past_editions (
  edition_key TEXT PRIMARY KEY REFERENCES curriculum_editions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  edition_title TEXT NOT NULL,
  generation TEXT,
  academic_years TEXT,
  badge TEXT,
  badge_color TEXT,
  banner_border TEXT,
  total_years INTEGER NOT NULL DEFAULT 4,
  total_terms INTEGER NOT NULL DEFAULT 12,
  total_units TEXT,
  total_courses TEXT
);

CREATE TABLE IF NOT EXISTS past_edition_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_key TEXT NOT NULL REFERENCES past_editions(edition_key) ON DELETE CASCADE ON UPDATE CASCADE,
  year_num INTEGER NOT NULL,
  ay TEXT NOT NULL,
  title TEXT NOT NULL,
  units TEXT,
  bg_class TEXT,
  text_class TEXT,
  UNIQUE(edition_key, year_num)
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

CREATE TABLE IF NOT EXISTS course_requisites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  target_course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('prereq', 'coreq', 'soft_prereq')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(course_id, target_course_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_course_req_target ON course_requisites(target_course_id);

CREATE TABLE IF NOT EXISTS obe_versions (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK(domain IN ('mvv', 'ga', 'peo', 'so')),
  name TEXT NOT NULL,
  standard TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  status_class TEXT,
  effective TEXT,
  notes TEXT,
  parent_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  vision TEXT,
  mission TEXT,
  core_values TEXT,
  soe_goal TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_obe_versions_domain ON obe_versions(domain, sort_order);

CREATE TABLE IF NOT EXISTS obe_graduate_attributes (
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
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(version_id, item_key)
);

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
  program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
  curriculum_version_label TEXT NOT NULL,
  curriculum_label TEXT,
  so_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  so_version_label TEXT,
  so_count INTEGER NOT NULL DEFAULT 0,
  peo_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  peo_version_label TEXT,
  peo_count INTEGER NOT NULL DEFAULT 0,
  ga_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ga_version_label TEXT,
  ga_count INTEGER NOT NULL DEFAULT 0,
  mvv_version_id TEXT REFERENCES obe_versions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  mvv_version_label TEXT,
  map_revision TEXT,
  status TEXT NOT NULL,
  status_class TEXT,
  created_at TEXT,
  notes TEXT,
  approved_by TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS faculty_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  school_id TEXT REFERENCES schools(id) ON DELETE SET NULL ON UPDATE CASCADE,
  rank_title TEXT,
  cluster TEXT,
  status TEXT NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS faculty_course_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id TEXT NOT NULL REFERENCES faculty_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL ON UPDATE CASCADE,
  course_code TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(faculty_id, course_code)
);

CREATE TABLE IF NOT EXISTS institutional_pillars (
  pillar_key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_hash TEXT,
  ts TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  summary TEXT,
  diff_json TEXT
);

CREATE TABLE IF NOT EXISTS registrar_documents (
  sheet_index INTEGER PRIMARY KEY,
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
