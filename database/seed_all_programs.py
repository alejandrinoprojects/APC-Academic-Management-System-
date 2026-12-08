#!/usr/bin/env python3
"""
Multi-School & Multi-Program Database Parity Migration + Seeder
===============================================================
1. Upgrades `cohorts` table to include `program_code` with UNIQUE(program_code, cohort_num).
2. Seeds all 13 other official APC undergraduate programs across all 5 schools
   (SoE, SoCIT, SoM, SoMA, SoA) with the exact same first-class relational data
   as BSCpE:
   - Program Director users (linked via programs.program_director_user_id)
   - Faculty users, faculty_members, and faculty_course_assignments
   - Program-specific PEO/SO definitions, OBE versions (2026 Active + 2027 Draft),
     OBE items, Curriculum Maps, PEO->GA and SO->PEO mappings
   - Program-specific Curriculum Editions (Active 2026, Enrolled cohorts, 2027 Draft),
     program-scoped cohorts, realistic discipline courses, acyclic prerequisite DAGs,
     and course_so_mappings (I/E/D)
   - Program-specific CHED CMO Registry & category benchmarks
   - School-scoped audit log entries
   - All 3 subsystems (CMS, SMS, COURSE) enabled in program_system_types
Idempotent: safe to re-run without duplicating rows.
"""
import hashlib
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "apc_ams.sqlite"
NOW = "2026-12-08 04:00:00"
DEMO_PASS_HASH = "sha256$9a4d27d2e292f6cc$59c6970225b5333887f0f66d8e9845b35f5652b1257c6a6770d0fb664960a1c6"

# Discipline-specific PEO & SO templates
TRACK_TEMPLATES = {
    "engineering": {
        "peos": [
            ("Solutions & Design", "Complex Engineering Solutions", "Apply engineering science and modern design methodologies to develop reliable, cost-effective solutions to complex technical problems."),
            ("Ethics & Sustainability", "Sustainable Engineering Practice", "Demonstrate professional ethics, public safety awareness, and environmental stewardship in engineering projects."),
            ("Lifelong Growth", "Continuous Professional Advancement", "Pursue licensure, advanced studies, and lifelong learning to remain current with emerging engineering standards."),
            ("Leadership & Teams", "Multidisciplinary Leadership", "Lead and collaborate effectively in multidisciplinary engineering teams across local and global industries."),
            ("Communication", "Technical Communication", "Communicate engineering analyses, designs, and project outcomes clearly to technical and non-technical stakeholders."),
        ],
        "sos": [
            ("a", "Engineering Sciences", "Engineering Knowledge", "Apply knowledge of mathematics, physical sciences, and engineering fundamentals to complex engineering problems."),
            ("b", "Investigation", "Experimentation & Data Analysis", "Design and conduct experiments as well as analyze and interpret empirical engineering data."),
            ("c", "Design", "Engineering System Design", "Design systems, components, or processes to meet desired needs within realistic technical, economic, and safety constraints."),
            ("d", "Teamwork", "Multidisciplinary Collaboration", "Function effectively as an individual and as a member or leader in multidisciplinary teams."),
            ("e", "Problem Solving", "Engineering Problem Formulation", "Identify, formulate, and solve complex engineering problems using first principles."),
            ("f", "Ethics", "Professional & Ethical Responsibility", "Apply ethical principles and commit to professional responsibilities and engineering norms."),
            ("g", "Communication", "Effective Engineering Communication", "Communicate effectively on complex engineering activities with the engineering community and society."),
            ("h", "Society & Environment", "Societal & Environmental Impact", "Understand the impact of engineering solutions in a global, economic, environmental, and societal context."),
            ("i", "Lifelong Learning", "Independent & Lifelong Learning", "Recognize the need for and engage in independent and lifelong learning in technological change."),
            ("j", "Contemporary Issues", "Contemporary Engineering Issues", "Apply contextual knowledge to assess societal, health, safety, legal, and cultural issues."),
            ("k", "Modern Tools", "Modern Engineering & IT Tools", "Select and apply appropriate modern engineering, simulation, and IT tools to complex activities."),
            ("l", "Management", "Engineering Project Management", "Demonstrate knowledge and understanding of engineering management principles and economic decision-making."),
            ("m", "Specialization", "Specialized Discipline Practice", "Apply specialized discipline principles to deliver industry-ready engineering systems and infrastructure."),
        ],
    },
    "computing": {
        "peos": [
            ("Computing Innovation", "Applied Computing & Software Excellence", "Design, build, and maintain scalable software, computing, and information systems addressing real-world organizational challenges."),
            ("Ethics & Security", "Ethical & Secure Computing", "Uphold data privacy, cybersecurity, intellectual property, and ethical standards in professional computing practice."),
            ("Lifelong Learning", "Technological Adaptability", "Continuously master emerging computing paradigms, architectures, and industry certifications."),
            ("Leadership & Service", "Collaborative Technical Leadership", "Lead agile cross-functional teams and deliver client-centered digital transformation initiatives."),
        ],
        "sos": [
            ("a", "Computing Knowledge", "Computing Fundamentals", "Apply knowledge of computing, science, and mathematics appropriate to the discipline."),
            ("b", "Problem Analysis", "Complex Computing Problem Analysis", "Analyze complex computing problems and identify and define the computing requirements appropriate to their solution."),
            ("c", "Design & Development", "System & Software Design", "Design, implement, and evaluate computer-based systems, processes, components, or programs to meet desired needs."),
            ("d", "Modern Tools", "Modern Computing Tools", "Use modern computing techniques, frameworks, and tools necessary for professional practice."),
            ("e", "Teamwork", "Agile Team Collaboration", "Function effectively on multidisciplinary teams to accomplish shared computing goals."),
            ("f", "Communication", "Technical & Client Communication", "Communicate effectively with technical and non-technical audiences in written and oral forms."),
            ("g", "Ethics & Security", "Professional, Legal & Ethical Practice", "Understand professional, ethical, legal, security, and social issues and responsibilities in computing."),
            ("h", "Lifelong Learning", "Continuous Computing Growth", "Recognize the need for and engage in continuing professional development and lifelong learning."),
        ],
    },
    "management": {
        "peos": [
            ("Strategic Leadership", "Strategic Business & Financial Leadership", "Lead organizational operations, financial stewardship, and strategic initiatives in competitive Philippine and ASEAN markets."),
            ("Governance & Ethics", "Corporate Governance & Integrity", "Practice accountable, transparent, and ethical decision-making aligned with regulatory and ESG standards."),
            ("Digital Fluency", "Data-Driven Management", "Leverage enterprise analytics, financial technology, and digital platforms to drive measurable business value."),
            ("Entrepreneurship", "Enterprise Growth & Innovation", "Create and scale sustainable business ventures and service innovations that contribute to national development."),
        ],
        "sos": [
            ("a", "Business Core", "Management & Organizational Foundations", "Apply core management, economics, finance, and operational concepts to organizational challenges."),
            ("b", "Analytics", "Quantitative & Financial Analysis", "Analyze business and financial data using statistical, accounting, and analytical tools for sound decisions."),
            ("c", "Strategy", "Strategic Planning & Execution", "Formulate and implement business strategies that respond to market dynamics and global trends."),
            ("d", "Communication", "Executive & Stakeholder Communication", "Present business cases, reports, and negotiations clearly to diverse stakeholders."),
            ("e", "Ethics & Governance", "Ethical & Legal Compliance", "Demonstrate corporate ethics, social responsibility, and compliance with Philippine commercial and regulatory laws."),
            ("f", "Technology", "Enterprise & Business Systems", "Utilize modern ERP, BI, and digital commerce tools to optimize business workflows."),
            ("g", "Teamwork", "Cross-Functional Leadership", "Collaborate and lead effectively across diverse, multicultural workplace teams."),
            ("h", "Lifelong Learning", "Professional Licensure & Growth", "Commit to continuous professional development, industry certifications, and adaptive leadership."),
        ],
    },
    "arts_psych": {
        "peos": [
            ("Creative & Human Insight", "Human-Centered Practice & Innovation", "Apply creative, behavioral, and research-grounded insights to produce meaningful media, cultural, or human-service impact."),
            ("Ethics & Empathy", "Ethical & Inclusive Practice", "Demonstrate cultural sensitivity, ethical integrity, and empathy in serving individuals, communities, and creative audiences."),
            ("Digital Mastery", "Contemporary Methods & Tools", "Integrate modern digital production pipelines or empirical assessment tools into professional practice."),
            ("Collaboration", "Interdisciplinary Collaboration", "Collaborate effectively across creative, research, corporate, and community environments."),
        ],
        "sos": [
            ("a", "Foundations", "Disciplinary Theory & Foundations", "Apply foundational theories, principles, and frameworks of the discipline to contemporary contexts."),
            ("b", "Research & Inquiry", "Research & Critical Analysis", "Design and conduct qualitative, quantitative, or creative research to inform evidence-based outputs."),
            ("c", "Production / Practice", "Applied Studio or Clinical Practice", "Plan, execute, and evaluate professional projects, campaigns, or interventions meeting industry standards."),
            ("d", "Modern Tools", "Contemporary Tools & Technology", "Employ industry-standard digital tools, software, or assessment instruments proficiently."),
            ("e", "Communication", "Visual, Written & Oral Expression", "Communicate complex narratives, research findings, or concepts persuasively across media."),
            ("f", "Ethics & Culture", "Ethical & Cultural Responsibility", "Demonstrate ethical judgment, copyright/client confidentiality, and respect for human diversity."),
            ("g", "Teamwork", "Collaborative Project Delivery", "Work effectively in multidisciplinary production, organizational, or clinical teams."),
            ("h", "Lifelong Learning", "Reflective Professional Growth", "Engage in continuous artistic, scholarly, and professional development."),
        ],
    },
    "architecture": {
        "peos": [
            ("Design Excellence", "Sustainable Architectural Design", "Create functional, culturally grounded, and climate-resilient architectural spaces and built environments."),
            ("Building Tech", "Technical & Regulatory Competence", "Integrate structural, environmental, BIM, and National Building Code standards into constructible designs."),
            ("Ethics & Heritage", "Ethical & Civic Stewardship", "Uphold architectural ethics, heritage conservation, accessibility, and community well-being."),
            ("Practice Leadership", "Project Delivery & Leadership", "Lead interdisciplinary design and construction teams from conceptual design through project completion."),
        ],
        "sos": [
            ("a", "Architectural Design", "Comprehensive Spatial Design", "Formulate architectural design solutions balancing aesthetics, function, site context, and human behavior."),
            ("b", "Building Technology", "Materials, Structures & Construction", "Apply building materials, structural systems, and construction detailing to architectural proposals."),
            ("c", "Environmental Systems", "Tropical & Sustainable Design", "Integrate passive cooling, daylighting, acoustics, and green building principles into designs."),
            ("d", "History & Theory", "Architectural History & Urbanism", "Apply architectural history, theory, and urban planning principles to contextual design."),
            ("e", "BIM & Representation", "Digital Design & BIM Tools", "Communicate architectural designs through CAD, BIM, 3D visualization, and technical contract documents."),
            ("f", "Codes & Practice", "Building Laws & Professional Practice", "Apply Philippine building codes, accessibility laws, and architectural practice standards ethically."),
            ("g", "Research", "Architectural Research & Programming", "Conduct site analysis, architectural programming, and post-occupancy research."),
            ("h", "Collaboration", "Allied Design Collaboration", "Collaborate effectively with engineers, planners, clients, and contractors across project phases."),
        ],
    },
}

# Program definitions with authentic APC undergraduate programs, prefixes, CHED CMOs, and discipline courses
PROGRAMS_SPEC = [
    {
        "code": "BSCE", "school_id": "soe", "prefix": "CE", "years": 4, "track": "engineering",
        "pd_id": "usr-pd-bsce", "pd_email": "pd.bsce@apc.edu.ph", "pd_first": "BSCE", "pd_last": "Program Director", "pd_init": "CE",
        "fac_id": "fac-bsce-1", "fac_uid": "usr-fac-bsce", "fac_email": "faculty.bsce@apc.edu.ph", "fac_first": "Civil Eng", "fac_last": "Faculty 1", "fac_init": "CF",
        "cluster": "Structural & Geotechnical Engineering",
        "cmo_ref": "CHED CMO No. 92, s. 2017", "cmo_id": "cmo-92-2017-bsce",
        "cmo_title": "Policies, Standards and Guidelines for the Bachelor of Science in Civil Engineering (BSCE)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-eng", "Technical", "Basic Engineering & Sciences", 27), ("cat-allied", "Technical", "Allied Engineering", 12), ("cat-core", "Technical", "Civil Engineering Core", 68), ("cat-elec", "Technical", "CE Professional Tracks", 15), ("cat-inst", "Non-Technical", "Institutional (PE/NSTP)", 14)],
        "courses": [
            # (year, term, code, title, cat, lec, lab, prereqs, sos)
            (1, 1, "CALCONE", "Calculus 1", "cat-eng", 3, 0, [], {"a": "I", "e": "I"}),
            (1, 1, "ENGCHEM", "Chemistry for Engineers", "cat-eng", 3, 1, [], {"a": "I", "b": "I"}),
            (1, 1, "CEINTRO", "Civil Engineering Orientation", "cat-core", 2, 0, [], {"f": "I", "g": "I", "h": "I"}),
            (1, 1, "ENGDRAW", "Engineering Drawing and Plans", "cat-eng", 0, 2, [], {"g": "I", "k": "I"}),
            (1, 1, "GETHICS", "Ethics", "cat-gened", 3, 0, [], {"f": "I", "j": "I"}),
            (1, 2, "CALCTWO", "Calculus 2", "cat-eng", 3, 0, ["CALCONE"], {"a": "I", "e": "I"}),
            (1, 2, "PHYENGR", "Physics for Engineers", "cat-eng", 3, 1, ["CALCONE"], {"a": "I", "b": "I"}),
            (1, 2, "CADDFUN", "Computer-Aided Drafting for Civil Engineers", "cat-allied", 0, 2, ["ENGDRAW"], {"k": "I"}),
            (1, 2, "GEOLENG", "Geology for Civil Engineers", "cat-allied", 2, 0, ["ENGCHEM"], {"a": "I", "h": "I"}),
            (1, 3, "DIEQUAT", "Differential Equations", "cat-eng", 3, 0, ["CALCTWO"], {"a": "E", "e": "E"}),
            (1, 3, "STATICS", "Statics of Rigid Bodies", "cat-eng", 3, 0, ["CALCTWO", "PHYENGR"], {"a": "E", "e": "E"}),
            (1, 3, "SURVEY1", "Fundamentals of Surveying", "cat-core", 3, 1, ["CALCONE", "ENGDRAW"], {"b": "E", "k": "E"}),
            (2, 1, "DYNAMCS", "Dynamics of Rigid Bodies", "cat-eng", 2, 0, ["STATICS"], {"a": "E", "e": "E"}),
            (2, 1, "MECHDFB", "Mechanics of Deformable Bodies", "cat-core", 4, 0, ["STATICS"], {"a": "E", "e": "E"}),
            (2, 1, "ENGDATA", "Engineering Data Analysis", "cat-eng", 3, 0, ["CALCTWO"], {"a": "E", "b": "E"}),
            (2, 2, "STRUTHY", "Structural Theory", "cat-core", 3, 1, ["MECHDFB"], {"a": "E", "c": "E", "e": "E"}),
            (2, 2, "CONMATS", "Construction Materials and Testing", "cat-core", 2, 1, ["MECHDFB"], {"b": "E", "h": "E"}),
            (2, 2, "HYDRAUL", "Hydraulics", "cat-core", 4, 1, ["DYNAMCS"], {"a": "E", "b": "E", "e": "E"}),
            (2, 3, "HIGHWAY", "Highway and Railroad Engineering", "cat-core", 3, 0, ["SURVEY1"], {"c": "E", "h": "E"}),
            (2, 3, "GEOTECH", "Geotechnical Engineering (Soil Mechanics)", "cat-core", 3, 1, ["GEOLENG", "MECHDFB"], {"b": "E", "e": "E"}),
            (2, 3, "ENGECON", "Engineering Economics", "cat-allied", 3, 0, ["ENGDATA"], {"l": "E"}),
            (3, 1, "REINCON", "Principles of Reinforced / Prestressed Concrete", "cat-core", 3, 1, ["STRUTHY", "CONMATS"], {"c": "E", "e": "E", "m": "E"}),
            (3, 1, "STEELDS", "Principles of Steel Design", "cat-core", 2, 1, ["STRUTHY"], {"c": "E", "e": "E", "m": "E"}),
            (3, 1, "HYDROLO", "Hydrology", "cat-core", 2, 0, ["HYDRAUL"], {"a": "E", "h": "E"}),
            (3, 2, "CONMETH", "Construction Methods and Project Management", "cat-core", 3, 0, ["ENGECON", "CONMATS"], {"d": "E", "l": "D"}),
            (3, 2, "EARTHQK", "Earthquake Engineering", "cat-elec", 3, 0, ["STRUTHY", "REINCON"], {"c": "D", "h": "D", "m": "D"}),
            (3, 2, "FOUNDTN", "Foundation and Retaining Wall Design", "cat-elec", 3, 0, ["GEOTECH", "REINCON"], {"c": "D", "e": "D", "m": "D"}),
            (3, 3, "CELAWS1", "CE Laws, Ethics and Contracts", "cat-core", 2, 0, ["GETHICS", "CONMETH"], {"f": "D", "j": "D"}),
            (3, 3, "TRANENG", "Principles of Transportation Engineering", "cat-core", 3, 0, ["HIGHWAY"], {"c": "E", "h": "D"}),
            (4, 1, "CEPROJ1", "CE Project 1 (Capstone Design Proposal)", "cat-core", 1, 1, ["REINCON", "STEELDS", "GEOTECH"], {"c": "D", "d": "D", "g": "D", "m": "D"}),
            (4, 1, "BIMSTRU", "Building Information Modeling for Structures", "cat-elec", 2, 1, ["CADDFUN", "REINCON"], {"k": "D", "m": "D"}),
            (4, 2, "CEPROJ2", "CE Project 2 (Capstone Design Implementation)", "cat-core", 1, 2, ["CEPROJ1"], {"c": "D", "d": "D", "g": "D", "l": "D", "m": "D"}),
            (4, 3, "CEINTRN", "Civil Engineering On-the-Job Training / Internship", "cat-inst", 0, 6, ["CEPROJ1", "CELAWS1"], {"d": "D", "f": "D", "i": "D", "m": "D"}),
        ],
    },
    {
        "code": "BSECE", "school_id": "soe", "prefix": "ECE", "years": 4, "track": "engineering",
        "pd_id": "usr-pd-bsece", "pd_email": "pd.bsece@apc.edu.ph", "pd_first": "BSECE", "pd_last": "Program Director", "pd_init": "EC",
        "fac_id": "fac-bsece-1", "fac_uid": "usr-fac-bsece", "fac_email": "faculty.bsece@apc.edu.ph", "fac_first": "Electronics Eng", "fac_last": "Faculty 1", "fac_init": "EF",
        "cluster": "RF Communications & Microelectronics",
        "cmo_ref": "CHED CMO No. 101, s. 2017", "cmo_id": "cmo-101-2017-bsece",
        "cmo_title": "Policies, Standards and Guidelines for the Bachelor of Science in Electronics Engineering (BSECE)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-eng", "Technical", "Basic Engineering & Sciences", 27), ("cat-allied", "Technical", "Allied Engineering", 12), ("cat-core", "Technical", "ECE Professional Core", 66), ("cat-elec", "Technical", "ECE Electives", 12), ("cat-inst", "Non-Technical", "Institutional (PE/NSTP)", 14)],
        "courses": [
            (1, 1, "CALCONE", "Calculus 1", "cat-eng", 3, 0, [], {"a": "I", "e": "I"}),
            (1, 1, "ENGCHEM", "Chemistry for Engineers", "cat-eng", 3, 1, [], {"a": "I", "b": "I"}),
            (1, 1, "PROGLOG", "Computer Programming for Engineers", "cat-allied", 2, 1, [], {"k": "I"}),
            (1, 1, "GETHICS", "Ethics", "cat-gened", 3, 0, [], {"f": "I", "j": "I"}),
            (1, 2, "CALCTWO", "Calculus 2", "cat-eng", 3, 0, ["CALCONE"], {"a": "I", "e": "I"}),
            (1, 2, "PHYENGR", "Physics for Engineers", "cat-eng", 3, 1, ["CALCONE"], {"a": "I", "b": "I"}),
            (1, 2, "PHYSMOD", "Physics 2 (Electromagnetism & Modern Physics)", "cat-eng", 3, 1, ["PHYENGR"], {"a": "I", "e": "I"}),
            (1, 3, "DIEQUAT", "Differential Equations", "cat-eng", 3, 0, ["CALCTWO"], {"a": "E", "e": "E"}),
            (1, 3, "CIRCUI1", "Circuits 1 (DC & AC Analysis)", "cat-core", 3, 1, ["CALCTWO", "PHYENGR"], {"a": "E", "b": "E", "e": "E"}),
            (1, 3, "ADVEMTH", "Advanced Engineering Mathematics for ECE", "cat-eng", 3, 0, ["DIEQUAT"], {"a": "E", "e": "E"}),
            (2, 1, "CIRCUI2", "Circuits 2 (Network Theorems & Polyphase)", "cat-core", 3, 1, ["CIRCUI1", "DIEQUAT"], {"a": "E", "b": "E", "e": "E"}),
            (2, 1, "ELECDEV", "Electronics 1: Electronic Devices and Circuits", "cat-core", 3, 1, ["CIRCUI1"], {"b": "E", "c": "E", "e": "E"}),
            (2, 1, "ELMAGNT", "Electromagnetics", "cat-core", 4, 0, ["PHYSMOD", "ADVEMTH"], {"a": "E", "e": "E"}),
            (2, 2, "ELECSYS", "Electronics 2: Electronic Circuit Analysis and Design", "cat-core", 3, 1, ["ELECDEV", "CIRCUI2"], {"b": "E", "c": "E", "k": "E"}),
            (2, 2, "SIGSPEC", "Signals, Spectra and Signal Processing", "cat-core", 3, 1, ["ADVEMTH"], {"a": "E", "k": "E"}),
            (2, 2, "LOGCIRC", "Logic Circuits and Switching Theory", "cat-core", 3, 1, ["ELECDEV", "PROGLOG"], {"c": "E", "k": "E"}),
            (2, 3, "COMMPRN", "Principles of Communication Systems", "cat-core", 3, 1, ["ELECSYS", "SIGSPEC"], {"a": "E", "b": "E", "m": "E"}),
            (2, 3, "ELECIND", "Electronics 3: Electronic Systems and Design", "cat-core", 3, 1, ["ELECSYS"], {"c": "E", "m": "E"}),
            (2, 3, "ENGECON", "Engineering Economics", "cat-allied", 3, 0, ["CALCTWO"], {"l": "E"}),
            (3, 1, "MODULAT", "Modulation and Coding Techniques", "cat-core", 3, 1, ["COMMPRN"], {"a": "E", "e": "E", "m": "E"}),
            (3, 1, "MICROPR", "Microprocessor & Microcontroller Systems", "cat-core", 3, 1, ["LOGCIRC"], {"c": "E", "k": "D", "m": "E"}),
            (3, 1, "FEEDBK1", "Feedback and Control Systems", "cat-core", 3, 1, ["ADVEMTH", "CIRCUI2"], {"a": "E", "c": "E", "e": "E"}),
            (3, 2, "TRANSMN", "Transmission Media, Antenna Systems and Design", "cat-core", 3, 1, ["ELMAGNT", "MODULAT"], {"c": "D", "e": "D", "m": "D"}),
            (3, 2, "DATACOM", "Data Communications and Networking", "cat-core", 3, 1, ["MODULAT"], {"c": "E", "k": "D"}),
            (3, 2, "VLSIDES", "IC & VLSI Circuit Design", "cat-elec", 3, 0, ["ELECIND", "LOGCIRC"], {"c": "D", "k": "D", "m": "D"}),
            (3, 3, "ECELAWS", "ECE Laws, Contracts, Ethics and Standards", "cat-core", 3, 0, ["GETHICS", "ENGECON"], {"f": "D", "j": "D"}),
            (3, 3, "WIRELES", "Wireless & 5G Mobile Communications", "cat-elec", 3, 0, ["TRANSMN", "DATACOM"], {"c": "D", "i": "D", "m": "D"}),
            (4, 1, "ECEDES1", "ECE Design 1 (Capstone Proposal)", "cat-core", 1, 2, ["MICROPR", "TRANSMN", "ELECIND"], {"c": "D", "d": "D", "g": "D", "m": "D"}),
            (4, 2, "ECEDES2", "ECE Design 2 (Capstone Prototype & Defense)", "cat-core", 1, 2, ["ECEDES1"], {"c": "D", "d": "D", "g": "D", "l": "D", "m": "D"}),
            (4, 3, "ECEINTN", "Electronics Engineering Industry Internship", "cat-inst", 0, 6, ["ECEDES1", "ECELAWS"], {"d": "D", "f": "D", "i": "D", "m": "D"}),
        ],
    },
    {
        "code": "BSCS", "school_id": "socit", "prefix": "CS", "years": 4, "track": "computing",
        "pd_id": "usr-pd-bscs", "pd_email": "pd.bscs@apc.edu.ph", "pd_first": "BSCS", "pd_last": "Program Director", "pd_init": "CS",
        "fac_id": "fac-bscs-1", "fac_uid": "usr-fac-bscs", "fac_email": "faculty.bscs@apc.edu.ph", "fac_first": "Computer Science", "fac_last": "Faculty 1", "fac_init": "SF",
        "cluster": "Algorithms, AI & Software Systems",
        "cmo_ref": "CHED CMO No. 25, s. 2015 (BSCS)", "cmo_id": "cmo-25-2015-bscs",
        "cmo_title": "Revised Policies, Standards and Guidelines for BS Computer Science (BSCS)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-eng", "Technical", "Math & Computing Foundations", 15), ("cat-core", "Technical", "CS Core & Professional Courses", 69), ("cat-elec", "Technical", "CS Electives (AI / Cyber / Systems)", 15), ("cat-inst", "Non-Technical", "Institutional (PE/NSTP/Internship)", 20)],
        "courses": [
            (1, 1, "INTROCS", "Introduction to Computing", "cat-core", 3, 0, [], {"a": "I", "g": "I"}),
            (1, 1, "PROGCOM", "Computer Programming 1", "cat-core", 2, 1, [], {"a": "I", "c": "I", "d": "I"}),
            (1, 1, "DISCMAT", "Discrete Structures 1", "cat-eng", 3, 0, [], {"a": "I", "b": "I"}),
            (1, 1, "GETHICS", "Ethics in Computing and Society", "cat-gened", 3, 0, [], {"g": "I"}),
            (1, 2, "PROGTWO", "Computer Programming 2 (Object-Oriented)", "cat-core", 2, 1, ["PROGCOM"], {"b": "I", "c": "I", "d": "I"}),
            (1, 2, "DISCST2", "Discrete Structures 2", "cat-eng", 3, 0, ["DISCMAT"], {"a": "E", "b": "E"}),
            (1, 2, "LINALGB", "Linear Algebra for Computer Science", "cat-eng", 3, 0, ["DISCMAT"], {"a": "I"}),
            (1, 3, "DATSTRC", "Data Structures and Algorithms", "cat-core", 2, 1, ["PROGTWO", "DISCMAT"], {"a": "E", "b": "E", "c": "E"}),
            (1, 3, "COMPORG", "Architecture and Organization", "cat-core", 3, 0, ["INTROCS"], {"a": "E", "b": "I"}),
            (2, 1, "ALGOCOM", "Algorithms and Complexity", "cat-core", 3, 0, ["DATSTRC", "DISCST2"], {"a": "E", "b": "E"}),
            (2, 1, "INFOMGT", "Information Management & Database Systems", "cat-core", 2, 1, ["DATSTRC"], {"c": "E", "d": "E"}),
            (2, 1, "HCIUSER", "Human-Computer Interaction", "cat-core", 3, 0, ["PROGTWO"], {"c": "E", "f": "E"}),
            (2, 2, "OPERSYS", "Operating Systems", "cat-core", 2, 1, ["DATSTRC", "COMPORG"], {"b": "E", "c": "E"}),
            (2, 2, "SOFTEN1", "Software Engineering 1", "cat-core", 3, 0, ["INFOMGT", "HCIUSER"], {"c": "E", "e": "E", "f": "E"}),
            (2, 2, "AUTOMAT", "Automata Theory and Formal Languages", "cat-core", 3, 0, ["ALGOCOM"], {"a": "E", "b": "E"}),
            (2, 3, "NETWRKS", "Networks and Communications", "cat-core", 2, 1, ["OPERSYS"], {"c": "E", "d": "E"}),
            (2, 3, "SOFTEN2", "Software Engineering 2", "cat-core", 2, 1, ["SOFTEN1"], {"c": "D", "d": "E", "e": "D"}),
            (2, 3, "PROGLNG", "Programming Languages & Compilers", "cat-core", 3, 0, ["AUTOMAT"], {"a": "E", "c": "E"}),
            (3, 1, "INFOSEC", "Information Assurance and Security", "cat-core", 3, 0, ["NETWRKS", "INFOMGT"], {"b": "E", "g": "D"}),
            (3, 1, "INTELLS", "Intelligent Systems (Artificial Intelligence)", "cat-core", 3, 0, ["ALGOCOM", "LINALGB"], {"a": "D", "b": "D", "c": "E"}),
            (3, 1, "MACHLRN", "Machine Learning & Deep Learning", "cat-elec", 2, 1, ["INTELLS", "LINALGB"], {"b": "D", "c": "D", "d": "D"}),
            (3, 2, "DISTCMP", "Parallel and Distributed Computing", "cat-elec", 3, 0, ["OPERSYS", "NETWRKS"], {"b": "D", "c": "D"}),
            (3, 2, "CLOUDNV", "Cloud-Native Software Architecture", "cat-elec", 2, 1, ["SOFTEN2", "NETWRKS"], {"c": "D", "d": "D"}),
            (3, 3, "SOCPROF", "Social Issues and Professional Practice", "cat-core", 3, 0, ["GETHICS", "INFOSEC"], {"f": "D", "g": "D", "h": "D"}),
            (4, 1, "CSTHES1", "CS Thesis Writing 1", "cat-core", 3, 0, ["ALGOCOM", "INTELLS", "SOFTEN2"], {"b": "D", "c": "D", "f": "D", "h": "D"}),
            (4, 2, "CSTHES2", "CS Thesis Writing 2 & Defense", "cat-core", 3, 0, ["CSTHES1"], {"b": "D", "c": "D", "e": "D", "f": "D", "h": "D"}),
            (4, 3, "CSINTRN", "Industry Immersion / CS Practicum", "cat-inst", 0, 6, ["CSTHES1", "SOCPROF"], {"e": "D", "f": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSIT", "school_id": "socit", "prefix": "IT", "years": 4, "track": "computing",
        "pd_id": "usr-pd-bsit", "pd_email": "pd.bsit@apc.edu.ph", "pd_first": "BSIT", "pd_last": "Program Director", "pd_init": "IT",
        "fac_id": "fac-bsit-1", "fac_uid": "usr-fac-bsit", "fac_email": "faculty.bsit@apc.edu.ph", "fac_first": "Info Tech", "fac_last": "Faculty 1", "fac_init": "IF",
        "cluster": "Cloud Infrastructure, Web & Cybersecurity",
        "cmo_ref": "CHED CMO No. 25, s. 2015 (BSIT)", "cmo_id": "cmo-25-2015-bsit",
        "cmo_title": "Revised Policies, Standards and Guidelines for BS Information Technology (BSIT)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-core", "Technical", "IT Core & Professional Courses", 75), ("cat-elec", "Technical", "IT Specialization Electives", 15), ("cat-inst", "Non-Technical", "Institutional (PE/NSTP/Practicum)", 20)],
        "courses": [
            (1, 1, "INTROIT", "Introduction to Computing & IT Infrastructure", "cat-core", 3, 0, [], {"a": "I", "g": "I"}),
            (1, 1, "ITPROG1", "Computer Programming 1", "cat-core", 2, 1, [], {"a": "I", "c": "I", "d": "I"}),
            (1, 1, "WEBPROG", "Web Design & Front-End Development", "cat-core", 2, 1, [], {"c": "I", "d": "I"}),
            (1, 1, "GETHICS", "Ethics", "cat-gened", 3, 0, [], {"g": "I"}),
            (1, 2, "ITPROG2", "Computer Programming 2", "cat-core", 2, 1, ["ITPROG1"], {"b": "I", "c": "I", "d": "I"}),
            (1, 2, "HCIUXUI", "Introduction to Human-Computer Interaction", "cat-core", 3, 0, ["WEBPROG"], {"c": "I", "f": "I"}),
            (1, 3, "DATSTRC", "Data Structures and Algorithms", "cat-core", 2, 1, ["ITPROG2"], {"a": "E", "b": "E"}),
            (1, 3, "INFOMGT", "Information Management", "cat-core", 2, 1, ["ITPROG2"], {"b": "E", "c": "E"}),
            (2, 1, "NETWRK1", "Networking 1 (Routing & Switching)", "cat-core", 2, 1, ["INTROIT"], {"b": "E", "d": "E"}),
            (2, 1, "DBADMIN", "Database Administration & SQL Systems", "cat-core", 2, 1, ["INFOMGT"], {"c": "E", "d": "E"}),
            (2, 1, "INTEGPR", "Integrative Programming and Technologies", "cat-core", 2, 1, ["DATSTRC", "WEBPROG"], {"c": "E", "d": "E"}),
            (2, 2, "NETWRK2", "Networking 2 (Enterprise & Wireless)", "cat-core", 2, 1, ["NETWRK1"], {"c": "E", "d": "E"}),
            (2, 2, "SYSINT1", "Systems Integration and Architecture 1", "cat-core", 3, 0, ["INTEGPR", "DBADMIN"], {"b": "E", "c": "E", "e": "E"}),
            (2, 3, "INFOAS1", "Information Assurance and Security 1", "cat-core", 3, 0, ["NETWRK2", "DBADMIN"], {"b": "E", "g": "E"}),
            (2, 3, "MOBDEV1", "Mobile Application Development", "cat-elec", 2, 1, ["INTEGPR", "HCIUXUI"], {"c": "E", "d": "E"}),
            (3, 1, "SYSADMN", "Systems Administration and Maintenance", "cat-core", 2, 1, ["NETWRK2", "SYSINT1"], {"c": "D", "d": "D"}),
            (3, 1, "INFOAS2", "Information Assurance and Security 2 (SOC & PenTest)", "cat-core", 2, 1, ["INFOAS1"], {"b": "D", "d": "D", "g": "D"}),
            (3, 2, "CLOUDOP", "Cloud Computing & DevOps Engineering", "cat-elec", 2, 1, ["SYSADMN"], {"c": "D", "d": "D"}),
            (3, 2, "ITPRJMG", "IT Project Management & Agile Delivery", "cat-core", 3, 0, ["SYSINT1"], {"e": "D", "f": "D"}),
            (3, 3, "ENTARCH", "Enterprise Systems & Service Management", "cat-elec", 3, 0, ["ITPRJMG", "CLOUDOP"], {"b": "D", "f": "D"}),
            (4, 1, "ITCAPS1", "IT Capstone Project and Research 1", "cat-core", 3, 0, ["SYSINT1", "ITPRJMG", "INFOAS2"], {"b": "D", "c": "D", "e": "D", "f": "D"}),
            (4, 2, "ITCAPS2", "IT Capstone Project and Research 2", "cat-core", 3, 0, ["ITCAPS1"], {"b": "D", "c": "D", "e": "D", "f": "D", "h": "D"}),
            (4, 3, "ITINTRN", "IT Industry Immersion / Practicum", "cat-inst", 0, 6, ["ITCAPS1"], {"e": "D", "f": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "ACT", "school_id": "socit", "prefix": "ACT", "years": 2, "track": "computing",
        "pd_id": "usr-pd-act", "pd_email": "pd.act@apc.edu.ph", "pd_first": "ACT", "pd_last": "Program Director", "pd_init": "AC",
        "fac_id": "fac-act-1", "fac_uid": "usr-fac-act", "fac_email": "faculty.act@apc.edu.ph", "fac_first": "ACT", "fac_last": "Faculty 1", "fac_init": "AF",
        "cluster": "Technical Support & Application Development",
        "cmo_ref": "CHED CMO No. 25, s. 2015 (ACT)", "cmo_id": "cmo-25-2015-act",
        "cmo_title": "Associate in Computer Technology (2-Year Ladderized Computing Track)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 18), ("cat-core", "Technical", "ACT Computing Core", 45), ("cat-elec", "Technical", "Applied Tech Electives", 9), ("cat-inst", "Non-Technical", "Institutional & Practicum", 10)],
        "courses": [
            (1, 1, "ACTCOMP", "Computing Fundamentals & Productivity", "cat-core", 2, 1, [], {"a": "I", "d": "I"}),
            (1, 1, "ACTPRG1", "Programming Logic and Fundamentals", "cat-core", 2, 1, [], {"a": "I", "c": "I"}),
            (1, 1, "ACTHARD", "PC Hardware, Assembly & Diagnostics", "cat-core", 1, 2, [], {"b": "I", "d": "I"}),
            (1, 2, "ACTPRG2", "Object-Oriented Application Programming", "cat-core", 2, 1, ["ACTPRG1"], {"b": "E", "c": "E"}),
            (1, 2, "ACTWEB1", "Responsive Web Development", "cat-core", 2, 1, ["ACTCOMP"], {"c": "E", "d": "E"}),
            (1, 3, "ACTDBAS", "Database Systems & SQL Fundamentals", "cat-core", 2, 1, ["ACTPRG2"], {"b": "E", "c": "E"}),
            (1, 3, "ACTNET1", "Computer Networks & Helpdesk Operations", "cat-core", 2, 1, ["ACTHARD"], {"d": "E", "f": "E"}),
            (2, 1, "ACTWEB2", "Full-Stack Web Applications", "cat-core", 2, 1, ["ACTWEB1", "ACTDBAS"], {"c": "D", "d": "D"}),
            (2, 1, "ACTSECU", "Cybersecurity & System Hardening", "cat-elec", 3, 0, ["ACTNET1"], {"g": "D", "d": "D"}),
            (2, 2, "ACTPROJ", "ACT Applied Software Capstone", "cat-core", 1, 2, ["ACTWEB2", "ACTDBAS"], {"c": "D", "e": "D", "f": "D"}),
            (2, 3, "ACTPRAC", "Computer Technology Industry Practicum", "cat-inst", 0, 6, ["ACTPROJ"], {"e": "D", "f": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSBA", "school_id": "som", "prefix": "BA", "years": 4, "track": "management",
        "pd_id": "usr-pd-bsba", "pd_email": "pd.bsba@apc.edu.ph", "pd_first": "BSBA", "pd_last": "Program Director", "pd_init": "BA",
        "fac_id": "fac-bsba-1", "fac_uid": "usr-fac-bsba", "fac_email": "faculty.bsba@apc.edu.ph", "fac_first": "Business Admin", "fac_last": "Faculty 1", "fac_init": "BF",
        "cluster": "Marketing, Operations & Strategy",
        "cmo_ref": "CHED CMO No. 17, s. 2017", "cmo_id": "cmo-17-2017-bsba",
        "cmo_title": "Revised Policies, Standards and Guidelines for BS Business Administration (BSBA)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-allied", "Technical", "Business & Management Core", 24), ("cat-core", "Technical", "BSBA Professional Core", 54), ("cat-elec", "Technical", "Marketing & Operations Electives", 15), ("cat-inst", "Non-Technical", "Institutional & Internship", 18)],
        "courses": [
            (1, 1, "BAMGT01", "Principles of Management & Organization", "cat-allied", 3, 0, [], {"a": "I", "g": "I"}),
            (1, 1, "BAACCT1", "Financial Accounting and Reporting", "cat-allied", 3, 0, [], {"a": "I", "b": "I"}),
            (1, 1, "BAECON1", "Basic Microeconomics", "cat-allied", 3, 0, [], {"a": "I", "b": "I"}),
            (1, 2, "BAMKTG1", "Principles of Marketing", "cat-core", 3, 0, ["BAMGT01"], {"a": "I", "d": "I"}),
            (1, 2, "BALAW01", "Obligations and Contracts (Business Law)", "cat-core", 3, 0, [], {"e": "I"}),
            (1, 3, "BASTAT1", "Business Statistics & Data Literacy", "cat-allied", 3, 0, ["BAECON1"], {"b": "E", "f": "I"}),
            (1, 3, "BAHRM01", "Human Resource Management", "cat-core", 3, 0, ["BAMGT01"], {"e": "E", "g": "E"}),
            (2, 1, "BAFIN01", "Financial Management", "cat-core", 3, 0, ["BAACCT1", "BASTAT1"], {"b": "E", "c": "E"}),
            (2, 1, "BAOPER1", "Operations & Supply Chain Management", "cat-core", 3, 0, ["BAMGT01", "BASTAT1"], {"a": "E", "b": "E"}),
            (2, 2, "BADIGMK", "Digital Marketing & E-Commerce Strategy", "cat-elec", 3, 0, ["BAMKTG1"], {"c": "E", "d": "E", "f": "E"}),
            (2, 2, "BAITERP", "Enterprise Resource Planning & Business Systems", "cat-core", 2, 1, ["BAOPER1"], {"f": "E", "b": "E"}),
            (2, 3, "BATAX01", "Income & Business Taxation", "cat-core", 3, 0, ["BAACCT1", "BALAW01"], {"b": "E", "e": "E"}),
            (3, 1, "BARESCH", "Business Research Methods", "cat-core", 3, 0, ["BASTAT1", "BAMKTG1"], {"b": "D", "d": "E"}),
            (3, 1, "BAINTLB", "International Business and Trade", "cat-core", 3, 0, ["BAECON1", "BAOPER1"], {"c": "E", "e": "E"}),
            (3, 2, "BAPROJM", "Business Analytics & Decision Modeling", "cat-elec", 3, 0, ["BASTAT1", "BAITERP"], {"b": "D", "f": "D"}),
            (3, 3, "BAETHIC", "Good Governance & Social Responsibility", "cat-core", 3, 0, ["BALAW01"], {"e": "D", "g": "D"}),
            (4, 1, "BASTRAT", "Strategic Management & Business Policy", "cat-core", 3, 0, ["BAFIN01", "BAOPER1", "BAMKTG1"], {"c": "D", "d": "D", "g": "D"}),
            (4, 2, "BAFEAS1", "Feasibility Study & Enterprise Capstone", "cat-core", 3, 0, ["BARESCH", "BASTRAT"], {"b": "D", "c": "D", "d": "D", "h": "D"}),
            (4, 3, "BAINTRN", "Business Administration Corporate Internship", "cat-inst", 0, 6, ["BASTRAT", "BAETHIC"], {"d": "D", "e": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSA", "school_id": "som", "prefix": "BSA", "years": 4, "track": "management",
        "pd_id": "usr-pd-bsa", "pd_email": "pd.bsa@apc.edu.ph", "pd_first": "BSA", "pd_last": "Program Director", "pd_init": "SA",
        "fac_id": "fac-bsa-1", "fac_uid": "usr-fac-bsa", "fac_email": "faculty.bsa@apc.edu.ph", "fac_first": "Accountancy", "fac_last": "Faculty 1", "fac_init": "AF",
        "cluster": "Financial Reporting, Audit & Taxation",
        "cmo_ref": "CHED CMO No. 27, s. 2017", "cmo_id": "cmo-27-2017-bsa",
        "cmo_title": "Revised Policies, Standards and Guidelines for BS Accountancy (BSA)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-allied", "Technical", "Business & Economics Core", 21), ("cat-core", "Technical", "Accountancy Core & Audit", 84), ("cat-elec", "Technical", "Accounting Information Systems", 12), ("cat-inst", "Non-Technical", "Institutional & Internship", 18)],
        "courses": [
            (1, 1, "FARACC1", "Financial Accounting and Reporting", "cat-core", 6, 0, [], {"a": "I", "b": "I"}),
            (1, 1, "CONFRMK", "Conceptual Framework and Accounting Standards", "cat-core", 3, 0, [], {"a": "I", "e": "I"}),
            (1, 1, "BSALAW1", "Law on Obligations and Contracts", "cat-allied", 3, 0, [], {"e": "I"}),
            (1, 2, "INTACC1", "Intermediate Accounting 1", "cat-core", 3, 0, ["FARACC1", "CONFRMK"], {"b": "E", "e": "I"}),
            (1, 2, "COSTACC", "Cost Accounting and Control", "cat-core", 3, 0, ["FARACC1"], {"a": "E", "b": "E"}),
            (1, 3, "INTACC2", "Intermediate Accounting 2", "cat-core", 3, 0, ["INTACC1"], {"b": "E"}),
            (1, 3, "BSALAW2", "Regulatory Framework for Business Transactions", "cat-core", 3, 0, ["BSALAW1"], {"e": "E"}),
            (2, 1, "INTACC3", "Intermediate Accounting 3", "cat-core", 3, 0, ["INTACC2"], {"b": "E", "d": "E"}),
            (2, 1, "MGTACC1", "Strategic Cost & Management Accounting", "cat-core", 3, 0, ["COSTACC"], {"b": "E", "c": "E"}),
            (2, 2, "TAXINC1", "Income Taxation", "cat-core", 3, 0, ["INTACC1", "BSALAW2"], {"b": "E", "e": "E"}),
            (2, 2, "AISYS01", "Accounting Information Systems & ERP", "cat-elec", 3, 0, ["INTACC2"], {"f": "E", "b": "E"}),
            (2, 3, "AFARAC1", "Accounting for Special Transactions", "cat-core", 3, 0, ["INTACC3"], {"b": "D", "e": "E"}),
            (2, 3, "TAXBUS2", "Business and Transfer Taxation", "cat-core", 3, 0, ["TAXINC1"], {"b": "D", "e": "D"}),
            (3, 1, "AUDIT01", "Auditing and Assurance Principles", "cat-core", 3, 0, ["INTACC3", "AISYS01"], {"b": "D", "e": "D"}),
            (3, 1, "AFARAC2", "Accounting for Business Combinations", "cat-core", 3, 0, ["AFARAC1"], {"b": "D"}),
            (3, 2, "AUDIT02", "Auditing and Assurance: Concepts & Applications", "cat-core", 6, 0, ["AUDIT01", "AFARAC2"], {"b": "D", "d": "D", "e": "D"}),
            (3, 3, "GOVNPRO", "Accounting for Government & Non-Profit Orgs", "cat-core", 3, 0, ["INTACC3"], {"e": "D"}),
            (4, 1, "CPAREV1", "Integrated Accounting & Audit Synthesis 1", "cat-core", 6, 0, ["AUDIT02", "TAXBUS2"], {"b": "D", "c": "D", "h": "D"}),
            (4, 2, "CPAREV2", "Integrated Accounting & Audit Synthesis 2", "cat-core", 6, 0, ["CPAREV1"], {"b": "D", "d": "D", "e": "D", "h": "D"}),
            (4, 3, "BSAINTR", "Public Accounting & Audit Firm Internship", "cat-inst", 0, 6, ["AUDIT02"], {"d": "D", "e": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSFM", "school_id": "som", "prefix": "FM", "years": 4, "track": "management",
        "pd_id": "usr-pd-bsfm", "pd_email": "pd.bsfm@apc.edu.ph", "pd_first": "BSFM", "pd_last": "Program Director", "pd_init": "FM",
        "fac_id": "fac-bsfm-1", "fac_uid": "usr-fac-bsfm", "fac_email": "faculty.bsfm@apc.edu.ph", "fac_first": "Finance", "fac_last": "Faculty 1", "fac_init": "FF",
        "cluster": "Corporate Finance, Banking & Capital Markets",
        "cmo_ref": "CHED CMO No. 17, s. 2017 (FM)", "cmo_id": "cmo-17-2017-bsfm",
        "cmo_title": "BS Finance Management Curricular Standards",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-allied", "Technical", "Business & Accounting Core", 24), ("cat-core", "Technical", "Finance Management Core", 54), ("cat-elec", "Technical", "FinTech & Treasury Electives", 15), ("cat-inst", "Non-Technical", "Institutional & Internship", 18)],
        "courses": [
            (1, 1, "FMACCT1", "Financial Accounting for Finance Managers", "cat-allied", 3, 0, [], {"a": "I", "b": "I"}),
            (1, 1, "FMECON1", "Microeconomics & Market Behavior", "cat-allied", 3, 0, [], {"a": "I", "b": "I"}),
            (1, 2, "FMMACRO", "Macroeconomics & Monetary Policy", "cat-allied", 3, 0, ["FMECON1"], {"a": "E", "b": "E"}),
            (1, 2, "FMSTAT1", "Quantitative Methods in Finance", "cat-core", 3, 0, ["FMACCT1"], {"b": "E", "f": "I"}),
            (1, 3, "FMFINM1", "Corporate Financial Management", "cat-core", 3, 0, ["FMACCT1", "FMSTAT1"], {"a": "E", "b": "E"}),
            (2, 1, "FMFSAN1", "Financial Statement Analysis & Valuation", "cat-core", 3, 0, ["FMFINM1"], {"b": "E", "c": "E"}),
            (2, 1, "FMBANK1", "Banking and Financial Institutions", "cat-core", 3, 0, ["FMMACRO"], {"a": "E", "e": "E"}),
            (2, 2, "FMCAPM1", "Capital Markets & Fixed Income Securities", "cat-core", 3, 0, ["FMFSAN1", "FMBANK1"], {"b": "E", "c": "E"}),
            (2, 3, "FMINVS1", "Investment & Portfolio Management", "cat-core", 3, 0, ["FMCAPM1"], {"b": "D", "c": "E"}),
            (3, 1, "FMCRED1", "Credit, Treasury and Risk Management", "cat-core", 3, 0, ["FMFINM1", "FMBANK1"], {"b": "D", "e": "D"}),
            (3, 2, "FMFINTK", "Financial Technology & Digital Payments", "cat-elec", 3, 0, ["FMCAPM1"], {"c": "D", "f": "D"}),
            (3, 3, "FMINTLF", "International Finance & FX Risk", "cat-core", 3, 0, ["FMINVS1", "FMCRED1"], {"b": "D", "c": "D"}),
            (4, 1, "FMMODEL", "Financial Modeling & Equity Research", "cat-elec", 3, 0, ["FMFSAN1", "FMINVS1"], {"b": "D", "d": "D", "f": "D"}),
            (4, 2, "FMCAPS1", "Finance Capstone & Investment Case Defense", "cat-core", 3, 0, ["FMMODEL", "FMINTLF"], {"b": "D", "c": "D", "d": "D", "h": "D"}),
            (4, 3, "FMINTRN", "Banking & Corporate Finance Internship", "cat-inst", 0, 6, ["FMCRED1"], {"d": "D", "e": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSTM", "school_id": "som", "prefix": "TM", "years": 4, "track": "management",
        "pd_id": "usr-pd-bstm", "pd_email": "pd.bstm@apc.edu.ph", "pd_first": "BSTM", "pd_last": "Program Director", "pd_init": "TM",
        "fac_id": "fac-bstm-1", "fac_uid": "usr-fac-bstm", "fac_email": "faculty.bstm@apc.edu.ph", "fac_first": "Tourism Mgmt", "fac_last": "Faculty 1", "fac_init": "TF",
        "cluster": "Hospitality, Sustainable Tourism & Events",
        "cmo_ref": "CHED CMO No. 62, s. 2017", "cmo_id": "cmo-62-2017-bstm",
        "cmo_title": "Policies, Standards and Guidelines for BS Tourism Management (BSTM)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-allied", "Technical", "Business & Hospitality Core", 21), ("cat-core", "Technical", "Tourism Management Core", 57), ("cat-elec", "Technical", "MICE & Aviation Electives", 15), ("cat-inst", "Non-Technical", "Institutional & Practicum", 18)],
        "courses": [
            (1, 1, "TMMACRO", "Macro Perspective of Tourism and Hospitality", "cat-core", 3, 0, [], {"a": "I", "e": "I"}),
            (1, 1, "TMGEO01", "Philippine Culture and Tourism Geography", "cat-core", 3, 0, [], {"a": "I", "d": "I"}),
            (1, 2, "TMGLOBE", "Global Culture and Tourism Geography", "cat-core", 3, 0, ["TMGEO01"], {"a": "E", "g": "I"}),
            (1, 2, "TMRISKS", "Risk Management Applied to Safety & Sanitation", "cat-core", 3, 0, ["TMMACRO"], {"e": "E"}),
            (1, 3, "TMQUAL1", "Quality Service Management in Tourism", "cat-allied", 3, 0, ["TMMACRO"], {"a": "E", "d": "E"}),
            (2, 1, "TMTRANS", "Transportation & Aviation Operations", "cat-core", 3, 0, ["TMGLOBE"], {"a": "E", "f": "E"}),
            (2, 1, "TMTRAVL", "Tour and Travel Management (GDS Systems)", "cat-core", 2, 1, ["TMGLOBE"], {"c": "E", "f": "E"}),
            (2, 2, "TMMICE1", "Introduction to MICE & Events Management", "cat-elec", 3, 0, ["TMQUAL1"], {"c": "E", "d": "E", "g": "E"}),
            (2, 3, "TMSUSTN", "Sustainable Tourism Development", "cat-core", 3, 0, ["TMMACRO", "TMGLOBE"], {"c": "E", "e": "D"}),
            (3, 1, "TMMKTG1", "Tourism Marketing & Digital Distribution", "cat-core", 3, 0, ["TMTRAVL"], {"c": "D", "d": "D", "f": "D"}),
            (3, 2, "TMPLAN1", "Tourism Policy Planning and Development", "cat-core", 3, 0, ["TMSUSTN"], {"b": "D", "c": "D", "e": "D"}),
            (3, 3, "TMLAW01", "Legal Aspects in Tourism and Hospitality", "cat-core", 3, 0, ["TMRISKS"], {"e": "D"}),
            (4, 1, "TMRESCH", "Research in Tourism & Destination Analytics", "cat-core", 3, 0, ["TMPLAN1"], {"b": "D", "d": "D", "h": "D"}),
            (4, 2, "TMSTRAT", "Strategic Management in Tourism & Hospitality", "cat-core", 3, 0, ["TMPLAN1", "TMMKTG1"], {"c": "D", "d": "D", "g": "D"}),
            (4, 3, "TMINTRN", "Tourism & Hospitality Industry Practicum", "cat-inst", 0, 6, ["TMLAW01", "TMQUAL1"], {"d": "D", "e": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSMA", "school_id": "som", "prefix": "MA", "years": 4, "track": "management",
        "pd_id": "usr-pd-bsma", "pd_email": "pd.bsma@apc.edu.ph", "pd_first": "BSMA", "pd_last": "Program Director", "pd_init": "MA",
        "fac_id": "fac-bsma-1", "fac_uid": "usr-fac-bsma", "fac_email": "faculty.bsma@apc.edu.ph", "fac_first": "Mgmt Accounting", "fac_last": "Faculty 1", "fac_init": "MF",
        "cluster": "Cost Control, Advisory & CMA Analytics",
        "cmo_ref": "CHED CMO No. 28, s. 2017", "cmo_id": "cmo-28-2017-bsma",
        "cmo_title": "Policies, Standards and Guidelines for BS Management Accounting (BSMA)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-allied", "Technical", "Business & Economics Core", 21), ("cat-core", "Technical", "Management Accounting Core", 72), ("cat-elec", "Technical", "Advisory & BI Electives", 12), ("cat-inst", "Non-Technical", "Institutional & Internship", 18)],
        "courses": [
            (1, 1, "MAFAR01", "Financial Accounting and Reporting", "cat-core", 6, 0, [], {"a": "I", "b": "I"}),
            (1, 1, "MACONF1", "Conceptual Framework & Accounting Standards", "cat-core", 3, 0, [], {"a": "I", "e": "I"}),
            (1, 2, "MAINT01", "Intermediate Accounting 1", "cat-core", 3, 0, ["MAFAR01", "MACONF1"], {"b": "E"}),
            (1, 2, "MACOST1", "Cost Accounting and Control", "cat-core", 3, 0, ["MAFAR01"], {"a": "E", "b": "E"}),
            (1, 3, "MAINT02", "Intermediate Accounting 2", "cat-core", 3, 0, ["MAINT01"], {"b": "E"}),
            (2, 1, "MASTRAT", "Strategic Cost Management", "cat-core", 3, 0, ["MACOST1"], {"b": "E", "c": "E"}),
            (2, 1, "MATAX01", "Income & Business Taxation", "cat-core", 3, 0, ["MAINT01"], {"b": "E", "e": "E"}),
            (2, 2, "MAFINM1", "Financial Management & Capital Budgeting", "cat-core", 3, 0, ["MAINT02", "MACOST1"], {"b": "E", "c": "E"}),
            (2, 3, "MAERP01", "Accounting Information Systems & Analytics", "cat-elec", 3, 0, ["MAINT02"], {"f": "E", "b": "E"}),
            (3, 1, "MAMGTS1", "Management Science & Decision Analysis", "cat-core", 3, 0, ["MASTRAT"], {"b": "D", "c": "D"}),
            (3, 2, "MAADVS1", "Management Advisory Services", "cat-core", 6, 0, ["MAMGTS1", "MAFINM1"], {"b": "D", "c": "D", "d": "D"}),
            (3, 3, "MAGOVRN", "Governance, Risk Management & Internal Control", "cat-core", 3, 0, ["MAERP01"], {"e": "D", "c": "D"}),
            (4, 1, "MACMA01", "Performance Management & CMA Synthesis", "cat-core", 6, 0, ["MAADVS1", "MAGOVRN"], {"b": "D", "c": "D", "d": "D", "h": "D"}),
            (4, 2, "MACAPS1", "Enterprise Cost & Advisory Capstone", "cat-core", 3, 0, ["MACMA01"], {"b": "D", "c": "D", "d": "D", "f": "D"}),
            (4, 3, "MAINTRN", "Management Accounting Corporate Internship", "cat-inst", 0, 6, ["MAADVS1"], {"d": "D", "e": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BMMA", "school_id": "soma", "prefix": "MMA", "years": 4, "track": "arts_psych",
        "pd_id": "usr-pd-bmma", "pd_email": "pd.bmma@apc.edu.ph", "pd_first": "BMMA", "pd_last": "Program Director", "pd_init": "MM",
        "fac_id": "fac-bmma-1", "fac_uid": "usr-fac-bmma", "fac_email": "faculty.bmma@apc.edu.ph", "fac_first": "Multimedia Arts", "fac_last": "Faculty 1", "fac_init": "MF",
        "cluster": "Animation, Film, Interactive Media & Visual Design",
        "cmo_ref": "CHED CMO No. 51, s. 2017", "cmo_id": "cmo-51-2017-bmma",
        "cmo_title": "Policies, Standards and Guidelines for Bachelor of Multimedia Arts (BMMA)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-core", "Technical", "Multimedia Arts Core & Studio", 69), ("cat-elec", "Technical", "Animation / Film / UX Electives", 15), ("cat-inst", "Non-Technical", "Institutional & Internship", 18)],
        "courses": [
            (1, 1, "MMADRAW", "Drawing 1 (Visual Fundamentals & Anatomy)", "cat-core", 1, 2, [], {"a": "I", "c": "I"}),
            (1, 1, "MMAELMD", "Elements and Principles of Design", "cat-core", 2, 1, [], {"a": "I", "e": "I"}),
            (1, 1, "MMAHIST", "History of Graphic Design & New Media", "cat-core", 3, 0, [], {"a": "I", "f": "I"}),
            (1, 2, "MMACOLR", "Color Theory & Digital Illustration", "cat-core", 1, 2, ["MMADRAW", "MMAELMD"], {"c": "I", "d": "I"}),
            (1, 2, "MMATYPO", "Typography and Layout Systems", "cat-core", 1, 2, ["MMAELMD"], {"c": "E", "d": "E", "e": "E"}),
            (1, 3, "MMAPHOT", "Digital Photography & Lighting", "cat-core", 1, 2, ["MMAELMD"], {"c": "E", "d": "E"}),
            (1, 3, "MMASOUN", "Digital Sound Production & Scoring", "cat-core", 1, 2, [], {"c": "E", "d": "E"}),
            (2, 1, "MMAANIM", "2D Animation & Motion Graphics", "cat-core", 1, 2, ["MMACOLR", "MMATYPO"], {"c": "E", "d": "E", "e": "E"}),
            (2, 1, "MMAVIDE", "Digital Film & Video Production", "cat-core", 1, 2, ["MMAPHOT", "MMASOUN"], {"c": "E", "g": "E"}),
            (2, 2, "MMA3DMD", "3D Modeling, Texturing & Rendering", "cat-core", 1, 2, ["MMADRAW", "MMAANIM"], {"c": "E", "d": "D"}),
            (2, 2, "MMAUXUI", "Interactive Media & UI/UX Prototyping", "cat-elec", 2, 1, ["MMATYPO"], {"b": "E", "c": "E", "d": "E"}),
            (2, 3, "MMABRAN", "Brand Identity & Advertising Campaigns", "cat-core", 2, 1, ["MMATYPO", "MMAPHOT"], {"c": "D", "e": "D"}),
            (3, 1, "MMA3DAN", "3D Character Animation & Visual Effects", "cat-elec", 1, 2, ["MMA3DMD", "MMAVIDE"], {"c": "D", "d": "D"}),
            (3, 2, "MMALAWS", "Media Law, Copyright & Creative Ethics", "cat-core", 3, 0, ["MMAHIST"], {"f": "D"}),
            (3, 3, "MMAPORT", "Portfolio Development & Creative Direction", "cat-core", 1, 2, ["MMABRAN", "MMAUXUI"], {"c": "D", "e": "D", "h": "D"}),
            (4, 1, "MMACAP1", "Multimedia Arts Capstone 1 (Pre-Production)", "cat-core", 3, 0, ["MMAPORT", "MMALAWS"], {"b": "D", "c": "D", "e": "D", "g": "D"}),
            (4, 2, "MMACAP2", "Multimedia Arts Capstone 2 (Production & Exhibit)", "cat-core", 3, 0, ["MMACAP1"], {"c": "D", "d": "D", "e": "D", "g": "D", "h": "D"}),
            (4, 3, "MMAINTR", "Creative Studio / Agency Internship", "cat-inst", 0, 6, ["MMAPORT"], {"e": "D", "f": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BAPsych", "school_id": "soma", "prefix": "PSY", "years": 4, "track": "arts_psych",
        "pd_id": "usr-pd-bapsych", "pd_email": "pd.bapsych@apc.edu.ph", "pd_first": "BAPsych", "pd_last": "Program Director", "pd_init": "PS",
        "fac_id": "fac-bapsych-1", "fac_uid": "usr-fac-bapsych", "fac_email": "faculty.bapsych@apc.edu.ph", "fac_first": "Psychology", "fac_last": "Faculty 1", "fac_init": "PF",
        "cluster": "Clinical, Industrial-Organizational & Research Psychology",
        "cmo_ref": "CHED CMO No. 34, s. 2017", "cmo_id": "cmo-34-2017-bapsych",
        "cmo_title": "Policies, Standards and Guidelines for BA Psychology (BAPsych)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-core", "Technical", "Psychology Core & Assessment", 60), ("cat-elec", "Technical", "Clinical / I-O Electives", 15), ("cat-inst", "Non-Technical", "Institutional & Practicum", 18)],
        "courses": [
            (1, 1, "PSYINTR", "Introduction to Psychology", "cat-core", 3, 0, [], {"a": "I", "f": "I"}),
            (1, 1, "PSYSTAT", "Psychological Statistics", "cat-core", 3, 2, [], {"b": "I", "d": "I"}),
            (1, 2, "PSYDEVL", "Developmental Psychology", "cat-core", 3, 0, ["PSYINTR"], {"a": "I", "f": "I"}),
            (1, 2, "PSYBIOL", "Physiological / Biological Psychology", "cat-core", 3, 0, ["PSYINTR"], {"a": "E"}),
            (1, 3, "PSYPERS", "Theories of Personality", "cat-core", 3, 0, ["PSYDEVL"], {"a": "E", "e": "I"}),
            (1, 3, "PSYSOCL", "Social Psychology", "cat-core", 3, 0, ["PSYINTR"], {"a": "E", "f": "E", "g": "E"}),
            (2, 1, "PSYCOGN", "Cognitive Psychology", "cat-core", 3, 0, ["PSYBIOL"], {"a": "E", "b": "E"}),
            (2, 1, "PSYEXPM", "Experimental Psychology", "cat-core", 3, 2, ["PSYSTAT", "PSYCOGN"], {"b": "E", "d": "E"}),
            (2, 2, "PSYABNR", "Abnormal Psychology", "cat-core", 3, 0, ["PSYPERS", "PSYBIOL"], {"a": "E", "c": "E", "f": "E"}),
            (2, 3, "PSYASSM", "Psychological Assessment & Psychometrics", "cat-core", 3, 2, ["PSYSTAT", "PSYPERS"], {"b": "D", "c": "E", "d": "D"}),
            (3, 1, "PSYIORG", "Industrial / Organizational Psychology", "cat-core", 3, 0, ["PSYSOCL", "PSYASSM"], {"c": "D", "g": "D"}),
            (3, 1, "PSYFILP", "Sikolohiyang Pilipino (Filipino Psychology)", "cat-core", 3, 0, ["PSYSOCL"], {"a": "D", "f": "D"}),
            (3, 2, "PSYCOUN", "Introduction to Counseling & Psychotherapy", "cat-elec", 3, 0, ["PSYABNR", "PSYASSM"], {"c": "D", "e": "D", "f": "D"}),
            (3, 3, "PSYETHC", "Professional Ethics in Psychology (RA 10029)", "cat-core", 3, 0, ["PSYABNR"], {"f": "D", "h": "D"}),
            (4, 1, "PSYRES1", "Research in Psychology 1 (Thesis Proposal)", "cat-core", 3, 0, ["PSYEXPM", "PSYASSM"], {"b": "D", "d": "D", "e": "D"}),
            (4, 2, "PSYRES2", "Research in Psychology 2 (Thesis Defense)", "cat-core", 3, 0, ["PSYRES1"], {"b": "D", "d": "D", "e": "D", "h": "D"}),
            (4, 3, "PSYPRAC", "Clinical / Industrial / Educational Practicum", "cat-inst", 0, 6, ["PSYIORG", "PSYETHC"], {"c": "D", "f": "D", "g": "D", "h": "D"}),
        ],
    },
    {
        "code": "BSArch", "school_id": "soa", "prefix": "ARCH", "years": 4, "track": "architecture",
        "pd_id": "usr-pd-bsarch", "pd_email": "pd.bsarch@apc.edu.ph", "pd_first": "BSArch", "pd_last": "Program Director", "pd_init": "AR",
        "fac_id": "fac-bsarch-1", "fac_uid": "usr-fac-bsarch", "fac_email": "faculty.bsarch@apc.edu.ph", "fac_first": "Architecture", "fac_last": "Faculty 1", "fac_init": "AF",
        "cluster": "Architectural Design, Urbanism & Building Technology",
        "cmo_ref": "CHED CMO No. 61, s. 2017", "cmo_id": "cmo-61-2017-bsarch",
        "cmo_title": "Policies, Standards and Guidelines for BS Architecture (BSArch)",
        "benchmarks": [("cat-gened", "Non-Technical", "General Education", 36), ("cat-eng", "Technical", "Math & Structural Sciences", 18), ("cat-core", "Technical", "Architectural Design & Tech", 96), ("cat-elec", "Technical", "BIM & Sustainable Urbanism", 12), ("cat-inst", "Non-Technical", "Institutional & Apprenticeship", 14)],
        "courses": [
            (1, 1, "ARCHDS1", "Architectural Design 1: Introduction to Design", "cat-core", 1, 2, [], {"a": "I", "e": "I"}),
            (1, 1, "ARCHGR1", "Architectural Graphics & Visual Techniques 1", "cat-core", 1, 2, [], {"e": "I"}),
            (1, 1, "ARCHTH1", "Theory of Architecture 1", "cat-core", 2, 0, [], {"a": "I", "d": "I"}),
            (1, 2, "ARCHDS2", "Architectural Design 2: Creative Design Fundamentals", "cat-core", 1, 2, ["ARCHDS1", "ARCHGR1"], {"a": "I", "e": "I"}),
            (1, 2, "ARCHHS1", "History of Architecture 1 (Prehistoric to Gothic)", "cat-core", 2, 0, ["ARCHTH1"], {"d": "I"}),
            (1, 2, "BLDGTC1", "Building Technology 1: Building Materials", "cat-core", 3, 0, [], {"b": "I"}),
            (1, 3, "ARCHDS3", "Architectural Design 3: Creative Design in Arch Interiors", "cat-core", 1, 3, ["ARCHDS2"], {"a": "E", "c": "I"}),
            (1, 3, "ARCHCAD", "Computer-Aided Design & Drafting for Architecture", "cat-core", 1, 2, ["ARCHGR1"], {"e": "E"}),
            (2, 1, "ARCHDS4", "Architectural Design 4: Space Planning 1", "cat-core", 1, 3, ["ARCHDS3", "BLDGTC1"], {"a": "E", "b": "E"}),
            (2, 1, "BLDGTC2", "Building Technology 2: Construction Drawings in Wood & Concrete", "cat-core", 2, 1, ["BLDGTC1", "ARCHCAD"], {"b": "E", "e": "E"}),
            (2, 1, "BLDGUT1", "Building Utilities 1: Plumbing & Sanitary Systems", "cat-core", 3, 0, ["BLDGTC1"], {"b": "E", "c": "E"}),
            (2, 2, "ARCHDS5", "Architectural Design 5: Space Planning 2", "cat-core", 1, 3, ["ARCHDS4"], {"a": "E", "c": "E", "g": "E"}),
            (2, 2, "TROPDS1", "Tropical Design & Passive Environmental Systems", "cat-core", 2, 0, ["ARCHTH1"], {"c": "E", "d": "E"}),
            (2, 2, "STRUCAR", "Architectural Structures & Timber/Steel Systems", "cat-eng", 3, 0, ["BLDGTC2"], {"b": "E"}),
            (2, 3, "ARCHBIM", "Building Information Modeling (BIM) & Parametric Design", "cat-elec", 1, 2, ["ARCHCAD", "BLDGTC2"], {"e": "D", "h": "E"}),
            (2, 3, "BLDGUT2", "Building Utilities 2: Electrical, Lighting & Acoustics", "cat-core", 3, 0, ["BLDGUT1"], {"c": "E"}),
            (3, 1, "ARCHDS6", "Architectural Design 6: Site Development Planning", "cat-core", 1, 4, ["ARCHDS5", "TROPDS1"], {"a": "D", "c": "D", "g": "E"}),
            (3, 1, "PLANUR1", "Planning 1: Site Planning and Landscape Architecture", "cat-core", 3, 0, ["TROPDS1"], {"c": "D", "d": "E"}),
            (3, 2, "ARCHDS7", "Architectural Design 7: Community Architecture & Urban Design", "cat-core", 1, 4, ["ARCHDS6", "PLANUR1"], {"a": "D", "c": "D", "d": "D"}),
            (3, 2, "PROFPR1", "Professional Practice 1: Laws Affecting Architecture (RA 9266)", "cat-core", 3, 0, ["BLDGTC2"], {"f": "D"}),
            (3, 3, "ARCHDS8", "Architectural Design 8: Design of Complex Structures", "cat-core", 1, 4, ["ARCHDS7", "STRUCAR", "ARCHBIM"], {"a": "D", "b": "D", "e": "D"}),
            (3, 3, "ARCHRES", "Research Methods for Architecture", "cat-core", 3, 0, ["ARCHDS6"], {"g": "D"}),
            (4, 1, "ARCHDS9", "Architectural Design 9: Thesis Research Writing", "cat-core", 1, 4, ["ARCHDS8", "ARCHRES", "PROFPR1"], {"a": "D", "f": "D", "g": "D", "h": "D"}),
            (4, 2, "ARCHD10", "Architectural Design 10: Thesis Research Application & Jury", "cat-core", 1, 4, ["ARCHDS9"], {"a": "D", "b": "D", "c": "D", "e": "D", "h": "D"}),
            (4, 3, "ARCHAPP", "Architectural Apprenticeship & Studio Practice", "cat-inst", 0, 6, ["ARCHDS9", "PROFPR1"], {"f": "D", "h": "D"}),
        ],
    },
]

def main():
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("PRAGMA foreign_keys = OFF;")
    cur = conn.cursor()

    # 1. Upgrade `cohorts` table to include `program_code` with UNIQUE(program_code, cohort_num)
    cohort_cols = [c[1] for c in cur.execute("PRAGMA table_info('cohorts')")]
    if "program_code" not in cohort_cols:
        print("Upgrading cohorts table with program_code...")
        existing_cohorts = cur.execute(
            """SELECT c.id, c.cohort_num, c.label, c.edition_code, c.base_ay, c.sort_order,
                      COALESCE(ce.program_code, 'BSCpE') AS program_code
               FROM cohorts c
               LEFT JOIN curriculum_editions ce ON ce.code = c.edition_code"""
        ).fetchall()
        cur.execute("DROP TABLE cohorts;")
        cur.execute("""
            CREATE TABLE cohorts (
              id TEXT PRIMARY KEY,
              program_code TEXT NOT NULL REFERENCES programs(code) ON DELETE CASCADE ON UPDATE CASCADE,
              cohort_num INTEGER NOT NULL,
              label TEXT NOT NULL,
              edition_code TEXT NOT NULL REFERENCES curriculum_editions(code) ON DELETE RESTRICT ON UPDATE CASCADE,
              base_ay INTEGER NOT NULL,
              sort_order INTEGER NOT NULL DEFAULT 0,
              UNIQUE(program_code, cohort_num)
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_cohorts_program ON cohorts(program_code, sort_order);")
        for row in existing_cohorts:
            cur.execute(
                "INSERT INTO cohorts (id, program_code, cohort_num, label, edition_code, base_ay, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (row[0], row[6], row[1], row[2], row[3], row[4], row[5]),
            )

    # Ensure all 14 programs have all 3 subsystems enabled
    all_progs = [r[0] for r in cur.execute("SELECT code FROM programs")]
    for pcode in all_progs:
        for sys_id in ("sys-cms", "sys-sms", "sys-course"):
            cur.execute(
                """INSERT OR REPLACE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at)
                   VALUES (?, ?, 1, 'Active', ?)""",
                (pcode, sys_id, NOW),
            )

    # Fetch GA IDs for 2024 and 2027
    ga_2024 = [r[0] for r in cur.execute("SELECT id FROM obe_graduate_attributes WHERE version_id='GA-2024' ORDER BY sort_order")]
    ga_2027 = [r[0] for r in cur.execute("SELECT id FROM obe_graduate_attributes WHERE version_id='GA-2027' ORDER BY sort_order")]

    # Get school ExD user map
    school_exd = dict(cur.execute("SELECT id, executive_director_user_id FROM schools").fetchall())
    school_names = dict(cur.execute("SELECT id, full_name FROM schools").fetchall())

    # 2. Seed all 13 programs
    for idx_prog, spec in enumerate(PROGRAMS_SPEC, start=1):
        pcode = spec["code"]
        sid = spec["school_id"]
        pfx = spec["prefix"]
        track = TRACK_TEMPLATES[spec["track"]]
        exd_uid = school_exd.get(sid)
        prog_row = cur.execute("SELECT name FROM programs WHERE code = ?", (pcode,)).fetchone()
        if not prog_row:
            print(f"SKIP {pcode}: not in programs table")
            continue
        prog_name = prog_row[0]

        # 2a. PD User + link on programs
        cur.execute(
            """INSERT OR IGNORE INTO users
               (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, department, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'pd', ?, ?, ?, 1, ?, ?)""",
            (spec["pd_id"], spec["pd_email"], DEMO_PASS_HASH, spec["pd_first"], spec["pd_last"], spec["pd_init"], sid, pcode, prog_name, NOW, NOW),
        )
        cur.execute("UPDATE programs SET program_director_user_id = ? WHERE code = ?", (spec["pd_id"], pcode))

        # 2b. Faculty User + faculty_members
        cur.execute(
            """INSERT OR IGNORE INTO users
               (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, department, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'faculty', ?, ?, ?, 1, ?, ?)""",
            (spec["fac_uid"], spec["fac_email"], DEMO_PASS_HASH, spec["fac_first"], spec["fac_last"], spec["fac_init"], sid, pcode, prog_name, NOW, NOW),
        )
        cur.execute(
            """INSERT OR IGNORE INTO faculty_members (id, user_id, rank_title, cluster, status)
               VALUES (?, ?, 'Assistant Professor', ?, 'Active')""",
            (spec["fac_id"], spec["fac_uid"], spec["cluster"]),
        )

        # 2c. OBE Versions (PEO & SO for 2026 Active + 2027 Unlocked Draft)
        peo_v26 = f"PEO-{pcode}-2026"
        peo_v27 = f"PEO-{pcode}-2027"
        so_v26 = f"SO-{pcode}-2026"
        so_v27 = f"SO-{pcode}-2027"
        cm_26 = f"CM-{pcode}-2026"
        cm_27 = f"CM-{pcode}-2027"

        cur.execute(
            """INSERT OR IGNORE INTO obe_versions
               (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
               VALUES (?, 'peo', ?, 2026, ?, ?, 'ACTIVE', 1, ?, 'AY 2026-2030', ?, 'GA-2024', ?)""",
            (peo_v26, pcode, f"{pcode} PEO 2026", spec["cmo_ref"], NOW, f"Active Program Educational Objectives for {pcode}.", idx_prog * 10),
        )
        cur.execute(
            """INSERT OR IGNORE INTO obe_versions
               (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
               VALUES (?, 'peo', ?, 2027, ?, ?, 'UNLOCKED DRAFT', 0, NULL, 'AY 2027-2031', ?, 'GA-2027', ?)""",
            (peo_v27, pcode, f"{pcode} PEO 2027", spec["cmo_ref"], f"Draft next-cycle PEO revision for {pcode}.", idx_prog * 10 + 1),
        )
        cur.execute(
            """INSERT OR IGNORE INTO obe_versions
               (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
               VALUES (?, 'so', ?, 2026, ?, ?, 'ACTIVE', 1, ?, 'AY 2026-2030', ?, ?, ?)""",
            (so_v26, pcode, f"{pcode} SO 2026", spec["cmo_ref"], NOW, f"Active CHED Student Outcomes for {pcode}.", peo_v26, idx_prog * 10),
        )
        cur.execute(
            """INSERT OR IGNORE INTO obe_versions
               (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
               VALUES (?, 'so', ?, 2027, ?, ?, 'UNLOCKED DRAFT', 0, NULL, 'AY 2027-2031', ?, ?, ?)""",
            (so_v27, pcode, f"{pcode} SO 2027", spec["cmo_ref"], f"Draft next-cycle Student Outcomes for {pcode}.", peo_v27, idx_prog * 10 + 1),
        )

        # 2d. PEO Definitions + Items (2026 & 2027)
        peo_ids_26 = []
        peo_ids_27 = []
        for pi, (dom, title, desc) in enumerate(track["peos"]):
            letter = chr(ord("a") + pi)
            def_id = f"{pcode}:PEO-{letter}"
            cur.execute(
                "INSERT OR IGNORE INTO peo_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)",
                (def_id, pcode, letter, f"PEO-{letter}", pi),
            )
            item26 = f"{peo_v26}:{pi+1}"
            item27 = f"{peo_v27}:{pi+1}"
            peo_ids_26.append(item26)
            peo_ids_27.append(item27)
            cur.execute(
                """INSERT OR IGNORE INTO obe_peos
                   (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, status, is_locked, locked_at, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, 1, ?, 2026, NULL, ?, ?, ?, 'Active', 1, ?, ?)""",
                (item26, def_id, peo_v26, str(pi + 1), letter, f"PEO-{letter}", f"PEO-{letter} v1", dom, title, desc, NOW, pi),
            )
            cur.execute(
                """INSERT OR IGNORE INTO obe_peos
                   (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, status, is_locked, locked_at, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, 2, ?, 2027, ?, ?, ?, ?, 'Draft', 0, NULL, ?)""",
                (item27, def_id, peo_v27, str(pi + 1), letter, f"PEO-{letter}", f"PEO-{letter} v2", item26, dom, title, desc, pi),
            )

        # 2e. SO Definitions + Items (2026 & 2027)
        so_map_26 = {}
        so_map_27 = {}
        for si, (letter, dom, title, desc) in enumerate(track["sos"]):
            def_id = f"{pcode}:SO-{letter}"
            cur.execute(
                "INSERT OR IGNORE INTO so_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)",
                (def_id, pcode, letter, f"SO-{letter}", si),
            )
            item26 = f"{so_v26}:{letter}"
            item27 = f"{so_v27}:{letter}"
            so_map_26[letter] = item26
            so_map_27[letter] = item27
            cur.execute(
                """INSERT OR IGNORE INTO obe_student_outcomes
                   (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, locked_at, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, 1, ?, 2026, NULL, ?, ?, ?, 'By Graduation', ?, 'Active', 1, ?, ?)""",
                (item26, def_id, so_v26, letter, letter, f"SO-{letter}", f"SO-{letter} v1", dom, title, desc, spec["cmo_ref"], NOW, si),
            )
            cur.execute(
                """INSERT OR IGNORE INTO obe_student_outcomes
                   (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, locked_at, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, 2, ?, 2027, ?, ?, ?, ?, 'By Graduation', ?, 'Draft', 0, NULL, ?)""",
                (item27, def_id, so_v27, letter, letter, f"SO-{letter}", f"SO-{letter} v2", item26, dom, title, desc, spec["cmo_ref"], si),
            )

        # 2f. Curriculum Maps (2026 Active + 2027 Draft)
        ay_span_26 = f"2026\u2013{2026 + spec['years']}"
        ay_span_27 = f"2027\u2013{2027 + spec['years']}"
        cur.execute(
            """INSERT OR IGNORE INTO curriculum_maps
               (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
               VALUES (?, ?, ?, 2026, ?, ?, 'GA-2024', 'MVV-2025', 'Map 2026', 'ACTIVE', 1, ?, '2026-01-15', ?, ?, ?)""",
            (cm_26, f"{pcode} {ay_span_26}", pcode, so_v26, peo_v26, NOW, f"Official active {pcode} curriculum map baseline.", exd_uid, idx_prog * 10),
        )
        cur.execute(
            """INSERT OR IGNORE INTO curriculum_maps
               (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
               VALUES (?, ?, ?, 2027, ?, ?, 'GA-2027', 'MVV-2025', 'Map 2027', 'Draft', 0, NULL, '2027-01-10', ?, NULL, ?)""",
            (cm_27, f"{pcode} {ay_span_27}", pcode, so_v27, peo_v27, f"Next-cycle unlocked draft curriculum map for {pcode}.", idx_prog * 10 + 1),
        )

        # 2g. PEO -> GA Mappings & SO -> PEO Mappings
        for pi, (p26, p27) in enumerate(zip(peo_ids_26, peo_ids_27)):
            for gi in (pi % len(ga_2024), (pi + 2) % len(ga_2024), (pi + 4) % len(ga_2024)):
                cur.execute("INSERT OR IGNORE INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?, ?, ?, '')", (cm_26, p26, ga_2024[gi]))
                cur.execute("INSERT OR IGNORE INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?, ?, ?, '')", (cm_27, p27, ga_2027[gi]))
        for si, (letter, _, _, _) in enumerate(track["sos"]):
            p_primary = si % len(peo_ids_26)
            p_second = (si + 1) % len(peo_ids_26)
            for pidx in {p_primary, p_second}:
                cur.execute("INSERT OR IGNORE INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?, ?, ?, '')", (cm_26, so_map_26[letter], peo_ids_26[pidx]))
                cur.execute("INSERT OR IGNORE INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?, ?, ?, '')", (cm_27, so_map_27[letter], peo_ids_27[pidx]))

        # 2h. CHED CMO Registry & Benchmarks
        cur.execute(
            """INSERT OR IGNORE INTO ched_cmo_registry
               (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at)
               VALUES (?, ?, ?, ?, 2017, 'https://ched.gov.ph', 'ched_catalog', 'Active', ?, ?)""",
            (spec["cmo_id"], spec["cmo_ref"], pcode, spec["cmo_title"], spec["pd_id"], NOW),
        )
        for bi, (cat_id, sec_grp, cls_name, min_u) in enumerate(spec["benchmarks"]):
            bm_id = f"bm-{pcode.lower()}-{bi+1}"
            cur.execute(
                """INSERT OR IGNORE INTO ched_benchmarks
                   (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)""",
                (bm_id, spec["cmo_id"], spec["cmo_ref"], pcode, cat_id, sec_grp, cls_name, f"{cls_name} Minimum", float(min_u), float(min_u), f"{spec['cmo_ref']} minimum requirement", bi),
            )

        # 2i. Curriculum Editions + Cohorts + Courses (Active 2026, Enrolled cohorts, 2027 Draft)
        ed_specs = [
            (f"{pfx}2026", 2026, f"{pfx}2026 Curriculum", f"AY 2026\u2013{2026 + spec['years']}", "Active", 1, NOW, cm_26, None, so_map_26),
            (f"{pfx}2027", 2027, f"{pcode} 2027\u2013{2027 + spec['years']}", f"AY 2027\u2013{2027 + spec['years']}", "UNLOCKED DRAFT", 0, None, cm_27, f"{pfx}2026", so_map_27),
        ]
        # Add enrolled cohorts (2025.. for remaining active year levels)
        cohort_editions = [(1, f"{pfx}2026", 2026)]
        for c_offset in range(1, spec["years"]):
            yr = 2026 - c_offset
            ecode = f"{pfx}{yr}"
            ed_specs.append((ecode, yr, f"{ecode} Curriculum", f"AY {yr}\u2013{yr + spec['years']}", "Enrolled", 1, NOW, cm_26, f"{pfx}2026", so_map_26))
            cohort_editions.append((c_offset + 1, ecode, yr))

        active_course_ids_26 = []
        for ecode, eyr, etitle, eay, estatus, elocked, elocked_at, emap, ecloned, esomap in ed_specs:
            cur.execute(
                """INSERT OR IGNORE INTO curriculum_editions
                   (code, program_code, system_type_id, curriculum_map_id, version_year, title, academic_years, revision_description, status, is_locked, locked_at, cloned_from_code, description, effective_date, created_at, updated_at)
                   VALUES (?, ?, 'sys-cms', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (ecode, pcode, emap, eyr, etitle, eay, f"{pcode} {eyr} curriculum edition ({estatus}).", estatus, elocked, elocked_at, ecloned, f"{prog_name} ({eay}) curriculum.", f"{eyr}-08-01", NOW, NOW),
            )

            # Only seed courses if this edition currently has 0 courses (idempotent!)
            existing_cnt = cur.execute("SELECT COUNT(*) FROM courses WHERE edition_code = ?", (ecode,)).fetchone()[0]
            if existing_cnt == 0:
                code_to_id = {}
                slot_counter = {}
                for yr, tm, ccode, ctitle, cat_id, lec, lab, prereqs, sos_dict in spec["courses"]:
                    col_num = (yr - 1) * 3 + tm
                    row_num = slot_counter.get(col_num, 0) + 1
                    slot_counter[col_num] = row_num
                    units = float(lec + lab)
                    desc = f"{ctitle} — core curriculum subject in {prog_name} ({pcode}), Year {yr} Term {tm}."
                    cur.execute(
                        """INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
                           VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (ecode, cat_id, row_num, yr, tm, col_num, ccode, ctitle, desc, units, float(lec), float(lab)),
                    )
                    cid = cur.lastrowid
                    code_to_id[ccode] = cid
                    if ecode == f"{pfx}2026":
                        active_course_ids_26.append(cid)
                    for so_key, lvl in sos_dict.items():
                        so_id = esomap.get(so_key)
                        if so_id:
                            cur.execute(
                                "INSERT OR IGNORE INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)",
                                (cid, so_id, lvl),
                            )
                # Insert prerequisites (guaranteed acyclic because earlier year/term -> later year/term)
                for yr, tm, ccode, ctitle, cat_id, lec, lab, prereqs, sos_dict in spec["courses"]:
                    cid = code_to_id[ccode]
                    for p_idx, pr_code in enumerate(prereqs):
                        if pr_code in code_to_id:
                            cur.execute(
                                "INSERT OR IGNORE INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, 'hard', ?)",
                                (cid, code_to_id[pr_code], p_idx),
                            )

        # Insert cohorts for this program
        for c_idx, (c_num, ecode, base_ay) in enumerate(cohort_editions):
            cur.execute(
                """INSERT OR IGNORE INTO cohorts (id, program_code, cohort_num, label, edition_code, base_ay, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (f"cohort_{pcode.lower()}_{c_num}", pcode, c_num, f"{ecode} Curriculum", ecode, base_ay, c_idx),
            )

        # Assign first 4 active courses to program's faculty member
        for fa_idx, cid in enumerate(active_course_ids_26[:4]):
            cur.execute(
                """INSERT OR IGNORE INTO faculty_course_assignments
                   (faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope, sort_order, updated_at)
                   VALUES (?, ?, ?, 'Assigned', 'SO_Mapping', ?, ?)""",
                (spec["fac_id"], cid, spec["pd_id"], fa_idx, NOW),
            )

    # 3. Ensure every school has at least 1 audit log record
    for sid, sname in school_names.items():
        cnt = cur.execute("SELECT COUNT(*) FROM audit_logs WHERE school_id = ?", (sid,)).fetchone()[0]
        if cnt == 0:
            exd_uid = school_exd.get(sid) or "usr-admin"
            rec_hash = hashlib.sha256(f"seed-{sid}-2026".encode()).hexdigest()[:16]
            cur.execute(
                """INSERT INTO audit_logs
                   (record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
                   VALUES (?, ?, ?, 'Executive Director', ?, 'sys-cms', 'BASELINE_INITIALIZED', ?, 'School', ?, ?, 'Verified')""",
                (rec_hash, NOW, exd_uid, sid, sname, sid, f"Initialized active AY 2026-2030 curriculum baselines and OBE maps for {sname}."),
            )

    conn.commit()
    conn.execute("PRAGMA foreign_keys = ON;")
    fk_errors = cur.execute("PRAGMA foreign_key_check;").fetchall()
    integ = cur.execute("PRAGMA integrity_check;").fetchone()[0]
    print(f"PRAGMA integrity_check: {integ}")
    print(f"PRAGMA foreign_key_check: {len(fk_errors)} errors")
    if fk_errors:
        for e in fk_errors[:10]:
            print("  FK ERROR:", e)
        raise SystemExit(1)

    print("\n=== SUMMARY PER PROGRAM ===")
    for r in cur.execute("""
        SELECT p.school_id, p.code, p.program_director_user_id,
               COUNT(DISTINCT ce.code) AS editions,
               COUNT(DISTINCT c.id) AS total_courses,
               COUNT(DISTINCT cm.id) AS maps
        FROM programs p
        LEFT JOIN curriculum_editions ce ON ce.program_code = p.code
        LEFT JOIN courses c ON c.edition_code = ce.code
        LEFT JOIN curriculum_maps cm ON cm.program_code = p.code
        GROUP BY p.code
        ORDER BY p.school_id, p.sort_order
    """):
        print(" ", r)
    conn.close()

if __name__ == "__main__":
    main()
