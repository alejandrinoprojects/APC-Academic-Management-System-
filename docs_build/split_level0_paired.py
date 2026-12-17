"""
Generates paired Level 0 Data Flow Diagrams (2 top-level processes per image,
NO subprocesses) from COMBINED_NODES / COMBINED_FLOWS (Processes 1.0 - 7.0,
Data Stores D1 - D9), saved as PNG + SVG under:
  docs_build/diagrams/level0_paired/
"""

import os
from PIL import Image

from data import COMBINED_FLOWS, COMBINED_NODES, STORE_TABLE_SUBTITLES
from diagrams import (
    DualDraw,
    _is_audit_flow,
    ctext,
    font,
    ortho_poly,
    tsize,
    wrap_text,
)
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
    SLATE_TEXT,
    STORE_BORDER,
    STORE_FILL,
    STORE_ID_BG,
    draw_dashed_hline,
    draw_entity_card,
    draw_process_card,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(BASE_DIR, "diagrams", "level0_paired")

PAIRS = [
    ("01_level0_p1_p2_auth_rbac_schools.png", "Processes 1.0 & 2.0 — Authentication, RBAC & Organization", ["P1", "P2"]),
    ("02_level0_p3_p4_subsystems_obe_editions.png", "Processes 3.0 & 4.0 — Subsystems, OBE, Editions & Delegations", ["P3", "P4"]),
    ("03_level0_p5_p6_approvals_ched.png", "Processes 5.0 & 6.0 — Curriculum Approvals & CHED Compliance", ["P5", "P6"]),
    ("04_level0_p7_registrar_reports_audit.png", "Process 7.0 — Registrar Documents, Reports & Central Audit", ["P7"]),
]

ENT_ORDER = {k: idx for idx, k in enumerate(["ADM", "EXD", "PD", "FAC", "STU", "CHED", "SUBS", "AMS"])}


def draw_l0_store_card(d: DualDraw, rc, sid: str, sname: str, subtitle: str | None = None):
    x0, y0, x1, y1 = rc
    id_w = 64
    d.rectangle([x0, y0, x1, y1], fill=STORE_FILL)
    d.rectangle([x0, y0, x0 + id_w, y1], fill=STORE_ID_BG)
    d.line([(x0, y0), (x1, y0)], fill=STORE_BORDER, width=2)
    d.line([(x0, y1), (x1, y1)], fill=STORE_BORDER, width=2)
    d.line([(x0, y0), (x0, y1)], fill=STORE_BORDER, width=3)
    d.line([(x0 + id_w, y0), (x0 + id_w, y1)], fill=STORE_BORDER, width=2)
    ctext(d, x0 + id_w / 2, (y0 + y1) / 2, sid, font(18, True), NAVY)

    cx = (x0 + id_w + x1) / 2
    if subtitle:
        ctext(d, cx, y0 + (y1 - y0) * 0.34, wrap_text(sname, 34), font(17, True), SLATE_TEXT, spacing=3)
        sub_short = subtitle if len(subtitle) <= 78 else subtitle[:75].rstrip(", ") + "..."
        ctext(d, cx, y0 + (y1 - y0) * 0.72, wrap_text(sub_short, 46), font(12), MUTED_TEXT, spacing=2)
    else:
        ctext(d, cx, (y0 + y1) / 2, wrap_text(sname, 34), font(17, True), SLATE_TEXT, spacing=3)


def render_l0_pair(out_path: str, part_idx: int, total_parts: int, title: str, proc_ids: list[str]):
    proc_idx = {p: i for i, p in enumerate(proc_ids)}

    left_flows_by_p = {p: [] for p in proc_ids}
    right_flows_by_p = {p: [] for p in proc_ids}
    left_nodes = []
    right_nodes = []

    def _add_unique(lst, k):
        if k not in lst:
            lst.append(k)

    for f in COMBINED_FLOWS:
        fid, s, t, lbl, _ = f
        if s in proc_idx:
            if t.startswith("D") and t[1:].isdigit():
                right_flows_by_p[s].append(f)
                _add_unique(right_nodes, t)
            else:
                left_flows_by_p[s].append(f)
                _add_unique(left_nodes, t)
        elif t in proc_idx:
            if s.startswith("D") and s[1:].isdigit():
                right_flows_by_p[t].append(f)
                _add_unique(right_nodes, s)
            else:
                left_flows_by_p[t].append(f)
                _add_unique(left_nodes, s)

    W = 2640
    ew, eh = 320, 82
    pw = 460
    sw, sh = 460, 88

    px0 = 1045
    px1 = px0 + pw
    left_x0, left_x1 = 48, 48 + ew
    right_x0, right_x1 = W - 48 - sw, W - 48

    left_conn = {
        k: sorted({proc_idx[p] for p in proc_ids for _, s, t, _, _ in left_flows_by_p[p] if s == k or t == k})
        for k in left_nodes
    }
    right_conn = {
        k: sorted({proc_idx[p] for p in proc_ids for _, s, t, _, _ in right_flows_by_p[p] if s == k or t == k})
        for k in right_nodes
    }

    def primary_band(conns):
        return min(len(proc_ids) - 1, max(0, int(round(sum(conns) / len(conns)))))

    left_by_band = {i: [] for i in range(len(proc_ids))}
    for k in left_nodes:
        left_by_band[primary_band(left_conn[k])].append(k)
    for i in left_by_band:
        left_by_band[i].sort(key=lambda k: (sum(left_conn[k]) / len(left_conn[k]), ENT_ORDER.get(k, 99), k))

    right_by_band = {i: [] for i in range(len(proc_ids))}
    for k in right_nodes:
        right_by_band[primary_band(right_conn[k])].append(k)
    for i in right_by_band:
        right_by_band[i].sort(key=lambda k: (sum(right_conn[k]) / len(right_conn[k]), int(k[1:])))

    node_gap = 20
    band_pad = 44

    band_heights = []
    proc_heights = []
    for i, p in enumerate(proc_ids):
        l_h = len(left_by_band[i]) * eh + max(0, len(left_by_band[i]) - 1) * node_gap
        r_h = len(right_by_band[i]) * sh + max(0, len(right_by_band[i]) - 1) * node_gap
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
            l_tot = len(l_list) * eh + (len(l_list) - 1) * node_gap
            ly = b_cy - l_tot / 2
            for k in l_list:
                left_rcs[k] = (left_x0, ly, left_x1, ly + eh)
                ly += eh + node_gap

        r_list = right_by_band[i]
        if r_list:
            r_tot = len(r_list) * sh + (len(r_list) - 1) * node_gap
            ry = b_cy - r_tot / 2
            for k in r_list:
                right_rcs[k] = (right_x0, ry, right_x1, ry + sh)
                ry += sh + node_gap

        cur_y = by1

    H = int(cur_y + 20 + footer_h)
    im = Image.new("RGB", (W, H), BG_WHITE)
    d = DualDraw(im, W, H)

    # Header bar
    d.rectangle([0, 0, W, top_header_h - 14], fill=(248, 250, 252))
    d.line([(0, top_header_h - 14), (W, top_header_h - 14)], fill=PANEL_BORDER, width=2)
    d.text((48, 18), title, fill=NAVY, font=font(28, True))
    p_nums = ", ".join(COMBINED_NODES[p].split(" ", 1)[0] for p in proc_ids)
    d.text(
        (48, 54),
        f"Level 0 Data Flow Diagram (Top-Level Only — No Subprocesses)  ·  Part {part_idx} of {total_parts}  ·  Process {p_nums}",
        fill=MUTED_TEXT,
        font=font(17),
    )

    # Inline legend
    leg_items = [
        ("External Entity", ENT_ACCENT, ENT_FILL, False),
        ("Level 0 Process", PROC_BORDER, PROC_FILL, False),
        ("Data Store", STORE_BORDER, STORE_ID_BG, False),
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
        lx_cur -= 22

    # Band backdrops
    for i, (by0, by1) in enumerate(band_bounds):
        if i % 2 == 1:
            d.rounded_rectangle([28, by0 + 2, W - 28, by1 - 2], 12, fill=(250, 251, 254))
        if i > 0:
            draw_dashed_hline(d, 48, W - 48, by0, (226, 232, 240), w=1, dash=8)

    fl = font(16)

    # Sort flow lists by target Y to minimize crossings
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

    # Node port Ys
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
        pad = 14 if len(k_flows) > 1 else 0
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
        pad = 14 if len(k_flows) > 1 else 0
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
            fid, s, t, lbl, _ = f
            lk = s if t == p else t
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            left_y_prc[(p, fid)] = y_prc
            left_flow_items.append((fid, left_port_map[(lk, fid)], y_prc))

    left_tracks = assign_tracks(left_flow_items, x_near=535, x_far=395)
    left_label_cx = 785

    for p in proc_ids:
        prc = proc_rcs[p]
        for f in left_flows_by_p[p]:
            fid, s, t, lbl, _ = f
            lk = s if t == p else t
            lrc = left_rcs[lk]
            y_left = left_port_map[(lk, fid)]
            y_prc = left_y_prc[(p, fid)]

            is_audit = _is_audit_flow(t, lbl)
            col = AUDIT_COL if is_audit else ENT_COLORS.get(lk, IN_COL)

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
            fid, s, t, lbl, _ = f
            rk = t if s == p else s
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            right_y_prc[(p, fid)] = y_prc
            right_flow_items.append((fid, right_port_map[(rk, fid)], y_prc))

    right_tracks = assign_tracks(right_flow_items, x_near=1975, x_far=2105)
    right_label_cx = 1740

    for p in proc_ids:
        prc = proc_rcs[p]
        for f in right_flows_by_p[p]:
            fid, s, t, lbl, _ = f
            rk = t if s == p else s
            rrc = right_rcs[rk]
            y_right = right_port_map[(rk, fid)]
            y_prc = right_y_prc[(p, fid)]

            is_audit = _is_audit_flow(t, lbl) or rk == "D9"
            col = AUDIT_COL if is_audit else IN_COL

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

    # Draw Nodes on top
    for p in proc_ids:
        pid, pname = COMBINED_NODES[p].split(" ", 1)
        d.begin_group("g-node", {"data-node": p, "data-kind": "process", "data-label": COMBINED_NODES[p]})
        draw_process_card(d, proc_rcs[p], pid, pname)
        d.end_group()

    for lk in left_nodes:
        d.begin_group("g-node", {"data-node": lk, "data-kind": "entity", "data-label": COMBINED_NODES[lk]})
        draw_entity_card(d, left_rcs[lk], COMBINED_NODES[lk], accent_col=ENT_COLORS.get(lk, ENT_ACCENT))
        d.end_group()

    for rk in right_nodes:
        sid, sname = COMBINED_NODES[rk].split(" ", 1)
        sub = STORE_TABLE_SUBTITLES.get(("COMBINED", rk))
        d.begin_group("g-node", {"data-node": rk, "data-kind": "store", "data-label": COMBINED_NODES[rk]})
        draw_l0_store_card(d, right_rcs[rk], sid, sname, subtitle=sub)
        d.end_group()

    # Footer
    footer = (
        f"Gane & Sarson Level 0 Orthogonal DFD (No Subprocesses)  ·  "
        f"{len(proc_ids)} Process{'es' if len(proc_ids) > 1 else ''}  ·  "
        f"{len(left_nodes)} External Entities  ·  {len(right_nodes)} Logical Data Stores"
    )
    d.text((48, H - 36), footer, fill=MUTED_TEXT, font=font(15))
    d.save(out_path)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for fn in os.listdir(OUT_DIR):
        if fn.endswith((".png", ".svg")):
            os.remove(os.path.join(OUT_DIR, fn))

    total = len(PAIRS)
    for idx, (fname, title, pids) in enumerate(PAIRS, start=1):
        out_path = os.path.join(OUT_DIR, fname)
        render_l0_pair(out_path, idx, total, title, pids)
        print(f"Generated {fname} (+ .svg)")

    print(f"Done: {total} PNG + {total} SVG Level 0 paired diagrams in {OUT_DIR}")


if __name__ == "__main__":
    main()
