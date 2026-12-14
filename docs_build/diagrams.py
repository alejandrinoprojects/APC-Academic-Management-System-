"""
Generates all 28 strictly orthogonal (horizontal & vertical lines ONLY — zero
diagonal lines) high-resolution diagrams organized into 6 subfolders under
docs_build/diagrams/:
  - architecture/  (2)
  - erd/           (9: 3 PK/FK overviews + 6 full-attribute domain ERDs)
  - context/       (3)
  - dfd_ams/       (5: 1 swim-lane Level 0 + 4 DB-connected Level 1s)
  - dfd_cms/       (6: 1 swim-lane Level 0 + 5 DB-connected Level 1s)
  - dfd_combined/  (3: 3 swim-lane Level 0 sheets)
"""

import html
import math
import os
from PIL import Image, ImageDraw, ImageFont
from data import (
    AMS_CONTEXT_SHORT, AMS_FLOWS, AMS_L1_SUITES, AMS_MASTER_DFD, AMS_NODES,
    CMS_CONTEXT_SHORT, CMS_FLOWS, CMS_L1_SUITES, CMS_MASTER_DFD, CMS_NODES,
    COMBINED_CONTEXT_SHORT, COMBINED_FLOWS, COMBINED_MASTER_DFD, COMBINED_MASTER_SECTIONS, COMBINED_NODES,
    DD, STORE_TABLE_SUBTITLES, load_all_fks,
)

BASE_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "diagrams")
for sub in ("master", "architecture", "erd", "context", "dfd_ams", "dfd_cms", "dfd_combined"):
    os.makedirs(os.path.join(BASE_OUT, sub), exist_ok=True)


def _rgb(c):
    if c is None:
        return "none"
    return f"#{c[0]:02x}{c[1]:02x}{c[2]:02x}"


class DualDraw:
    """Proxies Pillow ImageDraw calls and simultaneously records clean vector SVG elements."""

    def __init__(self, im, W, H):
        self._im = im
        self._d = ImageDraw.Draw(im)
        self.W = W
        self.H = H
        self._svg = []
        self._group_depth = 0

    def begin_group(self, cls, attrs=None):
        attr_str = f' class="{html.escape(cls)}"'
        if attrs:
            for k, v in attrs.items():
                attr_str += f' {k}="{html.escape(str(v), quote=True)}"'
        self._svg.append(f"<g{attr_str}>")
        self._group_depth += 1

    def end_group(self):
        if self._group_depth > 0:
            self._svg.append("</g>")
            self._group_depth -= 1

    def textbbox(self, *args, **kwargs):
        return self._d.textbbox(*args, **kwargs)

    def rectangle(self, xy, fill=None, outline=None, width=1):
        self._d.rectangle(xy, fill=fill, outline=outline, width=width)
        x0, y0, x1, y1 = xy
        sw = width if outline is not None else 0
        self._svg.append(
            f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{max(x1 - x0, 0):.1f}" height="{max(y1 - y0, 0):.1f}" '
            f'fill="{_rgb(fill)}" stroke="{_rgb(outline)}" stroke-width="{sw}"/>'
        )

    def rounded_rectangle(self, xy, radius=0, fill=None, outline=None, width=1):
        self._d.rounded_rectangle(xy, radius, fill=fill, outline=outline, width=width)
        x0, y0, x1, y1 = xy
        sw = width if outline is not None else 0
        self._svg.append(
            f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{max(x1 - x0, 0):.1f}" height="{max(y1 - y0, 0):.1f}" '
            f'rx="{radius}" ry="{radius}" fill="{_rgb(fill)}" stroke="{_rgb(outline)}" stroke-width="{sw}"/>'
        )

    def ellipse(self, xy, fill=None, outline=None, width=1):
        self._d.ellipse(xy, fill=fill, outline=outline, width=width)
        x0, y0, x1, y1 = xy
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        rx, ry = (x1 - x0) / 2, (y1 - y0) / 2
        sw = width if outline is not None else 0
        self._svg.append(
            f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" '
            f'fill="{_rgb(fill)}" stroke="{_rgb(outline)}" stroke-width="{sw}"/>'
        )

    def line(self, xy, fill=None, width=1, **kwargs):
        self._d.line(xy, fill=fill, width=width, **kwargs)
        if len(xy) == 2:
            (x0, y0), (x1, y1) = xy
            self._svg.append(
                f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" '
                f'stroke="{_rgb(fill)}" stroke-width="{width}" stroke-linecap="square"/>'
            )
        elif len(xy) > 2:
            pts = " ".join(f"{p[0]:.1f},{p[1]:.1f}" for p in xy)
            self._svg.append(
                f'<polyline points="{pts}" fill="none" stroke="{_rgb(fill)}" stroke-width="{width}"/>'
            )

    def polygon(self, xy, fill=None, outline=None):
        self._d.polygon(xy, fill=fill, outline=outline)
        pts = " ".join(f"{p[0]:.1f},{p[1]:.1f}" for p in xy)
        self._svg.append(
            f'<polygon points="{pts}" fill="{_rgb(fill)}" stroke="{_rgb(outline)}"/>'
        )

    def text(self, xy, text, fill=(20, 20, 20), font=None):
        self._d.text(xy, text, fill=fill, font=font)
        ascent = font.getmetrics()[0] if font is not None else 14
        sz = font.size if font is not None else 16
        fw = "bold" if (font is not None and "bd" in str(getattr(font, "path", "")).lower()) else "normal"
        y_base = xy[1] + ascent
        self._svg.append(
            f'<text x="{xy[0]:.1f}" y="{y_base:.1f}" font-family="Arial, Helvetica, sans-serif" '
            f'font-size="{sz}" font-weight="{fw}" fill="{_rgb(fill)}">{html.escape(text)}</text>'
        )

    def save(self, png_path):
        self._im.save(png_path)
        svg_path = os.path.splitext(png_path)[0] + ".svg"
        svg_doc = (
            f'<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.W} {self.H}" width="{self.W}" height="{self.H}">\n'
            f'<rect width="100%" height="100%" fill="#ffffff"/>\n'
            + "\n".join(self._svg)
            + "\n</svg>\n"
        )
        with open(svg_path, "w", encoding="utf-8") as f:
            f.write(svg_doc)

FD = "C:/Windows/Fonts/"

NAVY = (24, 54, 102)
BLUE = (46, 99, 168)
LBLUE = (226, 236, 250)
GS_FILL = (207, 212, 236)
GS_EDGE = (30, 36, 56)
GREY = (90, 95, 105)
LGREY = (242, 244, 248)
GREEN_BORDER = (50, 130, 80)
ORANGE_BORDER = (190, 120, 30)
BLACK = (20, 20, 20)
WHITE = (255, 255, 255)
IN_COL = (24, 54, 102)
OUT_COL = (175, 72, 20)
AUDIT_COL = (110, 118, 130)

_FONTS = {}


def font(sz, bold=False):
    key = (sz, bold)
    if key not in _FONTS:
        _FONTS[key] = ImageFont.truetype(FD + ("arialbd.ttf" if bold else "arial.ttf"), sz)
    return _FONTS[key]


def tsize(d, t, f):
    b = d.textbbox((0, 0), t, font=f)
    return b[2] - b[0], b[3] - b[1]


def ctext(d, cx, cy, text, f, fill=BLACK, spacing=6):
    lines = text.split("\n")
    hs = [tsize(d, l, f)[1] for l in lines]
    lh = (max(hs) + spacing) if hs else 0
    total = lh * len(lines) - spacing
    y = cy - total / 2
    for l in lines:
        b = d.textbbox((0, 0), l, font=f)
        w = b[2] - b[0]
        d.text((cx - w / 2, y - b[1]), l, font=f, fill=fill)
        y += lh


def wrap_text(text, max_chars=24):
    words, lines, cur = text.split(), [], ""
    for w in words:
        if len(cur + " " + w) <= max_chars:
            cur = (cur + " " + w).strip()
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return "\n".join(lines)


# ============================================================================
# STRICT ORTHOGONAL ROUTING HELPERS (ZERO DIAGONAL LINES!)
# ============================================================================
def _draw_seg(d, a, b, color, w, dashed=False, dash=14):
    assert abs(a[0] - b[0]) < 1e-3 or abs(a[1] - b[1]) < 1e-3, f"Diagonal segment rejected: {a} -> {b}"
    if not dashed:
        d.line([a, b], fill=color, width=w)
        return
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    n = max(int(L // dash), 2)
    for i in range(0, n, 2):
        f0 = i / n
        f1 = min((i + 1) / n, 1.0)
        d.line([
            (a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0),
            (a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1),
        ], fill=color, width=w)


def _arrowhead(d, prev_pt, tip_pt, color, head=15):
    dx, dy = tip_pt[0] - prev_pt[0], tip_pt[1] - prev_pt[1]
    assert abs(dx) < 1e-3 or abs(dy) < 1e-3, f"Diagonal arrowhead rejected: {prev_pt} -> {tip_pt}"
    ang = math.atan2(dy, dx)
    pts = [
        tip_pt,
        (tip_pt[0] - head * math.cos(ang - 0.38), tip_pt[1] - head * math.sin(ang - 0.38)),
        (tip_pt[0] - head * math.cos(ang + 0.38), tip_pt[1] - head * math.sin(ang + 0.38)),
    ]
    d.polygon(pts, fill=color)


def ortho_poly(d, pts, color=IN_COL, w=3, head=15, dashed=False):
    """Draws an orthogonal polyline and optional arrowhead at the last vertex."""
    clean = [pts[0]]
    for p in pts[1:]:
        if abs(p[0] - clean[-1][0]) > 0.5 or abs(p[1] - clean[-1][1]) > 0.5:
            clean.append(p)
    if len(clean) < 2:
        return
    for i in range(len(clean) - 1):
        _draw_seg(d, clean[i], clean[i + 1], color, w, dashed=dashed)
    if head > 0:
        _arrowhead(d, clean[-2], clean[-1], color, head=head)


def ortho_arrow(d, p1, p2, elbow_x, color=IN_COL, w=3, head=15, dashed=False):
    """Connects p1 to p2 using horizontal/vertical segments ONLY."""
    if abs(p1[1] - p2[1]) <= 1.0:
        pts = [p1, (p2[0], p1[1])]
    else:
        pts = [p1, (elbow_x, p1[1]), (elbow_x, p2[1]), p2]
    ortho_poly(d, pts, color=color, w=w, head=head, dashed=dashed)


# ============================================================================
# 1. ARCHITECTURE DIAGRAMS (architecture/01 & 02)
# ============================================================================
def draw_arch_overview():
    W, H = 2520, 1780
    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ft, fb, fs, fsm = font(34, True), font(26, True), font(22), font(19)
    ctext(d, W / 2, 34, "APC Academic Management System (AMS) & Curriculum Management System (CMS) - Three-Tier Architecture", ft, NAVY)

    def tier(y, h, title, fill):
        d.rounded_rectangle([290, y, 2110, y + h], 18, fill=fill, outline=NAVY, width=3)
        d.text((315, y + 14), title, fill=NAVY, font=fb)

    def box(x, y, w, h, text, fill=WHITE, f=fs, outline=BLUE, node_id=None):
        if node_id:
            d.begin_group("g-node", {"data-node": node_id, "data-kind": "arch", "data-label": text.replace("\n", " ")})
        d.rounded_rectangle([x, y, x + w, y + h], 12, fill=fill, outline=outline, width=3)
        ctext(d, x + w / 2, y + h / 2, text, f)
        if node_id:
            d.end_group()

    d.rounded_rectangle([20, 100, 225, 1020], 14, fill=LGREY, outline=GREY, width=3)
    ctext(d, 122, 145, "Authorized\nUsers (5 Roles)", font(23, True), NAVY)
    role_ids = ["ADM", "EXD", "PD", "FAC", "STU"]
    for i, u in enumerate(["System\nAdministrator", "Executive\nDirector", "Program\nDirector", "Faculty\nMember", "Student\nViewer"]):
        box(38, 205 + i * 155, 170, 125, u, WHITE, font(22), GREY, node_id=role_ids[i])

    tier(90, 355, "TIER 1 - PRESENTATION TIER (Web Browser)", (234, 243, 253))
    box(320, 155, 1760, 78, "React + TypeScript Single-Page Application (Static Assets over HTTPS)", WHITE, fs, node_id="SPA")
    t1_boxes = [
        ("T1_AMS", "AMS Unified Shell", "Role-Scoped Navigation,\nSchools & Programs Hub"),
        ("T1_HOST", "Subsystem Host", "Sandboxed Iframe +\npostMessage SDK Bridge"),
        ("T1_CMS_AUTH", "CMS Authoring Views", "Curriculum Editions, OBE\nMaps, Courses & Flowchart"),
        ("T1_CMS_GOV", "CMS Governance Views", "Delegations, Approvals,\nCHED & Registrar Export"),
    ]
    for i, (nid, hdr, sub) in enumerate(t1_boxes):
        bx = 320 + i * 445
        d.begin_group("g-node", {"data-node": nid, "data-kind": "arch", "data-label": hdr})
        d.rounded_rectangle([bx, 255, bx + 425, 415], 12, fill=WHITE, outline=BLUE, width=3)
        ctext(d, bx + 212, 290, hdr, font(22, True), NAVY)
        ctext(d, bx + 212, 358, sub, fsm, BLACK)
        d.end_group()

    tier(535, 680, "TIER 2 - APPLICATION TIER (REST API Server: PHP / Cloudflare Worker)", (233, 246, 236))
    box(320, 600, 1760, 74, "Central Request Router & Cumulative RBAC (Validates Session Token, Permissions & Delegation Windows)", WHITE, fs, GREEN_BORDER, node_id="ROUTER")

    d.rounded_rectangle([320, 692, 2080, 868], 12, fill=(244, 250, 245), outline=GREEN_BORDER, width=2)
    d.text((338, 700), "AMS Coordinator Services (Schools, Programs & Subsystems)", fill=GREEN_BORDER, font=font(21, True))
    ams_svc = [("AMS_AUTH", "Authentication &\nSession Management"), ("AMS_ORG", "Schools, Programs &\nFaculty Coordinator"), ("AMS_SUBS", "Subsystem Registry,\nAPI Keys & SSO Handoff"), ("AMS_AUDIT", "Central Hash-Chained\nAudit Logging")]
    for i, (nid, c) in enumerate(ams_svc):
        box(340 + i * 432, 738, 412, 112, c, WHITE, font(21), GREEN_BORDER, node_id=nid)

    d.rounded_rectangle([320, 886, 2080, 1084], 12, fill=(244, 250, 245), outline=GREEN_BORDER, width=2)
    d.text((338, 894), "CMS Core Services (Curriculum Management)", fill=GREEN_BORDER, font=font(21, True))
    cms_svc = [("CMS_OBE", "OBE Hierarchy &\nCurriculum Maps"), ("CMS_ED", "Curriculum Editions,\nCourses & Locking"), ("CMS_DEL", "Delegation &\nApproval Workflow"), ("CMS_CHED", "CHED Web Scraper &\nCMO PDF/OCR Parser"), ("CMS_REG", "Registrar Sheets &\nReports Generator")]
    for i, (nid, c) in enumerate(cms_svc):
        box(336 + i * 347, 932, 331, 134, c, WHITE, font(19), GREEN_BORDER, node_id=nid)

    box(320, 1106, 1760, 84, "Data Access Layer (Parameterized SQL via PHP PDO or Cloudflare D1 Bindings; Transactions & Immutability Guards)", WHITE, fs, GREEN_BORDER, node_id="DAL")

    tier(1305, 290, "TIER 3 - DATA TIER", (253, 242, 224))
    box(320, 1375, 920, 185, "Relational Database (SQLite / MySQL / Cloudflare D1)\nStores Identity & RBAC, Schools & Programs, Subsystem Registry,\nOBE & Curriculum Editions, Delegations & Approvals, CHED & Audit Data", WHITE, font(21), ORANGE_BORDER, node_id="DB")
    box(1290, 1375, 790, 185, "Document Storage & Cache\nStores Generated Registrar PDF Sheets\n(Managed Exclusively via Application Tier)", WHITE, font(21), ORANGE_BORDER, node_id="DOCSTORE")

    d.rounded_rectangle([2190, 535, 2495, 1215], 14, fill=LGREY, outline=GREY, width=3)
    ctext(d, 2342, 580, "External\nSystems", font(24, True), NAVY)
    box(2210, 645, 265, 220, "CHED\n(CMO Portal)\nHTML Pages &\nCMO PDF Files", WHITE, font(21), GREY, node_id="CHED")
    box(2210, 935, 265, 250, "External\nSubsystem\nApplications\n(e.g., SMS, Course;\nScoped API Keys)", WHITE, font(21), GREY, node_id="SUBS")

    # Strictly horizontal/vertical arrows
    d.begin_group("g-edge", {"data-src": "ADM", "data-dst": "SPA"})
    ortho_poly(d, [(225, 250), (290, 250)], BLUE, 4)
    ortho_poly(d, [(290, 295), (225, 295)], BLUE, 4)
    ctext(d, 257, 218, "HTTPS", font(18, True), NAVY)
    d.end_group()

    d.begin_group("g-edge", {"data-src": "SPA", "data-dst": "ROUTER"})
    ortho_poly(d, [(1180, 445), (1180, 535)], BLUE, 4)
    ortho_poly(d, [(1240, 535), (1240, 445)], BLUE, 4)
    d.text((1260, 478), "HTTPS / JSON (REST API)", fill=NAVY, font=font(21, True))
    d.end_group()

    d.begin_group("g-edge", {"data-src": "DAL", "data-dst": "DB"})
    ortho_poly(d, [(750, 1215), (750, 1305)], BLUE, 4)
    ortho_poly(d, [(810, 1305), (810, 1215)], BLUE, 4)
    d.text((830, 1245), "Parameterized SQL (PDO / D1)", fill=NAVY, font=font(20, True))
    d.end_group()

    d.begin_group("g-edge", {"data-src": "DAL", "data-dst": "DOCSTORE"})
    ortho_poly(d, [(1650, 1215), (1650, 1305)], BLUE, 4)
    ortho_poly(d, [(1710, 1305), (1710, 1215)], BLUE, 4)
    d.text((1730, 1245), "File Read / Write", fill=NAVY, font=font(20, True))
    d.end_group()

    # Bidirectional CHED Portal <-> Scraper & Parser
    d.begin_group("g-edge", {"data-src": "CMS_CHED", "data-dst": "CHED"})
    ortho_poly(d, [(2110, 730), (2210, 730)], OUT_COL, 4)
    ortho_poly(d, [(2210, 780), (2110, 780)], IN_COL, 4)
    d.end_group()
    ctext(d, 2158, 692, "Scrape Req", font(15, True), OUT_COL)
    ctext(d, 2158, 814, "HTML/PDFs", font(15, True), IN_COL)

    # Bidirectional Subsystems <-> Application Tier
    ortho_poly(d, [(2110, 1025), (2210, 1025)], BLUE, 4)
    ortho_poly(d, [(2210, 1075), (2110, 1075)], BLUE, 4)
    ctext(d, 2158, 984, "HTTPS /\nJSON", font(16, True), NAVY)

    d.text((290, 1640), "Legend: All browser and subsystem traffic passes through the Application Tier; CHED Portal feeds the Web Scraper & CMO PDF/OCR Parser in Tier 2.", fill=GREY, font=font(21))
    d.save(os.path.join(BASE_OUT, "architecture", "01_arch_overview_three_tier.png"))


def draw_arch_subsystems():
    W, H = 2520, 1520
    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 36, "AMS Coordinator Architecture: Schools, Programs & Subsystem Integration Flow", font(33, True), NAVY)

    def box(x, y, w, h, hdr, sub, fill=WHITE, edge=BLUE, node_id=None):
        if node_id:
            d.begin_group("g-node", {"data-node": node_id, "data-kind": "arch", "data-label": hdr})
        d.rounded_rectangle([x, y, x + w, y + h], 14, fill=fill, outline=edge, width=3)
        ctext(d, x + w / 2, y + 36, hdr, font(23, True), NAVY)
        if sub:
            ctext(d, x + w / 2, y + h / 2 + 22, sub, font(19), BLACK)
        if node_id:
            d.end_group()

    d.rounded_rectangle([50, 110, 740, 1390], 18, fill=(234, 243, 253), outline=NAVY, width=3)
    d.text((78, 130), "AMS PRESENTATION SHELL (Browser)", fill=NAVY, font=font(24, True))
    box(90, 200, 610, 190, "AMS Schools & Programs Hub", "Filters by User Role & School/Program Scope\n(5 Schools, 14 Programs, Cumulative RBAC)", WHITE, BLUE, node_id="UI_HUB")
    box(90, 460, 610, 240, "Subsystem Iframe Host", "Launches Enabled Subsystems per Program\n(Internal View, Sandboxed Iframe, or Redirect)\nRequests 15-min Signed SSO Handoff Token", WHITE, BLUE, node_id="UI_HOST")
    box(90, 770, 610, 240, "Embedded Subsystem UI", "Runs Independent Module (e.g., SMS, Course)\nReceives Context via apc_subsystem_sdk.js\n(postMessage: apc:context / apc:navigate / apc:toast)", LBLUE, NAVY, node_id="UI_SUBS")
    box(90, 1080, 610, 240, "CMS Built-In Core Views", "OBE Maps, Editions, Delegations, Approvals,\nCHED Compliance & Registrar Sheets", WHITE, BLUE, node_id="UI_CMS")

    d.rounded_rectangle([910, 110, 1690, 1390], 18, fill=(233, 246, 236), outline=GREEN_BORDER, width=3)
    d.text((940, 130), "AMS APPLICATION GATEWAY (/ams_api/v1/*)", fill=GREEN_BORDER, font=font(24, True))
    box(950, 200, 700, 190, "Schools, Programs & Faculty API", "/schools, /programs, /faculty, /bootstrap\nEnforces School (ExD) & Program (PD) Ownership", WHITE, GREEN_BORDER, node_id="GW_ORG")
    box(950, 460, 700, 240, "SSO Handoff & Subsystem Registry", "POST /handoff (HMAC-SHA256 Token)\nGET/POST /subsystems (v_subsystem_registry)\nChecks program_system_types Enablement", WHITE, GREEN_BORDER, node_id="GW_SSO")
    box(950, 770, 700, 240, "Scoped API Key Authenticator", "Validates X-API-Key (SHA-256 Hash Lookup)\nEnforces Scopes: read, write:clos,\nwrite:audit, admin:subsystems", WHITE, GREEN_BORDER, node_id="GW_KEY")
    box(950, 1080, 700, 240, "Central Hash-Chained Audit Service", "POST /audit & PATCH /audit\nFreezes user_role_snapshot, school_id, system_type_id\nAppends record_hash + audit_log_diffs", WHITE, GREEN_BORDER, node_id="GW_AUDIT")

    d.rounded_rectangle([1860, 110, 2460, 710], 18, fill=(253, 242, 224), outline=ORANGE_BORDER, width=3)
    d.text((1888, 130), "DATA TIER (Shared Database)", fill=ORANGE_BORDER, font=font(23, True))
    box(1900, 200, 520, 210, "AMS Governance Tables", "roles, permissions, users, user_sessions,\nschools, programs, faculty_program_assignments,\nsystem_types, program_system_types,\nsubsystem_api_keys, audit_logs", WHITE, ORANGE_BORDER, node_id="DB_AMS")
    box(1900, 450, 520, 210, "CMS & Subsystem Tables", "CMS Core Tables (curriculum_editions, courses,\nobe_student_outcomes, etc.) +\nPrefixed Subsystem Tables (sms_*, crs_*)", WHITE, ORANGE_BORDER, node_id="DB_CMS")

    d.rounded_rectangle([1860, 770, 2460, 1390], 18, fill=LGREY, outline=GREY, width=3)
    d.text((1888, 790), "EXTERNAL SUBSYSTEM BACKENDS", fill=NAVY, font=font(23, True))
    box(1900, 860, 520, 210, "Syllabus Management (SMS)", "Owns sms_* Prefixed Tables\nReads Courses/SOs via /ams_api/v1/*\nPushes CLOs & Audit Events via API Key", WHITE, GREY, node_id="EXT_SMS")
    box(1900, 1110, 520, 210, "Course Management (COURSE)", "Owns crs_* Prefixed Tables\nReads Curriculum & Faculty Context\nPushes Audit Events via API Key", WHITE, GREY, node_id="EXT_CRS")

    # Strictly orthogonal arrows with wide label margins
    d.begin_group("g-edge", {"data-src": "UI_HUB", "data-dst": "GW_ORG"})
    ortho_poly(d, [(700, 285), (950, 285)], BLUE, 4)
    ortho_poly(d, [(950, 325), (700, 325)], BLUE, 4)
    ctext(d, 825, 255, "REST / JSON", font(18, True), NAVY)
    d.end_group()

    d.begin_group("g-edge", {"data-src": "UI_HOST", "data-dst": "GW_SSO"})
    ortho_poly(d, [(700, 570), (950, 570)], BLUE, 4)
    ortho_poly(d, [(950, 610), (700, 610)], BLUE, 4)
    ctext(d, 825, 540, "Signed Token", font(18, True), NAVY)
    d.end_group()

    d.begin_group("g-edge", {"data-src": "UI_HOST", "data-dst": "UI_SUBS"})
    ortho_poly(d, [(395, 700), (395, 770)], IN_COL, 4)
    ortho_poly(d, [(435, 770), (435, 700)], OUT_COL, 4)
    d.text((455, 725), "postMessage", fill=NAVY, font=font(18, True))
    d.end_group()

    d.begin_group("g-edge", {"data-src": "UI_SUBS", "data-dst": "GW_KEY"})
    ortho_poly(d, [(700, 890), (950, 890)], BLUE, 4)
    ctext(d, 825, 860, "Handoff / API", font(18, True), NAVY)
    d.end_group()

    d.begin_group("g-edge", {"data-src": "GW_ORG", "data-dst": "DB_AMS"})
    ortho_poly(d, [(1650, 295), (1900, 295)], BLUE, 4)
    ortho_poly(d, [(1900, 335), (1650, 335)], BLUE, 4)
    d.end_group()
    d.begin_group("g-edge", {"data-src": "GW_SSO", "data-dst": "DB_CMS"})
    ortho_poly(d, [(1650, 555), (1900, 555)], BLUE, 4)
    d.end_group()

    # Orthogonal audit arrow up the gutter (x = 1760)
    d.begin_group("g-edge", {"data-src": "GW_AUDIT", "data-dst": "DB_AMS"})
    ortho_poly(d, [(1650, 1200), (1760, 1200), (1760, 375), (1900, 375)], AUDIT_COL, 3, dashed=True)
    d.end_group()

    # Orthogonal external subsystem arrows via x = 1815 gutter
    ortho_poly(d, [(1900, 955), (1815, 955), (1815, 880), (1650, 880)], BLUE, 4)
    ortho_poly(d, [(1650, 920), (1800, 920), (1800, 995), (1900, 995)], BLUE, 4)
    ortho_poly(d, [(1900, 1215), (1835, 1215), (1835, 950), (1650, 950)], BLUE, 4)
    ctext(d, 1730, 850, "X-API-Key", font(18, True), NAVY)

    d.text((50, 1440), "AMS coordinates schools, programs, and subsystems centrally: external subsystems use scoped API keys and signed SSO handoff tokens instead of direct core SQL writes.", fill=GREY, font=font(20))
    d.save(os.path.join(BASE_OUT, "architecture", "02_arch_ams_subsystem_coordination.png"))


# ============================================================================
# 2. CROW'S FOOT ERD RENDERER (erd/01 .. 09) - STRICTLY ORTHOGONAL
# ============================================================================
def draw_crows_foot(d, pt, direction, min_c, max_c, color=NAVY):
    ux, uy = {"L": (-1, 0), "R": (1, 0), "T": (0, -1), "B": (0, 1)}[direction]
    px, py = -uy, ux
    if max_c == "N":
        base = (pt[0] + ux * 16, pt[1] + uy * 16)
        d.line([base, (pt[0] + px * 9, pt[1] + py * 9)], fill=color, width=3)
        d.line([base, (pt[0] - px * 9, pt[1] - py * 9)], fill=color, width=3)
        d.line([base, pt], fill=color, width=3)
    else:
        bar = (pt[0] + ux * 8, pt[1] + uy * 8)
        d.line([(bar[0] + px * 9, bar[1] + py * 9), (bar[0] - px * 9, bar[1] - py * 9)], fill=color, width=3)
    if min_c == "0":
        c = (pt[0] + ux * 24, pt[1] + uy * 24)
        d.ellipse([c[0] - 6, c[1] - 6, c[0] + 6, c[1] + 6], fill=WHITE, outline=color, width=3)
    else:
        bar2 = (pt[0] + ux * 20, pt[1] + uy * 20)
        d.line([(bar2[0] + px * 9, bar2[1] + py * 9), (bar2[0] - px * 9, bar2[1] - py * 9)], fill=color, width=3)


def render_erd(sub_path, title, table_layout, col_xs, row_gap, bw, relations_fn, ref_boxes=None, domain_panels=None, pk_fk_only=False, legend_extra="", out_sub="erd"):
    ref_boxes = ref_boxes or {}
    all_items = {**table_layout, **ref_boxes}
    row_h = 28 if not pk_fk_only else 26
    hdr_h = 40

    def visible_cols(name):
        cols = DD[name][1]
        return [c for c in cols if c[3]] if pk_fk_only else cols

    def box_height(name):
        if name in ref_boxes:
            return hdr_h + row_h * 2 + 12
        return hdr_h + max(len(visible_cols(name)), 1) * row_h + 10

    max_row = max(v[1] for v in all_items.values())
    row_heights = [max([box_height(n) for n, v in all_items.items() if v[1] == r] or [100]) for r in range(max_row + 1)]
    tops = [95]
    for r in range(max_row):
        tops.append(tops[-1] + row_heights[r] + row_gap)

    pos = {n: (col_xs[v[0]], tops[v[1]]) for n, v in all_items.items()}
    W = col_xs[-1] + bw + 95
    H = tops[-1] + row_heights[-1] + 95

    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 36, title, font(30, True), NAVY)

    if domain_panels:
        for pname, c0, r0, c1, r1, bg, bdr in domain_panels:
            x0, y0 = col_xs[c0] - 26, tops[r0] - 36
            x1, y1 = col_xs[c1] + bw + 26, tops[r1] + row_heights[r1] + 22
            d.rounded_rectangle([x0, y0, x1, y1], 14, fill=bg, outline=bdr, width=2)
            d.text((x0 + 14, y0 + 8), pname, fill=NAVY, font=font(20, True))

    def X(n): return pos[n][0]
    def Y(n): return pos[n][1]
    def BH(n): return box_height(n)
    def L(n, dy=52): return (X(n), Y(n) + min(dy, BH(n) - 12))
    def R(n, dy=52): return (X(n) + bw, Y(n) + min(dy, BH(n) - 12))
    def T(n, dx=None): return (X(n) + (bw // 2 if dx is None else dx), Y(n))
    def B(n, dx=None): return (X(n) + (bw // 2 if dx is None else dx), Y(n) + BH(n))

    class Hlp:
        pass
    hlp = Hlp()
    hlp.X, hlp.Y, hlp.BH, hlp.L, hlp.R, hlp.T, hlp.B, hlp.bw, hlp.tops, hlp.row_heights, hlp.col_xs = (
        X, Y, BH, L, R, T, B, bw, tops, row_heights, col_xs
    )

    all_boxes = {}
    for n in table_layout:
        x, y = pos[n]
        all_boxes[n] = (x, y, x + bw, y + box_height(n))
    for n in ref_boxes:
        x, y = pos[n]
        all_boxes[n] = (x, y, x + bw, y + box_height(n))

    def _closest_tbl(pt):
        px, py = pt
        best_n, best_d = "", 1e18
        for tn, (bx0, by0, bx1, by1) in all_boxes.items():
            dx = max(bx0 - px, 0, px - bx1)
            dy = max(by0 - py, 0, py - by1)
            dist = dx * dx + dy * dy
            if dist < best_d:
                best_d, best_n = dist, tn
        return best_n

    for pts, ds, mins, maxs, de, mine, maxe, lbl in relations_fn(hlp):
        src_tbl = _closest_tbl(pts[0])
        dst_tbl = _closest_tbl(pts[-1])
        d.begin_group("g-edge", {"data-src": src_tbl, "data-dst": dst_tbl})
        ortho_poly(d, pts, color=NAVY, w=2, head=0)
        draw_crows_foot(d, pts[0], ds, mins, maxs, NAVY)
        draw_crows_foot(d, pts[-1], de, mine, maxe, NAVY)
        if lbl:
            mid = len(pts) // 2 - 1
            mx = (pts[mid][0] + pts[mid + 1][0]) / 2
            my = (pts[mid][1] + pts[mid + 1][1]) / 2
            w, h = tsize(d, lbl, font(16, True))
            d.rectangle([mx - w / 2 - 4, my - h / 2 - 3, mx + w / 2 + 4, my + h / 2 + 3], fill=WHITE)
            ctext(d, mx, my, lbl, font(16, True), NAVY)
        d.end_group()

    fh, fk, fr, ft = font(21, True), font(16, True), font(18), font(16)
    for n, (_, _, hcol) in table_layout.items():
        x, y = pos[n]
        bh = box_height(n)
        d.begin_group("g-node", {"data-node": n, "data-kind": "table", "data-label": n})
        d.rectangle([x, y, x + bw, y + bh], fill=WHITE, outline=NAVY, width=2)
        d.rectangle([x, y, x + bw, y + hdr_h], fill=hcol)
        ctext(d, x + bw / 2, y + hdr_h / 2, n, fh, WHITE)
        for i, (fn, ty, sz, key, _, _) in enumerate(visible_cols(n)):
            ry = y + hdr_h + 4 + i * row_h
            if "PK" in key and "FK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=(224, 240, 232))
            elif "PK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=LBLUE)
            elif "FK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=(255, 247, 224))
            d.text((x + 8, ry + 4), key, fill=NAVY, font=fk)
            d.text((x + 76, ry + 3), fn, fill=BLACK, font=fr)
            tstr = ty + (f"({sz})" if sz != "-" else "")
            tw, _ = tsize(d, tstr, ft)
            d.text((x + bw - tw - 8, ry + 4), tstr, fill=GREY, font=ft)
        d.end_group()

    for n, (_, _, note) in ref_boxes.items():
        x, y = pos[n]
        bh = box_height(n)
        d.begin_group("g-node", {"data-node": n, "data-kind": "table", "data-label": f"{n} (Ref)"})
        d.rectangle([x, y, x + bw, y + bh], fill=(246, 248, 252), outline=GREY, width=2)
        d.rectangle([x, y, x + bw, y + hdr_h], fill=(95, 110, 135))
        ctext(d, x + bw / 2, y + hdr_h / 2, f"{n} (Ref)", fh, WHITE)
        ctext(d, x + bw / 2, y + hdr_h + (bh - hdr_h) / 2, note, font(17), GREY)
        d.end_group()

    leg = "Crow's Foot (IE): || = exactly one (1..1)  |o = zero or one (0..1)  |{ = one or many (1..N)  o{ = zero or many (0..N)."
    if legend_extra:
        leg += "  " + legend_extra
    d.text((40, H - 46), leg, fill=GREY, font=font(18))
    d.save(os.path.join(BASE_OUT, out_sub, sub_path))


def render_master_erd(sub_path, title, table_layout, col_gap, row_gap, bw, fks_list, ref_boxes=None, domain_panels=None, out_sub="master", legend_extra=""):
    """
    True Master ERD Renderer: draws 100% of real SQLite Foreign Keys using a
    strictly orthogonal Manhattan gutter router so zero lines cross table boxes.
    """
    ref_boxes = ref_boxes or {}
    domain_panels = domain_panels or []
    hdr_h, row_h = 40, 25

    all_nodes = {}
    for n, (c, r, hcol) in table_layout.items():
        all_nodes[n] = (c, r, hcol, False)
    for n, (c, r, note) in ref_boxes.items():
        all_nodes[n] = (c, r, (95, 110, 135), True)

    ncols = max(v[0] for v in all_nodes.values()) + 1
    nrows = max(v[1] for v in all_nodes.values()) + 1
    outer_x = max(col_gap, 180)
    col_xs = [outer_x + c * (bw + col_gap) for c in range(ncols)]

    def table_cols(n):
        return DD[n][1]

    def box_height(n):
        if n in ref_boxes:
            return hdr_h + 74
        return hdr_h + 14 + len(table_cols(n)) * row_h

    row_heights = [0] * nrows
    for n, (c, r, _, _) in all_nodes.items():
        row_heights[r] = max(row_heights[r], box_height(n))

    tops = [110 + max(row_gap // 2, 70)]
    for r in range(1, nrows):
        tops.append(tops[-1] + row_heights[r - 1] + row_gap)

    W = col_xs[-1] + bw + outer_x
    H = tops[-1] + row_heights[-1] + max(row_gap // 2, 80) + 60
    pos = {n: (col_xs[c], tops[r]) for n, (c, r, _, _) in all_nodes.items()}

    v_gutters = [(40, col_xs[0] - 24)]
    for c in range(1, ncols):
        v_gutters.append((col_xs[c - 1] + bw + 24, col_xs[c] - 24))
    v_gutters.append((col_xs[-1] + bw + 24, W - 40))

    h_gutters = [(95, tops[0] - 20)]
    for r in range(1, nrows):
        h_gutters.append((tops[r - 1] + row_heights[r - 1] + 20, tops[r] - 20))
    h_gutters.append((tops[-1] + row_heights[-1] + 20, H - 70))

    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 34, title, font(33, True), NAVY)

    for ptitle, c0, r0, c1, r1, fill_c, border_c in domain_panels:
        px0 = col_xs[c0] - 26
        py0 = tops[r0] - 54
        px1 = col_xs[c1] + bw + 26
        py1 = tops[r1] + row_heights[r1] + 24
        d.rounded_rectangle([px0, py0, px1, py1], 18, fill=fill_c, outline=border_c, width=3)
        d.text((px0 + 18, py0 + 12), ptitle, fill=NAVY, font=font(23, True))

    v_track = [0] * len(v_gutters)
    h_track = [0] * len(h_gutters)

    def alloc_vx(g_idx):
        g0, g1 = v_gutters[g_idx]
        span = max(int(g1 - g0 - 16), 20)
        step = 11
        slots = max(span // step, 1)
        x = g0 + 8 + (v_track[g_idx] % slots) * step
        v_track[g_idx] += 1
        return x

    def alloc_hy(g_idx):
        g0, g1 = h_gutters[g_idx]
        span = max(int(g1 - g0 - 16), 20)
        step = 11
        slots = max(span // step, 1)
        y = g0 + 8 + (h_track[g_idx] % slots) * step
        h_track[g_idx] += 1
        return y

    # Pre-count ports per (table, side) for even distribution
    port_counts = {}
    fk_plans = []
    for src_tbl, src_col, dst_tbl, dst_col in fks_list:
        c1, r1, _, _ = all_nodes[src_tbl]
        c2, r2, _, _ = all_nodes[dst_tbl]
        if src_tbl == dst_tbl:
            s_side, d_side = "R", "R"
        elif r1 == r2 and abs(c1 - c2) == 1:
            s_side, d_side = ("R", "L") if c1 < c2 else ("L", "R")
        elif c1 == c2 and abs(r1 - r2) == 1:
            s_side, d_side = ("B", "T") if r1 < r2 else ("T", "B")
        elif c1 == c2:
            s_side, d_side = "R", "R"
        else:
            s_side = "R" if c2 > c1 else "L"
            d_side = "L" if c2 > c1 else "R"
        port_counts[(src_tbl, s_side)] = port_counts.get((src_tbl, s_side), 0) + 1
        port_counts[(dst_tbl, d_side)] = port_counts.get((dst_tbl, d_side), 0) + 1
        fk_plans.append((src_tbl, src_col, dst_tbl, dst_col, s_side, d_side))

    port_used = {}

    def next_port(tbl, side):
        idx = port_used.get((tbl, side), 0)
        port_used[(tbl, side)] = idx + 1
        total = max(port_counts.get((tbl, side), 1), 1)
        x0, y0 = pos[tbl]
        bh = box_height(tbl)
        if side in ("L", "R"):
            usable = max(bh - hdr_h - 24, 20)
            py = y0 + hdr_h + 12 + usable * (idx + 0.5) / total
            px = x0 if side == "L" else x0 + bw
            return (px, py)
        usable = max(bw - 40, 20)
        px = x0 + 20 + usable * (idx + 0.5) / total
        py = y0 if side == "T" else y0 + bh
        return (px, py)

    not_null_cols = {
        (t, r[0]) for t in table_layout for r in table_cols(t) if "NOT NULL" in r[4]
    }

    for src_tbl, src_col, dst_tbl, dst_col, s_side, d_side in fk_plans:
        c1, r1, _, _ = all_nodes[src_tbl]
        c2, r2, d_col, _ = all_nodes[dst_tbl]
        p_src = next_port(src_tbl, s_side)
        p_dst = next_port(dst_tbl, d_side)
        min_parent = "1" if (src_tbl, src_col) in not_null_cols else "0"
        edge_col = (
            max(d_col[0] - 10, 10),
            max(d_col[1] - 10, 20),
            max(d_col[2] - 10, 40),
        )

        if src_tbl == dst_tbl:
            vx = p_src[0] + 24 + (v_track[c1 + 1] % 5) * 8
            v_track[c1 + 1] += 1
            pts = [p_src, (vx, p_src[1]), (vx, p_dst[1]), p_dst]
        elif r1 == r2 and abs(c1 - c2) == 1:
            if abs(p_src[1] - p_dst[1]) < 1.5:
                p_dst = (p_dst[0], p_src[1])
                pts = [p_src, p_dst]
            else:
                vx = alloc_vx(max(c1, c2))
                pts = [p_src, (vx, p_src[1]), (vx, p_dst[1]), p_dst]
        elif c1 == c2 and abs(r1 - r2) == 1:
            if abs(p_src[0] - p_dst[0]) < 1.5:
                p_dst = (p_src[0], p_dst[1])
                pts = [p_src, p_dst]
            else:
                hy = alloc_hy(max(r1, r2))
                pts = [p_src, (p_src[0], hy), (p_dst[0], hy), p_dst]
        elif c1 == c2:
            vx = alloc_vx(c1 + 1)
            pts = [p_src, (vx, p_src[1]), (vx, p_dst[1]), p_dst]
        else:
            gx1 = c1 + 1 if s_side == "R" else c1
            gx2 = c2 if d_side == "L" else c2 + 1
            gy = r2 if r2 > r1 else r2 + 1
            vx1 = alloc_vx(gx1)
            hy = alloc_hy(gy)
            vx2 = alloc_vx(gx2)
            pts = [p_src, (vx1, p_src[1]), (vx1, hy), (vx2, hy), (vx2, p_dst[1]), p_dst]

        d.begin_group("g-edge", {"data-src": src_tbl, "data-dst": dst_tbl, "data-fk": f"{src_col}->{dst_col}"})
        ortho_poly(d, pts, color=edge_col, w=2, head=0)
        draw_crows_foot(d, pts[0], s_side, "0", "N", edge_col)
        draw_crows_foot(d, pts[-1], d_side, min_parent, "1", edge_col)
        d.end_group()

    fh, fk, fr, ft = font(21, True), font(16, True), font(18), font(16)
    for n, (_, _, hcol) in table_layout.items():
        x, y = pos[n]
        bh = box_height(n)
        d.begin_group("g-node", {"data-node": n, "data-kind": "table", "data-label": n})
        d.rectangle([x, y, x + bw, y + bh], fill=WHITE, outline=NAVY, width=2)
        d.rectangle([x, y, x + bw, y + hdr_h], fill=hcol)
        ctext(d, x + bw / 2, y + hdr_h / 2, n, fh, WHITE)
        for i, (fn, ty, sz, key, _, _) in enumerate(table_cols(n)):
            ry = y + hdr_h + 4 + i * row_h
            if "PK" in key and "FK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=(224, 240, 232))
            elif "PK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=LBLUE)
            elif "FK" in key:
                d.rectangle([x + 2, ry, x + bw - 2, ry + row_h], fill=(255, 247, 224))
            d.text((x + 8, ry + 4), key, fill=NAVY, font=fk)
            d.text((x + 76, ry + 3), fn, fill=BLACK, font=fr)
            tstr = ty + (f"({sz})" if sz != "-" else "")
            tw, _ = tsize(d, tstr, ft)
            d.text((x + bw - tw - 8, ry + 4), tstr, fill=GREY, font=ft)
        d.end_group()

    for n, (_, _, note) in ref_boxes.items():
        x, y = pos[n]
        bh = box_height(n)
        d.begin_group("g-node", {"data-node": n, "data-kind": "table", "data-label": f"{n} (Ref)"})
        d.rectangle([x, y, x + bw, y + bh], fill=(246, 248, 252), outline=GREY, width=2)
        d.rectangle([x, y, x + bw, y + hdr_h], fill=(95, 110, 135))
        ctext(d, x + bw / 2, y + hdr_h / 2, f"{n} (Ref)", fh, WHITE)
        ctext(d, x + bw / 2, y + hdr_h + (bh - hdr_h) / 2, note, font(17), GREY)
        d.end_group()

    leg = f"Crow's Foot (IE): || = exactly one (1..1)  |o = zero or one (0..1)  |{{ = one or many (1..N)  o{{ = zero or many (0..N).  {len(fks_list)} Foreign Keys drawn."
    if legend_extra:
        leg += "  " + legend_extra
    d.text((40, H - 46), leg, fill=GREY, font=font(18))
    d.save(os.path.join(BASE_OUT, out_sub, sub_path))


def build_all_erds():
    bw = 460
    cxs7 = [50, 565, 1080, 1595, 2110, 2625, 3140]
    comb_layout = {
        "roles": (0, 0, NAVY), "users": (1, 0, NAVY), "schools": (2, 0, (180, 83, 9)), "system_types": (3, 0, (180, 83, 9)),
        "obe_versions": (4, 0, (67, 56, 202)), "obe_mvv_statements": (5, 0, (67, 56, 202)), "curriculum_maps": (6, 0, BLUE),
        "permissions": (0, 1, NAVY), "role_permissions": (1, 1, NAVY), "programs": (2, 1, (180, 83, 9)), "program_system_types": (3, 1, (180, 83, 9)),
        "ga_definitions": (4, 1, (67, 56, 202)), "obe_graduate_attributes": (5, 1, (67, 56, 202)), "peo_ga_mappings": (6, 1, BLUE),
        "user_sessions": (0, 2, NAVY), "audit_logs": (1, 2, (70, 85, 110)), "faculty_members": (2, 2, (109, 40, 217)), "subsystem_api_keys": (3, 2, (180, 83, 9)),
        "peo_definitions": (4, 2, (67, 56, 202)), "obe_peos": (5, 2, (67, 56, 202)), "so_peo_mappings": (6, 2, BLUE),
        "audit_log_diffs": (0, 3, (70, 85, 110)), "app_settings": (1, 3, (70, 85, 110)), "faculty_program_assignments": (2, 3, (109, 40, 217)), "subsystem_migrations": (3, 3, (180, 83, 9)),
        "so_definitions": (4, 3, (67, 56, 202)), "obe_student_outcomes": (5, 3, (67, 56, 202)), "curriculum_editions": (6, 3, BLUE),
        "past_edition_years": (0, 4, BLUE), "past_editions": (1, 4, BLUE), "cohorts": (2, 4, BLUE), "curriculum_categories": (3, 4, (15, 118, 110)),
        "courses": (4, 4, BLUE), "course_so_mappings": (5, 4, BLUE), "course_requisites": (6, 4, BLUE),
        "faculty_course_assignments": (0, 5, (109, 40, 217)), "curriculum_delegations": (1, 5, (109, 40, 217)), "approval_requests": (2, 5, (109, 40, 217)),
        "ched_cmo_registry": (3, 5, (15, 118, 110)), "ched_import_staging": (4, 5, (15, 118, 110)), "ched_benchmarks": (5, 5, (15, 118, 110)), "registrar_documents": (6, 5, (15, 118, 110)),
        "clo_versions": (3, 6, (67, 56, 202)), "clo_definitions": (4, 6, (67, 56, 202)), "course_learning_outcomes": (5, 6, BLUE), "clo_so_mappings": (6, 6, BLUE),
    }
    def comb_rels(h):
        g01 = h.col_xs[1] - 28
        return [
            ([h.R("roles", 50), h.L("users", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("permissions", 50), h.L("role_permissions", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.L("users", 120), (g01, h.Y("users") + 120), (g01, h.Y("audit_logs") + 50), h.L("audit_logs", 50)], "L", "1", "1", "L", "0", "N", ""),
            ([h.R("users", 50), h.L("schools", 50)], "R", "0", "1", "L", "0", "N", "ExD"),
            ([h.B("schools"), h.T("programs")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("programs", 50), h.L("program_system_types", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("system_types"), h.T("program_system_types")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("programs"), h.T("faculty_members")], "B", "0", "1", "T", "0", "N", ""),
            ([h.B("faculty_members"), h.T("faculty_program_assignments")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("obe_versions", 50), h.L("obe_mvv_statements", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("ga_definitions", 50), h.L("obe_graduate_attributes", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("peo_definitions", 50), h.L("obe_peos", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("so_definitions", 50), h.L("obe_student_outcomes", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("curriculum_maps"), h.T("peo_ga_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("peo_ga_mappings"), h.T("so_peo_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("so_peo_mappings"), h.T("curriculum_editions")], "B", "0", "1", "T", "0", "N", ""),
            ([h.B("curriculum_editions"), h.T("course_requisites")], "B", "1", "1", "T", "0", "N", ""),
            ([h.L("course_requisites", 50), h.R("course_so_mappings", 50)], "L", "0", "N", "R", "1", "1", ""),
            ([h.L("course_so_mappings", 50), h.R("courses", 50)], "L", "0", "N", "R", "1", "1", ""),
            ([h.L("courses", 50), h.R("curriculum_categories", 50)], "L", "0", "N", "R", "1", "1", ""),
            ([h.L("cohorts", 50), h.R("past_editions", 50)], "L", "0", "N", "R", "0", "1", ""),
            ([h.L("past_editions", 50), h.R("past_edition_years", 50)], "L", "1", "1", "R", "0", "N", ""),
            ([h.R("faculty_course_assignments", 50), h.L("curriculum_delegations", 50)], "R", "0", "N", "L", "1", "1", ""),
            ([h.R("ched_cmo_registry", 50), h.L("ched_import_staging", 50)], "R", "0", "1", "L", "0", "N", ""),
            ([h.R("ched_import_staging", 50), h.L("ched_benchmarks", 50)], "R", "0", "1", "L", "0", "N", ""),
            ([h.R("clo_definitions", 50), h.L("course_learning_outcomes", 50)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("course_learning_outcomes", 50), h.L("clo_so_mappings", 50)], "R", "1", "1", "L", "0", "N", ""),
        ]
    panels_comb = [
        ("1. AMS RBAC, Identity & Audit (8 tables)", 0, 0, 1, 3, (240, 246, 255), (147, 197, 253)),
        ("2. AMS Schools, Programs, Faculty & Subsystems (8 tables)", 2, 0, 3, 3, (255, 250, 238), (252, 211, 77)),
        ("3. CMS OBE Hierarchy & Maps (11 tables)", 4, 0, 6, 3, (238, 242, 255), (165, 180, 252)),
        ("4. CMS Editions, Courses, CLOs, Delegations, Approvals, CHED & Registrar (19 tables)", 0, 4, 6, 6, (240, 253, 250), (94, 234, 212)),
    ]
    render_erd("01_erd_overview_combined_ams_cms.png", "Overview ERD (PK/FK): Combined AMS Coordinator + CMS Core (46 Tables)", comb_layout, cxs7, 72, bw, comb_rels, domain_panels=panels_comb, pk_fk_only=True, legend_extra="Full attributes in Detail ERDs.")

    # --- 02: AMS Overview ---
    cxs4 = [60, 620, 1180, 1740]
    ams_layout = {
        "roles": (0, 0, NAVY), "users": (1, 0, NAVY), "schools": (2, 0, BLUE), "system_types": (3, 0, BLUE),
        "permissions": (0, 1, NAVY), "user_sessions": (1, 1, NAVY), "programs": (2, 1, BLUE), "program_system_types": (3, 1, BLUE),
        "role_permissions": (0, 2, NAVY), "faculty_members": (1, 2, NAVY), "faculty_program_assignments": (2, 2, BLUE), "subsystem_api_keys": (3, 2, BLUE),
        "app_settings": (0, 3, (70, 85, 110)), "audit_logs": (1, 3, (70, 85, 110)), "audit_log_diffs": (2, 3, (70, 85, 110)), "subsystem_migrations": (3, 3, BLUE),
    }
    def ams_rels(h):
        return [
            ([h.R("roles", 55), h.L("users", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("permissions"), h.T("role_permissions")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("users"), h.T("user_sessions")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("users", 55), h.L("schools", 55)], "R", "0", "1", "L", "0", "N", "ExD"),
            ([h.B("schools"), h.T("programs")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("faculty_members", 55), h.L("faculty_program_assignments", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("programs"), h.T("faculty_program_assignments")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("programs", 55), h.L("program_system_types", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("system_types"), h.T("program_system_types")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("audit_logs", 55), h.L("audit_log_diffs", 55)], "R", "1", "1", "L", "0", "N", ""),
        ]
    render_erd("02_erd_overview_ams_only.png", "Overview ERD (PK/FK): AMS Coordinator Platform Only (16 Tables)", ams_layout, cxs4, 80, 470, ams_rels, pk_fk_only=True, legend_extra="Full attributes in Detail ERDs.")

    # --- 03: CMS Overview ---
    cxs5 = [60, 620, 1180, 1740, 2300]
    cms_layout = {
        "obe_versions": (0, 0, NAVY), "obe_graduate_attributes": (1, 0, NAVY),
        "obe_mvv_statements": (0, 1, NAVY), "obe_peos": (1, 1, NAVY), "curriculum_editions": (2, 1, BLUE), "cohorts": (3, 1, BLUE), "ched_cmo_registry": (4, 1, (15, 118, 110)),
        "ga_definitions": (0, 2, NAVY), "obe_student_outcomes": (1, 2, NAVY), "past_editions": (2, 2, BLUE), "past_edition_years": (3, 2, BLUE), "ched_import_staging": (4, 2, (15, 118, 110)),
        "peo_definitions": (0, 3, NAVY), "curriculum_maps": (1, 3, BLUE), "courses": (2, 3, BLUE), "curriculum_categories": (3, 3, (15, 118, 110)), "ched_benchmarks": (4, 3, (15, 118, 110)),
        "so_definitions": (0, 4, NAVY), "peo_ga_mappings": (1, 4, BLUE), "course_so_mappings": (2, 4, BLUE), "faculty_course_assignments": (3, 4, (109, 40, 217)), "registrar_documents": (4, 4, (15, 118, 110)),
        "so_peo_mappings": (1, 5, BLUE), "course_requisites": (2, 5, BLUE), "curriculum_delegations": (3, 5, (109, 40, 217)), "approval_requests": (4, 5, (109, 40, 217)),
        "clo_versions": (0, 6, NAVY), "clo_definitions": (1, 6, NAVY), "course_learning_outcomes": (2, 6, BLUE), "clo_so_mappings": (3, 6, BLUE),
    }
    cms_refs = {"programs": (2, 0, "PK: code\n(AMS Core)"), "schools": (3, 0, "PK: id\n(AMS Core)"), "users": (4, 0, "PK: id\n(AMS Core)"), "faculty_members": (0, 5, "PK: id\n(AMS Core)")}
    def cms_rels(h):
        return [
            ([h.B("obe_versions"), h.T("obe_mvv_statements")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("obe_versions", 55), h.L("obe_graduate_attributes", 55)], "R", "0", "1", "L", "0", "N", ""),
            ([h.B("programs"), h.T("curriculum_editions")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("curriculum_editions", 55), h.L("cohorts", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("curriculum_editions"), h.T("past_editions")], "B", "1", "1", "T", "0", "1", ""),
            ([h.R("past_editions", 55), h.L("past_edition_years", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.L("curriculum_categories", 55), h.R("courses", 55)], "L", "1", "1", "R", "0", "N", ""),
            ([h.B("courses"), h.T("course_so_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("curriculum_maps"), h.T("peo_ga_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("ched_cmo_registry"), h.T("ched_import_staging")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("registrar_documents"), h.T("approval_requests")], "B", "0", "1", "T", "0", "N", ""),
            ([h.R("faculty_members", 55), (h.col_xs[1] - 30, h.Y("faculty_members") + 55), (h.col_xs[1] - 30, h.Y("curriculum_delegations") + 55), h.L("curriculum_delegations", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("clo_definitions", 55), h.L("course_learning_outcomes", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("course_learning_outcomes", 55), h.L("clo_so_mappings", 55)], "R", "1", "1", "L", "0", "N", ""),
        ]
    render_erd("03_erd_overview_cms_only.png", "Overview ERD (PK/FK): Curriculum Management System Core (30 Tables + AMS Refs)", cms_layout, cxs5, 76, 470, cms_rels, ref_boxes=cms_refs, pk_fk_only=True, legend_extra="Full attributes in Detail ERDs.")

    # --- 3 True Master Full-Attribute ERDs (100% of Real Foreign Keys) ---
    all_fks = load_all_fks()
    ams_set = set(ams_layout.keys())
    ams_fks = [f for f in all_fks if f[0] in ams_set and f[2] in ams_set]
    assert len(ams_fks) == 23, f"Expected 23 AMS FKs, got {len(ams_fks)}"

    cms_refs_master = dict(cms_refs)
    cms_refs_master["system_types"] = (4, 6, "PK: id\n(AMS Core)")
    cms_tbl_set = set(cms_layout.keys())
    cms_allowed = cms_tbl_set | set(cms_refs_master.keys())
    cms_fks = [f for f in all_fks if f[0] in cms_tbl_set and f[2] in cms_allowed]
    assert len(cms_fks) == 71, f"Expected 71 CMS FKs, got {len(cms_fks)}"

    comb_set = set(comb_layout.keys())
    comb_fks = [f for f in all_fks if f[0] in comb_set and f[2] in comb_set]
    assert len(comb_fks) == 94, f"Expected 94 Combined FKs, got {len(comb_fks)}"

    render_master_erd("01_master_erd_ams_only.png", "Master ERD (All Attributes & All 23 FKs): AMS Coordinator Platform Only (16 Tables)",
        ams_layout, 200, 160, 460, ams_fks, out_sub="master")
    render_master_erd("04_master_erd_cms_only.png", "Master ERD (All Attributes & All 71 FKs): Curriculum Management System Core (30 Tables + 5 AMS Refs)",
        cms_layout, 240, 190, 460, cms_fks, ref_boxes=cms_refs_master, out_sub="master")
    render_master_erd("07_master_erd_combined_ams_cms.png", "Master ERD (All Attributes & All 94 FKs): Combined AMS Coordinator + CMS Core (All 46 Tables)",
        comb_layout, 250, 200, 450, comb_fks, domain_panels=panels_comb, out_sub="master",
        legend_extra="All 46 physical SQLite/MySQL/D1 tables and all 94 foreign keys.")

    # --- 04: AMS Detail 1 (Strict orthogonal corridors) ---
    render_erd("04_erd_ams_part1_rbac_sessions_audit.png", "AMS Detail ERD 1: Identity, RBAC, Sessions & Central Audit (8 Tables)",
        {"roles": (0, 0, NAVY), "users": (1, 0, NAVY), "audit_logs": (2, 0, (70, 85, 110)), "audit_log_diffs": (3, 0, (70, 85, 110)),
         "permissions": (0, 1, NAVY), "role_permissions": (1, 1, NAVY), "user_sessions": (2, 1, NAVY), "app_settings": (3, 1, (70, 85, 110))},
        [60, 640, 1220, 1800], 110, 490,
        lambda h: [
            ([h.R("roles", 55), h.L("users", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("users", 55), h.L("audit_logs", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("audit_logs", 55), h.L("audit_log_diffs", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("permissions", 55), h.L("role_permissions", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("roles"), (h.X("roles") + 245, h.tops[1] - 45), (h.X("role_permissions") + 245, h.tops[1] - 45), h.T("role_permissions")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("users"), (h.X("users") + 245, h.tops[1] - 45), (h.X("user_sessions") + 245, h.tops[1] - 45), h.T("user_sessions")], "B", "1", "1", "T", "0", "N", ""),
        ])

    # --- 05: AMS Detail 2 ---
    render_erd("05_erd_ams_part2_schools_programs_subsystems.png", "AMS Detail ERD 2: Schools, Programs, Faculty & Subsystems Registry (8 Tables)",
        {"schools": (0, 0, BLUE), "programs": (1, 0, BLUE), "program_system_types": (2, 0, BLUE), "system_types": (3, 0, BLUE),
         "faculty_members": (0, 1, (109, 40, 217)), "faculty_program_assignments": (1, 1, (109, 40, 217)), "subsystem_api_keys": (2, 1, BLUE), "subsystem_migrations": (3, 1, BLUE)},
        [60, 640, 1220, 1800], 95, 490,
        lambda h: [
            ([h.R("schools", 55), h.L("programs", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("programs", 55), h.L("program_system_types", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("system_types", 55), h.L("program_system_types", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("programs"), h.T("faculty_program_assignments")], "B", "1", "1", "T", "0", "N", ""),
            ([h.R("faculty_members", 55), h.L("faculty_program_assignments", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("system_types"), h.T("subsystem_migrations")], "B", "1", "1", "T", "0", "N", ""),
            ([h.L("system_types", 120), (h.col_xs[3] - 32, h.Y("system_types") + 120), (h.col_xs[3] - 32, h.Y("subsystem_api_keys") + 55), h.R("subsystem_api_keys", 55)], "L", "1", "1", "R", "0", "N", ""),
        ])

    # --- 06: CMS Detail 1 ---
    render_erd("06_erd_cms_part1_obe_versions_items.png", "CMS Detail ERD 1: OBE Versioning & Outcome Definitions (8 Tables)",
        {"obe_versions": (0, 0, NAVY), "obe_mvv_statements": (1, 0, NAVY), "ga_definitions": (2, 0, NAVY), "obe_graduate_attributes": (3, 0, NAVY),
         "peo_definitions": (0, 1, NAVY), "obe_peos": (1, 1, NAVY), "so_definitions": (2, 1, NAVY), "obe_student_outcomes": (3, 1, NAVY)},
        [60, 640, 1220, 1800], 95, 490,
        lambda h: [
            ([h.R("obe_versions", 55), h.L("obe_mvv_statements", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("ga_definitions", 55), h.L("obe_graduate_attributes", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("peo_definitions", 55), h.L("obe_peos", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("so_definitions", 55), h.L("obe_student_outcomes", 55)], "R", "1", "1", "L", "0", "N", ""),
        ])

    # --- 07: CMS Detail 2 ---
    render_erd("07_erd_cms_part2_curriculum_maps_alignment.png", "CMS Detail ERD 2: Curriculum Maps & OBE Alignment Matrices (4 Core Tables + Refs)",
        {"curriculum_maps": (0, 0, BLUE), "peo_ga_mappings": (1, 0, BLUE), "so_peo_mappings": (2, 0, BLUE), "course_so_mappings": (3, 0, BLUE)},
        [60, 640, 1220, 1800], 95, 490,
        lambda h: [
            ([h.R("curriculum_maps", 55), h.L("peo_ga_mappings", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("curriculum_maps"), (h.X("curriculum_maps") + 245, h.tops[0] + h.row_heights[0] + 38), (h.X("so_peo_mappings") + 245, h.tops[0] + h.row_heights[0] + 38), h.B("so_peo_mappings")], "B", "1", "1", "B", "0", "N", ""),
            ([h.B("obe_versions"), h.T("curriculum_maps")], "B", "1", "1", "T", "0", "N", "4 FKs"),
            ([h.B("obe_peos"), h.T("peo_ga_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("obe_student_outcomes"), h.T("so_peo_mappings")], "B", "1", "1", "T", "0", "N", ""),
            ([h.B("courses"), h.T("course_so_mappings")], "B", "1", "1", "T", "0", "N", ""),
        ],
        ref_boxes={"obe_versions": (0, 1, "PK: id (MVV/GA/PEO/SO)"), "obe_peos": (1, 1, "PK: id"), "obe_student_outcomes": (2, 1, "PK: id"), "courses": (3, 1, "PK: id")})

    # --- 08: CMS Detail 3 ---
    render_erd("08_erd_cms_part3_editions_courses_cohorts.png", "CMS Detail ERD 3: Curriculum Editions, Courses, Prerequisites & Cohorts (7 Tables)",
        {"curriculum_editions": (0, 0, BLUE), "courses": (1, 0, BLUE), "course_requisites": (2, 0, BLUE), "curriculum_categories": (3, 0, (15, 118, 110)),
         "past_editions": (0, 1, BLUE), "past_edition_years": (1, 1, BLUE), "cohorts": (2, 1, BLUE)},
        [60, 640, 1220, 1800], 95, 490,
        lambda h: [
            ([h.R("curriculum_editions", 55), h.L("courses", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.R("courses", 55), h.L("course_requisites", 55)], "R", "1", "1", "L", "0", "N", "2 FKs"),
            ([h.L("curriculum_categories", 110), h.R("courses", 110)], "L", "1", "1", "R", "0", "N", ""),
            ([h.B("curriculum_editions"), h.T("past_editions")], "B", "1", "1", "T", "0", "1", ""),
            ([h.R("past_editions", 55), h.L("past_edition_years", 55)], "R", "1", "1", "L", "0", "N", ""),
            ([h.B("courses"), (h.X("courses") + 245, h.tops[1] - 42), (h.X("cohorts") + 245, h.tops[1] - 42), h.T("cohorts")], "B", "0", "N", "T", "1", "1", "via edition"),
        ],
        ref_boxes={"programs": (3, 1, "PK: code (AMS Core)")})

    # --- 09: CMS Detail 4 ---
    render_erd("09_erd_cms_part4_delegations_approvals_ched_registrar.png", "CMS Detail ERD 4: Delegations, Approvals, CHED Compliance & Registrar (7 Tables)",
        {"faculty_course_assignments": (0, 0, (109, 40, 217)), "curriculum_delegations": (1, 0, (109, 40, 217)), "approval_requests": (2, 0, (109, 40, 217)), "registrar_documents": (3, 0, (15, 118, 110)),
         "ched_cmo_registry": (0, 1, (15, 118, 110)), "ched_import_staging": (1, 1, (15, 118, 110)), "ched_benchmarks": (2, 1, (15, 118, 110))},
        [60, 640, 1220, 1800], 95, 490,
        lambda h: [
            ([h.R("ched_cmo_registry", 55), h.L("ched_import_staging", 55)], "R", "0", "1", "L", "0", "N", ""),
            ([h.R("ched_import_staging", 55), h.L("ched_benchmarks", 55)], "R", "0", "1", "L", "0", "N", ""),
            ([h.B("curriculum_editions"), (h.X("curriculum_editions") + 245, h.tops[1] + h.row_heights[1] + 32), (h.X("ched_benchmarks") + 245, h.tops[1] + h.row_heights[1] + 32), h.B("ched_benchmarks")], "B", "0", "N", "B", "0", "1", "via courses"),
        ],
        ref_boxes={"curriculum_editions": (3, 1, "PK: code (CMS Core)")})


# ============================================================================
# 3. GANE & SARSON PRIMITIVES & ORTHOGONAL CONTEXT DIAGRAMS (context/01..03)
# ============================================================================
def draw_gs_entity(d, rc, label, f, is_dup=False):
    sh = 12
    d.rectangle([rc[0] - sh, rc[1] - sh, rc[2], rc[3]], fill=(0, 0, 0))
    d.rectangle(rc, fill=GS_FILL, outline=GS_EDGE, width=2)
    if is_dup:
        # Strictly vertical inner stripe on right edge (no diagonal lines!)
        d.line([(rc[2] - 14, rc[1]), (rc[2] - 14, rc[3])], fill=GS_EDGE, width=3)
    ctext(d, (rc[0] + (rc[2] - 14 if is_dup else rc[2])) / 2, (rc[1] + rc[3]) / 2, label, f, BLACK)


def draw_gs_process(d, rc, pid, label, f_id, f_lbl):
    d.rounded_rectangle(rc, 20, fill=GS_FILL, outline=GS_EDGE, width=3)
    band = rc[1] + 42
    d.line([(rc[0], band), (rc[2], band)], fill=GS_EDGE, width=3)
    cx = (rc[0] + rc[2]) / 2
    ctext(d, cx, (rc[1] + band) / 2, pid, f_id, BLACK)
    ctext(d, cx, (band + rc[3]) / 2, label, f_lbl, BLACK)


def draw_gs_store(d, rc, sid, label, f_id, f_lbl, is_dup=False, subtitle=None):
    d.rectangle([rc[0] + 2, rc[1] + 2, rc[2], rc[3] - 2], fill=GS_FILL)
    d.line([(rc[2], rc[1]), (rc[0], rc[1]), (rc[0], rc[3]), (rc[2], rc[3])], fill=GS_EDGE, width=3)
    if is_dup:
        d.line([(rc[0] + 12, rc[1]), (rc[0] + 12, rc[3])], fill=GS_EDGE, width=3)
    dv = rc[0] + 82
    d.line([(dv, rc[1]), (dv, rc[3])], fill=GS_EDGE, width=3)
    cy = (rc[1] + rc[3]) / 2
    ctext(d, (rc[0] + (12 if is_dup else 0) + dv) / 2, cy, sid, f_id, BLACK)
    if subtitle:
        ctext(d, (dv + rc[2]) / 2, cy - 26, label, f_lbl, BLACK, spacing=3)
        ctext(d, (dv + rc[2]) / 2, cy + 24, subtitle, font(14), GREY, spacing=2)
    else:
        ctext(d, (dv + rc[2]) / 2, cy, label, f_lbl, BLACK)


def render_context(fname, title, proc_title, nodes_dict, ctx_short, out_sub="context"):
    W, H = 2600, 1780
    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 34, title, font(32, True), NAVY)

    pw, ph = 390, 270
    pcx, pcy = W / 2, H / 2
    prc = (pcx - pw / 2, pcy - ph / 2, pcx + pw / 2, pcy + ph / 2)

    n_left = (len(ctx_short) + 1) // 2
    left_list = ctx_short[:n_left]
    right_list = ctx_short[n_left:]
    ew, eh = 300, 185

    ent_rcs = {}
    for side_list, cx in [(left_list, 220), (right_list, W - 220)]:
        step = (H - 280) / max(len(side_list), 1)
        for i, (ek, _, _) in enumerate(side_list):
            cy = 200 + step * (i + 0.5)
            ent_rcs[ek] = (cx - ew / 2, cy - eh / 2, cx + ew / 2, cy + eh / 2)

    fl = font(18)
    for side_idx, side_list in enumerate((left_list, right_list)):
        is_left = (side_idx == 0)
        for i, (ek, in_txt, out_txt) in enumerate(side_list):
            rc = ent_rcs[ek]
            ex = rc[2] + 2 if is_left else rc[0] - 14
            px = prc[0] if is_left else prc[2]
            ecy = (rc[1] + rc[3]) / 2
            specs = []
            if in_txt:
                specs.append((True, in_txt, -42 if out_txt else 0))
            if out_txt:
                specs.append((False, out_txt, 42 if in_txt else 0))
            for k_idx, (is_in, txt, dy) in enumerate(specs):
                y_ent = ecy + dy
                y_prc = pcy + (i - (len(side_list) - 1) / 2) * 58 + (dy * 0.4)
                elbow_x = (px - 52 - (i * 2 + k_idx) * 18) if is_left else (px + 52 + (i * 2 + k_idx) * 18)
                d.begin_group("g-edge", {"data-src": ek if is_in else "P0", "data-dst": "P0" if is_in else ek})
                if is_in:
                    ortho_arrow(d, (ex, y_ent), (px, y_prc), elbow_x, IN_COL, 3, 16)
                else:
                    ortho_arrow(d, (px, y_prc), (ex, y_ent), elbow_x, OUT_COL, 3, 16)

                # Place label cleanly on the long horizontal segment near entity
                lx = (ex + elbow_x) / 2
                ly = y_ent
                ls = txt.split("\n")
                lw = max(tsize(d, l, fl)[0] for l in ls)
                lh = len(ls) * 22 + 8
                d.rectangle([lx - lw / 2 - 8, ly - lh / 2, lx + lw / 2 + 8, ly + lh / 2], fill=WHITE)
                ctext(d, lx, ly, txt, fl, IN_COL if is_in else OUT_COL, spacing=2)
                d.end_group()

    d.begin_group("g-node", {"data-node": "P0", "data-kind": "process", "data-label": proc_title.replace("\n", " ")})
    draw_gs_process(d, prc, "0", proc_title, font(28, True), font(28, True))
    d.end_group()
    for ek, _, _ in ctx_short:
        lbl = nodes_dict[ek].replace(" ", "\n", 1) if len(nodes_dict[ek]) > 14 else nodes_dict[ek]
        d.begin_group("g-node", {"data-node": ek, "data-kind": "entity", "data-label": nodes_dict[ek]})
        draw_gs_entity(d, ent_rcs[ek], lbl, font(23, True))
        d.end_group()

    d.text((40, H - 44), "Gane & Sarson Notation (Orthogonal): Rounded box with '0' band = System Process; shadowed square = External Entity. Blue = Inbound; Orange = Outbound.", fill=GREY, font=font(19))
    d.save(os.path.join(BASE_OUT, out_sub, fname))


# ============================================================================
# 4. ORTHOGONAL SWIM-LANE LEVEL 0 & LEVEL 1 DFD RENDERERS
# ============================================================================
def _is_audit_flow(t, lbl):
    return "audit" in lbl.lower() and (t in ("D4", "D9", "D14", "D15") or t == "P4")


def _render_lanes(out_path, title, nodes_dict, flows, proc_ids, suite_tag=None, footer_txt=""):
    """
    Shared horizontal swim-lane orthogonal DFD renderer for both Level 0 and Level 1.
    - Left column: External entities / upstream input anchors.
    - Center column: Processes in `proc_ids` (connected vertically if adjacent flows exist).
    - Right column: Data Stores (or Ref processes in Level 0).
    All connectors are strictly horizontal or vertical!
    """
    lane_flows = {p: [f for f in flows if f[1] == p or f[2] == p] for p in proc_ids}

    # Separate inter-process vertical flows (between procs in `proc_ids`) from left/right flows
    ent_counts, store_counts = {}, {}
    lane_lefts, lane_rights, lane_vert = {}, {}, []
    for idx, p in enumerate(proc_ids):
        ls, rs = [], []
        for f in lane_flows[p]:
            fid, s, t, lbl, _ = f
            other = t if s == p else s
            if other in proc_ids:
                # Only record downward/adjacent vertical flow once on source lane
                if s == p and proc_ids.index(t) == idx + 1:
                    lane_vert.append((idx, f))
                elif s == p:
                    if other not in rs:
                        rs.append(other)
                    store_counts[other] = store_counts.get(other, 0) + 1
                elif t == p and proc_ids.index(s) != idx - 1:
                    if other not in rs:
                        rs.append(other)
                    store_counts[other] = store_counts.get(other, 0) + 1
            elif other.startswith("D") and other[1:].isdigit():
                if other not in rs:
                    rs.append(other)
                store_counts[other] = store_counts.get(other, 0) + 1
            else:
                if other not in ls:
                    ls.append(other)
                ent_counts[other] = ent_counts.get(other, 0) + 1
        lane_lefts[p] = ls
        lane_rights[p] = rs

    W = 2850
    ew, eh = 290, 108
    pw, ph = 410, 175
    sw, sh = 550, 124
    lane_pad = 44
    node_gap = 28

    lane_heights = []
    for p in proc_ids:
        lh_left = max(len(lane_lefts[p]), 1) * (eh + node_gap)
        lh_right = max(len(lane_rights[p]), 1) * (sh + node_gap)
        lane_heights.append(max(lh_left, lh_right, ph + 80) + lane_pad)

    H = 115 + sum(lane_heights) + 95
    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 34, title, font(30, True), NAVY)

    cur_y = 95
    fl = font(18)
    proc_rcs = {}
    lane_centers = {}

    for idx, p in enumerate(proc_ids):
        lh = lane_heights[idx]
        d.rounded_rectangle([30, cur_y, W - 30, cur_y + lh - 18], 14, fill=(249, 250, 253) if idx % 2 == 0 else WHITE, outline=(215, 222, 235), width=2)

        p_cy = cur_y + (lh - 18) / 2
        prc = (W / 2 - pw / 2, p_cy - ph / 2, W / 2 + pw / 2, p_cy + ph / 2)
        proc_rcs[p] = prc
        lane_centers[p] = p_cy

        ls = lane_lefts[p]
        l_rcs = {}
        l_step = (lh - 26) / max(len(ls), 1)
        for i, k in enumerate(ls):
            cy = cur_y + 6 + l_step * (i + 0.5)
            l_rcs[k] = (95, cy - eh / 2, 95 + ew, cy + eh / 2)

        rs = lane_rights[p]
        r_rcs = {}
        r_step = (lh - 26) / max(len(rs), 1)
        for i, k in enumerate(rs):
            cy = cur_y + 6 + r_step * (i + 0.5)
            r_rcs[k] = (W - 95 - sw, cy - sh / 2, W - 95, cy + sh / 2)

        # Group horizontal flows by other node
        by_other = {}
        for f in lane_flows[p]:
            other = f[2] if f[1] == p else f[1]
            if other in l_rcs or other in r_rcs:
                by_other.setdefault(other, []).append(f)

        left_slot, right_slot = 0, 0
        for other, flist in by_other.items():
            is_left = other in l_rcs
            orc = l_rcs[other] if is_left else r_rcs[other]
            ocy = (orc[1] + orc[3]) / 2
            n = len(flist)
            for j, (fid, s, t, lbl, _) in enumerate(flist):
                off = (j - (n - 1) / 2) * 32
                y_ent = ocy + off
                y_prc = p_cy + (ocy - p_cy) * 0.20 + off * 0.65
                if is_left:
                    p_ent = (orc[2] + 2, y_ent)
                    p_prc = (prc[0] - 2, y_prc)
                    elbow_x = prc[0] - 46 - left_slot * 18
                    left_slot += 1
                else:
                    p_ent = (orc[0] - 2, y_ent)
                    p_prc = (prc[2] + 2, y_prc)
                    elbow_x = prc[2] + 46 + right_slot * 18
                    right_slot += 1

                p1, p2 = (p_ent, p_prc) if s == other else (p_prc, p_ent)
                is_audit = _is_audit_flow(t, lbl)
                col = AUDIT_COL if is_audit else IN_COL
                d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
                ortho_arrow(d, p1, p2, elbow_x, col, 3, 15, dashed=is_audit)

                txt = f"{fid} {lbl}"
                tw, th = tsize(d, txt, fl)
                # Center label cleanly on the long horizontal segment near entity/store
                lx = (p_ent[0] + elbow_x) / 2
                ly = y_ent
                d.rectangle([lx - tw / 2 - 6, ly - th / 2 - 4, lx + tw / 2 + 6, ly + th / 2 + 4], fill=WHITE)
                ctext(d, lx, ly, txt, fl, col)
                d.end_group()

        # Draw nodes on top
        pid, pname = nodes_dict[p].split(" ", 1)
        d.begin_group("g-node", {"data-node": p, "data-kind": "process", "data-label": nodes_dict[p]})
        draw_gs_process(d, prc, pid, wrap_text(pname, 24), font(22, True), font(20, True))
        d.end_group()

        for k, rc in l_rcs.items():
            lbl = wrap_text(nodes_dict[k], 16)
            d.begin_group("g-node", {"data-node": k, "data-kind": "entity", "data-label": nodes_dict[k]})
            draw_gs_entity(d, rc, lbl, font(21, True), is_dup=ent_counts.get(k, 1) > 1)
            d.end_group()

        for k, rc in r_rcs.items():
            if k in proc_ids:
                pid2, pname2 = nodes_dict[k].split(" ", 1)
                d.begin_group("g-node", {"data-node": k, "data-kind": "process", "data-label": nodes_dict[k]})
                draw_gs_process(d, rc, f"{pid2} (Ref)", wrap_text(pname2, 26), font(19, True), font(18, True))
                d.end_group()
            else:
                sid, sname = nodes_dict[k].split(" ", 1)
                sub = STORE_TABLE_SUBTITLES.get((suite_tag, sid)) if suite_tag else None
                sub_wrapped = wrap_text(sub, 58) if sub else None
                d.begin_group("g-node", {"data-node": k, "data-kind": "store", "data-label": nodes_dict[k]})
                draw_gs_store(d, rc, sid, wrap_text(sname, 30), font(21, True), font(19, True), is_dup=store_counts.get(k, 1) > 1, subtitle=sub_wrapped)
                d.end_group()

        cur_y += lh

    # Draw straight vertical inter-process flows between adjacent lanes
    for idx, (fid, s, t, lbl, _) in lane_vert:
        r_top = proc_rcs[s]
        r_bot = proc_rcs[t]
        vx = W / 2
        d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
        ortho_poly(d, [(vx, r_top[3]), (vx, r_bot[1])], color=IN_COL, w=3, head=15)
        txt = f"{fid} {lbl}"
        tw, th = tsize(d, txt, fl)
        my = (r_top[3] + r_bot[1]) / 2
        lx = vx + 16 + tw / 2
        d.rectangle([lx - tw / 2 - 6, my - th / 2 - 4, lx + tw / 2 + 6, my + th / 2 + 4], fill=WHITE)
        ctext(d, lx, my, txt, fl, IN_COL)
        d.end_group()

    d.text((40, H - 46), footer_txt, fill=GREY, font=font(18))
    d.save(out_path)


def render_swimlane_dfd(sub_dir, fname, title, nodes_dict, flows, proc_ids, suite_tag):
    out_path = os.path.join(BASE_OUT, sub_dir, fname)
    footer = "Gane & Sarson Notation (Orthogonal): Rounded box = Process; shadowed square = External Entity (right bar = repeated); open-ended box = Data Store (double left bar = repeated)."
    _render_lanes(out_path, title, nodes_dict, flows, proc_ids, suite_tag=suite_tag, footer_txt=footer)


def render_level1_dfd(sub_dir, suite):
    out_path = os.path.join(BASE_OUT, sub_dir, suite["fname"])
    nodes = suite["nodes"]
    proc_ids = sorted([k for k in nodes if k.startswith("P") and "_" in k], key=lambda k: int(k.split("_")[1]))
    footer = f"Gane & Sarson Level 1 Decomposition of Process {suite['parent_pid']} (Orthogonal). Data Stores D01-D46 correspond 1-to-1 to physical SQLite/MySQL/D1 database tables."
    _render_lanes(out_path, suite["title"], nodes, suite["flows"], proc_ids, suite_tag=None, footer_txt=footer)


def render_unified_master_dfd(out_path, title, graph_data, footer_txt):
    """
    True Unified Master Orthogonal DFD:
      - Zone 1 (x=50..340): Unique External Entities (each drawn ONCE).
      - Zone 2 (x=370..1540): Left Entity Bus Tracks + Label Runway.
      - Zone 3 (x=1560..2040): All Unique Subprocesses stacked in parent groups.
      - Zone 4a (x=2075..2365): Inter-Process & Audit Bus Corridor.
      - Zone 4b (x=2380..3690): Right Label Runway + Right Store Bus Corridor.
      - Zone 5 (x=3720..4240): Unique Physical DB Tables (each drawn ONCE).
    Every connector is strictly horizontal or vertical (zero diagonal lines).
    """
    nodes_dict = graph_data["nodes"]
    flows = graph_data["flows"]
    parent_groups = graph_data["parent_groups"]
    entities = graph_data["entities"]
    stores = graph_data["stores"]

    all_procs = [p for _, _, plist in parent_groups for p in plist]
    proc_set = set(all_procs)
    proc_idx = {p: i for i, p in enumerate(all_procs)}

    # Classify flows
    ent_flows_by_p = {p: [] for p in all_procs}
    store_flows_by_p = {p: [] for p in all_procs}
    vert_adj_flows = []
    inter_proc_flows = []

    for f in flows:
        fid, s, t, lbl, _ = f
        if s in proc_set and t in proc_set:
            if proc_idx[t] == proc_idx[s] + 1:
                vert_adj_flows.append(f)
            else:
                inter_proc_flows.append(f)
        elif s in proc_set:
            if t in stores:
                store_flows_by_p[s].append(f)
            else:
                ent_flows_by_p[s].append(f)
        elif t in proc_set:
            if s in stores:
                store_flows_by_p[t].append(f)
            else:
                ent_flows_by_p[t].append(f)

    W = 4300
    ew, eh = 290, 110
    pw = 480
    sw, sh = 520, 86
    proc_gap = 46
    group_gap = 64
    group_hdr = 44

    # Layout Zone 3 (Subprocesses) vertically
    cur_y = 115
    proc_rcs = {}
    group_frames = []
    for pid, ptitle, plist in parent_groups:
        fy0 = cur_y
        cur_y += group_hdr + 16
        for idx, p in enumerate(plist):
            n_l = len(ent_flows_by_p[p])
            n_r = len(store_flows_by_p[p])
            ph = max(148, max(n_l, n_r) * 34 + 62)
            proc_rcs[p] = (1560, cur_y, 1560 + pw, cur_y + ph)
            cur_y += ph + (proc_gap if idx < len(plist) - 1 else 20)
        fy1 = cur_y
        group_frames.append((ptitle, 1532, fy0, 1560 + pw + 28, fy1))
        cur_y += group_gap

    # Barycenter Y placement for unique Entities and unique DB Stores
    def _place_barycenter(keys, box_h, min_gap, connected_fn):
        items = []
        for k in keys:
            ys = [(proc_rcs[p][1] + proc_rcs[p][3]) / 2 for p in connected_fn(k)]
            bary = sum(ys) / len(ys) if ys else 200
            items.append((bary, k))
        items.sort(key=lambda x: x[0])
        placed = {}
        last_bot = 110 - min_gap
        for bary, k in items:
            cy = max(bary, last_bot + min_gap + box_h / 2)
            placed[k] = (cy - box_h / 2, cy + box_h / 2)
            last_bot = placed[k][1]
        return placed

    ent_ys = _place_barycenter(
        entities, eh, 40,
        lambda ek: [p for p in all_procs for _, s, t, _, _ in ent_flows_by_p[p] if s == ek or t == ek],
    )
    store_ys = _place_barycenter(
        stores, sh, 18,
        lambda sk: [p for p in all_procs for _, s, t, _, _ in store_flows_by_p[p] if s == sk or t == sk],
    )

    ent_rcs = {ek: (50, ent_ys[ek][0], 50 + ew, ent_ys[ek][1]) for ek in entities}
    store_rcs = {sk: (3720, store_ys[sk][0], 3720 + sw, store_ys[sk][1]) for sk in stores}

    max_y = max(
        max(r[3] for r in proc_rcs.values()),
        max(r[3] for r in ent_rcs.values()),
        max(r[3] for r in store_rcs.values()),
    )
    H = int(max_y + 95)

    im = Image.new("RGB", (W, H), WHITE)
    d = DualDraw(im, W, H)
    ctext(d, W / 2, 34, title, font(32, True), NAVY)

    # Parent group frames
    for ptitle, fx0, fy0, fx1, fy1 in group_frames:
        d.rounded_rectangle([fx0, fy0, fx1, fy1], 14, fill=(246, 249, 254), outline=(185, 200, 224), width=2)
        d.rectangle([fx0, fy0, fx1, fy0 + group_hdr], fill=NAVY)
        d.text((fx0 + 14, fy0 + 13), f"Process {ptitle}", fill=WHITE, font=font(16, True))

    ENT_COLORS = {
        "ADM": NAVY,
        "EXD": (67, 56, 202),
        "PD": BLUE,
        "FAC": (109, 40, 217),
        "STU": (13, 148, 136),
        "CHED": (194, 65, 12),
        "SUBS": (71, 85, 105),
        "AMS": (21, 128, 61),
    }

    fl = font(17)
    fl_sm = font(15)

    # 1. Left Entity <-> Subprocess Flows (Zone 2)
    ent_total = {ek: sum(1 for p in all_procs for _, s, t, _, _ in ent_flows_by_p[p] if s == ek or t == ek) for ek in entities}
    ent_used = {ek: 0 for ek in entities}
    n_ent_flows = sum(len(ent_flows_by_p[p]) for p in all_procs)
    ent_step = min(14, max(4, 480 // max(n_ent_flows, 1)))
    ent_track_idx = 0

    for p in all_procs:
        flist = ent_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 36
        for j, (fid, s, t, lbl, _) in enumerate(flist):
            ek = s if t == p else t
            erc = ent_rcs[ek]
            e_idx = ent_used[ek]
            ent_used[ek] += 1
            y_ent = erc[1] + 14 + (erc[3] - erc[1] - 28) * (e_idx + 0.5) / max(ent_total[ek], 1)
            y_prc = prc[1] + 18 + usable_h * (j + 0.5) / max(len(flist), 1)

            track_x = 392 + ent_track_idx * ent_step
            ent_track_idx += 1
            col = ENT_COLORS.get(ek, IN_COL)

            if abs(y_ent - y_prc) < 1.5:
                y_ent = y_prc
            p_ent = (erc[2] + 2, y_ent)
            p_prc = (prc[0] - 2, y_prc)
            pts = [p_ent, (track_x, y_ent), (track_x, y_prc), p_prc] if y_ent != y_prc else [p_ent, p_prc]
            if t == p:
                pts_dir = pts
            else:
                pts_dir = list(reversed(pts))

            d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
            ortho_poly(d, pts_dir, color=col, w=2, head=13)
            txt = f"{fid} {lbl}"
            tw, th = tsize(d, txt, fl)
            lx = 1210
            ly = y_prc
            d.rectangle([lx - tw / 2 - 6, ly - th / 2 - 3, lx + tw / 2 + 6, ly + th / 2 + 3], fill=WHITE)
            ctext(d, lx, ly, txt, fl, col)
            d.end_group()

    # 2. Right Subprocess <-> DB Table Flows (Zone 4b + Zone 5)
    store_total = {sk: sum(1 for p in all_procs for _, s, t, _, _ in store_flows_by_p[p] if s == sk or t == sk) for sk in stores}
    store_used = {sk: 0 for sk in stores}
    n_store_flows = sum(len(store_flows_by_p[p]) for p in all_procs)
    store_step = min(14, max(4, 640 // max(n_store_flows, 1)))
    store_track_idx = 0

    for p in all_procs:
        flist = store_flows_by_p[p]
        prc = proc_rcs[p]
        usable_h = (prc[3] - prc[1]) - 44
        for j, (fid, s, t, lbl, _) in enumerate(flist):
            sk = t if s == p else s
            src_rc = store_rcs[sk]
            s_idx = store_used[sk]
            store_used[sk] += 1
            y_store = src_rc[1] + 12 + (src_rc[3] - src_rc[1] - 24) * (s_idx + 0.5) / max(store_total[sk], 1)
            y_prc = prc[1] + 20 + usable_h * (j + 0.5) / max(len(flist), 1)

            track_x = 3030 + store_track_idx * store_step
            store_track_idx += 1
            is_audit = _is_audit_flow(t, lbl)
            col = AUDIT_COL if is_audit else IN_COL

            if abs(y_store - y_prc) < 1.5:
                y_store = y_prc
            p_prc = (prc[2] + 2, y_prc)
            p_store = (src_rc[0] - 2, y_store)
            pts = [p_prc, (track_x, y_prc), (track_x, y_store), p_store] if y_prc != y_store else [p_prc, p_store]
            pts_dir = pts if s == p else list(reversed(pts))

            d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
            ortho_poly(d, pts_dir, color=col, w=2, head=13, dashed=is_audit)
            txt = f"{fid} {lbl}"
            tw, th = tsize(d, txt, fl)
            lx = 2690
            ly = y_prc
            d.rectangle([lx - tw / 2 - 6, ly - th / 2 - 3, lx + tw / 2 + 6, ly + th / 2 + 3], fill=WHITE)
            ctext(d, lx, ly, txt, fl, col)
            d.end_group()

    # 3. Adjacent Vertical Intra-Process Flows (Zone 3 centerline)
    for fid, s, t, lbl, _ in vert_adj_flows:
        r_top = proc_rcs[s]
        r_bot = proc_rcs[t]
        vx = 1560 + pw / 2
        d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
        ortho_poly(d, [(vx, r_top[3]), (vx, r_bot[1])], color=IN_COL, w=3, head=14)
        txt = f"{fid} {lbl}"
        tw, th = tsize(d, txt, fl_sm)
        my = (r_top[3] + r_bot[1]) / 2
        lx = vx + 14 + tw / 2
        d.rectangle([lx - tw / 2 - 5, my - th / 2 - 3, lx + tw / 2 + 5, my + th / 2 + 3], fill=WHITE)
        ctext(d, lx, my, txt, fl_sm, IN_COL)
        d.end_group()

    # 4. Inter-Process & Audit Cross-Band Flows (Zone 4a)
    inter_step = min(14, max(6, 260 // max(len(inter_proc_flows), 1)))
    inter_used_y = []
    for idx, (fid, s, t, lbl, _) in enumerate(inter_proc_flows):
        r_s = proc_rcs[s]
        r_d = proc_rcs[t]
        y_s = r_s[3] - 14 - (idx % 3) * 8
        y_d = r_d[1] + 14 + (idx % 4) * 8
        track_x = 2090 + idx * inter_step
        is_audit = _is_audit_flow(t, lbl) or fid.startswith("M0") and t == "P4_1"
        col = AUDIT_COL if is_audit else (13, 148, 136)

        pts = [(r_s[2] + 2, y_s), (track_x, y_s), (track_x, y_d), (r_d[2] + 2, y_d)]
        d.begin_group("g-edge", {"data-flow": fid, "data-src": s, "data-dst": t})
        ortho_poly(d, pts, color=col, w=2, head=13, dashed=is_audit)
        # Compact white-backed fid badge along vertical track
        ly = (y_s + y_d) / 2
        while any(abs(ly - uy) < 20 for uy in inter_used_y):
            ly += 22
        inter_used_y.append(ly)
        tw, th = tsize(d, fid, fl_sm)
        d.rectangle([track_x - tw / 2 - 4, ly - th / 2 - 2, track_x + tw / 2 + 4, ly + th / 2 + 2], fill=WHITE)
        ctext(d, track_x, ly, fid, fl_sm, col)
        d.end_group()

    # Draw all unique nodes on top
    for p in all_procs:
        pid, pname = nodes_dict[p].split(" ", 1)
        d.begin_group("g-node", {"data-node": p, "data-kind": "process", "data-label": nodes_dict[p]})
        draw_gs_process(d, proc_rcs[p], pid, wrap_text(pname, 26), font(21, True), font(19, True))
        d.end_group()

    for ek in entities:
        d.begin_group("g-node", {"data-node": ek, "data-kind": "entity", "data-label": nodes_dict[ek]})
        draw_gs_entity(d, ent_rcs[ek], wrap_text(nodes_dict[ek], 16), font(21, True), is_dup=False)
        d.end_group()

    for sk in stores:
        sid, sname = nodes_dict[sk].split(" ", 1)
        d.begin_group("g-node", {"data-node": sk, "data-kind": "store", "data-label": nodes_dict[sk]})
        draw_gs_store(d, store_rcs[sk], sid, wrap_text(sname, 30), font(20, True), font(18, True), is_dup=False)
        d.end_group()

    d.text((40, H - 46), footer_txt, fill=GREY, font=font(18))
    d.save(out_path)


def main():
    # Clean old master files so master/ contains exactly the 9 Master Graphs (PNG + SVG)
    master_dir = os.path.join(BASE_OUT, "master")
    for fn in os.listdir(master_dir):
        if fn.endswith((".png", ".svg")):
            os.remove(os.path.join(master_dir, fn))

    draw_arch_overview()
    draw_arch_subsystems()
    build_all_erds()
    render_context("01_context_ams_only.png", "Context Diagram: APC Academic Management System (AMS Coordinator Only)", "AMS\nCoordinator\nPlatform", AMS_NODES, AMS_CONTEXT_SHORT)
    render_context("02_context_cms_only.png", "Context Diagram: Curriculum Management System (CMS Core Only)", "Curriculum\nManagement\nSystem", CMS_NODES, CMS_CONTEXT_SHORT)
    render_context("03_context_combined_ams_cms.png", "Context Diagram: Combined AMS Coordinator + CMS Enterprise System", "AMS + CMS\nPlatform", COMBINED_NODES, COMBINED_CONTEXT_SHORT)

    # 3 Master Context Diagrams (02, 05, 08)
    render_context("02_master_cfd_ams_only.png", "Master Context Diagram (CFD): AMS Coordinator Platform Only", "AMS\nCoordinator\nPlatform", AMS_NODES, AMS_CONTEXT_SHORT, out_sub="master")
    render_context("05_master_cfd_cms_only.png", "Master Context Diagram (CFD): Curriculum Management System Core Only", "Curriculum\nManagement\nSystem", CMS_NODES, CMS_CONTEXT_SHORT, out_sub="master")
    render_context("08_master_cfd_combined_ams_cms.png", "Master Context Diagram (CFD): Combined AMS Coordinator + CMS Platform", "AMS + CMS\nPlatform", COMBINED_NODES, COMBINED_CONTEXT_SHORT, out_sub="master")

    # 3 True Unified Connected Master DFDs (03, 06, 09)
    render_unified_master_dfd(
        os.path.join(master_dir, "03_master_dfd_ams_only.png"),
        "Master DFD (Unified): AMS Coordinator Platform Only (Processes 1.0 - 4.0, 12 Subprocesses, 6 Entities, Tables D01-D16)",
        AMS_MASTER_DFD,
        "Gane & Sarson Unified Orthogonal Master DFD (AMS Only): zero duplicate nodes, 4 parent processes, 12 subprocesses, 6 external entities, 16 DB tables (D01-D16).",
    )
    render_unified_master_dfd(
        os.path.join(master_dir, "06_master_dfd_cms_only.png"),
        "Master DFD (Unified): CMS Core Only (Processes 1.0 - 5.0, 15 Subprocesses, 7 Entities, Tables D17-D46)",
        CMS_MASTER_DFD,
        "Gane & Sarson Unified Orthogonal Master DFD (CMS Only): zero duplicate nodes, 5 parent processes, 15 subprocesses, 7 external entities, 30 DB tables (D17-D46).",
    )
    render_unified_master_dfd(
        os.path.join(master_dir, "09_master_dfd_combined_ams_cms.png"),
        "Master DFD (Unified): Combined AMS Coordinator + CMS Platform (Processes 1.0 - 9.0, 27 Subprocesses, 7 Entities, All 46 Tables D01-D46)",
        COMBINED_MASTER_DFD,
        "Gane & Sarson Unified Orthogonal Master DFD (Combined): zero duplicate nodes, 9 parent processes, 27 subprocesses, 7 external entities, all 46 DB tables (D01-D46).",
    )

    render_swimlane_dfd("dfd_ams", "01_dfd_ams_level0_overview.png", "Level 0 Data Flow Diagram: AMS Coordinator Only (Processes 1.0 - 4.0)", AMS_NODES, AMS_FLOWS, ["P1", "P2", "P3", "P4"], "AMS")
    for suite in AMS_L1_SUITES:
        render_level1_dfd("dfd_ams", suite)

    render_swimlane_dfd("dfd_cms", "01_dfd_cms_level0_overview.png", "Level 0 Data Flow Diagram: CMS Core Only (Processes 1.0 - 5.0)", CMS_NODES, CMS_FLOWS, ["P1", "P2", "P3", "P4", "P5"], "CMS")
    for suite in CMS_L1_SUITES:
        render_level1_dfd("dfd_cms", suite)

    render_swimlane_dfd("dfd_combined", "01_dfd_combined_level0_part1_ams_governance.png", "Combined Level 0 DFD - Part 1: AMS Governance (Processes 1.0 - 3.0)", COMBINED_NODES, COMBINED_FLOWS, ["P1", "P2", "P3"], "COMBINED")
    render_swimlane_dfd("dfd_combined", "02_dfd_combined_level0_part2_cms_authoring_approval.png", "Combined Level 0 DFD - Part 2: CMS Authoring & Approval (Processes 4.0 - 5.0)", COMBINED_NODES, COMBINED_FLOWS, ["P4", "P5"], "COMBINED")
    render_swimlane_dfd("dfd_combined", "03_dfd_combined_level0_part3_ched_registrar_audit.png", "Combined Level 0 DFD - Part 3: CHED Scraping/Compliance, Registrar & Audit (Processes 6.0 - 7.0)", COMBINED_NODES, COMBINED_FLOWS, ["P6", "P7"], "COMBINED")

    total_png = sum(len([f for f in os.listdir(os.path.join(BASE_OUT, s)) if f.endswith(".png")]) for s in os.listdir(BASE_OUT))
    total_svg = sum(len([f for f in os.listdir(os.path.join(BASE_OUT, s)) if f.endswith(".svg")]) for s in os.listdir(BASE_OUT))
    print(f"Generated {total_png} PNGs and {total_svg} SVGs under {BASE_OUT}")


if __name__ == "__main__":
    main()
