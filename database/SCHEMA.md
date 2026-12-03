# APC Academic Management System — SQLite Database Schema

The application stores all academic, curriculum, OBE, governance, and registrar document data across 17 tables in `database/apc_ams.sqlite` via PHP PDO.

```mermaid
erDiagram
    schools ||--o{ programs : "offers (school_id FK)"
    programs ||--o{ curriculum_editions : "versions (program_code)"
    curriculum_editions ||--o{ courses : "contains (edition_code)"
    curriculum_categories ||--o{ courses : "classifies (category)"
    curriculum_editions ||--o| past_editions : "archives (edition_key)"
    curriculum_editions ||--o{ cohorts : "schedules"
    obe_graduate_attributes ||--o{ obe_peos : "informs"
    obe_peos ||--o{ obe_student_outcomes : "maps_to"
    obe_student_outcomes ||--o{ courses : "mapped_in (so_map_json)"
    curriculum_maps }o--|| curriculum_editions : "snapshots"
    curriculum_maps }o--o{ obe_versions : "references"
    schools ||--o{ faculty_members : "employs (school)"
    faculty_members }o--o{ courses : "assigned (assigned_courses_json)"

    schools {
        TEXT id PK
        TEXT name
        TEXT banner_title
        TEXT color
        TEXT director
        INTEGER is_archived
        TEXT programs_json
        INTEGER sort_order
        TEXT updated_at
    }
    programs {
        TEXT code PK
        TEXT school_id FK
        TEXT name
        TEXT director
        INTEGER is_archived
        TEXT metadata_json
    }
    institutional_pillars {
        TEXT pillar_key PK
        TEXT title
        TEXT content_json
        TEXT updated_at
    }
    curriculum_categories {
        TEXT id PK
        TEXT name
        TEXT color
        REAL min_units
        INTEGER sort_order
        TEXT extra_json
    }
    curriculum_editions {
        TEXT id PK
        TEXT code
        TEXT program_code
        TEXT title
        TEXT academic_years
        TEXT status
        INTEGER is_locked
        REAL total_units
        INTEGER course_count
        TEXT meta_json
    }
    cohorts {
        TEXT id PK
        INTEGER sort_order
        TEXT payload_json
    }
    courses {
        INTEGER id PK
        TEXT edition_code
        INTEGER row_num
        INTEGER year
        INTEGER term
        INTEGER col_num
        TEXT code
        TEXT title
        TEXT description
        REAL units
        REAL lec
        REAL lab
        TEXT category
        TEXT prereqs_json
        TEXT coreqs_json
        TEXT soft_prereqs_json
        TEXT so_map_json
        TEXT extra_json
    }
    past_editions {
        TEXT edition_key PK
        TEXT meta_json
    }
    obe_graduate_attributes {
        TEXT id PK
        INTEGER sort_order
        TEXT payload_json
    }
    obe_peos {
        TEXT id PK
        INTEGER sort_order
        TEXT payload_json
    }
    obe_student_outcomes {
        TEXT id PK
        INTEGER sort_order
        TEXT payload_json
    }
    obe_versions {
        TEXT id PK
        TEXT domain
        INTEGER sort_order
        TEXT payload_json
    }
    curriculum_maps {
        TEXT id PK
        INTEGER sort_order
        TEXT payload_json
    }
    faculty_members {
        TEXT id PK
        TEXT name
        TEXT email
        TEXT school
        TEXT rank_title
        TEXT status
        TEXT assigned_courses_json
        TEXT extra_json
    }
    audit_logs {
        INTEGER id PK
        TEXT record_hash
        TEXT ts
        TEXT role
        TEXT action
        TEXT entity
        TEXT summary
        TEXT diff_json
    }
    registrar_documents {
        INTEGER sheet_index PK
        TEXT title
        TEXT doc_html
        TEXT excel_sheet_json
        TEXT updated_at
    }
    app_settings {
        TEXT setting_key PK
        TEXT setting_value
        TEXT updated_at
    }
```
