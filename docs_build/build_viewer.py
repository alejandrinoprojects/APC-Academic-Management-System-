"""
Builds docs_build/viewer_data.js from the verified design data and generated SVGs
so docs_build/AMS_CMS_Diagrams_Viewer.html runs completely offline on file://
with inline semantic SVG spotlighting, search, inspector, and Blob downloads.
"""

import json
import os
import re
from data import (
    ALL_TABLES, AMS_FLOWS, AMS_L1_SUITES, AMS_MASTER_DFD, CMS_FLOWS, CMS_L1_SUITES,
    CMS_MASTER_DFD, COMBINED_FLOWS, COMBINED_MASTER_DFD, DD, STORE_TABLE_SUBTITLES,
    TABLE_STORE_IDS, load_all_fks,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DIAG_DIR = os.path.join(BASE_DIR, "diagrams")
OUT_JS = os.path.join(BASE_DIR, "viewer_data.js")

GROUPS = [
    {
        "name": "Master Graphs (All-in-One)",
        "items": [
            ("master/01_master_erd_ams_only", "01. Master ERD: AMS Only (16 Tables)"),
            ("master/02_master_cfd_ams_only", "02. Master CFD: AMS Only"),
            ("master/03_master_dfd_ams_only", "03. Master DFD: AMS Only (12 Subprocesses, D01-D16)"),
            ("master/04_master_erd_cms_only", "04. Master ERD: CMS Only (30 Tables + Refs)"),
            ("master/05_master_cfd_cms_only", "05. Master CFD: CMS Only"),
            ("master/06_master_dfd_cms_only", "06. Master DFD: CMS Only (15 Subprocesses, D17-D46)"),
            ("master/07_master_erd_combined_ams_cms", "07. Master ERD: Combined AMS + CMS (46 Tables)"),
            ("master/08_master_cfd_combined_ams_cms", "08. Master CFD: Combined AMS + CMS"),
            ("master/09_master_dfd_combined_ams_cms", "09. Master DFD: Combined (27 Subprocesses, D01-D46)"),
        ],
    },
    {
        "name": "System Architecture",
        "items": [
            ("architecture/01_arch_overview_three_tier", "01. System Architecture Overview (3-Tier)"),
            ("architecture/02_arch_ams_subsystem_coordination", "02. AMS Subsystem Integration & SSO"),
        ],
    },
    {
        "name": "Database Schema (ERDs)",
        "items": [
            ("erd/01_erd_overview_combined_ams_cms", "01. Overview ERD: Combined (46 Tables)"),
            ("erd/02_erd_overview_ams_only", "02. Overview ERD: AMS Only (16 Tables)"),
            ("erd/03_erd_overview_cms_only", "03. Overview ERD: CMS Only (30 Tables + Refs)"),
            ("erd/04_erd_ams_part1_rbac_sessions_audit", "04. AMS Detail 1: RBAC, Sessions & Audit"),
            ("erd/05_erd_ams_part2_schools_programs_subsystems", "05. AMS Detail 2: Schools, Programs & Subsystems"),
            ("erd/06_erd_cms_part1_obe_versions_items", "06. CMS Detail 1: OBE Versions & Items"),
            ("erd/07_erd_cms_part2_curriculum_maps_alignment", "07. CMS Detail 2: Curriculum Maps & Alignment"),
            ("erd/08_erd_cms_part3_editions_courses_cohorts", "08. CMS Detail 3: Editions, Courses & Cohorts"),
            ("erd/09_erd_cms_part4_delegations_approvals_ched_registrar", "09. CMS Detail 4: Delegations, Approvals & CHED"),
        ],
    },
    {
        "name": "Context Diagrams (CFDs)",
        "items": [
            ("context/01_context_ams_only", "01. Context Diagram: AMS Only"),
            ("context/02_context_cms_only", "02. Context Diagram: CMS Only"),
            ("context/03_context_combined_ams_cms", "03. Context Diagram: Combined AMS + CMS"),
        ],
    },
    {
        "name": "AMS Data Flow Diagrams",
        "items": [
            ("dfd_ams/01_dfd_ams_level0_overview", "01. AMS Level 0 Overview (1.0 - 4.0)"),
            ("dfd_ams/02_dfd_ams_level1_p1_auth_sessions", "02. AMS Level 1: 1.0 Auth & Sessions"),
            ("dfd_ams/03_dfd_ams_level1_p2_rbac_schools_programs", "03. AMS Level 1: 2.0 Schools & Faculty"),
            ("dfd_ams/04_dfd_ams_level1_p3_subsystems_handoff", "04. AMS Level 1: 3.0 Subsystems & SSO"),
            ("dfd_ams/05_dfd_ams_level1_p4_central_audit", "05. AMS Level 1: 4.0 Central Audit Trail"),
        ],
    },
    {
        "name": "CMS Data Flow Diagrams",
        "items": [
            ("dfd_cms/01_dfd_cms_level0_overview", "01. CMS Level 0 Overview (1.0 - 5.0)"),
            ("dfd_cms/02_dfd_cms_level1_p1_obe_maps", "02. CMS Level 1: 1.0 OBE & Maps"),
            ("dfd_cms/03_dfd_cms_level1_p2_editions_courses", "03. CMS Level 1: 2.0 Editions, Courses & CLOs"),
            ("dfd_cms/04_dfd_cms_level1_p3_delegations", "04. CMS Level 1: 3.0 Delegations"),
            ("dfd_cms/05_dfd_cms_level1_p4_approvals_locking", "05. CMS Level 1: 4.0 Approvals & Locking"),
            ("dfd_cms/06_dfd_cms_level1_p5_ched_registrar", "06. CMS Level 1: 5.0 CHED & Registrar"),
        ],
    },
    {
        "name": "Combined Data Flow Diagrams",
        "items": [
            ("dfd_combined/01_dfd_combined_level0_part1_ams_governance", "01. Combined Level 0 Part 1: AMS Governance"),
            ("dfd_combined/02_dfd_combined_level0_part2_cms_authoring_approval", "02. Combined Level 0 Part 2: CMS Authoring"),
            ("dfd_combined/03_dfd_combined_level0_part3_ched_registrar_audit", "03. Combined Level 0 Part 3: CHED & Audit"),
        ],
    },
]


def _strip_xml_decl(svg_txt: str) -> str:
    return re.sub(r"^<\?xml[^>]*\?>\s*", "", svg_txt.strip(), flags=re.IGNORECASE)


def main():
    svgs = {}
    groups_out = []
    for grp in GROUPS:
        items_out = []
        for did, label in grp["items"]:
            svg_path = os.path.join(DIAG_DIR, f"{did}.svg")
            assert os.path.exists(svg_path), f"Missing SVG: {svg_path}"
            with open(svg_path, encoding="utf-8") as f:
                svgs[did] = _strip_xml_decl(f.read())
            items_out.append({
                "id": did,
                "label": label,
                "svg": f"diagrams/{did}.svg",
                "png": f"diagrams/{did}.png",
            })
        groups_out.append({"name": grp["name"], "items": items_out})

    dd_out = {}
    for tbl in ALL_TABLES:
        desc, rows = DD[tbl]
        dd_out[tbl] = {
            "storeId": TABLE_STORE_IDS[tbl],
            "description": desc,
            "columns": [
                {
                    "name": fn,
                    "type": ty,
                    "size": sz,
                    "key": key,
                    "constraints": const,
                    "description": cdesc,
                }
                for fn, ty, sz, key, const, cdesc in rows
            ],
        }

    fks_out = [
        {"from_table": ft, "from_col": fc, "to_table": tt, "to_col": tc}
        for ft, fc, tt, tc in load_all_fks()
    ]

    flows_by_id = {}
    for fid, s, t, lbl, elems in AMS_FLOWS + CMS_FLOWS + COMBINED_FLOWS:
        flows_by_id[fid] = {"id": fid, "src": s, "dst": t, "label": lbl, "elements": elems}
    for suite in AMS_L1_SUITES + CMS_L1_SUITES:
        for fid, s, t, lbl, elems in suite["flows"]:
            flows_by_id[fid] = {"id": fid, "src": s, "dst": t, "label": lbl, "elements": elems}
    for g in (AMS_MASTER_DFD, CMS_MASTER_DFD, COMBINED_MASTER_DFD):
        for fid, s, t, lbl, elems in g["flows"]:
            flows_by_id.setdefault(fid, {"id": fid, "src": s, "dst": t, "label": lbl, "elements": elems})

    l0_store_tables = {}
    for (tag, sid), sub in STORE_TABLE_SUBTITLES.items():
        l0_store_tables[f"{tag}:{sid}"] = [x.strip() for x in sub.split(",") if x.strip()]

    table_to_l1 = {}
    for sub_dir, suites in [("dfd_ams", AMS_L1_SUITES), ("dfd_cms", CMS_L1_SUITES)]:
        for suite in suites:
            did = f"{sub_dir}/{os.path.splitext(suite['fname'])[0]}"
            for k, v in suite["nodes"].items():
                if k.startswith("D") and len(k) == 3 and k[1:].isdigit():
                    tbl = v.split(" ", 1)[1]
                    table_to_l1.setdefault(tbl, did)

    payload = {
        "groups": groups_out,
        "svgs": svgs,
        "dd": dd_out,
        "fks": fks_out,
        "flowsById": flows_by_id,
        "l0StoreTables": l0_store_tables,
        "tableToL1Dfd": table_to_l1,
    }

    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("window.VIEWER_DATA = ")
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=True)
        f.write(";\n")

    size_kb = os.path.getsize(OUT_JS) / 1024.0
    print(f"Wrote {OUT_JS} ({size_kb:.1f} KB, {len(svgs)} SVGs, {len(dd_out)} tables, {len(fks_out)} FKs, {len(flows_by_id)} flows)")


if __name__ == "__main__":
    main()
