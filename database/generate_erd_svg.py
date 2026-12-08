"""
Generate a clean, publication-grade, tables-only vector SVG Entity-Relationship
Diagram (ERD) using proper Crow's Foot (IE) cardinality notation (1:N, 0..1:N,
1:0..1, 0..1:0..1, self-referencing lineage loops, and orthogonal Manhattan
routing) directly from the live normalized SQLite database (database/apc_ams.sqlite).

Outputs:
  - database/APC_AMS_ERD.svg
"""

import html
import os
import sqlite3
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "database", "apc_ams.sqlite")
OUT_SVG = os.path.join(BASE_DIR, "database", "APC_AMS_ERD.svg")

# Balanced 6-column x 3-row pure-tables poster architecture (zero wasted whitespace):
#   Row 1 (6 cols): D1 RBAC (3 cols) + D2 Academic Structure & Subsystems (3 cols)
#   Row 2 (6 cols): D4 Curriculum & CHED (4 cols) + D3 Faculty & Delegations (2 cols)
#   Row 3 (6 cols): D5 OBE Hierarchy & CLO Stack (6 cols, flowing left-to-right)
DOMAINS = [
    {
        "id": "rbac",
        "title": "1. RBAC, IDENTITY & GOVERNANCE",
        "accent": "#002855",
        "bg": "#F0F6FF",
        "border": "#93C5FD",
        "pill_bg": "#DBEAFE",
        "pill_fg": "#1E3A8A",
        "columns": [
            ["roles", "permissions"],
            ["role_permissions", "users"],
            ["approval_requests", "audit_logs", "audit_log_diffs"],
        ],
    },
    {
        "id": "structure",
        "title": "2. ACADEMIC STRUCTURE & SUBSYSTEM REGISTRY",
        "accent": "#B45309",
        "bg": "#FFFBEB",
        "border": "#FCD34D",
        "pill_bg": "#FEF3C7",
        "pill_fg": "#92400E",
        "columns": [
            ["schools", "system_types"],
            ["programs", "program_system_types"],
            ["subsystem_api_keys", "subsystem_migrations", "app_settings"],
        ],
    },
    {
        "id": "curriculum",
        "title": "3. CURRICULUM EDITIONS, COURSES & CHED COMPLIANCE",
        "accent": "#0F766E",
        "bg": "#F0FDFA",
        "border": "#5EEAD4",
        "pill_bg": "#CCFBF1",
        "pill_fg": "#115E59",
        "columns": [
            ["ched_import_staging", "ched_cmo_registry", "ched_benchmarks"],
            ["curriculum_categories", "cohorts", "registrar_documents"],
            ["curriculum_editions", "past_editions", "past_edition_years"],
            ["courses", "course_requisites"],
        ],
    },
    {
        "id": "faculty",
        "title": "4. FACULTY & TIME-BOUNDED DELEGATIONS",
        "accent": "#6D28D9",
        "bg": "#F5F3FF",
        "border": "#C4B5FD",
        "pill_bg": "#EDE9FE",
        "pill_fg": "#5B21B6",
        "columns": [
            ["faculty_members"],
            ["faculty_course_assignments", "curriculum_delegations"],
        ],
    },
    {
        "id": "obe",
        "title": "5. OBE HIERARCHY (MVV, GA -> PEO -> SO -> COURSE & CLO)",
        "accent": "#4338CA",
        "bg": "#EEF2FF",
        "border": "#A5B4FC",
        "pill_bg": "#E0E7FF",
        "pill_fg": "#3730A3",
        "columns": [
            ["obe_versions", "obe_mvv_statements", "curriculum_maps"],
            ["ga_definitions", "peo_definitions", "so_definitions"],
            ["obe_graduate_attributes", "obe_peos"],
            ["obe_student_outcomes", "peo_ga_mappings", "so_peo_mappings"],
            ["course_so_mappings", "clo_versions", "clo_definitions"],
            ["course_learning_outcomes", "clo_so_mappings"],
        ],
    },
]

# Key structural cross-domain bridges routed cleanly as full orthogonal corridor lines;
# secondary cross-domain FKs (e.g. created_by -> users.id across 11 tables) render as
# crisp inline Crow's Foot reference pills so zero spaghetti lines cross unrelated tables.
BACKBONE_CROSS_BRIDGES = {
    ("faculty_members", "user_id", "users", "id"),
    ("faculty_members", "program_code", "programs", "code"),
    ("faculty_course_assignments", "course_id", "courses", "id"),
    ("curriculum_delegations", "edition_code", "curriculum_editions", "code"),
    ("curriculum_editions", "program_code", "programs", "code"),
    ("curriculum_editions", "curriculum_map_id", "curriculum_maps", "id"),
    ("course_so_mappings", "course_id", "courses", "id"),
    ("clo_versions", "course_id", "courses", "id"),
    ("clo_definitions", "course_id", "courses", "id"),
}


def esc(s) -> str:
    return html.escape(str(s), quote=True)


def introspect_db(db_path: str):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    tables = {}
    all_table_names = [
        r[0]
        for r in cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
    ]

    fks = []
    for tbl in all_table_names:
        cols_raw = cur.execute(f'PRAGMA table_info("{tbl}")').fetchall()
        fks_raw = cur.execute(f'PRAGMA foreign_key_list("{tbl}")').fetchall()
        idx_raw = cur.execute(f'PRAGMA index_list("{tbl}")').fetchall()
        row_cnt = cur.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0]

        pk_cols = [c[1] for c in cols_raw if c[5] > 0]
        uk_single = set()
        for idx in idx_raw:
            if idx[2] == 1 and idx[3] != "pk":
                info = cur.execute(f'PRAGMA index_info("{idx[1]}")').fetchall()
                if len(info) == 1 and info[0][2]:
                    uk_single.add(info[0][2])

        col_notnull = {c[1]: bool(c[3]) for c in cols_raw}

        fk_cols = {}
        for fk in fks_raw:
            fc, tt, tc = fk[3], fk[2], fk[4]
            is_optional_parent = not col_notnull.get(fc, False)
            is_unique_child = (fc in uk_single) or (len(pk_cols) == 1 and pk_cols[0] == fc)
            parent_card = "0..1" if is_optional_parent else "1"
            child_card = "0..1" if is_unique_child else "0..N"
            if tbl == tt:
                short_label = "0..1:0..N (self)"
            elif child_card == "0..1":
                short_label = f"{parent_card}:0..1"
            else:
                short_label = f"{parent_card}:N" if parent_card == "1" else "0..1:N"

            fk_meta = {
                "from_table": tbl,
                "from_col": fc,
                "to_table": tt,
                "to_col": tc,
                "on_delete": fk[6],
                "parent_card": parent_card,
                "child_card": child_card,
                "label": short_label,
            }
            fk_cols[fc] = fk_meta
            fks.append(fk_meta)

        cols = []
        for c in cols_raw:
            cname = c[1]
            ctype = (c[2] or "TEXT").upper()
            cols.append(
                {
                    "name": cname,
                    "type": ctype,
                    "notnull": bool(c[3]),
                    "pk": c[5] > 0,
                    "fk": cname in fk_cols,
                    "uk": cname in uk_single,
                    "fk_meta": fk_cols.get(cname),
                }
            )

        tables[tbl] = {"name": tbl, "cols": cols, "count": row_cnt, "pk_cols": pk_cols}

    conn.close()
    return tables, fks


def draw_crows_foot_end(x: float, y: float, direction: int, kind: str, color: str) -> str:
    """Draw crisp IE Crow's Foot symbols oriented horizontally at the card edge."""
    d = direction
    elems = [f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x + d*20:.1f}" y2="{y:.1f}" stroke="{color}" stroke-width="1.8"/>']
    if kind == "1":
        elems.append(f'<line x1="{x + d*6:.1f}" y1="{y - 6:.1f}" x2="{x + d*6:.1f}" y2="{y + 6:.1f}" stroke="{color}" stroke-width="1.8"/>')
        elems.append(f'<line x1="{x + d*11:.1f}" y1="{y - 6:.1f}" x2="{x + d*11:.1f}" y2="{y + 6:.1f}" stroke="{color}" stroke-width="1.8"/>')
    elif kind == "0..1":
        elems.append(f'<line x1="{x + d*6:.1f}" y1="{y - 6:.1f}" x2="{x + d*6:.1f}" y2="{y + 6:.1f}" stroke="{color}" stroke-width="1.8"/>')
        elems.append(f'<circle cx="{x + d*14:.1f}" cy="{y:.1f}" r="3.8" fill="#FFFFFF" stroke="{color}" stroke-width="1.8"/>')
    elif kind == "0..N":
        elems.append(f'<path d="M {x + d*11:.1f} {y:.1f} L {x + d*1:.1f} {y - 6.5:.1f} M {x + d*11:.1f} {y:.1f} L {x + d*1:.1f} {y + 6.5:.1f}" stroke="{color}" stroke-width="1.8" stroke-linecap="round"/>')
        elems.append(f'<circle cx="{x + d*16.5:.1f}" cy="{y:.1f}" r="3.8" fill="#FFFFFF" stroke="{color}" stroke-width="1.8"/>')
    elif kind == "1..N":
        elems.append(f'<path d="M {x + d*11:.1f} {y:.1f} L {x + d*1:.1f} {y - 6.5:.1f} M {x + d*11:.1f} {y:.1f} L {x + d*1:.1f} {y + 6.5:.1f}" stroke="{color}" stroke-width="1.8" stroke-linecap="round"/>')
        elems.append(f'<line x1="{x + d*14:.1f}" y1="{y - 6:.1f}" x2="{x + d*14:.1f}" y2="{y + 6:.1f}" stroke="{color}" stroke-width="1.8"/>')
    return "\n    ".join(elems)


def ortho_path_rounded(pts, r=8.0) -> str:
    clean = [pts[0]]
    for p in pts[1:]:
        if abs(p[0] - clean[-1][0]) > 0.1 or abs(p[1] - clean[-1][1]) > 0.1:
            clean.append(p)
    if len(clean) < 2:
        return ""
    if len(clean) == 2:
        return f"M {clean[0][0]:.1f} {clean[0][1]:.1f} L {clean[1][0]:.1f} {clean[1][1]:.1f}"

    d = [f"M {clean[0][0]:.1f} {clean[0][1]:.1f}"]
    for i in range(1, len(clean) - 1):
        p0, p1, p2 = clean[i - 1], clean[i], clean[i + 1]
        v1x, v1y = p1[0] - p0[0], p1[1] - p0[1]
        v2x, v2y = p2[0] - p1[0], p2[1] - p1[1]
        l1 = (v1x * v1x + v1y * v1y) ** 0.5
        l2 = (v2x * v2x + v2y * v2y) ** 0.5
        if l1 < 0.5 or l2 < 0.5:
            d.append(f"L {p1[0]:.1f} {p1[1]:.1f}")
            continue
        cr = min(r, l1 / 2.2, l2 / 2.2)
        ax = p1[0] - (v1x / l1) * cr
        ay = p1[1] - (v1y / l1) * cr
        bx = p1[0] + (v2x / l2) * cr
        by = p1[1] + (v2y / l2) * cr
        d.append(f"L {ax:.1f} {ay:.1f} Q {p1[0]:.1f} {p1[1]:.1f} {bx:.1f} {by:.1f}")
    d.append(f"L {clean[-1][0]:.1f} {clean[-1][1]:.1f}")
    return " ".join(d)


def build_svg():
    tables, fks = introspect_db(DB_PATH)

    placed = {t for d in DOMAINS for col in d["columns"] for t in col}
    missing = sorted(set(tables.keys()) - placed)
    if missing:
        DOMAINS[-1]["columns"][-1].extend(missing)

    CARD_W = 324
    COL_GAP = 132
    CARD_GAP_Y = 38
    HDR_H = 36
    ROW_H = 22
    PAD_B = 10
    LANE_PAD_X = 48
    LANE_PAD_RIGHT = 68
    LANE_PAD_TOP = 58
    LANE_PAD_BOT = 36
    OUTER_PAD = 44
    HEADER_H = 144
    LANE_GAP_X = 76
    LANE_GAP_Y = 74

    def card_height(tbl_name: str) -> int:
        return HDR_H + len(tables[tbl_name]["cols"]) * ROW_H + PAD_B

    def lane_size(domain):
        ncols = len(domain["columns"])
        w = LANE_PAD_X + ncols * CARD_W + (ncols - 1) * COL_GAP + LANE_PAD_RIGHT
        col_heights = []
        for col in domain["columns"]:
            h = sum(card_height(t) for t in col) + max(0, len(col) - 1) * CARD_GAP_Y
            col_heights.append(h)
        h = LANE_PAD_TOP + max(col_heights, default=140) + LANE_PAD_BOT
        return w, h

    sizes = {d["id"]: lane_size(d) for d in DOMAINS}

    # Compute exact aligned 6-column row widths so left & right borders line up flush across all 3 rows!
    r1_total_w = sizes["rbac"][0] + LANE_GAP_X + sizes["structure"][0]
    r2_total_w = sizes["curriculum"][0] + LANE_GAP_X + sizes["faculty"][0]
    r3_total_w = sizes["obe"][0]
    inner_w = max(r1_total_w, r2_total_w, r3_total_w)

    # Row 1: RBAC (3 cols) + Structure (3 cols)
    r1_y = OUTER_PAD + HEADER_H + 28
    rbac_x, rbac_y = OUTER_PAD, r1_y
    rbac_w = sizes["rbac"][0]
    struct_x = rbac_x + rbac_w + LANE_GAP_X
    struct_w = inner_w - (rbac_w + LANE_GAP_X)
    r1_h = max(sizes["rbac"][1], sizes["structure"][1])

    # Row 2: Curriculum (4 cols) + Faculty (2 cols)
    r2_y = r1_y + r1_h + LANE_GAP_Y
    curr_x, curr_y = OUTER_PAD, r2_y
    curr_w = sizes["curriculum"][0]
    fac_x = curr_x + curr_w + LANE_GAP_X
    fac_w = inner_w - (curr_w + LANE_GAP_X)
    r2_h = max(sizes["curriculum"][1], sizes["faculty"][1])

    # Row 3: OBE Hierarchy (6 cols, spanning full inner_w flush with Rows 1 & 2)
    r3_y = r2_y + r2_h + LANE_GAP_Y
    obe_x, obe_y = OUTER_PAD, r3_y
    obe_w = inner_w
    r3_h = sizes["obe"][1]

    total_w = OUTER_PAD + inner_w + OUTER_PAD
    total_h = r3_y + r3_h + OUTER_PAD

    lane_pos = {
        "rbac": (rbac_x, rbac_y, rbac_w, r1_h),
        "structure": (struct_x, r1_y, struct_w, r1_h),
        "curriculum": (curr_x, curr_y, curr_w, r2_h),
        "faculty": (fac_x, r2_y, fac_w, r2_h),
        "obe": (obe_x, obe_y, obe_w, r3_h),
    }

    # Exact card boxes & column Y anchors
    card_boxes = {}
    col_y_anchors = {}
    table_domain = {}
    table_col_idx = {}

    for d in DOMAINS:
        lx, ly, lw, lh = lane_pos[d["id"]]
        ncols = len(d["columns"])
        # Distribute any extra lane width evenly across column gaps for crisp visual symmetry
        base_cols_w = ncols * CARD_W + (ncols - 1) * COL_GAP
        extra = max(0, (lw - LANE_PAD_X - LANE_PAD_RIGHT) - base_cols_w)
        eff_gap = COL_GAP + (extra / max(1, ncols - 1)) if ncols > 1 else COL_GAP

        for c_idx, col_tables in enumerate(d["columns"]):
            cx = lx + LANE_PAD_X + c_idx * (CARD_W + eff_gap)
            cy = ly + LANE_PAD_TOP
            for tbl in col_tables:
                ch = card_height(tbl)
                card_boxes[tbl] = (cx, cy, CARD_W, ch)
                table_domain[tbl] = d
                table_col_idx[tbl] = c_idx
                for r_idx, col_meta in enumerate(tables[tbl]["cols"]):
                    col_y_anchors[(tbl, col_meta["name"])] = cy + HDR_H + r_idx * ROW_H + ROW_H / 2
                cy += ch + CARD_GAP_Y

    # Deduplicate & classify FKs
    seen = set()
    unique_fks = []
    for fk in fks:
        k = (fk["from_table"], fk["from_col"], fk["to_table"], fk["to_col"])
        if k not in seen and fk["from_table"] in card_boxes and fk["to_table"] in card_boxes:
            seen.add(k)
            unique_fks.append(fk)

    self_fks = []
    intra_fks = []
    bridge_fks = []
    ref_badge_fks = defaultdict(list)

    for fk in unique_fks:
        ft, fc, tt, tc = fk["from_table"], fk["from_col"], fk["to_table"], fk["to_col"]
        k = (ft, fc, tt, tc)
        if ft == tt:
            self_fks.append(fk)
        elif table_domain[ft]["id"] == table_domain[tt]["id"]:
            intra_fks.append(fk)
        elif k in BACKBONE_CROSS_BRIDGES:
            bridge_fks.append(fk)
        else:
            ref_badge_fks[(ft, fc)].append(fk)

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{total_w}" height="{total_h}" viewBox="0 0 {total_w} {total_h}">',
        "<defs>",
        '  <style>',
        '    text { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }',
        '    .mono { font-family: "Cascadia Code", Consolas, ui-monospace, monospace; }',
        '  </style>',
        '  <filter id="cardShadow" x="-3%" y="-3%" width="106%" height="108%">',
        '    <feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#0F172A" flood-opacity="0.09"/>',
        '  </filter>',
        "</defs>",
        f'<rect width="{total_w}" height="{total_h}" fill="#F8FAFC"/>',
        # Clean Poster Header Banner
        f'<rect x="{OUTER_PAD}" y="{OUTER_PAD}" width="{total_w - OUTER_PAD * 2}" height="{HEADER_H}" rx="10" fill="#002855"/>',
        f'<rect x="{OUTER_PAD}" y="{OUTER_PAD + HEADER_H - 6}" width="{total_w - OUTER_PAD * 2}" height="6" fill="#E5A823"/>',
        f'<text x="{OUTER_PAD + 32}" y="{OUTER_PAD + 50}" font-size="30" font-weight="900" fill="#FFFFFF" letter-spacing="0.4">APC ACADEMIC MANAGEMENT SYSTEM — ENTITY-RELATIONSHIP DIAGRAM</text>',
        f'<text x="{OUTER_PAD + 32}" y="{OUTER_PAD + 84}" font-size="16" font-weight="600" fill="#CBD5E1">{len(tables)} Normalized Tables (3NF / BCNF)  •  {len(unique_fks)} Foreign-Key Relationships  •  Crow\'s Foot Notation</text>',
        f'<text x="{OUTER_PAD + 32}" y="{OUTER_PAD + 110}" font-size="13.5" font-weight="500" fill="#94A3B8">Live Relational Schema: database/apc_ams.sqlite  (SQLite • MySQL / MariaDB • Cloudflare D1 Parity)</text>',
    ]

    # Visual Crow's Foot Notation Legend Box
    leg_w = 1040
    leg_x = total_w - OUTER_PAD - leg_w - 22
    leg_y = OUTER_PAD + 18
    parts.append(f'<g id="crows-foot-legend" transform="translate({leg_x}, {leg_y})">')
    parts.append(f'  <rect x="0" y="0" width="{leg_w}" height="104" rx="8" fill="#0B1F3A" stroke="#334155" stroke-width="1.2"/>')
    parts.append('  <text x="18" y="22" font-size="11.5" font-weight="800" fill="#E5A823" letter-spacing="1.1">CROW\'S FOOT CARDINALITY &amp; KEY NOTATION</text>')
    parts.append('  <rect x="18" y="34" width="30" height="18" rx="3" fill="#FEF3C7"/><text x="33" y="47" text-anchor="middle" font-size="10.5" font-weight="800" fill="#92400E" class="mono">PK</text><text x="56" y="47" font-size="12" fill="#E2E8F0">Primary Key</text>')
    parts.append('  <rect x="148" y="34" width="30" height="18" rx="3" fill="#DBEAFE"/><text x="163" y="47" text-anchor="middle" font-size="10.5" font-weight="800" fill="#1E40AF" class="mono">FK</text><text x="186" y="47" font-size="12" fill="#E2E8F0">Foreign Key</text>')
    parts.append('  <rect x="278" y="34" width="42" height="18" rx="3" fill="#FDE68A"/><text x="299" y="47" text-anchor="middle" font-size="9.5" font-weight="800" fill="#92400E" class="mono">PK,FK</text><text x="328" y="47" font-size="12" fill="#E2E8F0">Composite / Junction Key</text>')
    parts.append('  <rect x="500" y="34" width="30" height="18" rx="3" fill="#E0E7FF"/><text x="515" y="47" text-anchor="middle" font-size="10.5" font-weight="800" fill="#3730A3" class="mono">UK</text><text x="538" y="47" font-size="12" fill="#E2E8F0">Unique</text>')
    parts.append('  <text x="602" y="48" font-size="14" font-weight="800" fill="#F87171" class="mono">*</text><text x="615" y="47" font-size="12" fill="#E2E8F0">NOT NULL</text>')
    parts.append('  <rect x="700" y="34" width="128" height="18" rx="9" fill="#DBEAFE" stroke="#60A5FA" stroke-width="1"/><text x="764" y="46.5" text-anchor="middle" font-size="10" font-weight="700" fill="#1E3A8A" class="mono">N:1 -> users.id</text><text x="836" y="47" font-size="12" fill="#E2E8F0">Cross-Domain FK Pill</text>')

    def legend_cf(gx, gy, p_kind, c_kind, title):
        g = [f'<g transform="translate({gx}, {gy})">', '<line x1="0" y1="0" x2="64" y2="0" stroke="#93C5FD" stroke-width="2"/>']
        if p_kind == "1":
            g.append('<line x1="6" y1="-6" x2="6" y2="6" stroke="#93C5FD" stroke-width="2"/>')
            g.append('<line x1="11" y1="-6" x2="11" y2="6" stroke="#93C5FD" stroke-width="2"/>')
        else:
            g.append('<line x1="6" y1="-6" x2="6" y2="6" stroke="#93C5FD" stroke-width="2"/>')
            g.append('<circle cx="14" cy="0" r="3.8" fill="#0B1F3A" stroke="#93C5FD" stroke-width="2"/>')
        if c_kind == "0..N":
            g.append('<path d="M 52 0 L 63 -6.5 M 52 0 L 63 6.5" stroke="#93C5FD" stroke-width="2" stroke-linecap="round"/>')
            g.append('<circle cx="46.5" cy="0" r="3.8" fill="#0B1F3A" stroke="#93C5FD" stroke-width="2"/>')
        else:
            g.append('<line x1="58" y1="-6" x2="58" y2="6" stroke="#93C5FD" stroke-width="2"/>')
            g.append('<circle cx="50" cy="0" r="3.8" fill="#0B1F3A" stroke="#93C5FD" stroke-width="2"/>')
        g.append(f'<text x="74" y="4" font-size="12" font-weight="600" fill="#F8FAFC">{esc(title)}</text></g>')
        return "\n  ".join(g)

    parts.append("  " + legend_cf(18, 79, "1", "0..N", "One-to-Many (1:N)"))
    parts.append("  " + legend_cf(252, 79, "0..1", "0..N", "Optional One-to-Many (0..1:N)"))
    parts.append("  " + legend_cf(548, 79, "1", "0..1", "One-to-One (1:0..1)"))
    parts.append("  " + legend_cf(782, 79, "0..1", "0..1", "Optional 1:1 (0..1:0..1)"))
    parts.append("</g>")

    # 1. Domain Swimlanes (5 pure entity domains)
    parts.append('<g id="domain-lanes">')
    for d in DOMAINS:
        lx, ly, lw, lh = lane_pos[d["id"]]
        parts.append(f'  <rect x="{lx}" y="{ly}" width="{lw}" height="{lh}" rx="10" fill="{d["bg"]}" stroke="{d["border"]}" stroke-width="2"/>')
        parts.append(f'  <rect x="{lx}" y="{ly}" width="{lw}" height="36" rx="10" fill="{d["accent"]}"/>')
        parts.append(f'  <rect x="{lx}" y="{ly + 24}" width="{lw}" height="12" fill="{d["accent"]}"/>')
        tcount = sum(len(col) for col in d["columns"])
        parts.append(f'  <text x="{lx + 20}" y="{ly + 24}" font-size="14" font-weight="800" fill="#FFFFFF" letter-spacing="0.8">{esc(d["title"])}  ({tcount} TABLES)</text>')
    parts.append("</g>")

    # 2. Orthogonal Crow's Foot Connectors Layer
    connector_paths = []
    connector_ends = []
    raw_labels = []
    gutter_slot = defaultdict(int)

    def next_gutter_x(gutter_key, x_min, x_max):
        idx = gutter_slot[gutter_key]
        gutter_slot[gutter_key] += 1
        usable_w = max(24.0, (x_max - x_min) - 48.0)
        step = 11.0
        n_slots = max(1, int(usable_w // step))
        slot = idx % n_slots
        offset = (slot - (n_slots - 1) / 2.0) * step
        return (x_min + x_max) / 2.0 + offset

    # 2a. Intra-Domain Orthogonal Crow's Foot Connectors
    for fk in intra_fks:
        ft, fc, tt, tc = fk["from_table"], fk["from_col"], fk["to_table"], fk["to_col"]
        fx, fy, fw, fh = card_boxes[ft]
        tx, ty, tw, th = card_boxes[tt]
        y_child = col_y_anchors[(ft, fc)]
        y_parent = col_y_anchors[(tt, tc)]
        dom = table_domain[ft]
        color = dom["accent"]
        c_col = table_col_idx[ft]
        p_col = table_col_idx[tt]

        if p_col < c_col:
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            if c_col - p_col == 1:
                gx = next_gutter_x((dom["id"], p_col, c_col), px, cx)
                pts = [(px + 20, y_parent), (gx, y_parent), (gx, y_child), (cx - 20, y_child)]
                lbl_x, lbl_y = gx, (y_parent + y_child) / 2
            else:
                # Multi-column hop inside a domain: route cleanly along the bottom padding rail of the lane!
                lx_d, ly_d, lw_d, lh_d = lane_pos[dom["id"]]
                rail_idx = gutter_slot[(dom["id"], "hop")]
                gutter_slot[(dom["id"], "hop")] += 1
                gx1 = next_gutter_x((dom["id"], p_col, p_col + 1), px, px + COL_GAP)
                gx2 = next_gutter_x((dom["id"], c_col - 1, c_col), cx - COL_GAP, cx)
                # Use top or bottom lane margin rail depending on vertical position
                y_rail = ly_d + lh_d - 16 - (rail_idx % 3) * 8
                pts = [(px + 20, y_parent), (gx1, y_parent), (gx1, y_rail), (gx2, y_rail), (gx2, y_child), (cx - 20, y_child)]
                lbl_x, lbl_y = gx2, (y_rail + y_child) / 2
        elif p_col > c_col:
            px, p_dir = tx, -1
            cx, c_dir = fx + fw, +1
            gx = next_gutter_x((dom["id"], c_col, c_col + 1), cx, cx + COL_GAP)
            pts = [(px - 20, y_parent), (gx, y_parent), (gx, y_child), (cx + 20, y_child)]
            lbl_x, lbl_y = gx, (y_parent + y_child) / 2
        else:
            px, p_dir = tx + tw, +1
            cx, c_dir = fx + fw, +1
            gx = next_gutter_x((dom["id"], "same", p_col), px + 8, px + COL_GAP - 8)
            pts = [(px + 20, y_parent), (gx, y_parent), (gx, y_child), (cx + 20, y_child)]
            lbl_x, lbl_y = gx, (y_parent + y_child) / 2

        d_str = ortho_path_rounded(pts, r=8.0)
        title_txt = f"{tt}.{tc} ({fk['parent_card']}) -> ({fk['child_card']}) {ft}.{fc}"
        connector_paths.append(f'  <path d="{d_str}" stroke="#FFFFFF" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>')
        connector_paths.append(f'  <path d="{d_str}" stroke="{color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"><title>{esc(title_txt)}</title></path>')
        connector_ends.append(draw_crows_foot_end(px, y_parent, p_dir, fk["parent_card"], color))
        connector_ends.append(draw_crows_foot_end(cx, y_child, c_dir, fk["child_card"], color))

        if abs(y_child - y_parent) >= 20 or abs(cx - px) >= 85:
            tag = fk["label"]
            tw_tag = max(34.0, len(tag) * 6.2 + 12.0)
            raw_labels.append({
                "x": lbl_x, "y": lbl_y, "w": tw_tag, "h": 17.0,
                "text": tag, "stroke": color, "fill": "#FFFFFF", "text_fill": color, "fs": 9.5,
            })

    # 2b. Self-Referencing Lineage Loops
    for fk in self_fks:
        t, fc, tc = fk["from_table"], fk["from_col"], fk["to_col"]
        bx, by, bw, bh = card_boxes[t]
        y_parent = col_y_anchors[(t, tc)]
        y_child = col_y_anchors[(t, fc)]
        color = table_domain[t]["accent"]
        rx = bx + bw
        loop_x = rx + 34
        pts = [(rx + 20, y_parent), (loop_x, y_parent), (loop_x, y_child), (rx + 20, y_child)]
        d_str = ortho_path_rounded(pts, r=6.0)
        title_txt = f"{t}.{tc} (0..1) -> (0..N) {t}.{fc} [self-reference]"
        connector_paths.append(f'  <path d="{d_str}" stroke="#FFFFFF" stroke-width="4.5" opacity="0.9"/>')
        connector_paths.append(f'  <path d="{d_str}" stroke="{color}" stroke-width="1.7" stroke-dasharray="4 2.5"><title>{esc(title_txt)}</title></path>')
        connector_ends.append(draw_crows_foot_end(rx, y_parent, +1, "0..1", color))
        connector_ends.append(draw_crows_foot_end(rx, y_child, +1, "0..N", color))
        raw_labels.append({
            "x": loop_x + 2, "y": (y_parent + y_child) / 2, "w": 36.0, "h": 16.0,
            "text": "self", "stroke": color, "fill": "#FFFFFF", "text_fill": color, "fs": 8.5,
        })

    # 2c. Key Structural Cross-Domain Bridges routed strictly through empty inter-lane corridors
    h_corridor_12 = r1_y + r1_h + LANE_GAP_Y / 2.0
    h_corridor_23 = r2_y + r2_h + LANE_GAP_Y / 2.0
    v_corridor_r1 = rbac_x + rbac_w + LANE_GAP_X / 2.0
    v_corridor_r2 = curr_x + curr_w + LANE_GAP_X / 2.0

    for fk in bridge_fks:
        ft, fc, tt, tc = fk["from_table"], fk["from_col"], fk["to_table"], fk["to_col"]
        fx, fy, fw, fh = card_boxes[ft]
        tx, ty, tw, th = card_boxes[tt]
        y_child = col_y_anchors[(ft, fc)]
        y_parent = col_y_anchors[(tt, tc)]
        color = "#334155"

        if (ft, tt) == ("faculty_members", "users"):
            # users (R1 D1 Col1) -> right to R1 vertical corridor -> h_corridor_12 -> faculty_members (R2 D3 Col0)
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            gx_u = tx + tw + 42
            cy_rail = h_corridor_12 - 20
            gx_f = fx - 34
            pts = [(px + 20, y_parent), (gx_u, y_parent), (gx_u, cy_rail), (gx_f, cy_rail), (gx_f, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (v_corridor_r1 + gx_f) / 2 - 40, cy_rail
        elif (ft, tt) == ("faculty_members", "programs"):
            # programs (R1 D2 Col1) -> left into D2 Col0/Col1 gutter -> h_corridor_12 -> faculty_members (R2 D3 Col0)
            px, p_dir = tx, -1
            cx, c_dir = fx, -1
            gx_p = tx - 36
            cy_rail = h_corridor_12 - 4
            gx_f = fx - 44
            pts = [(px - 20, y_parent), (gx_p, y_parent), (gx_p, cy_rail), (gx_f, cy_rail), (gx_f, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (gx_p + gx_f) / 2 + 25, cy_rail
        elif (ft, tt) == ("curriculum_editions", "programs"):
            # programs (R1 D2 Col1) -> left into D2 Col0/Col1 gutter -> h_corridor_12 -> D4 Col2/Col3 gutter -> curriculum_editions
            px, p_dir = tx, -1
            cx, c_dir = fx + fw, +1
            gx_p = tx - 50
            cy_rail = h_corridor_12 + 12
            gx_e = fx + fw + 36
            pts = [(px - 20, y_parent), (gx_p, y_parent), (gx_p, cy_rail), (gx_e, cy_rail), (gx_e, y_child), (cx + 20, y_child)]
            lx_m, ly_m = (gx_e + v_corridor_r1) / 2, cy_rail
        elif (ft, tt) == ("curriculum_delegations", "curriculum_editions"):
            # curriculum_editions (R2 D4 Col2) -> UP to h_corridor_12 -> right to D3 Col0/Col1 gutter -> curriculum_delegations
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            gx_e = tx + tw + 50
            cy_rail = h_corridor_12 + 26
            gx_d = fx - 38
            pts = [(px + 20, y_parent), (gx_e, y_parent), (gx_e, cy_rail), (gx_d, cy_rail), (gx_d, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (v_corridor_r2 + gx_d) / 2, cy_rail
        elif (ft, tt) == ("faculty_course_assignments", "courses"):
            # courses (R2 D4 Col3) -> right to v_corridor_r2 -> down to h_corridor_23 -> right to D3 Col0/Col1 gutter -> UP into faculty_course_assignments
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            vx = v_corridor_r2 - 12
            cy_rail = h_corridor_23 - 22
            gx_f = fx - 50
            pts = [(px + 20, y_parent), (vx, y_parent), (vx, cy_rail), (gx_f, cy_rail), (gx_f, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (vx + gx_f) / 2, cy_rail
        elif (ft, tt) == ("curriculum_editions", "curriculum_maps"):
            # curriculum_maps (R3 D5 Col0) -> UP into h_corridor_23 -> D4 Col1/Col2 gutter -> curriculum_editions (R2 D4 Col2)
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            gx_m = tx + tw + 42
            cy_rail = h_corridor_23 - 12
            gx_e = fx - 40
            pts = [(px + 20, y_parent), (gx_m, y_parent), (gx_m, cy_rail), (gx_e, cy_rail), (gx_e, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (gx_m + gx_e) / 2, cy_rail
        elif (ft, tt) == ("course_so_mappings", "courses"):
            # courses (R2 D4 Col3) -> v_corridor_r2 -> h_corridor_23 -> D5 Col3/Col4 gutter -> course_so_mappings (R3 D5 Col4)
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            vx = v_corridor_r2
            cy_rail = h_corridor_23 + 2
            gx_c = fx - 48
            pts = [(px + 20, y_parent), (vx, y_parent), (vx, cy_rail), (gx_c, cy_rail), (gx_c, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (vx + gx_c) / 2 - 40, cy_rail
        elif (ft, tt) == ("clo_versions", "courses"):
            # courses (R2 D4 Col3) -> v_corridor_r2 -> h_corridor_23 -> D5 Col3/Col4 gutter -> clo_versions (R3 D5 Col4)
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            vx = v_corridor_r2 + 12
            cy_rail = h_corridor_23 + 15
            gx_c = fx - 34
            pts = [(px + 20, y_parent), (vx, y_parent), (vx, cy_rail), (gx_c, cy_rail), (gx_c, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (vx + gx_c) / 2 + 25, cy_rail
        elif (ft, tt) == ("clo_definitions", "courses"):
            # courses (R2 D4 Col3) -> v_corridor_r2 -> h_corridor_23 -> D5 Col3/Col4 gutter -> clo_definitions (R3 D5 Col4)
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            vx = v_corridor_r2 + 24
            cy_rail = h_corridor_23 + 27
            gx_c = fx - 22
            pts = [(px + 20, y_parent), (vx, y_parent), (vx, cy_rail), (gx_c, cy_rail), (gx_c, y_child), (cx - 20, y_child)]
            lx_m, ly_m = (vx + gx_c) / 2 + 85, cy_rail
        else:
            px, p_dir = tx + tw, +1
            cx, c_dir = fx, -1
            mx = (px + cx) / 2
            pts = [(px + 20, y_parent), (mx, y_parent), (mx, y_child), (cx - 20, y_child)]
            lx_m, ly_m = mx, (y_parent + y_child) / 2

        d_str = ortho_path_rounded(pts, r=10.0)
        title_txt = f"{tt}.{tc} ({fk['parent_card']}) -> ({fk['child_card']}) {ft}.{fc}"
        connector_paths.append(f'  <path d="{d_str}" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>')
        connector_paths.append(f'  <path d="{d_str}" stroke="{color}" stroke-width="2.0" stroke-dasharray="7 4" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"><title>{esc(title_txt)}</title></path>')
        connector_ends.append(draw_crows_foot_end(px, y_parent, p_dir, fk["parent_card"], color))
        connector_ends.append(draw_crows_foot_end(cx, y_child, c_dir, fk["child_card"], color))

        tag = fk["label"]
        tw_tag = max(40.0, len(tag) * 6.4 + 14.0)
        raw_labels.append({
            "x": lx_m, "y": ly_m, "w": tw_tag, "h": 18.0,
            "text": tag, "stroke": "#CBD5E1", "fill": "#0F172A", "text_fill": "#F8FAFC", "fs": 9.5,
        })

    # Greedy collision resolver so ZERO cardinality pills ever overlap each other
    placed_boxes = []
    connector_labels = []
    for lbl in raw_labels:
        x, y, w, h = lbl["x"], lbl["y"], lbl["w"], lbl["h"]
        for _ in range(14):
            hit = False
            for (px0, py0, pw0, ph0) in placed_boxes:
                if abs(x - px0) < (w + pw0) / 2 + 4 and abs(y - py0) < (h + ph0) / 2 + 3:
                    y += (h + 4) if y >= py0 else -(h + 4)
                    hit = True
                    break
            if not hit:
                break
        placed_boxes.append((x, y, w, h))
        connector_labels.append(
            f'  <g transform="translate({x:.1f}, {y:.1f})">'
            f'<rect x="{-w/2:.1f}" y="{-h/2:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{h/2:.1f}" fill="{lbl["fill"]}" stroke="{lbl["stroke"]}" stroke-width="1.1"/>'
            f'<text x="0" y="3.5" text-anchor="middle" font-size="{lbl["fs"]}" font-weight="800" fill="{lbl["text_fill"]}" class="mono">{esc(lbl["text"])}</text></g>'
        )

    parts.append('<g id="fk-connectors" fill="none">')
    parts.extend(connector_paths)
    parts.append("</g>")

    # 3. Table Cards Layer
    parts.append('<g id="table-cards">')
    for tbl_name, (x, y, w, h) in card_boxes.items():
        tmeta = tables[tbl_name]
        dom = table_domain[tbl_name]
        parts.append(f'  <g id="tbl-{esc(tbl_name)}" filter="url(#cardShadow)">')
        parts.append(f'    <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" fill="#FFFFFF" stroke="#94A3B8" stroke-width="1.3"/>')
        parts.append(f'    <rect x="{x}" y="{y}" width="{w}" height="{HDR_H}" rx="7" fill="{dom["accent"]}"/>')
        parts.append(f'    <rect x="{x}" y="{y + HDR_H - 7}" width="{w}" height="7" fill="{dom["accent"]}"/>')
        parts.append(f'    <text x="{x + 12}" y="{y + 23}" font-size="13" font-weight="800" fill="#FFFFFF" class="mono">{esc(tbl_name)}</text>')
        cnt_lbl = f'{tmeta["count"]}r'
        parts.append(f'    <rect x="{x + w - 52}" y="{y + 9}" width="42" height="18" rx="4" fill="rgba(255,255,255,0.20)"/>')
        parts.append(f'    <text x="{x + w - 31}" y="{y + 21.5}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#F8FAFC" class="mono">{cnt_lbl}</text>')

        for r_idx, c in enumerate(tmeta["cols"]):
            ry = y + HDR_H + r_idx * ROW_H
            if r_idx % 2 == 1:
                parts.append(f'    <rect x="{x + 1}" y="{ry}" width="{w - 2}" height="{ROW_H}" fill="#F8FAFC"/>')

            badge_x = x + 8
            if c["pk"] and c["fk"]:
                parts.append(f'    <rect x="{badge_x}" y="{ry + 3.5}" width="36" height="15" rx="3" fill="#FDE68A"/>')
                parts.append(f'    <text x="{badge_x + 18}" y="{ry + 14}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#92400E" class="mono">PK,FK</text>')
            elif c["pk"]:
                parts.append(f'    <rect x="{badge_x}" y="{ry + 3.5}" width="26" height="15" rx="3" fill="#FEF3C7"/>')
                parts.append(f'    <text x="{badge_x + 13}" y="{ry + 14}" text-anchor="middle" font-size="9" font-weight="800" fill="#92400E" class="mono">PK</text>')
            elif c["fk"]:
                parts.append(f'    <rect x="{badge_x}" y="{ry + 3.5}" width="26" height="15" rx="3" fill="#DBEAFE"/>')
                parts.append(f'    <text x="{badge_x + 13}" y="{ry + 14}" text-anchor="middle" font-size="9" font-weight="800" fill="#1E40AF" class="mono">FK</text>')
            elif c["uk"]:
                parts.append(f'    <rect x="{badge_x}" y="{ry + 3.5}" width="26" height="15" rx="3" fill="#E0E7FF"/>')
                parts.append(f'    <text x="{badge_x + 13}" y="{ry + 14}" text-anchor="middle" font-size="9" font-weight="800" fill="#3730A3" class="mono">UK</text>')

            col_weight = "700" if (c["pk"] or c["fk"]) else "500"
            col_color = "#0F172A" if (c["pk"] or c["fk"]) else "#334155"
            nn = "*" if (c["notnull"] and not c["pk"]) else ""
            disp_name = c["name"] if len(c["name"]) <= 27 else c["name"][:25] + ".."
            parts.append(
                f'    <text x="{x + 49}" y="{ry + 15}" font-size="11" font-weight="{col_weight}" fill="{col_color}" class="mono">{esc(disp_name)}<tspan fill="#DC2626" font-weight="800">{nn}</tspan></text>'
            )

            ref_list = ref_badge_fks.get((tbl_name, c["name"]))
            if ref_list:
                fk_m = ref_list[0]
                t_dom = table_domain[fk_m["to_table"]]
                card_short = "N:1" if fk_m["parent_card"] == "1" else "0..N:1"
                if fk_m["child_card"] == "0..1":
                    card_short = "1:1"
                short_tgt = fk_m["to_table"]
                if len(short_tgt) > 13:
                    short_tgt = short_tgt[:12] + "."
                pill_txt = f"{card_short}->{short_tgt}"
                pw = min(116, len(pill_txt) * 5.7 + 10)
                px_pill = x + w - pw - 6
                parts.append(
                    f'    <rect x="{px_pill:.1f}" y="{ry + 3}" width="{pw:.1f}" height="16" rx="8" fill="{t_dom["pill_bg"]}" stroke="{t_dom["border"]}" stroke-width="0.9"/>'
                )
                parts.append(
                    f'    <text x="{px_pill + pw/2:.1f}" y="{ry + 14}" text-anchor="middle" font-size="8.8" font-weight="800" fill="{t_dom["pill_fg"]}" class="mono"><title>{esc(tbl_name)}.{esc(c["name"])} ({card_short}) -> {esc(fk_m["to_table"])}.{esc(fk_m["to_col"])}</title>{esc(pill_txt)}</text>'
                )
            else:
                short_type = {"INTEGER": "INT", "REAL": "REAL", "TEXT": "TEXT"}.get(c["type"], c["type"][:6])
                parts.append(
                    f'    <text x="{x + w - 10}" y="{ry + 15}" text-anchor="end" font-size="9.5" font-weight="600" fill="#64748B" class="mono">{esc(short_type)}</text>'
                )

        parts.append("  </g>")
    parts.append("</g>")

    # 4. Crow's Foot End Symbols & Cardinality Pills Layer
    parts.append('<g id="crows-foot-ends">')
    parts.extend(connector_ends)
    parts.append("</g>")
    parts.append('<g id="cardinality-labels">')
    parts.extend(connector_labels)
    parts.append("</g>")

    parts.append("</svg>")

    svg_text = "\n".join(parts) + "\n"
    with open(OUT_SVG, "w", encoding="utf-8") as f:
        f.write(svg_text)

    print(
        f"Generated {OUT_SVG}: {total_w}x{total_h}px, {len(tables)} tables, "
        f"{len(unique_fks)} FKs (intra={len(intra_fks)}, bridges={len(bridge_fks)}, self={len(self_fks)}, pills={sum(len(v) for v in ref_badge_fks.values())}), "
        f"{len(svg_text):,} bytes"
    )


if __name__ == "__main__":
    build_svg()
