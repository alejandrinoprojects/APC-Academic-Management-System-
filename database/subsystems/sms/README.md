# Syllabus Management (`SMS`) — Subsystem Migrations

Place additive SQL migration files here (e.g. `001_create_sms_syllabi.sql`).

## Rules
- All tables MUST start with the owned prefix **`sms_`** (e.g. `sms_syllabi`, `sms_weekly_plans`, `sms_assessments`).
- Views must start with `v_sms_` and indexes with `idx_sms_`.
- Foreign keys MAY reference canonical core tables such as `courses(id)`, `curriculum_editions(code)`, `programs(code)`, `users(id)`, `faculty_members(id)`, `obe_student_outcomes(id)`, and `course_learning_outcomes(id)`.
- Do NOT mutate core AMS tables directly in SQL; push CLOs via `PUT /ams_api/v1/clos` and audit events via `POST /ams_api/v1/audit`.

## Run
```bash
python database/apply_subsystem_migrations.py --subsystem sms --dry-run
python database/apply_subsystem_migrations.py --subsystem sms
```
