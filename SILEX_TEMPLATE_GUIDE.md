# Silex Visual Template & Workflow Guide (APC AMS)

All real views from [index.html](index.html), [css/tailwind.min.css](css/tailwind.min.css), [css/apc_styles.css](css/apc_styles.css), and `assets/` have been imported into **Silex Desktop** (`APC AMS`) so developers can visually edit existing views or clone `page-template` for new pages.

---

## 1. What Was Imported into Silex

- **Stylesheets & Universal Font in Silex `<head>`:**
  - `css/tailwind.min.css` + `css/apc_styles.css` (strict 90° sharp rectangular corners, APC colors).
  - Universal `"Segoe UI", sans-serif` enforced via Silex's `font-sans` variable, `body` style, and `<head>` CSS (`!important` across all elements, inputs, buttons, and SVG text).
- **Shared Symbol:**
  - **`APC Sidebar`** — The real `#sidebar` (`<aside>`) linked across all 18 shell pages. Editing it once updates every page.
- **19 Pages in Silex** *(note: `view-past-curriculums` and `view-compliance` in `index.html` are empty stub `<section>` tags with no markup and were skipped)*:
  1. **Homepage (`""`)** — `#homeAdminInstitutionalView` (Admin Institutional Overview)
  2. **`page-template`** — Minimal cloneable starter page (`APC Sidebar` + header bar + 2-column content slot)
  3. **`home-exd`** — `#homeExdProgramsView` (Executive Director — School Programs)
  4. **`home-pd`** — `#homePdProgramView` (Program Director — BSCpE Workbench)
  5. **`home-faculty`** — `#homeFacultyWorkerView` (Faculty Workspace)
  6. **`curriculum-home`** — `#view-curriculum-home` (Curriculum Management Hub)
  7. **`versioning-history`** — `#view-versioning-history` (Versioning History)
  8. **`past-flowchart`** — `#view-past-flowchart` (Past Curriculum Flowchart)
  9. **`syllabus`** — `#view-syllabus` (Syllabus Management)
  10. **`course`** — `#view-course` (Course Management)
  11. **`flowchart`** — `#view-flowchart` (Curriculum Flowchart)
  12. **`catalog`** — `#view-catalog` (Course Catalog)
  13. **`spreadsheet`** — `#view-spreadsheet` (Curriculum Spreadsheet)
  14. **`obe`** — `#view-obe` (Outcomes-Based Education / Curriculum Map)
  15. **`dashboard`** — `#view-dashboard` (Curriculum Dashboard & CHED CMO No. 92 Audit)
  16. **`delegation`** — `#view-delegation` (Delegations)
  17. **`audit`** — `#view-audit` (System Audit Trail)
  18. **`registrar`** — `#view-registrar` (Registrar Official Documents)
  19. **`login`** — `#loginLandingScreen` (APC Institutional Login — standalone, no sidebar)

---

## 2. How to Create a New Page (Developer Workflow)

1. Open **Silex Desktop** and open the **`APC AMS`** project.
2. In the **Pages** panel, **duplicate `page-template`** and rename it (e.g., `my-new-view`).
3. Edit the page title, header actions, and drop/edit Tailwind blocks inside the main content area.
4. **Syncing back to the repo:** Silex stores pages in `%APPDATA%\org.silex.desktop\websites\...`. Copy the inner `<section>` HTML from Silex into `index.html` and wire its JS handlers.

---

## 3. Silex MCP Setup (AI-Assisted Editing)

Silex Desktop runs a local Streamable HTTP MCP server at `http://localhost:6807/mcp`.
Antigravity's global MCP config (`C:\Users\aleja\.gemini\config\mcp_config.json`) includes:
```json
"silex": {
  "url": "http://localhost:6807/mcp"
}
```
If the `silex` tools are not yet visible in Antigravity, refresh/reconnect via **Additional Options (...) > MCP Servers** while **Silex Desktop** is running.
