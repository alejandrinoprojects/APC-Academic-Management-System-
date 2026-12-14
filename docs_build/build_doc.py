"""
Builds docs_build/AMS_CMS_System_Design.docx from docs_build/data.py
and the 10 rendered diagrams in docs_build/diagrams/.
"""

import os
from PIL import Image
from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

from data import (
    AMS_CONTEXT, AMS_FLOWS, AMS_NODES, AMS_TABLES,
    CMS_CONTEXT, CMS_FLOWS, CMS_NODES, CMS_TABLES,
    COMBINED_CONTEXT, COMBINED_FLOWS, COMBINED_NODES,
    DD,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
IMG_DIR = os.path.join(BASE_DIR, "diagrams")
OUT_DOCX = os.path.join(BASE_DIR, "AMS_CMS_System_Design.docx")

doc = Document()
st = doc.styles["Normal"]
st.font.name = "Calibri"
st.font.size = Pt(10.5)
st.element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")

for n, sz in (("Heading 1", 17), ("Heading 2", 13.5), ("Heading 3", 11.5)):
    s = doc.styles[n]
    s.font.name = "Calibri"
    s.font.size = Pt(sz)
    s.font.bold = True
    s.font.color.rgb = RGBColor(0x18, 0x36, 0x66)
    s.element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")

sec0 = doc.sections[0]
sec0.left_margin = sec0.right_margin = Inches(0.9)
sec0.top_margin = sec0.bottom_margin = Inches(0.85)

fig_n = [0]
tab_n = [0]


def para(text, bold=False, italic=False, align=None, size=None, space=5):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold = bold
    r.italic = italic
    if size:
        r.font.size = Pt(size)
    if align:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space)
    return p


def bullets(items):
    for t in items:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_after = Pt(2)
        if isinstance(t, tuple):
            r = p.add_run(t[0])
            r.bold = True
            p.add_run(t[1])
        else:
            p.add_run(t)


def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr()
    sh = OxmlElement("w:shd")
    sh.set(qn("w:val"), "clear")
    sh.set(qn("w:color"), "auto")
    sh.set(qn("w:fill"), color)
    tcPr.append(sh)


def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    e = OxmlElement("w:tblHeader")
    e.set(qn("w:val"), "true")
    trPr.append(e)


def table(headers, rows, widths, fsize=8.5, caption=None):
    if caption:
        tab_n[0] += 1
        p = para(f"Table {tab_n[0]}. {caption}", bold=True, size=9.5, space=3)
        p.paragraph_format.keep_with_next = True
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        c.text = ""
        r = c.paragraphs[0].add_run(h)
        r.bold = True
        r.font.size = Pt(fsize)
        r.font.color.rgb = RGBColor(255, 255, 255)
        shade(c, "183666")
    repeat_header(t.rows[0])
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ""
            r = cells[i].paragraphs[0].add_run(str(v))
            r.font.size = Pt(fsize)
    for row in t.rows:
        for i, w in enumerate(widths):
            row.cells[i].width = Inches(w)
        trPr = row._tr.get_or_add_trPr()
        cs = OxmlElement("w:cantSplit")
        cs.set(qn("w:val"), "true")
        trPr.append(cs)
    doc.add_paragraph().paragraph_format.space_after = Pt(3)
    return t


def figure(fname, caption, max_w, max_h):
    path = os.path.join(IMG_DIR, fname)
    with Image.open(path) as im:
        pw, ph = im.size
    w = min(max_w, max_h * (pw / ph))
    doc.add_picture(path, width=Inches(w))
    p_img = doc.paragraphs[-1]
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.keep_with_next = True
    fig_n[0] += 1
    para(f"Figure {fig_n[0]}. {caption}", bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, size=9.5, space=6)


def new_section(landscape):
    s = doc.add_section(WD_SECTION.NEW_PAGE)
    if landscape and s.orientation != WD_ORIENT.LANDSCAPE:
        s.orientation = WD_ORIENT.LANDSCAPE
        s.page_width, s.page_height = s.page_height, s.page_width
    if not landscape and s.orientation != WD_ORIENT.PORTRAIT:
        s.orientation = WD_ORIENT.PORTRAIT
        s.page_width, s.page_height = s.page_height, s.page_width
    s.left_margin = s.right_margin = Inches(0.65 if landscape else 0.9)
    s.top_margin = s.bottom_margin = Inches(0.55 if landscape else 0.85)


# ============================================================================
# 1. SYSTEM ARCHITECTURE
# ============================================================================
doc.add_heading("System Architecture", 1)
para(
    "This section presents the overall structure of the APC Academic Management System (AMS) and its core "
    "Curriculum Management System (CMS), illustrating how major components interact to coordinate institutional "
    "schools, degree programs, and pluggable academic subsystems while managing the full curriculum lifecycle."
)

doc.add_heading("Overall Structure and Organization", 2)
para(
    "The platform is organized into a three-tier structure in which the AMS acts as the overarching coordinator "
    "for identity, role-based access control (RBAC), institutional hierarchy (schools, programs, faculty), subsystem "
    "registration, and central audit logging, while the CMS operates as the built-in core module for Outcomes-Based "
    "Education (OBE) alignment, curriculum editions, delegations, approvals, CHED compliance, and registrar outputs. "
    "All user and subsystem traffic passes through the Application Tier; clients never access the database or file storage directly."
)
bullets([
    ("Presentation Tier: ", "a React + TypeScript single-page application running in the browser, combining the AMS Unified Shell (role-scoped navigation, school/program hub, and sandboxed Subsystem Iframe Host) with CMS authoring, approval, compliance, and reporting views."),
    ("Application Tier: ", "a REST API server (/ams_api/v1/*) that validates session tokens, enforces cumulative RBAC and time-bounded delegation windows, coordinates external subsystems via scoped API keys and signed SSO handoff tokens, executes CMS business rules, and persists data through a centralized Data Access Layer."),
    ("Data Tier: ", "a relational database storing structured AMS governance and CMS curriculum records, paired with server-side document storage for pre-rendered registrar PDF sheets."),
])

doc.add_heading("Architectural Pattern Adopted and Suitability", 2)
para(
    "The system adopts a three-tier client-server architecture with a modular coordinator-and-subsystem gateway. "
    "This pattern is well suited to the project because five distinct user roles (System Administrator, Executive Director, "
    "Program Director, Faculty Member, and Student Viewer) require strict server-side authorization boundaries, "
    "immutable edition locking after approval, and clean separation between the browser interface, business logic, and "
    "persistent storage. Centralizing authentication, subsystem discovery, and audit logging in the Application Tier "
    "also allows independent academic modules (such as Syllabus Management or Course Management) to integrate without "
    "duplicating user directories or bypassing institutional governance."
)

doc.add_heading("Architecture Diagram", 2)
figure("01_system_architecture.png", "Three-tier architecture of the APC AMS Coordinator and CMS Core", 6.6, 5.4)

doc.add_heading("Major System Components and Responsibilities", 2)
table(
    ["Component", "Tier", "Responsibility"],
    [
        ("AMS Unified Shell", "Presentation", "Provides role-scoped navigation, school and program selection, and shared institutional context in the browser."),
        ("Subsystem Host & SDK Bridge", "Presentation", "Embeds registered external subsystems in a sandboxed iframe and exchanges context, navigation, and toast events via origin-verified postMessage."),
        ("CMS Authoring & Governance Views", "Presentation", "Provides interfaces for curriculum editions, spreadsheets, prerequisite flowcharts, OBE matrices, delegations, approvals, CHED compliance, and registrar sheets."),
        ("Request Router & Cumulative RBAC", "Application", "Intercepts every API request, verifies bearer session tokens, checks role clearance levels and permissions, and validates active faculty delegation windows."),
        ("Authentication & Session Management", "Application", "Verifies salted password hashes, issues and revokes bearer session tokens, and tracks session metadata."),
        ("Schools, Programs & Faculty Coordinator", "Application", "Manages institutional schools, degree programs, director assignments, faculty profiles, and cross-program faculty mappings."),
        ("Subsystem Registry, API Keys & SSO Handoff", "Application", "Registers subsystems, manages per-program enablement, validates SHA-256 scoped API keys, and issues 15-minute HMAC-SHA256 signed SSO handoff tokens."),
        ("Central Hash-Chained Audit Logging", "Application", "Records governance, curriculum, and subsystem events in an append-only, hash-chained audit trail with field-level diffs."),
        ("OBE Hierarchy & Curriculum Maps", "Application", "Manages versioned MVV, GA, PEO, and SO statements and binds them to yearly program curriculum maps."),
        ("Curriculum Editions, Courses & Locking", "Application", "Maintains curriculum editions, courses, prerequisites, cohorts, and SO mastery mappings; enforces immutability once an edition or map is locked."),
        ("Delegation & Approval Workflow", "Application", "Manages time-bounded faculty editing delegations (without approval submission rights) and single-stage PD-to-ExD approval requests."),
        ("CHED CMO Staging & Compliance Check", "Application", "Maintains the CMO registry, stages imported CMO updates with before/after diffs before publication, and compares edition units against CMO minimums."),
        ("Registrar Sheets & Reports Generator", "Application", "Generates registrar curriculum sheets, term unit load summaries, and compliance/audit reports."),
        ("Data Access Layer", "Application", "Executes all database reads and writes via parameterized SQL statements and transactions, preserving referential integrity and lock guards."),
        ("Relational Database", "Data", "Persists all structured AMS coordination and CMS curriculum records."),
        ("Document Storage & Cache", "Data", "Stores pre-rendered registrar PDF sheets managed exclusively by the Application Tier."),
        ("CHED CMO Source (External)", "External", "Supplies CHED catalog feeds and uploaded CMO PDF/CSV documents ingested by the compliance module."),
        ("External Subsystem Applications (External)", "External", "Registered modular applications (e.g., Syllabus Management, Course Management) consuming verified AMS/CMS context and submitting scoped updates via REST."),
    ],
    [1.95, 0.9, 3.85],
    caption="Major system components and responsibilities",
)

doc.add_heading("Relationships, Communication, and Integration", 2)
bullets([
    ("Users to Presentation Tier: ", "HTTPS between the user's browser and the static React + TypeScript bundle."),
    ("Presentation Tier to Application Tier: ", "HTTPS/JSON REST calls to /ams_api/v1/* carrying bearer session tokens."),
    ("Presentation Tier to Embedded Subsystems: ", "Origin-verified window.postMessage bridge delivering signed handoff tokens, school/program context, and theme state."),
    ("Application Tier to Data Tier: ", "Parameterized SQL via PHP PDO or Cloudflare D1 bindings for relational data, and server file I/O for cached registrar PDFs."),
    ("Application Tier to External Subsystems: ", "HTTPS/JSON over /ams_api/v1/* authenticated by SHA-256 hashed scoped API keys (read, write:clos, write:audit, admin:subsystems) or signed handoff tokens."),
    ("Application Tier to CHED CMO Source: ", "Inbound catalog feed synchronization and uploaded CMO file ingestion staged for administrative review prior to publication."),
])
para(
    "Note on Auxiliary Local Parsing: The repository also includes an optional local AI/OCR utility service for extracting "
    "CHED benchmark tables from uploaded CMO PDFs during staging; it operates strictly as a local helper behind the Application Tier "
    "and is not required for core system operation."
)

doc.add_heading("General Deployment Context and Architectural Justification", 2)
para(
    "The Presentation Tier compiles to static web assets served over HTTPS. The Application Tier is implemented with parity across "
    "an institutional PHP REST server (paired with SQLite or MySQL/MariaDB) and an edge Cloudflare Worker (paired with Cloudflare D1). "
    "Registrar PDF sheets are stored in a protected server cache reachable only through the API."
)
table(
    ["Project Requirement", "Architectural Decision", "Justification"],
    [
        ("Multi-role governance across 5 roles", "Central Request Router + Cumulative RBAC", "Enforces clearance levels and program/school scopes uniformly on the server so client code cannot bypass authorization."),
        ("Coordination of independent subsystems", "Subsystem Registry, Iframe Host & Scoped API Keys", "Allows modular expansion and SSO handoff without exposing core tables to direct SQL writes."),
        ("Immutability of approved curricula", "Locking enforced in API and database triggers", "Guarantees approved editions and maps cannot be altered retroactively."),
        ("Traceability across AMS and subsystems", "Hash-chained Central Audit Trail + field diffs", "Detects tampering and provides a unified compliance log across all modules."),
        ("Deployment portability", "Stateless REST API + static SPA", "Supports both campus server hosting and edge deployment without changing client logic."),
    ],
    [1.85, 2.25, 2.6],
    caption="Justification of architectural decisions",
)

# ============================================================================
# 2. DATABASE SCHEMA (3 ERDs)
# ============================================================================
new_section(True)
doc.add_heading("Database Schema", 1)
para(
    "The relational database schema comprises 42 active tables partitioned into 16 AMS Coordinator Platform tables "
    "(identity, RBAC, schools, programs, faculty registry, subsystem coordination, and central audit) and 26 CMS Core tables "
    "(OBE versioning and hierarchy, curriculum editions, courses, requisites, cohorts, delegations, approvals, CHED compliance, and registrar outputs). "
    "Four Syllabus Management CLO bridge tables present in the shared database (clo_versions, clo_definitions, course_learning_outcomes, clo_so_mappings) "
    "are excluded from this design scope. Attribute-level specifications are documented in the Data Dictionary."
)
figure("04_erd_combined_ams_cms.png", "Combined Enterprise Entity-Relationship Diagram: AMS Coordinator + CMS Core (42 Tables)", 9.6, 5.7)
doc.add_page_break()
figure("02_erd_ams_only.png", "Entity-Relationship Diagram: AMS Coordinator Platform Only (16 Tables)", 9.4, 5.7)
doc.add_page_break()
figure("03_erd_cms_only.png", "Entity-Relationship Diagram: Curriculum Management System Core Only (26 Tables + AMS Reference Anchors)", 9.4, 5.7)

new_section(False)
doc.add_heading("Purpose of Major Entities", 2)
table(
    ["Domain / Scope", "Entities", "Purpose"],
    [
        ("AMS: Identity & RBAC", "roles, permissions, role_permissions, users, user_sessions", "Define hierarchical roles, granular permissions, user accounts with school/program scope, and active bearer login sessions."),
        ("AMS: Organization & Faculty", "schools, programs, faculty_members, faculty_program_assignments", "Represent institutional schools, degree programs, assigned directors, and faculty-to-program affiliations."),
        ("AMS: Subsystems & Audit", "system_types, program_system_types, subsystem_api_keys, subsystem_migrations, audit_logs, audit_log_diffs, app_settings", "Register pluggable subsystems, control per-program enablement, authenticate external API callers, and maintain a hash-chained audit trail."),
        ("CMS: OBE Hierarchy", "obe_versions, obe_mvv_statements, ga_definitions, obe_graduate_attributes, peo_definitions, obe_peos, so_definitions, obe_student_outcomes, curriculum_maps, peo_ga_mappings, so_peo_mappings", "Maintain versioned institutional/program outcomes and bind them into yearly curriculum maps."),
        ("CMS: Editions & Courses", "curriculum_categories, curriculum_editions, past_editions, past_edition_years, cohorts, courses, course_requisites, course_so_mappings", "Organize curriculum editions, student intake cohorts, courses by year/term, prerequisite graphs, and I/E/D outcome mastery mappings."),
        ("CMS: Governance & Compliance", "faculty_course_assignments, curriculum_delegations, approval_requests, ched_cmo_registry, ched_import_staging, ched_benchmarks, registrar_documents", "Manage faculty course assignments, time-bounded editing delegations, PD-to-ExD approval workflows, CHED CMO staging/benchmarks, and registrar sheets."),
    ],
    [1.45, 2.35, 2.9],
    caption="Summary of database entities by domain",
)

doc.add_heading("Key Relationships and Cardinalities", 2)
bullets([
    ("Users, Roles, and Faculty: ", "Each role is assigned to zero or many users (1 : 0..N), and roles map many-to-many with permissions via role_permissions. Each user may optionally have a faculty_members profile (1 : 0..1) and zero or many login sessions (1 : 0..N)."),
    ("Schools, Programs, and Subsystems: ", "A school houses zero or many programs (1 : 0..N). Users may be assigned as Executive Director on schools (0..1 : 0..N) or Program Director on programs (0..1 : 0..N). Programs and system_types connect many-to-many through program_system_types."),
    ("Curriculum Maps and Editions: ", "Each curriculum_maps record binds four obe_versions (MVV, GA, PEO, SO) per program per year and governs zero or many curriculum_editions (0..1 : 0..N). An edition contains courses (1 : 0..N), cohorts (1 : 0..N), delegations (1 : 0..N), and registrar_documents (1 : 0..N)."),
    ("Courses, Requisites, and Outcomes: ", "Courses link to themselves via course_requisites (prereq, coreq, soft_prereq within the same edition) and map many-to-many to obe_student_outcomes via course_so_mappings with mastery level I, E, or D."),
    ("Approval Workflow (XOR Target): ", "Each approval_requests row is submitted by one user (1 : 0..N) and optionally reviewed by an Executive Director (0..1 : 0..N), targeting exclusively either a curriculum_edition OR a curriculum_map within a school."),
    ("CHED Compliance: ", "A program has active or superseded ched_cmo_registry records (1 : 0..N), each linked to staged updates (ched_import_staging) and minimum unit benchmarks (ched_benchmarks) referenced by courses."),
])

# ============================================================================
# 3. DATA DICTIONARY (42 Tables)
# ============================================================================
doc.add_heading("Data Dictionary", 1)
para(
    "This section documents every attribute of all 42 tables in the AMS Coordinator Platform and CMS Core. "
    "Key designations identify Primary Keys (PK) and Foreign Keys (FK). Data types represent logical relational types "
    "mapped consistently across SQLite, MySQL/MariaDB, and Cloudflare D1."
)

doc.add_heading("Part A: AMS Coordinator Platform Tables (16 Tables)", 2)
for name in AMS_TABLES:
    desc, rows = DD[name]
    p = doc.add_heading(name, 3)
    p.paragraph_format.keep_with_next = True
    p_d = para(desc, italic=True, size=9.5, space=3)
    p_d.paragraph_format.keep_with_next = True
    table(
        ["Field Name", "Data Type", "Size", "Key", "Constraints", "Description"],
        rows,
        [1.35, 0.72, 0.48, 0.55, 1.45, 2.15],
        fsize=8.0,
        caption=f"Data dictionary of {name}",
    )

doc.add_heading("Part B: Curriculum Management System Core Tables (26 Tables)", 2)
for name in CMS_TABLES:
    desc, rows = DD[name]
    p = doc.add_heading(name, 3)
    p.paragraph_format.keep_with_next = True
    p_d = para(desc, italic=True, size=9.5, space=3)
    p_d.paragraph_format.keep_with_next = True
    table(
        ["Field Name", "Data Type", "Size", "Key", "Constraints", "Description"],
        rows,
        [1.35, 0.72, 0.48, 0.55, 1.45, 2.15],
        fsize=8.0,
        caption=f"Data dictionary of {name}",
    )

# ============================================================================
# 4. CONTEXT DIAGRAMS (3 Diagrams)
# ============================================================================
new_section(True)
doc.add_heading("Context Diagram", 1)
para(
    "The Context Diagrams define the system boundary using Gane and Sarson notation, representing the proposed system "
    "as a single Process 0 interacting with external entities. Three views are provided: the Combined AMS + CMS Enterprise System, "
    "the AMS Coordinator Platform alone, and the CMS Core alone."
)
figure("09_context_combined.png", "Context Diagram: Combined AMS Coordinator + CMS Enterprise System", 9.4, 5.7)
doc.add_page_break()
figure("05_context_ams.png", "Context Diagram: APC Academic Management System (AMS Coordinator Only)", 9.4, 5.7)
doc.add_page_break()
figure("07_context_cms.png", "Context Diagram: Curriculum Management System (CMS Core Only)", 9.4, 5.7)

new_section(False)
doc.add_heading("External Entities and System Boundary (Combined AMS + CMS)", 2)
table(
    ["External Entity", "Inputs Provided to System", "Outputs Received from System"],
    [(COMBINED_NODES[e], i, o if o else "None") for e, i, o in COMBINED_CONTEXT],
    [1.6, 2.55, 2.55],
    caption="Combined AMS + CMS external entities and interactions",
)
para(
    "The Combined AMS + CMS boundary encompasses authentication, RBAC, school/program/faculty coordination, "
    "subsystem registration and SSO handoff, OBE and curriculum authoring, delegations, approvals, CHED compliance validation, "
    "and registrar/audit reporting. External entities retain responsibility for academic decisions, CHED regulatory standards, "
    "and internal subsystem workflows."
)

# ============================================================================
# 5. DATA FLOW DIAGRAMS (3 Level-0 DFDs)
# ============================================================================
new_section(True)
doc.add_heading("Data Flow Diagram", 1)
para(
    "The Level 0 Data Flow Diagrams decompose Process 0 from each Context Diagram into internal processes, data stores, "
    "and external entities using Gane and Sarson notation. Every external entity and boundary flow is strictly balanced "
    "against its corresponding Context Diagram."
)
figure("06_dfd_ams_level0.png", "Level 0 Data Flow Diagram: AMS Coordinator Only (Processes 1.0 - 4.0, Flows A01 - A36)", 9.4, 5.7)
doc.add_page_break()
figure("08_dfd_cms_level0.png", "Level 0 Data Flow Diagram: CMS Core Only (Processes 1.0 - 5.0, Flows C01 - C40)", 9.4, 5.7)
doc.add_page_break()
figure("10_dfd_combined_level0.png", "Level 0 Data Flow Diagram: Combined AMS + CMS (Processes 1.0 - 7.0, Flows F01 - F73)", 8.6, 5.9)

new_section(False)
doc.add_heading("Process Descriptions (Combined AMS + CMS Level 0 DFD)", 2)
bullets([
    ("1.0 Authenticate and Manage Sessions: ", "Verifies user credentials against D1, issues or revokes bearer session tokens, and logs login events to D9."),
    ("2.0 Manage RBAC, Schools, Programs and Faculty: ", "Allows System Administrators and Executive Directors to maintain user roles, schools, programs, directors, and faculty-program assignments in D1 and D2."),
    ("3.0 Coordinate Subsystems and SSO Handoff: ", "Registers subsystems and scoped API keys in D3, toggles program subsystem enablement, issues signed SSO handoff tokens, and ingests subsystem audit events into D9."),
    ("4.0 Manage OBE, Editions and Delegations: ", "Manages OBE versions and curriculum maps in D4, authors curriculum editions, courses, requisites, and cohorts in D5, and configures faculty assignments/delegations in D6."),
    ("5.0 Review, Approve and Lock Curriculum: ", "Processes PD-to-ExD approval submissions in D6 and locks approved editions (D5) and curriculum maps (D4)."),
    ("6.0 Manage CHED CMO Compliance: ", "Ingests CMO catalog feeds and PDFs, stages diffs for administrator publication in D7, and validates edition courses from D5 against CMO minimums."),
    ("7.0 Generate Registrar Docs, Reports and Audit: ", "Generates and stores registrar sheets in D8 and compiles school/central audit and compliance reports from D2, D5, D6, D7, D8, and D9."),
])

# ============================================================================
# 6. DATA FLOW SUMMARY (All 3 Suites)
# ============================================================================
doc.add_heading("Data Flow Summary", 1)
para(
    "The tables below document every data flow in the Combined AMS + CMS, AMS Only, and CMS Only Level 0 Data Flow Diagrams, "
    "specifying each flow's identifier, name, source, destination, and concrete Data Dictionary fields."
)


def write_flow_summary(caption, flows, nodes):
    tab_n[0] += 1
    p = para(f"Table {tab_n[0]}. {caption}", bold=True, size=9.5, space=3)
    p.paragraph_format.keep_with_next = True
    t = doc.add_table(rows=1, cols=5)
    t.style = "Table Grid"
    t.autofit = False
    for i, h in enumerate(["ID", "Data Flow", "Source", "Destination", "Data Elements"]):
        c = t.rows[0].cells[i]
        c.text = ""
        r = c.paragraphs[0].add_run(h)
        r.bold = True
        r.font.size = Pt(8.0)
        r.font.color.rgb = RGBColor(255, 255, 255)
        shade(c, "183666")
    repeat_header(t.rows[0])
    widths = [0.45, 1.35, 1.15, 1.15, 2.6]
    for fid, s, dst, lbl, elems in flows:
        cells = t.add_row().cells
        for i, v in enumerate((fid, lbl, nodes[s], nodes[dst], elems)):
            cells[i].text = ""
            r = cells[i].paragraphs[0].add_run(v)
            r.font.size = Pt(8.0)
    for row in t.rows:
        trPr = row._tr.get_or_add_trPr()
        cs = OxmlElement("w:cantSplit")
        cs.set(qn("w:val"), "true")
        trPr.append(cs)
        for i, w in enumerate(widths):
            row.cells[i].width = Inches(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


write_flow_summary("Data Flow Summary: Combined AMS + CMS (F01 - F73)", COMBINED_FLOWS, COMBINED_NODES)
write_flow_summary("Data Flow Summary: AMS Coordinator Only (A01 - A36)", AMS_FLOWS, AMS_NODES)
write_flow_summary("Data Flow Summary: CMS Core Only (C01 - C40)", CMS_FLOWS, CMS_NODES)

doc.save(OUT_DOCX)
print("Saved:", OUT_DOCX)
