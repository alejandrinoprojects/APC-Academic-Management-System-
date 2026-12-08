# Course Management (`COURSE`) — Subsystem Migrations

Place additive SQL migration files here (e.g. `001_create_crs_sections.sql`).

## Rules
- All tables MUST start with the owned prefix **`crs_`** (e.g. `crs_sections`, `crs_schedules`, `crs_faculty_loads`, `crs_rooms`).
- Views must start with `v_crs_` and indexes with `idx_crs_`.
- Foreign keys MAY reference canonical core tables such as `courses(id)`, `curriculum_editions(code)`, `programs(code)`, `users(id)`, and `faculty_members(id)`.
- Do NOT mutate core AMS tables directly in SQL; record audit events via `POST /ams_api/v1/audit`.

## Run
```bash
python database/apply_subsystem_migrations.py --subsystem course --dry-run
python database/apply_subsystem_migrations.py --subsystem course
```
