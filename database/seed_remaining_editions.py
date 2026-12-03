import json
import os
import sqlite3
import subprocess
import tempfile

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "database", "apc_ams.sqlite")
PAST_JS = os.path.join(BASE_DIR, "js", "past_flowchart_engine.js")


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Load CPE2021 courses from SQLite
    rows2021 = cur.execute("SELECT extra_json FROM courses WHERE edition_code = 'CPE2021' ORDER BY year, term, row_num, id").fetchall()
    courses2021 = [json.loads(r[0]) for r in rows2021]

    with open(PAST_JS, "r", encoding="utf-8") as f:
        past_src = f.read()

    start = past_src.index("function buildEditionsCatalog()")
    end = past_src.index("const PAST_EDITIONS_DATA = buildEditionsCatalog();")
    fn_code = past_src[start:end]

    script = (
        f"const PAST_COURSES_2021 = {json.dumps(courses2021, ensure_ascii=False)};\n"
        + fn_code
        + "\nprocess.stdout.write(JSON.stringify(buildEditionsCatalog()));\n"
    )

    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
        tf.write(script)
        tf_path = tf.name
    try:
        res = subprocess.run(["node", tf_path], capture_output=True, text=True, encoding="utf-8", check=True)
        catalog = json.loads(res.stdout)
    finally:
        os.remove(tf_path)

    for ed_code, clist in catalog.items():
        cur.execute("DELETE FROM courses WHERE edition_code = ?", (ed_code,))
        for idx, c in enumerate(clist):
            cur.execute(
                """INSERT OR REPLACE INTO courses
                   (edition_code, row_num, year, term, col_num, code, title, description, units, lec, lab, category, prereqs_json, coreqs_json, soft_prereqs_json, so_map_json, extra_json)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    ed_code, c.get("row", idx + 1), int(c.get("year", 1) or 1), int(c.get("term", 1) or 1),
                    c.get("col"), c["code"], c.get("title", ""), c.get("desc", c.get("description", "")),
                    float(c.get("units", 0) or 0), float(c.get("lec", 0) or 0), float(c.get("lab", 0) or 0),
                    c.get("group", c.get("category", "")),
                    json.dumps(c.get("prereqs", []), ensure_ascii=False),
                    json.dumps(c.get("coreqs", []), ensure_ascii=False),
                    json.dumps(c.get("softPrereqs", []), ensure_ascii=False),
                    json.dumps(c.get("soMap", {}), ensure_ascii=False),
                    json.dumps(c, ensure_ascii=False),
                ),
            )

    # Populate curriculum_editions
    editions = [
        ("CPE2027", "CPE2027", "BSCpE", "BSCpE 2027–2031", "AY 2027–2031", "UNLOCKED DRAFT", 0, 184.0, 74, '{"baseline_edition":"CPE2026","cohort_linked":true}'),
        ("CPE2026", "CPE2026", "BSCpE", "CPE2026 Curriculum", "AY 2026–2030", "Active", 1, 184.0, 74, '{"cohort_linked":false}'),
        ("CPE2025", "CPE2025", "BSCpE", "CPE2025 Curriculum", "AY 2025–2029", "Enrolled", 1, 184.0, 74, '{"baseline_edition":"CPE2026","cohort_linked":true}'),
        ("CPE2024", "CPE2024", "BSCpE", "CPE2024 Curriculum", "AY 2024–2028", "Enrolled", 1, 184.0, 74, '{"baseline_edition":"CPE2026","cohort_linked":true}'),
        ("CPE2023", "CPE2023", "BSCpE", "CPE2023 Curriculum", "AY 2023–2027", "Enrolled", 1, 184.0, 74, '{"baseline_edition":"CPE2026","cohort_linked":true}'),
        ("CPE2021", "CPE2021", "BSCpE", "CPE2021 Historical Baseline", "AY 2021–2025", "Archived", 1, 169.0, 69, '{"alias_of":"BSCpE-2021"}'),
    ]
    pe_rows = cur.execute("SELECT edition_key, meta_json FROM past_editions").fetchall()
    for ek, mj in pe_rows:
        m = json.loads(mj)
        clist = catalog.get(ek, [])
        total_u = sum(float(c.get("units", 0) or 0) for c in clist)
        editions.append((
            ek, ek, "BSCpE", m.get("title", ek), m.get("ay", ""), "Archived", 1, total_u, len(clist), "{}"
        ))

    cur.execute("DELETE FROM curriculum_editions")
    for ed in editions:
        cur.execute(
            """INSERT INTO curriculum_editions (id, code, program_code, title, academic_years, status, is_locked, total_units, course_count, meta_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            ed,
        )

    conn.commit()
    print("courses by edition:", cur.execute("SELECT edition_code, COUNT(*) FROM courses GROUP BY edition_code ORDER BY edition_code").fetchall())
    print("curriculum_editions count:", cur.execute("SELECT COUNT(*) FROM curriculum_editions").fetchone()[0])
    conn.close()


if __name__ == "__main__":
    main()
