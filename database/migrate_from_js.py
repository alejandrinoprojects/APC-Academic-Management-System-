import json
import os
import re
import sqlite3
import subprocess
import tempfile

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "database", "apc_ams.sqlite")
SCHEMA_PATH = os.path.join(BASE_DIR, "database", "schema.sql")


def read_text(rel_path):
    with open(os.path.join(BASE_DIR, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def extract_js_literal(src, var_pattern, custom_assign=False):
    """Find `var_pattern =` (or custom_assign) and extract the balanced JS array/object literal."""
    pat = var_pattern if custom_assign else (var_pattern + r"\s*=\s*")
    m = re.search(pat, src)
    if not m:
        raise ValueError(f"Pattern not found: {var_pattern}")
    i = m.end()
    while i < len(src) and src[i] in " \t\r\n":
        i += 1
    if src[i] not in "[{":
        raise ValueError(f"Expected [ or {{ for {var_pattern}, got {src[i:i+20]!r}")

    stack = []
    in_str = None
    escape = False
    start = i
    while i < len(src):
        ch = src[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
        else:
            if ch in ("'", '"', "`"):
                in_str = ch
            elif ch == "/" and i + 1 < len(src) and src[i + 1] == "/":
                nl = src.find("\n", i)
                i = nl if nl != -1 else len(src)
                continue
            elif ch == "/" and i + 1 < len(src) and src[i + 1] == "*":
                end_c = src.find("*/", i + 2)
                i = (end_c + 2) if end_c != -1 else len(src)
                continue
            elif ch in "[{":
                stack.append(ch)
            elif ch in "]}":
                if not stack:
                    raise ValueError(f"Unbalanced {ch} in {var_pattern}")
                stack.pop()
                if not stack:
                    return src[start : i + 1]
        i += 1
    raise ValueError(f"Unterminated literal for {var_pattern}")


def eval_js_literals(expressions_dict, preamble=""):
    """Evaluate a dict of {name: js_literal_expr} in Node and return Python dict."""
    parts = [preamble, "const out = {};"]
    for k, expr in expressions_dict.items():
        parts.append(f"out[{json.dumps(k)}] = ({expr});")
    parts.append("process.stdout.write(JSON.stringify(out));")
    script = "\n".join(parts)
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
        tf.write(script)
        tf_path = tf.name
    try:
        res = subprocess.run(["node", tf_path], capture_output=True, text=True, encoding="utf-8")
        if res.returncode != 0:
            raise RuntimeError(f"Node eval failed for {list(expressions_dict.keys())}: {res.stderr}")
        return json.loads(res.stdout)
    finally:
        os.remove(tf_path)


def main():
    admin_js = read_text("js/admin_schools.js")
    cw_js = read_text("js/curriculum_workbench.js")
    audit_js = read_text("js/audit_trail.js")
    past_js = read_text("js/past_flowchart_engine.js")
    reg_js = read_text("js/registrar_docs.js")
    excel_js = read_text("js/official_excel_sheets.js")

    exprs = {
        "ARCHIVED_SCHOOLS_BACKUP": extract_js_literal(admin_js, r"const\s+ARCHIVED_SCHOOLS_BACKUP"),
        "ARCHIVED_SOE_PROGRAMS_BACKUP": extract_js_literal(admin_js, r"const\s+ARCHIVED_SOE_PROGRAMS_BACKUP"),
        "ACADEMIC_SCHOOLS_DATA": extract_js_literal(admin_js, r"const\s+ACADEMIC_SCHOOLS_DATA"),
        "DEFAULT_PILLARS": extract_js_literal(admin_js, r"const\s+DEFAULT_PILLARS"),
        "AUDIT_LOG": extract_js_literal(audit_js, r"window\.AUDIT_LOG\s*=\s*window\.AUDIT_LOG\s*\|\|\s*", custom_assign=True),
        "PAST_EDITIONS_META": extract_js_literal(past_js, r"const\s+PAST_EDITIONS_META"),
        "PAST_COURSES_2021": extract_js_literal(past_js, r"const\s+PAST_COURSES_2021"),
        "OFFICIAL_BASELINE_74_COURSES": extract_js_literal(cw_js, r"const\s+OFFICIAL_BASELINE_74_COURSES"),
        "COHORTS_CONFIG": extract_js_literal(cw_js, r"const\s+COHORTS_CONFIG"),
        "SCHOOL_METADATA": extract_js_literal(cw_js, r"const\s+SCHOOL_METADATA"),
        "PROGRAM_TO_SCHOOL_MAP": extract_js_literal(cw_js, r"const\s+PROGRAM_TO_SCHOOL_MAP"),
        "DEFAULT_CURRICULUM_CATEGORIES": extract_js_literal(cw_js, r"const\s+DEFAULT_CURRICULUM_CATEGORIES"),
        "DEFAULT_FACULTY_MEMBERS": extract_js_literal(cw_js, r"const\s+DEFAULT_FACULTY_MEMBERS"),
        "DEFAULT_OBE_CONFIG": extract_js_literal(cw_js, r"const\s+DEFAULT_OBE_CONFIG"),
        "DEFAULT_CURRICULUM_MAPS": extract_js_literal(cw_js, r"const\s+DEFAULT_CURRICULUM_MAPS"),
        "DEFAULT_FLOW_GA_DEFS": extract_js_literal(cw_js, r"const\s+DEFAULT_FLOW_GA_DEFS"),
        "DEFAULT_FLOW_PEO_DEFS": extract_js_literal(cw_js, r"const\s+DEFAULT_FLOW_PEO_DEFS"),
        "DEFAULT_FLOW_SO_DEFS": extract_js_literal(cw_js, r"const\s+DEFAULT_FLOW_SO_DEFS"),
        "SO_VERSION_REGISTRY": extract_js_literal(cw_js, r"window\.SO_VERSION_REGISTRY"),
        "PEO_VERSION_REGISTRY": extract_js_literal(cw_js, r"window\.PEO_VERSION_REGISTRY"),
        "GA_VERSION_REGISTRY": extract_js_literal(cw_js, r"window\.GA_VERSION_REGISTRY"),
        "MVV_VERSION_REGISTRY": extract_js_literal(cw_js, r"window\.MVV_VERSION_REGISTRY"),
        "REGISTRAR_DOCS": extract_js_literal(reg_js, r"window\.REGISTRAR_DOCS"),
        "OFFICIAL_EXCEL_SHEETS": extract_js_literal(excel_js, r"window\.OFFICIAL_EXCEL_SHEETS"),
    }

    preamble = (
        f"const DEFAULT_FLOW_GA_DEFS = {exprs['DEFAULT_FLOW_GA_DEFS']};\n"
        f"const DEFAULT_FLOW_PEO_DEFS = {exprs['DEFAULT_FLOW_PEO_DEFS']};\n"
        f"const DEFAULT_FLOW_SO_DEFS = {exprs['DEFAULT_FLOW_SO_DEFS']};\n"
    )
    data = {}
    keys = list(exprs.keys())
    for idx in range(0, len(keys), 6):
        batch = {k: exprs[k] for k in keys[idx : idx + 6]}
        data.update(eval_js_literals(batch, preamble=preamble))

    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON;")
    with open(SCHEMA_PATH, "r", encoding="utf-8") as sf:
        conn.executescript(sf.read())

    cur = conn.cursor()

    # 1. Schools & Programs (Active + Archived)
    for order, s in enumerate(data["ACADEMIC_SCHOOLS_DATA"]):
        cur.execute(
            """INSERT INTO schools (id, name, banner_title, color, badge_border, badge_bg, banner_grad, director, is_archived, banner_image, logo_image, programs_json, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)""",
            (
                s["id"], s["name"], s.get("bannerTitle", "SCHOOL OF"), s.get("color", "#002855"),
                s.get("badgeBorder", ""), s.get("badgeBg", ""), s.get("bannerGrad", ""),
                s.get("director", ""), s.get("bannerImage"), s.get("logoImage"),
                json.dumps(s.get("programs", []), ensure_ascii=False), order,
            ),
        )
        for p in s.get("programs", []):
            cur.execute(
                """INSERT OR REPLACE INTO programs (code, school_id, name, director, is_archived, metadata_json)
                   VALUES (?, ?, ?, ?, 0, ?)""",
                (p.get("code", p.get("name")), s["id"], p.get("name", ""), s.get("director", ""), json.dumps(p, ensure_ascii=False)),
            )

    for order, s in enumerate(data["ARCHIVED_SCHOOLS_BACKUP"], start=100):
        cur.execute(
            """INSERT OR IGNORE INTO schools (id, name, banner_title, color, badge_border, badge_bg, banner_grad, director, is_archived, banner_image, logo_image, programs_json, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)""",
            (
                s["id"], s["name"], s.get("bannerTitle", "SCHOOL OF"), s.get("color", "#002855"),
                s.get("badgeBorder", ""), s.get("badgeBg", ""), s.get("bannerGrad", ""),
                s.get("director", ""), s.get("bannerImage"), s.get("logoImage"),
                json.dumps(s.get("programs", []), ensure_ascii=False), order,
            ),
        )
        for p in s.get("programs", []):
            p_code = p.get("code", p.get("name")) if isinstance(p, dict) else str(p)
            p_name = p.get("name", p_code) if isinstance(p, dict) else str(p)
            cur.execute(
                """INSERT OR REPLACE INTO programs (code, school_id, name, director, is_archived, metadata_json)
                   VALUES (?, ?, ?, ?, 1, ?)""",
                (p_code, s["id"], p_name, s.get("director", ""), json.dumps(p if isinstance(p, dict) else {"code": p_code, "name": p_name}, ensure_ascii=False)),
            )

    for p in data["ARCHIVED_SOE_PROGRAMS_BACKUP"]:
        p_code = p.get("code", p.get("name")) if isinstance(p, dict) else str(p)
        p_name = p.get("name", p_code) if isinstance(p, dict) else str(p)
        cur.execute(
            """INSERT OR REPLACE INTO programs (code, school_id, name, director, is_archived, metadata_json)
               VALUES (?, 'soe', ?, 'SOE Executive Director', 1, ?)""",
            (p_code, p_name, json.dumps(p if isinstance(p, dict) else {"code": p_code, "name": p_name}, ensure_ascii=False)),
        )

    # 2. Institutional Pillars
    for k, v in data["DEFAULT_PILLARS"].items():
        title = v.get("title", k.upper()) if isinstance(v, dict) else k.upper()
        cur.execute(
            "INSERT INTO institutional_pillars (pillar_key, title, content_json) VALUES (?, ?, ?)",
            (k, title, json.dumps(v, ensure_ascii=False)),
        )

    # 3. Curriculum Categories
    for order, cat in enumerate(data["DEFAULT_CURRICULUM_CATEGORIES"]):
        cur.execute(
            """INSERT INTO curriculum_categories (id, name, color, bg_class, border_class, text_class, min_units, sort_order, extra_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                cat.get("id", f"cat_{order}"), cat.get("name", ""), cat.get("color", ""),
                cat.get("bg", ""), cat.get("border", ""), cat.get("text", ""),
                float(cat.get("minUnits", 0) or 0), order, json.dumps(cat, ensure_ascii=False),
            ),
        )

    # 4. Cohorts & Editions
    for order, coh in enumerate(data["COHORTS_CONFIG"]):
        cid = str(coh.get("id", f"cohort_{order}"))
        cur.execute(
            "INSERT INTO cohorts (id, sort_order, payload_json) VALUES (?, ?, ?)",
            (cid, order, json.dumps(coh, ensure_ascii=False)),
        )

    # 5. Courses (CPE2026 baseline 74 + CPE2021 historical)
    so_letters = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"]

    def insert_courses(edition_code, course_list):
        for c in course_list:
            so_map = c.get("soMap", {})
            if not so_map and isinstance(c.get("sos"), list):
                so_map = {
                    so_letters[i]: val
                    for i, val in enumerate(c["sos"])
                    if i < len(so_letters) and val and val != "-"
                }
            cur.execute(
                """INSERT INTO courses (edition_code, row_num, year, term, col_num, code, title, description, units, lec, lab, category, prereqs_json, coreqs_json, soft_prereqs_json, so_map_json, extra_json)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    edition_code, c.get("row"), int(c.get("year", 1) or 1), int(c.get("term", 1) or 1),
                    c.get("col"), c["code"], c.get("title", ""), c.get("description", c.get("desc", "")),
                    float(c.get("units", 0) or 0), float(c.get("lec", 0) or 0), float(c.get("lab", 0) or 0),
                    c.get("category", c.get("group", "")), json.dumps(c.get("prereqs", []), ensure_ascii=False),
                    json.dumps(c.get("coreqs", []), ensure_ascii=False),
                    json.dumps(c.get("softPrereqs", []), ensure_ascii=False),
                    json.dumps(so_map, ensure_ascii=False),
                    json.dumps(c, ensure_ascii=False),
                ),
            )

    insert_courses("CPE2026", data["OFFICIAL_BASELINE_74_COURSES"])
    insert_courses("CPE2021", data["PAST_COURSES_2021"])

    # 6. Past Editions Meta
    for k, v in data["PAST_EDITIONS_META"].items():
        cur.execute("INSERT INTO past_editions (edition_key, meta_json) VALUES (?, ?)", (k, json.dumps(v, ensure_ascii=False)))

    # 7. OBE GAs, PEOs, SOs, Versions, Curriculum Maps
    for order, g in enumerate(data["DEFAULT_FLOW_GA_DEFS"]):
        cur.execute("INSERT INTO obe_graduate_attributes (id, sort_order, payload_json) VALUES (?, ?, ?)", (g["id"], order, json.dumps(g, ensure_ascii=False)))
    for order, p in enumerate(data["DEFAULT_FLOW_PEO_DEFS"]):
        cur.execute("INSERT INTO obe_peos (id, sort_order, payload_json) VALUES (?, ?, ?)", (p["id"], order, json.dumps(p, ensure_ascii=False)))
    for order, s in enumerate(data["DEFAULT_FLOW_SO_DEFS"]):
        cur.execute("INSERT INTO obe_student_outcomes (id, sort_order, payload_json) VALUES (?, ?, ?)", (s["id"], order, json.dumps(s, ensure_ascii=False)))

    for domain, key in [("so", "SO_VERSION_REGISTRY"), ("peo", "PEO_VERSION_REGISTRY"), ("ga", "GA_VERSION_REGISTRY"), ("mvv", "MVV_VERSION_REGISTRY")]:
        for order, item in enumerate(data[key]):
            cur.execute("INSERT INTO obe_versions (id, domain, sort_order, payload_json) VALUES (?, ?, ?, ?)", (item["id"], domain, order, json.dumps(item, ensure_ascii=False)))

    for order, cm in enumerate(data["DEFAULT_CURRICULUM_MAPS"]):
        cur.execute("INSERT INTO curriculum_maps (id, sort_order, payload_json) VALUES (?, ?, ?)", (cm["id"], order, json.dumps(cm, ensure_ascii=False)))

    # 8. Faculty Members
    for fm in data["DEFAULT_FACULTY_MEMBERS"]:
        assigned_courses = fm.get("assignedCourses") or fm.get("courses") or []
        cur.execute(
            """INSERT INTO faculty_members (id, name, email, school, rank_title, status, assigned_courses_json, extra_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                fm["id"], fm["name"], fm.get("email", ""), fm.get("school", ""),
                fm.get("rank", ""), fm.get("status", "Active"),
                json.dumps(assigned_courses, ensure_ascii=False),
                json.dumps(fm, ensure_ascii=False),
            ),
        )

    # 9. Audit Logs
    for a in data["AUDIT_LOG"]:
        cur.execute(
            """INSERT INTO audit_logs (record_hash, ts, role, action, entity, summary, diff_json)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                a.get("hash", ""), a.get("ts", ""), a.get("role", ""), a.get("action", ""),
                a.get("entity", ""), a.get("summary", ""),
                json.dumps(a.get("diff"), ensure_ascii=False) if a.get("diff") is not None else None,
            ),
        )

    # 10. Registrar Documents (7 sheets)
    sheet_titles = [
        "Sheet 1: Official Flowchart",
        "Sheet 2: Curriculum Prospectus",
        "Sheet 3: Course Catalog",
        "Sheet 4: Program of Study",
        "Sheet 5: OBE Curriculum Map",
        "Sheet 6: Comparative Summary",
        "Sheet 7: Summary of Units",
    ]
    for idx in range(1, 8):
        doc_html = data["REGISTRAR_DOCS"].get(str(idx), "")
        excel_obj = data["OFFICIAL_EXCEL_SHEETS"].get(str(idx), {})
        cur.execute(
            """INSERT INTO registrar_documents (sheet_index, title, doc_html, excel_sheet_json)
               VALUES (?, ?, ?, ?)""",
            (idx, sheet_titles[idx - 1], doc_html, json.dumps(excel_obj, ensure_ascii=False)),
        )

    # 11. App Settings (configs & maps)
    settings_to_seed = {
        "obe_config": data["DEFAULT_OBE_CONFIG"],
        "school_metadata": data["SCHOOL_METADATA"],
        "program_to_school_map": data["PROGRAM_TO_SCHOOL_MAP"],
        "archived_soe_programs": data["ARCHIVED_SOE_PROGRAMS_BACKUP"],
    }
    for sk, sv in settings_to_seed.items():
        cur.execute(
            "INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)",
            (sk, json.dumps(sv, ensure_ascii=False)),
        )

    conn.commit()

    # Print verification counts
    tables = [
        "schools", "programs", "institutional_pillars", "curriculum_categories",
        "cohorts", "courses", "past_editions", "obe_graduate_attributes",
        "obe_peos", "obe_student_outcomes", "obe_versions", "curriculum_maps",
        "faculty_members", "audit_logs", "registrar_documents", "app_settings",
    ]
    print(f"Seeded {DB_PATH}")
    for t in tables:
        cnt = cur.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        print(f"  {t}: {cnt}")

    conn.close()


if __name__ == "__main__":
    main()
