"""
Splits the Unified Master Combined DFD (Processes 1.0 - 9.0, 27 Subprocesses)
into 9 balanced, publication-grade orthogonal diagrams (PNG + SVG),
one per parent process (1.0 [1.1-1.3] through 9.0 [9.1-9.3]), saved under:
  docs_build/diagrams/master_dfd_chunks/
"""

import os
import re
from PIL import Image

from data import COMBINED_MASTER_DFD
from diagrams import (
    DualDraw,
    _is_audit_flow,
    ctext,
    font,
    ortho_poly,
    tsize,
    wrap_text,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(BASE_DIR, "diagrams", "master_dfd_chunks")

# Palette
BG_WHITE = (255, 255, 255)
PANEL_BG = (247, 249, 253)
PANEL_BORDER = (203, 213, 225)
SHADOW_COL = (226, 232, 240)

NAVY = (24, 54, 102)
NAVY_DARK = (15, 36, 72)
SLATE_TEXT = (30, 41, 59)
MUTED_TEXT = (100, 116, 139)

PROC_FILL = (241, 245, 253)
PROC_BORDER = (24, 54, 102)

ENT_FILL = (248, 250, 252)
ENT_ACCENT = (30, 41, 59)

STORE_FILL = (255, 255, 255)
STORE_ID_BG = (226, 236, 250)
STORE_BORDER = (51, 65, 85)

REF_TEAL_FILL = (240, 253, 250)
REF_TEAL_BORDER = (13, 148, 136)
REF_TEAL_TEXT = (15, 118, 110)

REF_AUDIT_FILL = (248, 250, 252)
REF_AUDIT_BORDER = (100, 116, 139)
REF_AUDIT_TEXT = (71, 85, 105)

IN_COL = (30, 64, 130)
AUDIT_COL = (100, 116, 139)
REF_COL = (13, 148, 136)

ENT_COLORS = {
    "ADM": (24, 54, 102),
    "EXD": (67, 56, 202),
    "PD": (29, 78, 216),
    "FAC": (109, 40, 217),
    "STU": (13, 148, 136),
    "CHED": (194, 65, 12),
    "SUBS": (71, 85, 105),
    "AMS": (21, 128, 61),
}


def slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "_", text.lower()).strip("_")


def draw_entity_card(d: DualDraw, rc, label: str, accent_col=ENT_ACCENT):
    x0, y0, x1, y1 = rc
    # Soft drop shadow
    d.rounded_rectangle([x0 + 4, y0 + 4, x1 + 4, y1 + 4], 8, fill=SHADOW_COL, outline=SHADOW_COL, width=1)
    # Gane & Sarson outer double-edge feel: solid top+left accent bars
    d.rectangle([x0, y0, x1, y1], fill=ENT_FILL, outline=accent_col, width=2)
    d.rectangle([x0, y0, x0 + 9, y1], fill=accent_col)
    d.rectangle([x0, y0, x1, y0 + 7], fill=accent_col)
    ctext(d, (x0 + 9 + x1) / 2, (y0 + 7 + y1) / 2, wrap_text(label, 18), font(19, True), SLATE_TEXT, spacing=4)


def draw_process_card(d: DualDraw, rc, sub_id: str, sub_name: str):
    x0, y0, x1, y1 = rc
    hdr_h = 38
    # Soft drop shadow
    d.rounded_rectangle([x0 + 5, y0 + 5, x1 + 5, y1 + 5], 14, fill=SHADOW_COL, outline=SHADOW_COL, width=1)
    # Body
    d.rounded_rectangle([x0, y0, x1, y1], 14, fill=PROC_FILL, outline=PROC_BORDER, width=3)
    # Header bar
    d.rounded_rectangle([x0, y0, x1, y0 + hdr_h], 14, fill=PROC_BORDER, outline=PROC_BORDER, width=1)
    d.rectangle([x0, y0 + hdr_h - 12, x1, y0 + hdr_h], fill=PROC_BORDER)
    d.line([(x0, y0 + hdr_h), (x1, y0 + hdr_h)], fill=PROC_BORDER, width=2)
    ctext(d, (x0 + x1) / 2, y0 + hdr_h / 2, sub_id, font(20, True), BG_WHITE)
    ctext(d, (x0 + x1) / 2, (y0 + hdr_h + y1) / 2, wrap_text(sub_name, 26), font(20, True), NAVY_DARK, spacing=5)


def draw_store_card(d: DualDraw, rc, sid: str, sname: str):
    x0, y0, x1, y1 = rc
    id_w = 66
    # Gane & Sarson open-ended data store (closed left, top, bottom; open right)
    d.rectangle([x0, y0, x1, y1], fill=STORE_FILL)
    d.rectangle([x0, y0, x0 + id_w, y1], fill=STORE_ID_BG)
    d.line([(x0, y0), (x1, y0)], fill=STORE_BORDER, width=2)
    d.line([(x0, y1), (x1, y1)], fill=STORE_BORDER, width=2)
    d.line([(x0, y0), (x0, y1)], fill=STORE_BORDER, width=3)
    d.line([(x0 + id_w, y0), (x0 + id_w, y1)], fill=STORE_BORDER, width=2)
    ctext(d, x0 + id_w / 2, (y0 + y1) / 2, sid, font(17, True), NAVY)
    # Auto-fit table name
    sz = 17
    while sz > 13 and tsize(d, sname, font(sz, True))[0] > (x1 - (x0 + id_w) - 18):
        sz -= 1
    ctext(d, (x0 + id_w + x1) / 2, (y0 + y1) / 2, sname, font(sz, True), SLATE_TEXT)


def draw_ref_card(d: DualDraw, rc, sub_id: str, sub_name: str, is_audit: bool = False):
    x0, y0, x1, y1 = rc
    fill = REF_AUDIT_FILL if is_audit else REF_TEAL_FILL
    border = REF_AUDIT_BORDER if is_audit else REF_TEAL_BORDER
    txt_col = REF_AUDIT_TEXT if is_audit else REF_TEAL_TEXT

    # Clean dashed-look off-page process connector card
    d.rounded_rectangle([x0, y0, x1, y1], 10, fill=fill, outline=border, width=2)
    badge_w = 78
    d.rounded_rectangle([x0 + 6, y0 + 6, x0 + 6 + badge_w, y1 - 6], 6, fill=border)
    ctext(d, x0 + 6 + badge_w / 2, (y0 + y1) / 2, f"{sub_id} Ref", font(14, True), BG_WHITE)

    # Fit name on 1 or 2 lines
    avail_w = x1 - (x0 + badge_w + 16) - 8
    f_ref = font(15, True)
    if tsize(d, sub_name, f_ref)[0] <= avail_w:
        label = sub_name
    else:
        label = wrap_text(sub_name, max(16, int(avail_w // 9)))
        f_ref = font(14, True)
    ctext(d, (x0 + badge_w + 14 + x1) / 2, (y0 + y1) / 2, label, f_ref, txt_col, spacing=3)


def draw_dashed_hline(d: DualDraw, x0, x1, y, color, w=1, dash=10):
    x = x0
    while x < x1:
        nx = min(x + dash, x1)
        d.line([(x, y), (nx, y)], fill=color, width=w)
        x += dash * 2


def render_master_dfd_chunk(out_path: str, group_idx: int, pid: str, ptitle: str, plist: list[str], graph_data: dict):
    nodes_dict = graph_data["nodes"]
    all_flows = graph_data["flows"]
    all_entities = set(graph_data["entities"])
    all_stores = set(graph_data["stores"])
    all_procs = {p for _, _, ps in graph_data["parent_groups"] for p in ps}

    proc_set = set(plist)
    proc_idx = {p: i for i, p in enumerate(plist)}

    left_flows_by_p = {p: [] for p in plist}
    right_flows_by_p = {p: [] for p in plist}
    vert_adj_flows = []

    left_nodes = []
    right_nodes = []

    def _add_unique(lst, k):
        if k not in lst:
            lst.append(k)

    for f in all_flows:
        fid, s, t, lbl, _ = f
        if s in proc_set and t in proc_set:
            if proc_idx[t] == proc_idx[s] + 1:
                vert_adj_flows.append(f)
            else:
                right_flows_by_p[s].append(f)
        elif s in proc_set:
            if t in all_entities:
                left_flows_by_p[s].append(f)
                _add_unique(left_nodes, t)
            elif t in all_stores or t in all_procs:
                right_flows_by_p[s].append(f)
                _add_unique(right_nodes, t)
        elif t in proc_set:
            if s in all_entities or s in all_procs:
                left_flows_by_p[t].append(f)
                _add_unique(left_nodes, s)
            elif s in all_stores:
                right_flows_by_p[t].append(f)
                _add_unique(right_nodes, s)

    # Node dimensions
    W = 2620
    ew, eh_ent, eh_ref = 330, 74, 52
    pw = 450
    sw, sh_store, sh_ref = 370, 54, 52

    px0 = 1070
    px1 = px0 + pw
    left_x0, left_x1 = 48, 48 + ew
    right_x0, right_x1 = W - 48 - sw, W - 48

    def node_h(k, side):
        if k in all_procs:
            return eh_ref if side == "L" else sh_ref
        return eh_ent if side == "L" else sh_store

    # Determine which subprocess indices each left/right node connects to
    left_conn = {
        k: sorted({proc_idx[p] for p in plist for _, s, t, _, _ in left_flows_by_p[p] if s == k or t == k})
        for k in left_nodes
    }
    right_conn = {
        k: sorted({proc_idx[p] for p in plist for _, s, t, _, _ in right_flows_by_p[p] if s == k or t == k})
        for k in right_nodes
    }

    # Group nodes into per-subprocess bands by their average connected subprocess index
    def primary_band(conns):
        return min(len(plist) - 1, max(0, int(round(sum(conns) / len(conns)))))

    ent_order = {k: idx for idx, k in enumerate(["ADM", "EXD", "PD", "FAC", "STU", "CHED", "SUBS", "AMS"])}
    left_by_band = {i: [] for i in range(len(plist))}
    for k in left_nodes:
        left_by_band[primary_band(left_conn[k])].append(k)
    for i in left_by_band:
        # Entities in natural role hierarchy order, then refs in numeric order
        left_by_band[i].sort(
            key=lambda k: (
                sum(left_conn[k]) / len(left_conn[k]),
                0 if k in all_entities else 1,
                ent_order.get(k, 99),
                k,
            )
        )

    right_by_band = {i: [] for i in range(len(plist))}
    for k in right_nodes:
        right_by_band[primary_band(right_conn[k])].append(k)
    for i in right_by_band:
        # DB stores before outgoing refs, ordered by average conn
        right_by_band[i].sort(key=lambda k: (sum(right_conn[k]) / len(right_conn[k]), 0 if k in all_stores else 1, k))

    node_gap = 16
    band_pad = 36

    # Compute height of each subprocess band so left, center, and right are balanced per band!
    band_heights = []
    proc_heights = []
    for i, p in enumerate(plist):
        l_h = sum(node_h(k, "L") for k in left_by_band[i]) + max(0, len(left_by_band[i]) - 1) * node_gap
        r_h = sum(node_h(k, "R") for k in right_by_band[i]) + max(0, len(right_by_band[i]) - 1) * node_gap
        n_l = len(left_flows_by_p[p])
        n_r = len(right_flows_by_p[p])
        # Subprocess box height scales cleanly with its flow count
        ph = max(144, max(n_l, n_r) * 34 + 62)
        proc_heights.append(ph)
        bh = max(l_h, r_h, ph) + band_pad * 2
        band_heights.append(bh)

    top_header_h = 104
    footer_h = 56
    frame_hdr_h = 44

    cur_y = top_header_h + frame_hdr_h + 12
    band_bounds = []
    proc_rcs = {}
    left_rcs = {}
    right_rcs = {}

    for i, p in enumerate(plist):
        bh = band_heights[i]
        by0 = cur_y
        by1 = cur_y + bh
        band_bounds.append((by0, by1))
        b_cy = (by0 + by1) / 2

        # Center subprocess vertically in its band
        ph = proc_heights[i]
        proc_rcs[p] = (px0, b_cy - ph / 2, px1, b_cy + ph / 2)

        # Center left nodes vertically in this band
        l_list = left_by_band[i]
        if l_list:
            l_tot = sum(node_h(k, "L") for k in l_list) + (len(l_list) - 1) * node_gap
            ly = b_cy - l_tot / 2
            for k in l_list:
                nh = node_h(k, "L")
                left_rcs[k] = (left_x0, ly, left_x1, ly + nh)
                ly += nh + node_gap

        # Center right nodes vertically in this band
        r_list = right_by_band[i]
        if r_list:
            r_tot = sum(node_h(k, "R") for k in r_list) + (len(r_list) - 1) * node_gap
            ry = b_cy - r_tot / 2
            for k in r_list:
                nh = node_h(k, "R")
                right_rcs[k] = (right_x0, ry, right_x1, ry + nh)
                ry += nh + node_gap

        cur_y = by1

    H = int(cur_y + 24 + footer_h)
    im = Image.new("RGB", (W, H), BG_WHITE)
    d = DualDraw(im, W, H)

    # Top title bar
    sub_start = nodes_dict[plist[0]].split(" ", 1)[0]
    sub_end = nodes_dict[plist[-1]].split(" ", 1)[0]
    d.rectangle([0, 0, W, top_header_h - 14], fill=(248, 250, 252))
    d.line([(0, top_header_h - 14), (W, top_header_h - 14)], fill=PANEL_BORDER, width=2)
    d.text((48, 18), f"Process {ptitle}", fill=NAVY, font=font(28, True))
    d.text(
        (48, 54),
        f"Combined Master DFD  ·  Part {group_idx} of 9  ·  Subprocesses {sub_start} – {sub_end}",
        fill=MUTED_TEXT,
        font=font(17),
    )

    # Compact Legend in top-right of header bar
    leg_items = [
        ("External Entity", ENT_ACCENT, ENT_FILL, False),
        ("Subprocess", PROC_BORDER, PROC_FILL, False),
        ("DB Table", STORE_BORDER, STORE_ID_BG, False),
        ("Off-Page Ref", REF_TEAL_BORDER, REF_TEAL_FILL, False),
        ("Audit Flow", AUDIT_COL, BG_WHITE, True),
    ]
    lx_cur = W - 48
    for lbl, bcol, fcol, is_line in reversed(leg_items):
        tw, _ = tsize(d, lbl, font(15, True))
        item_w = tw + 34
        lx_cur -= item_w
        if is_line:
            draw_dashed_hline(d, lx_cur, lx_cur + 22, 46, bcol, w=2, dash=5)
        else:
            d.rounded_rectangle([lx_cur, 36, lx_cur + 22, 54], 4, fill=fcol, outline=bcol, width=2)
        d.text((lx_cur + 28, 36), lbl, fill=SLATE_TEXT, font=font(15, True))
        lx_cur -= 20

    # Subtle alternating band backdrops across full width
    for i, (by0, by1) in enumerate(band_bounds):
        if i % 2 == 1:
            d.rounded_rectangle([28, by0 + 2, W - 28, by1 - 2], 12, fill=(250, 251, 254))
        if i > 0:
            draw_dashed_hline(d, 48, W - 48, by0, (226, 232, 240), w=1, dash=8)

    # Center Parent Group Frame spanning all 3 bands cleanly
    frame_rc = (px0 - 24, top_header_h + 6, px1 + 24, cur_y + 6)
    d.rounded_rectangle([frame_rc[0], frame_rc[1], frame_rc[2], frame_rc[3]], 16, fill=PANEL_BG, outline=PANEL_BORDER, width=2)
    d.rounded_rectangle([frame_rc[0], frame_rc[1], frame_rc[2], frame_rc[1] + frame_hdr_h], 16, fill=NAVY)
    d.rectangle([frame_rc[0], frame_rc[1] + frame_hdr_h - 14, frame_rc[2], frame_rc[1] + frame_hdr_h], fill=NAVY)
    hdr_txt = f"Process {ptitle}"
    hdr_sz = 17
    while hdr_sz > 12 and tsize(d, hdr_txt, font(hdr_sz, True))[0] > (frame_rc[2] - frame_rc[0] - 28):
        hdr_sz -= 1
    ctext(d, (frame_rc[0] + frame_rc[2]) / 2, frame_rc[1] + frame_hdr_h / 2, hdr_txt, font(hdr_sz, True), BG_WHITE)

    fl = font(16)
    fl_sm = font(15)

    # Sort flow lists on each subprocess by target node's Y coordinate (minimizes crossings!)
    for p in plist:
        left_flows_by_p[p].sort(key=lambda f: (left_rcs[f[1] if f[2] == p else f[2]][1] + left_rcs[f[1] if f[2] == p else f[2]][3]) / 2)
        right_flows_by_p[p].sort(key=lambda f: (right_rcs[f[2] if f[1] == p else f[1]][1] + right_rcs[f[2] if f[1] == p else f[1]][3]) / 2)

    # Precompute port Ys on left/right nodes sorted by connected subprocess Y
    left_port_map = {}
    for k in left_nodes:
        connected_flows = [(proc_rcs[p][1] + proc_rcs[p][3]) / 2, ]
        k_flows = []
        for p in plist:
            for f in left_flows_by_p[p]:
                lk = f[1] if f[2] == p else f[2]
                if lk == k:
                    k_flows.append(((proc_rcs[p][1] + proc_rcs[p][3]) / 2, f[0]))
        k_flows.sort(key=lambda x: x[0])
        rc = left_rcs[k]
        pad = 12 if len(k_flows) > 1 else 0
        for idx_f, (_, fid) in enumerate(k_flows):
            left_port_map[(k, fid)] = rc[1] + pad + (rc[3] - rc[1] - 2 * pad) * (idx_f + 0.5) / max(len(k_flows), 1)

    right_port_map = {}
    for k in right_nodes:
        k_flows = []
        for p in plist:
            for f in right_flows_by_p[p]:
                rk = f[2] if f[1] == p else f[1]
                if rk == k:
                    k_flows.append(((proc_rcs[p][1] + proc_rcs[p][3]) / 2, f[0]))
        k_flows.sort(key=lambda x: x[0])
        rc = right_rcs[k]
        pad = 10 if len(k_flows) > 1 else 0
        for idx_f, (_, fid) in enumerate(k_flows):
            right_port_map[(k, fid)] = rc[1] + pad + (rc[3] - rc[1] - 2 * pad) * (idx_f + 0.5) / max(len(k_flows), 1)

    # Helper to assign non-overlapping bus track X based on vertical span (longest spans furthest from process)
    def assign_tracks(flow_records, x_near, x_far):
        # flow_records: list of (fid, y_node, y_prc)
        bent = [r for r in flow_records if abs(r[1] - r[2]) >= 4]
        bent.sort(key=lambda r: abs(r[1] - r[2]))  # shortest span nearest to label runway
        n = len(bent)
        tracks = {}
        if n == 0:
            return tracks
        step = (x_far - x_near) / max(n, 1)
        for i, (fid, _, _) in enumerate(bent):
            tracks[fid] = x_near + (i + 0.5) * step
        return tracks

    # 1. Left Flows
    left_flow_items = []
    left_y_prc = {}
    for p in plist:
        flist = left_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 54
        for j, f in enumerate(flist):
            fid, s, t, lbl, _ = f
            lk = s if t == p else t
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            y_node = left_port_map[(lk, fid)]
            left_y_prc[(p, fid)] = y_prc
            left_flow_items.append((fid, y_node, y_prc))

    left_tracks = assign_tracks(left_flow_items, x_near=560, x_far=400)
    left_label_cx = 795

    for p in plist:
        prc = proc_rcs[p]
        for f in left_flows_by_p[p]:
            fid, s, t, lbl, _ = f
            lk = s if t == p else t
            lrc = left_rcs[lk]
            y_left = left_port_map[(lk, fid)]
            y_prc = left_y_prc[(p, fid)]

            is_ref = lk in all_procs
            is_audit = _is_audit_flow(t, lbl) or (is_ref and pid == "4.0")
            col = AUDIT_COL if is_audit else (REF_COL if is_ref else ENT_COLORS.get(lk, IN_COL))

            p_left = (lrc[2] + 2, y_left)
            p_prc = (prc[0] - 2, y_prc)
            if abs(y_left - y_prc) < 4:
                y_mid = y_prc
                pts = [(lrc[2] + 2, y_mid), (prc[0] - 2, y_mid)]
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
    for p in plist:
        flist = right_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 54
        for j, f in enumerate(flist):
            fid, s, t, lbl, _ = f
            rk = t if s == p else s
            y_prc = prc[1] + 44 + usable_h * (j + 0.5) / max(len(flist), 1)
            y_node = right_port_map[(rk, fid)]
            right_y_prc[(p, fid)] = y_prc
            right_flow_items.append((fid, y_node, y_prc))

    right_tracks = assign_tracks(right_flow_items, x_near=1990, x_far=2175)
    right_label_cx = 1755

    for p in plist:
        prc = proc_rcs[p]
        for f in right_flows_by_p[p]:
            fid, s, t, lbl, _ = f
            rk = t if s == p else s
            rrc = right_rcs[rk]
            y_right = right_port_map[(rk, fid)]
            y_prc = right_y_prc[(p, fid)]

            is_ref = rk in all_procs
            is_audit = _is_audit_flow(t, lbl) or (is_ref and rk == "P4_1")
            col = AUDIT_COL if is_audit else (REF_COL if is_ref else IN_COL)

            p_prc = (prc[2] + 2, y_prc)
            p_right = (rrc[0] - 2, y_right)
            if abs(y_right - y_prc) < 4:
                y_mid = y_prc
                pts = [(prc[2] + 2, y_mid), (rrc[0] - 2, y_mid)]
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

    # 3. Vertical Intra-Process Pipeline Arrows
    for fid, s, t, lbl, _ in vert_adj_flows:
        r_top = proc_rcs[s]
        r_bot = proc_rcs[t]
        vx = px0 + pw / 2
        d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
        ortho_poly(d, [(vx, r_top[3] + 2), (vx, r_bot[1] - 2)], color=NAVY, w=3, head=14)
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
        ctext(d, vx, my, txt, fl_sm, NAVY)
        d.end_group()

    # Draw Nodes on top
    for p in plist:
        sub_id, sub_name = nodes_dict[p].split(" ", 1)
        d.begin_group("g-node", {"data-node": p, "data-kind": "process", "data-label": nodes_dict[p]})
        draw_process_card(d, proc_rcs[p], sub_id, sub_name)
        d.end_group()

    for lk in left_nodes:
        if lk in all_procs:
            sub_id, sub_name = nodes_dict[lk].split(" ", 1)
            d.begin_group("g-node", {"data-node": lk, "data-kind": "process_ref", "data-label": nodes_dict[lk]})
            draw_ref_card(d, left_rcs[lk], sub_id, sub_name, is_audit=(pid == "4.0"))
            d.end_group()
        else:
            d.begin_group("g-node", {"data-node": lk, "data-kind": "entity", "data-label": nodes_dict[lk]})
            draw_entity_card(d, left_rcs[lk], nodes_dict[lk], accent_col=ENT_COLORS.get(lk, ENT_ACCENT))
            d.end_group()

    for rk in right_nodes:
        if rk in all_procs:
            sub_id, sub_name = nodes_dict[rk].split(" ", 1)
            d.begin_group("g-node", {"data-node": rk, "data-kind": "process_ref", "data-label": nodes_dict[rk]})
            draw_ref_card(d, right_rcs[rk], sub_id, sub_name, is_audit=(rk == "P4_1"))
            d.end_group()
        else:
            sid, sname = nodes_dict[rk].split(" ", 1)
            d.begin_group("g-node", {"data-node": rk, "data-kind": "store", "data-label": nodes_dict[rk]})
            draw_store_card(d, right_rcs[rk], sid, sname)
            d.end_group()

    # Footer
    n_ent = sum(1 for k in left_nodes if k in all_entities)
    n_in_ref = sum(1 for k in left_nodes if k in all_procs)
    n_stores = sum(1 for k in right_nodes if k in all_stores)
    n_out_ref = sum(1 for k in right_nodes if k in all_procs)
    footer = (
        f"Gane & Sarson Orthogonal DFD  ·  Process {pid} ({sub_start}–{sub_end})  ·  "
        f"{n_ent} Entities  ·  {n_stores} DB Tables  ·  {n_in_ref} Incoming / {n_out_ref} Outgoing Off-Page Refs"
    )
    d.text((48, H - 36), footer, fill=MUTED_TEXT, font=font(15))
    d.save(out_path)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for fn in os.listdir(OUT_DIR):
        if fn.endswith((".png", ".svg")):
            os.remove(os.path.join(OUT_DIR, fn))

    groups = COMBINED_MASTER_DFD["parent_groups"]
    for idx, (pid, ptitle, plist) in enumerate(groups, start=1):
        name_part = slugify(ptitle.split(" ", 1)[1])
        fname = f"{idx:02d}_master_dfd_p{idx}_{name_part}.png"
        out_path = os.path.join(OUT_DIR, fname)
        render_master_dfd_chunk(out_path, idx, pid, ptitle, plist, COMBINED_MASTER_DFD)
        print(f"Generated {fname} (+ .svg)")

    print(f"Done: {len(groups)} PNG + {len(groups)} SVG chunks in {OUT_DIR}")


if __name__ == "__main__":
    main()
