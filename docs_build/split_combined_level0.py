"""
Generates Combined AMS + CMS Level 0 DFD diagrams (Processes 1.0 - 9.0,
NO subprocesses, 2 processes per image) by rolling up COMBINED_MASTER_DFD
to its 9 top-level processes and 9 logical data stores (D1-D9).

Saves PNG + SVG files in a dedicated folder:
  docs_build/diagrams/combined_level0_paired/
"""

import os
from collections import defaultdict
from PIL import Image

from data import COMBINED_MASTER_DFD, COMBINED_NODES, STORE_TABLE_SUBTITLES
from diagrams import (
    DualDraw,
    _is_audit_flow,
    ctext,
    font,
    ortho_poly,
    tsize,
)
from split_level0_paired import ENT_ORDER, draw_l0_store_card
from split_master_dfd import (
    AUDIT_COL,
    BG_WHITE,
    ENT_ACCENT,
    ENT_COLORS,
    ENT_FILL,
    IN_COL,
    MUTED_TEXT,
    NAVY,
    PANEL_BORDER,
    PROC_BORDER,
    PROC_FILL,
    REF_COL,
    REF_TEAL_BORDER,
    REF_TEAL_FILL,
    SLATE_TEXT,
    STORE_BORDER,
    STORE_ID_BG,
    draw_dashed_hline,
    draw_entity_card,
    draw_process_card,
    draw_ref_card,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(BASE_DIR, "diagrams", "combined_level0_paired")

# Physical DB table -> Logical Data Store D1..D9
STORE_MAP = {}
for i in range(1, 6):
    STORE_MAP[f"D{i:02d}"] = "D1"
for i in (6, 7, 8, 9, 16):
    STORE_MAP[f"D{i:02d}"] = "D2"
for i in (10, 11, 12, 13):
    STORE_MAP[f"D{i:02d}"] = "D3"
for i in (14, 15):
    STORE_MAP[f"D{i:02d}"] = "D9"
for i in range(17, 28):
    STORE_MAP[f"D{i:02d}"] = "D4"
for i in (28, 29, 30, 31, 32, 33, 34, 35, 43, 44, 45, 46):
    STORE_MAP[f"D{i:02d}"] = "D5"
for i in (36, 37, 38):
    STORE_MAP[f"D{i:02d}"] = "D6"
for i in (39, 40, 41):
    STORE_MAP[f"D{i:02d}"] = "D7"
STORE_MAP["D42"] = "D8"

PAIRS = [
    ("01_combined_l0_p1_p2_auth_schools.png", "Processes 1.0 & 2.0 — Authentication, RBAC & Organization", ["1.0", "2.0"]),
    ("02_combined_l0_p3_p4_subsystems_audit.png", "Processes 3.0 & 4.0 — Subsystems, SSO & Central Audit", ["3.0", "4.0"]),
    ("03_combined_l0_p5_p6_obe_editions.png", "Processes 5.0 & 6.0 — OBE Hierarchy, Maps, Editions & Courses", ["5.0", "6.0"]),
    ("04_combined_l0_p7_p8_delegations_approvals.png", "Processes 7.0 & 8.0 — Assignments, Delegations & Approvals", ["7.0", "8.0"]),
    ("05_combined_l0_p9_ched_registrar.png", "Process 9.0 — CHED Compliance & Registrar Outputs", ["9.0"]),
]


def build_rolled_up_l0():
    """Roll up COMBINED_MASTER_DFD (27 subprocesses, 46 tables) -> 9 Level 0 processes & D1-D9."""
    g = COMBINED_MASTER_DFD
    sub_to_parent = {}
    parent_titles = {}
    for pid, ptitle, plist in g["parent_groups"]:
        parent_titles[pid] = ptitle
        for sp in plist:
            sub_to_parent[sp] = pid

    entities = set(g["entities"])
    grouped = defaultdict(list)

    for fid, s, t, lbl, _ in g["flows"]:
        ns = sub_to_parent.get(s, STORE_MAP.get(s, s))
        nt = sub_to_parent.get(t, STORE_MAP.get(t, t))
        if ns == nt:
            continue
        grouped[(ns, nt)].append((fid, lbl))

    # Build clean merged flows (preserve individual entity flows; merge multiple flows to same D1..D9 store)
    flows = []
    for (ns, nt), items in grouped.items():
        if ns in entities or nt in entities:
            # Keep individual concise entity flows (or merge if >2 between exact same pair)
            if len(items) <= 2:
                for fid, lbl in items:
                    flows.append((fid, ns, nt, lbl))
            else:
                fids = f"{items[0][0]}..{items[-1][0]}"
                lbl = items[0][1] if len(items) == 1 else f"{items[0][1]} (+{len(items) - 1} more)"
                flows.append((fids, ns, nt, lbl))
        else:
            # Store or inter-process flow: merge multiple flows in the same direction into 1 clean arrow
            if len(items) == 1:
                fid, lbl = items[0]
                flows.append((fid, ns, nt, lbl))
            else:
                fids = f"{items[0][0]}–{items[-1][0]}"
                # Pick concise combined label
                first_lbl = items[0][1]
                second_lbl = items[1][1]
                if len(items) == 2 and len(first_lbl) + len(second_lbl) <= 44:
                    lbl = f"{first_lbl} & {second_lbl}"
                else:
                    lbl = f"{first_lbl} (+{len(items) - 1} more)"
                flows.append((fids, ns, nt, lbl))

    return parent_titles, entities, flows


def render_combined_l0_pair(
    out_path: str,
    part_idx: int,
    total_parts: int,
    title: str,
    proc_ids: list[str],
    parent_titles: dict,
    all_entities: set,
    all_flows: list,
):
    all_procs = set(parent_titles.keys())
    proc_set = set(proc_ids)
    proc_idx = {p: i for i, p in enumerate(proc_ids)}

    left_flows_by_p = {p: [] for p in proc_ids}
    right_flows_by_p = {p: [] for p in proc_ids}
    vert_adj_flows = []
    left_nodes = []
    right_nodes = []

    def _add_unique(lst, k):
        if k not in lst:
            lst.append(k)

    for f in all_flows:
        fid, s, t, lbl = f
        if s in proc_set and t in proc_set:
            if proc_idx[t] == proc_idx[s] + 1:
                vert_adj_flows.append(f)
            else:
                right_flows_by_p[s].append(f)
        elif s in proc_set:
            if t in all_entities:
                left_flows_by_p[s].append(f)
                _add_unique(left_nodes, t)
            else:
                right_flows_by_p[s].append(f)
                _add_unique(right_nodes, t)
        elif t in proc_set:
            if s in all_entities or s in all_procs:
                left_flows_by_p[t].append(f)
                _add_unique(left_nodes, s)
            else:
                right_flows_by_p[t].append(f)
                _add_unique(right_nodes, s)

    W = 2660
    ew, eh_ent, eh_ref = 330, 80, 52
    pw = 460
    sw, sh_store, sh_ref = 460, 88, 52

    px0 = 1055
    px1 = px0 + pw
    left_x0, left_x1 = 48, 48 + ew
    right_x0, right_x1 = W - 48 - sw, W - 48

    def node_h(k, side):
        if k in all_procs:
            return eh_ref if side == "L" else sh_ref
        return eh_ent if side == "L" else sh_store

    left_conn = {
        k: sorted({proc_idx[p] for p in proc_ids for _, s, t, _ in left_flows_by_p[p] if s == k or t == k})
        for k in left_nodes
    }
    right_conn = {
        k: sorted({proc_idx[p] for p in proc_ids for _, s, t, _ in right_flows_by_p[p] if s == k or t == k})
        for k in right_nodes
    }

    def primary_band(conns):
        return min(len(proc_ids) - 1, max(0, int(round(sum(conns) / len(conns)))))

    left_by_band = {i: [] for i in range(len(proc_ids))}
    for k in left_nodes:
        left_by_band[primary_band(left_conn[k])].append(k)
    for i in left_by_band:
        left_by_band[i].sort(
            key=lambda k: (
                sum(left_conn[k]) / len(left_conn[k]),
                0 if k in all_entities else 1,
                ENT_ORDER.get(k, 99),
                k,
            )
        )

    right_by_band = {i: [] for i in range(len(proc_ids))}
    for k in right_nodes:
        right_by_band[primary_band(right_conn[k])].append(k)
    for i in right_by_band:
        right_by_band[i].sort(
            key=lambda k: (
                sum(right_conn[k]) / len(right_conn[k]),
                0 if k.startswith("D") else 1,
                int(k[1:]) if k.startswith("D") else float(k),
            )
        )

    node_gap = 18
    band_pad = 44

    band_heights = []
    proc_heights = []
    for i, p in enumerate(proc_ids):
        l_h = sum(node_h(k, "L") for k in left_by_band[i]) + max(0, len(left_by_band[i]) - 1) * node_gap
        r_h = sum(node_h(k, "R") for k in right_by_band[i]) + max(0, len(right_by_band[i]) - 1) * node_gap
        n_l = len(left_flows_by_p[p])
        n_r = len(right_flows_by_p[p])
        ph = max(175, max(n_l, n_r) * 34 + 68)
        proc_heights.append(ph)
        band_heights.append(max(l_h, r_h, ph) + band_pad * 2)

    top_header_h = 104
    footer_h = 56
    cur_y = top_header_h + 18

    band_bounds = []
    proc_rcs = {}
    left_rcs = {}
    right_rcs = {}

    for i, p in enumerate(proc_ids):
        bh = band_heights[i]
        by0, by1 = cur_y, cur_y + bh
        band_bounds.append((by0, by1))
        b_cy = (by0 + by1) / 2

        ph = proc_heights[i]
        proc_rcs[p] = (px0, b_cy - ph / 2, px1, b_cy + ph / 2)

        l_list = left_by_band[i]
        if l_list:
            l_tot = sum(node_h(k, "L") for k in l_list) + (len(l_list) - 1) * node_gap
            ly = b_cy - l_tot / 2
            for k in l_list:
                nh = node_h(k, "L")
                left_rcs[k] = (left_x0, ly, left_x1, ly + nh)
                ly += nh + node_gap

        r_list = right_by_band[i]
        if r_list:
            r_tot = sum(node_h(k, "R") for k in r_list) + (len(r_list) - 1) * node_gap
            ry = b_cy - r_tot / 2
            for k in r_list:
                nh = node_h(k, "R")
                right_rcs[k] = (right_x0, ry, right_x1, ry + nh)
                ry += nh + node_gap

        cur_y = by1

    H = int(cur_y + 20 + footer_h)
    im = Image.new("RGB", (W, H), BG_WHITE)
    d = DualDraw(im, W, H)

    # Header bar
    d.rectangle([0, 0, W, top_header_h - 14], fill=(248, 250, 252))
    d.line([(0, top_header_h - 14), (W, top_header_h - 14)], fill=PANEL_BORDER, width=2)
    d.text((48, 18), title, fill=NAVY, font=font(28, True))
    p_nums = " & ".join(proc_ids)
    d.text(
        (48, 54),
        f"Combined AMS + CMS Level 0 DFD (No Subprocesses)  ·  Part {part_idx} of {total_parts}  ·  Process {p_nums}",
        fill=MUTED_TEXT,
        font=font(17),
    )

    # Inline legend
    leg_items = [
        ("External Entity", ENT_ACCENT, ENT_FILL, False),
        ("Level 0 Process", PROC_BORDER, PROC_FILL, False),
        ("Data Store", STORE_BORDER, STORE_ID_BG, False),
        ("Off-Page Ref", REF_TEAL_BORDER, REF_TEAL_FILL, False),
        ("Audit Flow", AUDIT_COL, BG_WHITE, True),
    ]
    lx_cur = W - 48
    for lbl, bcol, fcol, is_line in reversed(leg_items):
        tw, _ = tsize(d, lbl, font(15, True))
        lx_cur -= tw + 34
        if is_line:
            draw_dashed_hline(d, lx_cur, lx_cur + 22, 46, bcol, w=2, dash=5)
        else:
            d.rounded_rectangle([lx_cur, 36, lx_cur + 22, 54], 4, fill=fcol, outline=bcol, width=2)
        d.text((lx_cur + 28, 36), lbl, fill=SLATE_TEXT, font=font(15, True))
        lx_cur -= 20

    # Band backdrops
    for i, (by0, by1) in enumerate(band_bounds):
        if i % 2 == 1:
            d.rounded_rectangle([28, by0 + 2, W - 28, by1 - 2], 12, fill=(250, 251, 254))
        if i > 0:
            draw_dashed_hline(d, 48, W - 48, by0, (226, 232, 240), w=1, dash=8)

    fl = font(16)
    fl_sm = font(15)

    for p in proc_ids:
        left_flows_by_p[p].sort(
            key=lambda f: (
                (left_rcs[f[1] if f[2] == p else f[2]][1] + left_rcs[f[1] if f[2] == p else f[2]][3]) / 2,
                0 if f[2] == p else 1,
            )
        )
        right_flows_by_p[p].sort(
            key=lambda f: (
                (right_rcs[f[2] if f[1] == p else f[1]][1] + right_rcs[f[2] if f[1] == p else f[1]][3]) / 2,
                0 if f[1] == p else 1,
            )
        )

    left_port_map = {}
    for k in left_nodes:
        k_flows = []
        for p in proc_ids:
            for f in left_flows_by_p[p]:
                lk = f[1] if f[2] == p else f[2]
                if lk == k:
                    k_flows.append(((proc_rcs[p][1] + proc_rcs[p][3]) / 2, 0 if f[2] == p else 1, f[0]))
        k_flows.sort(key=lambda x: (x[0], x[1]))
        rc = left_rcs[k]
        pad = 12 if len(k_flows) > 1 else 0
        for idx_f, (_, _, fid) in enumerate(k_flows):
            left_port_map[(k, fid)] = rc[1] + pad + (rc[3] - rc[1] - 2 * pad) * (idx_f + 0.5) / max(len(k_flows), 1)

    right_port_map = {}
    for k in right_nodes:
        k_flows = []
        for p in proc_ids:
            for f in right_flows_by_p[p]:
                rk = f[2] if f[1] == p else f[1]
                if rk == k:
                    k_flows.append(((proc_rcs[p][1] + proc_rcs[p][3]) / 2, 0 if f[1] == p else 1, f[0]))
        k_flows.sort(key=lambda x: (x[0], x[1]))
        rc = right_rcs[k]
        pad = 12 if len(k_flows) > 1 else 0
        for idx_f, (_, _, fid) in enumerate(k_flows):
            right_port_map[(k, fid)] = rc[1] + pad + (rc[3] - rc[1] - 2 * pad) * (idx_f + 0.5) / max(len(k_flows), 1)

    def assign_tracks(flow_records, x_near, x_far):
        bent = [r for r in flow_records if abs(r[1] - r[2]) >= 4]
        bent.sort(key=lambda r: abs(r[1] - r[2]))
        tracks = {}
        n = len(bent)
        if n == 0:
            return tracks
        step = (x_far - x_near) / max(n, 1)
        for i, (fid, _, _) in enumerate(bent):
            tracks[fid] = x_near + (i + 0.5) * step
        return tracks

    # 1. Left Flows
    left_flow_items = []
    left_y_prc = {}
    for p in proc_ids:
        flist = left_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 54
        for j, f in enumerate(flist):
            fid, s, t, lbl = f
            lk = s if t == p else t
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            left_y_prc[(p, fid)] = y_prc
            left_flow_items.append((fid, left_port_map[(lk, fid)], y_prc))

    left_tracks = assign_tracks(left_flow_items, x_near=550, x_far=400)
    left_label_cx = 795

    for p in proc_ids:
        prc = proc_rcs[p]
        for f in left_flows_by_p[p]:
            fid, s, t, lbl = f
            lk = s if t == p else t
            lrc = left_rcs[lk]
            y_left = left_port_map[(lk, fid)]
            y_prc = left_y_prc[(p, fid)]

            is_ref = lk in all_procs
            is_audit = _is_audit_flow(t, lbl) or (is_ref and p == "4.0")
            col = AUDIT_COL if is_audit else (REF_COL if is_ref else ENT_COLORS.get(lk, IN_COL))

            p_left = (lrc[2] + 2, y_left)
            p_prc = (prc[0] - 2, y_prc)
            if abs(y_left - y_prc) < 4:
                pts = [(lrc[2] + 2, y_prc), (prc[0] - 2, y_prc)]
            else:
                tx = left_tracks[fid]
                pts = [p_left, (tx, y_left), (tx, y_prc), p_prc]
            pts_dir = pts if t == p else list(reversed(pts))

            d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
            ortho_poly(d, pts_dir, color=col, w=2, head=12, dashed=is_audit)
            txt = f"{fid} {lbl}"
            tw, th = tsize(d, txt, fl)
            d.rounded_rectangle(
                [left_label_cx - tw / 2 - 7, y_prc - th / 2 - 3, left_label_cx + tw / 2 + 7, y_prc + th / 2 + 3],
                4,
                fill=BG_WHITE,
            )
            ctext(d, left_label_cx, y_prc, txt, fl, col)
            d.end_group()

    # 2. Right Flows
    right_flow_items = []
    right_y_prc = {}
    for p in proc_ids:
        flist = right_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 54
        for j, f in enumerate(flist):
            fid, s, t, lbl = f
            rk = t if s == p else s
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            right_y_prc[(p, fid)] = y_prc
            right_flow_items.append((fid, right_port_map[(rk, fid)], y_prc))

    right_tracks = assign_tracks(right_flow_items, x_near=1985, x_far=2120)
    right_label_cx = 1750

    for p in proc_ids:
        prc = proc_rcs[p]
        for f in right_flows_by_p[p]:
            fid, s, t, lbl = f
            rk = t if s == p else s
            rrc = right_rcs[rk]
            y_right = right_port_map[(rk, fid)]
            y_prc = right_y_prc[(p, fid)]

            is_ref = rk in all_procs
            is_audit = _is_audit_flow(t, lbl) or rk in ("D9", "4.0")
            col = AUDIT_COL if is_audit else (REF_COL if is_ref else IN_COL)

            p_prc = (prc[2] + 2, y_prc)
            p_right = (rrc[0] - 2, y_right)
            if abs(y_right - y_prc) < 4:
                pts = [(prc[2] + 2, y_prc), (rrc[0] - 2, y_prc)]
            else:
                tx = right_tracks[fid]
                pts = [p_prc, (tx, y_prc), (tx, y_right), p_right]
            pts_dir = pts if s == p else list(reversed(pts))

            d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
            ortho_poly(d, pts_dir, color=col, w=2, head=12, dashed=is_audit)
            txt = f"{fid} {lbl}"
            tw, th = tsize(d, txt, fl)
            d.rounded_rectangle(
                [right_label_cx - tw / 2 - 7, y_prc - th / 2 - 3, right_label_cx + tw / 2 + 7, y_prc + th / 2 + 3],
                4,
                fill=BG_WHITE,
            )
            ctext(d, right_label_cx, y_prc, txt, fl, col)
            d.end_group()

    # 3. Vertical Intra-Pair Flow (e.g. 1.0 -> 2.0, 3.0 -> 4.0, 5.0 -> 6.0)
    for fid, s, t, lbl in vert_adj_flows:
        r_top = proc_rcs[s]
        r_bot = proc_rcs[t]
        vx = px0 + pw / 2
        is_audit = _is_audit_flow(t, lbl) or t == "4.0"
        col = AUDIT_COL if is_audit else NAVY
        d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
        ortho_poly(d, [(vx, r_top[3] + 2), (vx, r_bot[1] - 2)], color=col, w=3, head=14, dashed=is_audit)
        txt = f"{fid} {lbl}"
        tw, th = tsize(d, txt, fl_sm)
        my = (r_top[3] + r_bot[1]) / 2
        d.rounded_rectangle(
            [vx - tw / 2 - 10, my - th / 2 - 5, vx + tw / 2 + 10, my + th / 2 + 5],
            6,
            fill=BG_WHITE,
            outline=PANEL_BORDER,
            width=1,
        )
        ctext(d, vx, my, txt, fl_sm, col)
        d.end_group()

    # Draw Nodes on top
    for p in proc_ids:
        pid, pname = parent_titles[p].split(" ", 1)
        d.begin_group("g-node", {"data-node": p, "data-kind": "process", "data-label": parent_titles[p]})
        draw_process_card(d, proc_rcs[p], pid, pname)
        d.end_group()

    for lk in left_nodes:
        if lk in all_procs:
            pid_r, pname_r = parent_titles[lk].split(" ", 1)
            d.begin_group("g-node", {"data-node": lk, "data-kind": "process_ref", "data-label": parent_titles[lk]})
            draw_ref_card(d, left_rcs[lk], pid_r, pname_r, is_audit=("4.0" in proc_ids))
            d.end_group()
        else:
            d.begin_group("g-node", {"data-node": lk, "data-kind": "entity", "data-label": COMBINED_NODES[lk]})
            draw_entity_card(d, left_rcs[lk], COMBINED_NODES[lk], accent_col=ENT_COLORS.get(lk, ENT_ACCENT))
            d.end_group()

    for rk in right_nodes:
        if rk in all_procs:
            pid_r, pname_r = parent_titles[rk].split(" ", 1)
            d.begin_group("g-node", {"data-node": rk, "data-kind": "process_ref", "data-label": parent_titles[rk]})
            draw_ref_card(d, right_rcs[rk], pid_r, pname_r, is_audit=(rk == "4.0"))
            d.end_group()
        else:
            sid, sname = COMBINED_NODES[rk].split(" ", 1)
            sub = STORE_TABLE_SUBTITLES.get(("COMBINED", rk))
            d.begin_group("g-node", {"data-node": rk, "data-kind": "store", "data-label": COMBINED_NODES[rk]})
            draw_l0_store_card(d, right_rcs[rk], sid, sname, subtitle=sub)
            d.end_group()

    n_ent = sum(1 for k in left_nodes if k in all_entities)
    n_st = sum(1 for k in right_nodes if k.startswith("D"))
    n_ref = sum(1 for k in left_nodes if k in all_procs) + sum(1 for k in right_nodes if k in all_procs)
    footer = (
        f"Combined AMS + CMS Level 0 Orthogonal DFD (No Subprocesses)  ·  "
        f"{len(proc_ids)} Process{'es' if len(proc_ids) > 1 else ''}  ·  "
        f"{n_ent} External Entities  ·  {n_st} Logical Data Stores  ·  {n_ref} Off-Page Process Refs"
    )
    d.text((48, H - 36), footer, fill=MUTED_TEXT, font=font(15))
    d.save(out_path)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for fn in os.listdir(OUT_DIR):
        if fn.endswith((".png", ".svg")):
            os.remove(os.path.join(OUT_DIR, fn))

    parent_titles, all_entities, all_flows = build_rolled_up_l0()
    total = len(PAIRS)
    for idx, (fname, title, pids) in enumerate(PAIRS, start=1):
        out_path = os.path.join(OUT_DIR, fname)
        render_combined_l0_pair(out_path, idx, total, title, pids, parent_titles, all_entities, all_flows)
        print(f"Generated {fname} (+ .svg)")

    print(f"Done: {total} PNG + {total} SVG Combined Level 0 diagrams in {OUT_DIR}")


if __name__ == "__main__":
    main()
