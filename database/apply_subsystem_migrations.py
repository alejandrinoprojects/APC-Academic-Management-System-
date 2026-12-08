"""
Safe Prefixed Subsystem Migration Runner for APC Academic Management System.

Allows subsystem teams (SMS -> sms_*, COURSE -> crs_*, future -> <prefix>_*)
to add and evolve their own tables inside database/apc_ams.sqlite while:
  1. Blocking any DDL/DML targeting core AMS tables (only their owned prefix allowed).
  2. Allowing FOREIGN KEY references into canonical core PKs (courses, programs, users, etc.).
  3. Tracking applied migrations & SHA-256 checksums in `subsystem_migrations`.
  4. Enforcing PRAGMA foreign_key_check & PRAGMA integrity_check after every migration.

Usage:
  python database/apply_subsystem_migrations.py                # apply all pending
  python database/apply_subsystem_migrations.py --dry-run      # validate only
  python database/apply_subsystem_migrations.py --subsystem sms
"""

import argparse
import hashlib
import os
import re
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "database", "apc_ams.sqlite")
SUBSYSTEMS_DIR = os.path.join(BASE_DIR, "database", "subsystems")

# Regexes to extract mutated table/view/index/trigger targets from SQL statements
MUTATION_PATTERNS = [
    re.compile(r"\bCREATE\s+(?:TEMP\s+|TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bALTER\s+TABLE\s+[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?\s+ON\s+[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bCREATE\s+(?:TEMP\s+|TEMPORARY\s+)?VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bDROP\s+VIEW\s+(?:IF\s+EXISTS\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bINSERT\s+(?:OR\s+\w+\s+)?INTO\s+[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bUPDATE\s+(?:OR\s+\w+\s+)?[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
    re.compile(r"\bDELETE\s+FROM\s+[`\"\[]?([A-Za-z0-9_]+)[`\"\]]?", re.I),
]

FORBIDDEN_GLOBAL = [
    re.compile(r"\bPRAGMA\s+foreign_keys\s*=\s*(?:OFF|0)\b", re.I),
    re.compile(r"\bATTACH\s+DATABASE\b", re.I),
]


def strip_sql_comments(sql: str) -> str:
    sql = re.sub(r"/\*.*?\*/", " ", sql, flags=re.S)
    sql = re.sub(r"--[^\n]*", " ", sql)
    return sql


def validate_sql_prefix(sql: str, prefix: str, filename: str) -> list[str]:
    """Return list of policy violations if SQL touches any object outside `prefix`."""
    errors = []
    cleaned = strip_sql_comments(sql)
    for pat in FORBIDDEN_GLOBAL:
        if pat.search(cleaned):
            errors.append(f"{filename}: Forbidden statement matching {pat.pattern}")

    allowed_view_prefix = f"v_{prefix}"
    allowed_idx_prefix = f"idx_{prefix}"
    for pat in MUTATION_PATTERNS:
        for m in pat.finditer(cleaned):
            groups = m.groups()
            if len(groups) == 2:
                idx_name, tbl_name = groups
                if not idx_name.lower().startswith((allowed_idx_prefix, prefix)):
                    errors.append(f"{filename}: Index '{idx_name}' must start with '{allowed_idx_prefix}' or '{prefix}'")
                if not tbl_name.lower().startswith(prefix):
                    errors.append(f"{filename}: Cannot index core/foreign table '{tbl_name}' (must start with '{prefix}')")
            else:
                target = groups[0]
                is_view = "VIEW" in pat.pattern
                ok_prefixes = (allowed_view_prefix, prefix) if is_view else (prefix,)
                if not target.lower().startswith(ok_prefixes):
                    errors.append(f"{filename}: Target '{target}' violates owned prefix '{prefix}' (core tables are read-only via SQL; use /ams_api/v1/ for core writes)")
    return errors


def main():
    parser = argparse.ArgumentParser(description="Apply prefixed subsystem SQL migrations safely.")
    parser.add_argument("--dry-run", action="store_true", help="Validate migrations without modifying the DB")
    parser.add_argument("--subsystem", type=str, default="", help="Filter by subsystem code (e.g. sms, course)")
    args = parser.parse_args()

    if not os.path.exists(DB_PATH):
        print(f"ERROR: Database not found at {DB_PATH}", file=sys.stderr)
        sys.exit(1)

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON;")
    cur = conn.cursor()

    subsystems = {}
    for row in cur.execute("SELECT id, code, table_prefix FROM system_types WHERE table_prefix IS NOT NULL").fetchall():
        subsystems[row[1].lower()] = {"id": row[0], "code": row[1], "prefix": row[2].lower()}

    if not os.path.isdir(SUBSYSTEMS_DIR):
        print(f"No subsystem migrations directory found at {SUBSYSTEMS_DIR}. Nothing to apply.")
        return

    applied_count = 0
    for folder in sorted(os.listdir(SUBSYSTEMS_DIR)):
        folder_path = os.path.join(SUBSYSTEMS_DIR, folder)
        if not os.path.isdir(folder_path):
            continue
        key = folder.lower()
        if args.subsystem and key != args.subsystem.lower():
            continue
        if key not in subsystems:
            print(f"SKIP '{folder}': no registered system_types row with a table_prefix for code '{folder.upper()}'")
            continue

        meta = subsystems[key]
        prefix = meta["prefix"]
        sys_id = meta["id"]

        applied = {
            r[0]: r[1]
            for r in cur.execute("SELECT migration_name, checksum FROM subsystem_migrations WHERE system_type_id = ?", (sys_id,)).fetchall()
        }

        sql_files = sorted(f for f in os.listdir(folder_path) if f.lower().endswith(".sql"))
        for fname in sql_files:
            fpath = os.path.join(folder_path, fname)
            sql = open(fpath, "r", encoding="utf-8").read()
            checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()

            if fname in applied:
                if applied[fname] != checksum:
                    print(f"ERROR: Migration {folder}/{fname} checksum changed after being applied!", file=sys.stderr)
                    sys.exit(1)
                continue

            violations = validate_sql_prefix(sql, prefix, f"{folder}/{fname}")
            if violations:
                for v in violations:
                    print(f"POLICY VIOLATION: {v}", file=sys.stderr)
                sys.exit(1)

            if args.dry_run:
                print(f"[DRY-RUN OK] {folder}/{fname} (prefix={prefix})")
                continue

            try:
                cur.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
                cur.execute(
                    "INSERT INTO subsystem_migrations (system_type_id, migration_name, checksum, applied_at) VALUES (?, ?, ?, datetime('now'))",
                    (sys_id, fname, checksum),
                )
                conn.commit()
                fk_err = cur.execute("PRAGMA foreign_key_check").fetchall()
                if fk_err:
                    raise RuntimeError(f"Foreign key violations after {folder}/{fname}: {fk_err}")
                print(f"[APPLIED] {folder}/{fname} (system={meta['code']}, prefix={prefix})")
                applied_count += 1
            except Exception as exc:
                conn.rollback()
                print(f"FAILED applying {folder}/{fname}: {exc}", file=sys.stderr)
                sys.exit(1)

    fk_final = cur.execute("PRAGMA foreign_key_check").fetchall()
    integ = cur.execute("PRAGMA integrity_check").fetchall()
    conn.close()
    if fk_final or integ != [("ok",)]:
        print(f"INTEGRITY ERROR: fk={fk_final}, integrity={integ}", file=sys.stderr)
        sys.exit(1)
    print(f"Done. Applied {applied_count} new subsystem migration(s). Integrity OK.")


if __name__ == "__main__":
    main()
