/**
 * APC Academic Architecture Suite
 * Prerequisite Flowchart Matrix Table Engine (js/diagram_canvas.js)
 * 
 * Features:
 * 1. 12-Trimester Table Matrix DAG Sequence (4 Academic Years x 3 Terms, 8 Course Rows)
 * 2. Real-Time SVG Arrow Routing (Port-to-Port S-Curve & Orthogonal Conduits)
 * 3. Topological Lineage Highlighting (Active Gold, Feeders Blue, Dependents Green)
 * 4. APC Institutional UI Theme (Navy #002855, Gold #E5A823, Crisp Rectangles)
 * 5. Interactive Details Drawer & Smooth Academic Year Scrolling
 */

(function(window) {
  'use strict';

  // --- STATE CONFIGURATION ---
  let showAllArrowsEnabled = true;
  let requisiteFilterMode = 'direct'; // 'direct'or 'all'
  let currentSelectedCode = null;
  let currentHoveredCode = null;
  let currentSearchQuery = '';

  // Safely get courses from window.ALL_COURSES scoped to the active cohort
  function getCourses() {
    if (typeof window.ALL_COURSES !== 'undefined' && Array.isArray(window.ALL_COURSES)) {
      const activeBatchYear = String(window.currentFlowchartBatchYear || window.currentActiveSidebarYear || 1);
      const cohortMap = { '0': 1, '1': 1, '2026': 1, '2027': 1, '2': 2, '2025': 2, '3': 3, '2024': 3, '4': 4, '2023': 4 };
      const targetCohort = cohortMap[activeBatchYear] || 1;
      const scoped = window.ALL_COURSES.filter(c => String(c.cohort || 1) === String(targetCohort));
      const base = scoped.length > 0 ? scoped : (window.OFFICIAL_BASELINE_74_COURSES || window.ALL_COURSES.slice(0, 74));
      const seen = new Set();
      return base.filter(c => {
        if (!c || !c.code || seen.has(c.code)) return false;
        seen.add(c.code);
        return true;
      });
    }
    return [];
  }

  // Precompute reverse unlocks (courses that depend on this course)
  function getUnlocksMap(courses) {
    const unlocksMap = {};
    courses.forEach(c => {
      unlocksMap[c.code] = [];
    });

    courses.forEach(course => {
      if (Array.isArray(course.prereqs)) {
        course.prereqs.forEach(prereq => {
          const pCode = (typeof prereq === 'object' && prereq !== null && prereq.code) ? prereq.code : String(prereq).trim();
          if (pCode && unlocksMap[pCode]) {
            if (!unlocksMap[pCode].includes(course.code)) {
              unlocksMap[pCode].push(course.code);
            }
          }
        });
      }
    });

    return unlocksMap;
  }

  // Helper to get category metadata
  function getCategoryMeta(groupName) {
    if (typeof window.getCategoryMeta === 'function') {
      return window.getCategoryMeta(groupName);
    }
    const group = (groupName || 'Core').toLowerCase();
    if (group.includes('basic eng')) {
      return { color: 'amber', name: 'Basic Eng', dot: 'bg-amber-500', border: 'border-l-amber-500', bg: 'bg-amber-50 dark:bg-amber-950/30' };
    }
    if (group.includes('gen ed') || group.includes('general ed')) {
      return { color: 'sky', name: 'Gen Ed', dot: 'bg-sky-500', border: 'border-l-sky-500', bg: 'bg-sky-50 dark:bg-sky-950/30' };
    }
    if (group.includes('allied')) {
      return { color: 'purple', name: 'Allied', dot: 'bg-purple-500', border: 'border-l-purple-500', bg: 'bg-purple-50 dark:bg-purple-950/30' };
    }
    if (group.includes('elective') || group.includes('cognate')) {
      return { color: 'rose', name: 'Elective', dot: 'bg-rose-500', border: 'border-l-rose-500', bg: 'bg-rose-50 dark:bg-rose-950/30' };
    }
    if (group.includes('inst')) {
      return { color: 'emerald', name: 'Inst', dot: 'bg-emerald-500', border: 'border-l-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-950/30' };
    }
    return { color: 'indigo', name: 'Core', dot: 'bg-indigo-600', border: 'border-l-indigo-600', bg: 'bg-indigo-50 dark:bg-indigo-950/30' };
  }

  // =========================================================================
  // DAG CYCLE VALIDATION (Directed Acyclic Graph Integrity Validator)
  // =========================================================================
  let detectedDagCycleEdges = [];
  function validateFlowchartDagCycles(courses) {
    const adj = {};
    const codeMap = {};
    courses.forEach(c => {
      codeMap[c.code] = c;
      adj[c.code] = [];
      if (Array.isArray(c.prereqs)) {
        c.prereqs.forEach(p => {
          const pCode = (typeof p === 'object' && p !== null && p.code) ? p.code : String(p).trim();
          if (pCode && pCode !== '-' && pCode !== 'NONE') {
            adj[c.code].push(pCode);
          }
        });
      }
    });

    const state = {}; // 0 = unvisited, 1 = visiting, 2 = visited
    const cycleEdges = [];

    function dfs(node, path) {
      state[node] = 1;
      const neighbors = adj[node] || [];
      for (const neighbor of neighbors) {
        if (!codeMap[neighbor]) continue;
        if (state[neighbor] === 1) {
          const cyclePath = [...path, neighbor];
          cycleEdges.push({ from: neighbor, to: node, path: cyclePath });
        } else if (!state[neighbor]) {
          dfs(neighbor, [...path, neighbor]);
        }
      }
      state[node] = 2;
    }

    Object.keys(adj).forEach(node => {
      if (!state[node]) {
        dfs(node, [node]);
      }
    });

    detectedDagCycleEdges = cycleEdges;

    const badge = document.getElementById('flowchartDagValidationBadge');
    if (badge) {
      if (cycleEdges.length > 0) {
        const loopPreview = cycleEdges[0].path.slice(-3).join(' ');
        badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-800 shadow-xs cursor-pointer';
        badge.innerHTML = `<span>DAG Cycle: ${loopPreview}</span>`;
        badge.title = `Prerequisite cycle detected in ${cycleEdges.length} relation(s).`;
      } else {
        badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 shadow-xs';
        badge.innerHTML = `<span>✓ DAG Validated: Acyclic (${courses.length} Nodes)</span>`;
        badge.title = 'Topological sort verified: All course prerequisite flows are acyclic with no circular dependencies.';
      }
    }

    return cycleEdges;
  }

  // =========================================================================
  // MATRIX TABLE RENDERER
  // =========================================================================

  let flowchartActiveYear = 'all'; // 'all', 1, 2, 3, 4

  function renderFlowchartDiagram() {
    const table = document.getElementById('flowchartMatrixTable');
    if (!table) return;

    const courses = getCourses();
    if (courses.length === 0) return;

    // Validate DAG cycles
    validateFlowchartDagCycles(courses);

    const activeBatchYear = window.currentFlowchartBatchYear || window.currentActiveSidebarYear || 1;
    const baseAyMap = { 1: 2026, 2: 2025, 3: 2024, 4: 2023 };
    const baseAy = baseAyMap[activeBatchYear] || 2026;

    const yearSum = (y) => courses.filter(c => Number(c.year) === y).reduce((s, c) => s + (parseFloat(c.units) || 0), 0).toFixed(1) + 'u';
    // Academic Year meta
    const yearHeaders = [
      { year: 1, ay: `AY ${baseAy}–${baseAy + 1}`, title: 'General Engineering & Foundation', units: yearSum(1), bg: 'bg-[#002855]', text: 'text-white' },
      { year: 2, ay: `AY ${baseAy + 1}–${baseAy + 2}`, title: 'Intermediate Hardware & Software Core', units: yearSum(2), bg: 'bg-[#0d3b66]', text: 'text-white' },
      { year: 3, ay: `AY ${baseAy + 2}–${baseAy + 3}`, title: 'Systems Specialization & Design', units: yearSum(3), bg: 'bg-[#1a365d]', text: 'text-white' },
      { year: 4, ay: `AY ${baseAy + 3}–${baseAy + 4}`, title: 'Capstone Design & Practicum Internships', units: yearSum(4), bg: 'bg-[#1f293d]', text: 'text-white' }
    ];

    // Determine active years and active columns based on filter
    const activeYears = (flowchartActiveYear === 'all') 
      ? [1, 2, 3, 4] 
      : [parseInt(flowchartActiveYear, 10)];

    const activeCols = [];
    activeYears.forEach(y => {
      activeCols.push((y - 1) * 3 + 1, (y - 1) * 3 + 2, (y - 1) * 3 + 3);
    });

    // Build lookup map by (col, row)
    const slotMap = {};
    courses.forEach(c => {
      const col = c.col || ((c.year - 1) * 3 + c.term);
      const row = c.row || 1;
      slotMap[`${col}-${row}`] = c;
    });

    // 1. THEAD: Year Headers + Term Column Headers
    let theadHtml = '<thead>';

    // Row 1: Academic Year Banners
    theadHtml += '<tr class="text-xs select-none uppercase tracking-wider font-mono">';
    theadHtml += '<th class="flow-col-no py-2 px-1 bg-[#001733] text-[#E5A823] font-black text-center border-r border-slate-700">No</th>';
    activeYears.forEach(y => {
      const yh = yearHeaders[y - 1];
      theadHtml += `
        <th colspan="3" id="flowchartYearBanner-${yh.year}" class="${yh.bg} ${yh.text} py-2 px-3 border-r border-slate-700 transition-all">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="px-1.5 py-0.5 bg-[#E5A823] text-slate-950 font-black text-[11px]">YEAR ${yh.year}</span>
              <span class="font-sans font-bold text-[11px] opacity-95 normal-case tracking-normal">${yh.title}</span>
            </div>
            <div class="flex items-center gap-2 text-[10px] opacity-90 font-mono">
              <span>${yh.ay}</span>
              <span class="px-1.5 py-0.2 bg-black/30 border border-white/20 font-bold">${yh.units}</span>
            </div>
          </div>
        </th>
      `;
    });
    theadHtml += '</tr>';

    // Row 2: Term Column Headers
    theadHtml += '<tr class="text-xs font-mono select-none bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b-2 border-slate-300 dark:border-slate-700">';
    theadHtml += '<th class="flow-col-no py-1.5 text-center text-slate-500 font-black text-[11px] bg-slate-200 dark:bg-slate-900 border-r border-slate-300 dark:border-slate-700">#</th>';

    activeCols.forEach(col => {
      const year = Math.ceil(col / 3);
      const term = ((col - 1) % 3) + 1;
      const termCourses = courses.filter(c => (c.col === col) || (c.year === year && c.term === term));
      const termUnits = termCourses.reduce((sum, c) => sum + (parseFloat(c.units) || 0), 0);

      theadHtml += `
        <th class="flow-col-term py-1.5 px-2.5 text-left border-r border-slate-300 dark:border-slate-700 font-bold">
          <div class="flex items-center justify-between leading-none">
            <span class="text-xs font-black text-[#002855] dark:text-sky-300">Term ${term}</span>
            <span class="text-[10.5px] px-1.5 py-0.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold font-mono">
              ${termUnits.toFixed(1)}u &bull; ${termCourses.length}C
            </span>
          </div>
        </th>
      `;
    });
    theadHtml += '</tr></thead>';

    // 2. TBODY: 8 Rows
    let tbodyHtml = '<tbody>';
    for (let r = 1; r <= 8; r++) {
      tbodyHtml += `<tr class="border-b border-transparent">`;
      
      // Sticky Row Number Column
      tbodyHtml += `
        <td class="flow-col-no text-center font-mono font-black text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 border-r border-slate-300 dark:border-slate-700 select-none">
          R${r}
        </td>
      `;

      // Term Column Cells
      activeCols.forEach(col => {
        const course = slotMap[`${col}-${r}`];

        tbodyHtml += `<td class="flow-col-term border-r border-slate-200 dark:border-slate-800 align-top">`;
        if (course) {
          const catMeta = getCategoryMeta(course.group);
          const borderClass = catMeta.border || `border-l-${catMeta.color || 'indigo'}-500`;
          const prereqCount = Array.isArray(course.prereqs) ? course.prereqs.length : 0;
          const unitsFormatted = Number(course.units || 0).toFixed(1);

          tbodyHtml += `
            <div id="node-${course.code}" 
                 data-course-code="${course.code}"
                 data-col="${col}"
                 data-row="${r}"
                 style="border-left-color: ${catMeta.hex || '#4f46e5'} !important; border-left-width: 6px !important;"
                 class="course-card flow-course-card select-none relative p-2 flex flex-col justify-between cursor-pointer border border-slate-300 dark:border-slate-700 ${borderClass} border-l-[6px] shadow-2xs ${catMeta.bg || ''}">
              
              <!-- Left Port for Prerequisite Inflow -->
              <div class="port-dot port-left" title="Prerequisite Entry Port"></div>
              <!-- Right Port for Dependent Outflow -->
              <div class="port-dot port-right" title="Dependent Exit Port"></div>

              <!-- Card Header: Code + Units -->
              <div class="flex items-center justify-between font-mono leading-none mb-1">
                <span class="font-black text-xs text-[#002855] dark:text-sky-200 tracking-tight">${course.code}</span>
                <span class="text-[10.5px] font-bold px-1 py-0.5 rounded-none bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">${unitsFormatted}u</span>
              </div>

              <!-- Course Title -->
              <div class="text-[11px] font-semibold text-slate-800 dark:text-slate-200 leading-snug line-clamp-1 mb-1" title="${course.title}">
                ${course.title}
              </div>

              <!-- Card Footer: Category + Requisite Counter (NO textual listing, pure arrows) -->
              <div class="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700 pt-1 font-mono leading-none">
                <span class="inline-flex items-center gap-1 font-bold truncate max-w-[95px]">
                  <span class="truncate">${catMeta.name || 'Core'}</span>
                </span>
                <span class="font-bold ${prereqCount >0 ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400'}">
                  ${prereqCount > 0 ? ` ${prereqCount}` : 'Entry'}
                </span>
              </div>

            </div>
          `;
        } else {
          // Empty slot placeholder
          tbodyHtml += `
            <div class="w-full h-full min-h-[86px] flex items-center justify-center text-slate-300 dark:text-slate-700 text-xs font-mono select-none bg-transparent">
              <span class="opacity-20">&bull;</span>
            </div>
          `;
        }
        tbodyHtml += `</td>`;
      });

      tbodyHtml += `</tr>`;
    }
    tbodyHtml += '</tbody>';

    // 3. TFOOT: Comprehensive Unit Summary Rows (Lecture Units, Lab Units, and Total Units Breakdown)
    let tfootHtml = '<tfoot class="border-t-2 border-slate-300 dark:border-slate-700 font-mono text-xs select-none bg-slate-50 dark:bg-slate-900">';
    
    // Row A: Lecture Units
    tfootHtml += '<tr class="text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">';
    tfootHtml += '<td class="flow-col-no py-1.5 text-center text-[10px] font-bold bg-slate-100 dark:bg-slate-800/80 border-r border-slate-300 dark:border-slate-700">Lec</td>';
    activeCols.forEach(col => {
      const year = Math.ceil(col / 3);
      const term = ((col - 1) % 3) + 1;
      const termCourses = courses.filter(c => (c.col === col) || (c.year === year && c.term === term));
      const termLec = termCourses.reduce((sum, c) => sum + (parseFloat(c.lec) || 0), 0);
      tfootHtml += `
        <td class="flow-col-term py-1 px-2.5 text-center border-r border-slate-300 dark:border-slate-700 text-[10.5px]">
          <span class="font-medium text-slate-700 dark:text-slate-300">${termLec.toFixed(1)} <span class="text-[9px] text-slate-400">Lec</span></span>
        </td>
      `;
    });
    tfootHtml += '</tr>';

    // Row B: Laboratory Units / Hours
    tfootHtml += '<tr class="text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">';
    tfootHtml += '<td class="flow-col-no py-1.5 text-center text-[10px] font-bold bg-slate-100 dark:bg-slate-800/80 border-r border-slate-300 dark:border-slate-700">Lab</td>';
    activeCols.forEach(col => {
      const year = Math.ceil(col / 3);
      const term = ((col - 1) % 3) + 1;
      const termCourses = courses.filter(c => (c.col === col) || (c.year === year && c.term === term));
      const termLab = termCourses.reduce((sum, c) => sum + (parseFloat(c.lab) || 0), 0);
      tfootHtml += `
        <td class="flow-col-term py-1 px-2.5 text-center border-r border-slate-300 dark:border-slate-700 text-[10.5px]">
          <span class="font-medium text-slate-700 dark:text-slate-300">${termLab.toFixed(1)} <span class="text-[9px] text-slate-400">Lab Hrs</span></span>
        </td>
      `;
    });
    tfootHtml += '</tr>';

    // Row C: Total Credit Units
    tfootHtml += '<tr class="font-bold text-slate-800 dark:text-slate-200 bg-slate-100/80 dark:bg-slate-800/90">';
    tfootHtml += '<td class="flow-col-no py-2 text-center text-[10px] bg-slate-200 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-700">Tot</td>';
    
    activeCols.forEach(col => {
      const year = Math.ceil(col / 3);
      const term = ((col - 1) % 3) + 1;
      const termCourses = courses.filter(c => (c.col === col) || (c.year === year && c.term === term));
      const termUnits = termCourses.reduce((sum, c) => sum + (parseFloat(c.units) || 0), 0);

      tfootHtml += `
        <td class="flow-col-term py-2 px-2.5 text-center border-r border-slate-300 dark:border-slate-700">
          <span class="text-[#002855] dark:text-[#E5A823] font-black">${termUnits.toFixed(1)} Units</span>
        </td>
      `;
    });
    tfootHtml += '</tr></tfoot>';

    // Assemble table
    table.innerHTML = theadHtml + tbodyHtml + tfootHtml;

    // Attach interactive node handlers
    setupNodeEventListeners();

    // Re-route SVG arrows
    setTimeout(drawAllArrows, 60);
  }

  // =========================================================================
  // INTERACTIVE NODE EVENT LISTENERS
  // =========================================================================

  function setupNodeEventListeners() {
    const cards = document.querySelectorAll('.flow-course-card');
    cards.forEach(card => {
      const code = card.getAttribute('data-course-code');
      if (!code) return;

      // Hover: trace lineage temporarily
      card.addEventListener('mouseenter', () => {
        currentHoveredCode = code;
        if (!currentSelectedCode) {
          highlightPrereqTree(code);
        }
      });

      card.addEventListener('mouseleave', () => {
        currentHoveredCode = null;
        if (!currentSelectedCode) {
          clearFlowchartHighlight();
        } else {
          highlightPrereqTree(currentSelectedCode);
        }
      });

      // Click: lock selection & open detail drawer
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentSelectedCode === code) {
          currentSelectedCode = null;
          clearFlowchartHighlight();
        } else {
          currentSelectedCode = code;
          highlightPrereqTree(code);
          openFlowchartDrawer(code);
        }
      });

      // Double-click: open course editor modal
      card.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (typeof window.openCourseEditModal === 'function') {
          window.openCourseEditModal(code);
        }
      });
    });

    // Click outside to clear selection
    const table = document.getElementById('flowchartMatrixTable');
    if (table) {
      table.addEventListener('click', (e) => {
        if (!e.target.closest('.flow-course-card')) {
          currentSelectedCode = null;
          clearFlowchartHighlight();
        }
      });
    }
  }

  // =========================================================================
  // ARROW ROUTING ENGINE (Pixel-Perfect SVG Connectors Over Matrix Table)
  // =========================================================================

  function drawAllArrows() {
    const courses = getCourses();
    const svg = document.getElementById('diagramSvg');
    const svgGroup = document.getElementById('diagramSvgPathsGroup');
    const tableInner = document.getElementById('flowchartTableInner');
    if (!svg || !svgGroup || !tableInner || courses.length === 0) return;

    const innerRect = tableInner.getBoundingClientRect();
    if (innerRect.width === 0 && innerRect.height === 0) {
      setTimeout(drawAllArrows, 80);
      return;
    }

    // ── 1. READ PHASE: Gather all DOM layout measurements FIRST ──────────────
    const gutterX = {}; // colIndex → X midpoint of gap BEFORE that column
    const colLeftX = {}; // colIndex → left edge of column (left port offset)
    const colRightX = {};// colIndex → right edge of column (right port offset)

    const tbody = tableInner.querySelector('tbody');
    if (tbody) {
      const firstRow = tbody.querySelector('tr');
      if (firstRow) {
        const tds = firstRow.querySelectorAll('td.flow-col-term');
        tds.forEach((td, i) => {
          const colIdx = i + 1; // 1-based term column
          const r = td.getBoundingClientRect();
          colLeftX[colIdx] = r.left - innerRect.left;
          colRightX[colIdx] = r.right - innerRect.left;
          if (i > 0) {
            const prevTd = tds[i - 1];
            const prevR = prevTd.getBoundingClientRect();
            gutterX[colIdx] = ((prevR.right - innerRect.left) + (r.left - innerRect.left)) / 2;
          }
        });
      }
    }

    // Precompute node port coordinates
    const portMap = {};
    courses.forEach(c => {
      const el = document.getElementById(`node-${c.code}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        const colIdx = c.col || ((c.year - 1) * 3 + (c.term || 1));
        portMap[c.code] = {
          code: c.code,
          col: colIdx,
          row: c.row || 1,
          leftX: rect.left - innerRect.left,
          rightX: rect.right - innerRect.left,
          topY: rect.top - innerRect.top,
          botY: rect.bottom - innerRect.top,
          midY: rect.top + (rect.height / 2) - innerRect.top,
          prereqs: Array.isArray(c.prereqs) ? c.prereqs : []
        };
      }
    });

    // ── 2. WRITE PHASE: Update SVG dimensions & clear paths AFTER reads ──────
    svg.setAttribute('width', innerRect.width);
    svg.setAttribute('height', innerRect.height);
    svg.style.width = innerRect.width + 'px';
    svg.style.height = innerRect.height + 'px';

    svgGroup.innerHTML = '';

    // ── Transitive prereq check (unchanged) ──────────────────────────────────
    function isTransitivePrereq(fromCode, tgtPrereqs) {
      for (let i = 0; i < tgtPrereqs.length; i++) {
        const item = tgtPrereqs[i];
        const sib = (typeof item === 'object' && item !== null && item.code) ? item.code : String(item);
        if (sib === fromCode) continue;
        const visited = new Set();
        const queue = [sib];
        while (queue.length > 0) {
          const curr = queue.shift();
          const currC = courses.find(c => c.code === curr);
          if (!currC || !Array.isArray(currC.prereqs)) continue;
          for (let j = 0; j < currC.prereqs.length; j++) {
            const p = currC.prereqs[j];
            const pCode = (typeof p === 'object' && p !== null && p.code) ? p.code : String(p);
            if (pCode === fromCode) return true;
            if (!visited.has(pCode)) { visited.add(pCode); queue.push(pCode); }
          }
        }
      }
      return false;
    }

    // ── Build edge list ───────────────────────────────────────────────────────
    const edges = [];
    Object.values(portMap).forEach(tgt => {
      tgt.prereqs.forEach(pItem => {
        const norm = typeof pItem === 'string'
          ? { code: pItem, type: 'hard' }
          : { code: pItem.code, type: pItem.type || 'hard' };
        const pCode = norm.code;
        const reqType = norm.type || 'hard';
        if (requisiteFilterMode === 'direct' && isTransitivePrereq(pCode, tgt.prereqs)) return;
        const src = portMap[pCode];
        if (!src) return;
        edges.push({ src, tgt, reqType });
      });
    });

    // Long-distance arcs render first (paint under short arcs)
    edges.sort((a, b) => {
      const distA = Math.abs(a.tgt.col - a.src.col) * 1000 + Math.abs(a.tgt.midY - a.src.midY);
      const distB = Math.abs(b.tgt.col - b.src.col) * 1000 + Math.abs(b.tgt.midY - b.src.midY);
      return distB - distA;
    });

    // ── Build path data with gutter-aware orthogonal routing ─────────────────
    //
    // Strategy:
    // colDiff = 0 → same-column co-req: small right loop
    // colDiff = 1 → adjacent column: 4-waypoint Z through single gutter
    // colDiff > 1 → multi-column: 6-waypoint path ABOVE the row
    // (exits gutter after src → rises above cards → enters gutter before tgt)
    // colDiff < 0 → backward arrow: smooth arc above

    const R = 6; // corner rounding radius (px)
    const ABOVE_LANE = 12; // px above the topmost card top edge in the arc

    // Rounded-corner helper: approaching corner (cx,cy) from (px,py), departing to (nx,ny)
    function roundedCorner(px, py, cx, cy, nx, ny) {
      const d1 = Math.hypot(px - cx, py - cy);
      const d2 = Math.hypot(nx - cx, ny - cy);
      const rr = Math.min(R, d1 * 0.45, d2 * 0.45);
      if (rr < 0.5) return `L ${cx.toFixed(1)} ${cy.toFixed(1)}`;
      const a1x = cx + (px - cx) / d1 * rr, a1y = cy + (py - cy) / d1 * rr;
      const a2x = cx + (nx - cx) / d2 * rr, a2y = cy + (ny - cy) / d2 * rr;
      return `L ${a1x.toFixed(1)} ${a1y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${a2x.toFixed(1)} ${a2y.toFixed(1)}`;
    }

    // Build SVG path string from an array of {x,y} waypoints with rounded corners
    function orthoPath(pts) {
      if (pts.length < 2) return '';
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) {
        if (i < pts.length - 1) {
          d += ' ' + roundedCorner(pts[i-1].x, pts[i-1].y, pts[i].x, pts[i].y, pts[i+1].x, pts[i+1].y);
        } else {
          d += `L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
        }
      }
      return d;
    }

    edges.forEach(({ src, tgt, reqType }) => {
      const x1 = src.rightX;
      const y1 = src.midY;
      const x2 = tgt.leftX;
      const y2 = tgt.midY;
      const colDiff = tgt.col - src.col;

      let pathData = '';

      if (colDiff === 0) {
        // Same-column co-requisite: small right-side loop
        const loopX = x1 + 22;
        pathData = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${loopX.toFixed(1)} ${y1.toFixed(1)}, ${loopX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

      } else if (colDiff === 1) {
        // Adjacent column: 4-waypoint Z through the single gutter
        const gx = gutterX[tgt.col] !== undefined ? gutterX[tgt.col] : (x1 + x2) / 2;
        if (Math.abs(y2 - y1) < 2) {
          pathData = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
        } else {
          pathData = orthoPath([
            { x: x1, y: y1 },
            { x: gx, y: y1 },
            { x: gx, y: y2 },
            { x: x2, y: y2 },
          ]);
        }

      } else if (colDiff > 1) {
        // Multi-column forward jump: 6-waypoint path that goes ABOVE the row.
        // gx1 = gutter immediately AFTER source column (safe exit from src col)
        const gx1 = gutterX[src.col + 1] !== undefined
          ? gutterX[src.col + 1]
          : src.rightX + 6;
        // gx2 = gutter immediately BEFORE dest column (safe entry to tgt col)
        const gx2 = gutterX[tgt.col] !== undefined
          ? gutterX[tgt.col]
          : tgt.leftX - 6;
        // laneY: above BOTH card tops — no card is ever crossed horizontally
        const laneY = Math.min(src.topY, tgt.topY) - ABOVE_LANE;

        pathData = orthoPath([
          { x: x1, y: y1 }, // source right port
          { x: gx1, y: y1 }, // move right to gutter after src col
          { x: gx1, y: laneY }, // rise above the row
          { x: gx2, y: laneY }, // travel right in open lane (above all cards)
          { x: gx2, y: y2 }, // descend to dest row
          { x: x2, y: y2 }, // enter dest left port
        ]);

      } else {
        // Backward arrow (right→left): smooth arc above both cards
        const topY = Math.min(y1, y2) - 28;
        pathData = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${topY.toFixed(1)}, ${x2.toFixed(1)} ${topY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      }

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', pathData);
      path.setAttribute('data-from', src.code);
      path.setAttribute('data-to', tgt.code);
      path.setAttribute('data-type', reqType);
      path.setAttribute('class', 'dag-arrow');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');

      const isCycleEdge = detectedDagCycleEdges.some(e => (e.from === src.code && e.to === tgt.code) || (e.from === tgt.code && e.to === src.code));

      if (isCycleEdge) {
        path.setAttribute('stroke', '#f43f5e');
        path.setAttribute('stroke-width', '2.6');
        path.setAttribute('stroke-dasharray', '5,3');
        path.setAttribute('marker-end', 'url(#diag-arrow-cycle)');
      } else if (reqType === 'co') {
        path.setAttribute('stroke', '#d97706');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('stroke-dasharray', '5,4');
        path.setAttribute('marker-end', 'url(#diag-arrow-coreq)');
      } else if (reqType === 'soft') {
        path.setAttribute('stroke', '#7c3aed');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('stroke-dasharray', '3,3');
        path.setAttribute('marker-end', 'url(#diag-arrow-soft)');
      } else {
        path.setAttribute('stroke', '#1e40af');
        path.setAttribute('stroke-width', '1.6');
        path.setAttribute('stroke-dasharray', 'none');
        path.setAttribute('marker-end', 'url(#diag-arrow-default)');
      }

      path.style.opacity = showAllArrowsEnabled ? '0.60' : '0';
      svgGroup.appendChild(path);
    });

    // Re-apply highlight if active
    if (currentSelectedCode) {
      highlightPrereqTree(currentSelectedCode);
    } else if (currentHoveredCode) {
      highlightPrereqTree(currentHoveredCode);
    }
  }

  // =========================================================================
  // TOPOLOGICAL LINEAGE HIGHLIGHTING
  // =========================================================================

  function highlightPrereqTree(activeCode) {
    const courses = getCourses();
    const unlocksMap = getUnlocksMap(courses);

    // 1. Trace upstream prerequisites (Feeders)
    const feederSet = new Set();
    const queueUp = [activeCode];
    while (queueUp.length > 0) {
      const curr = queueUp.shift();
      const cObj = courses.find(c => c.code === curr);
      if (cObj && Array.isArray(cObj.prereqs)) {
        cObj.prereqs.forEach(p => {
          const pCode = (typeof p === 'object' && p !== null && p.code) ? p.code : String(p).trim();
          if (pCode && !feederSet.has(pCode)) {
            feederSet.add(pCode);
            queueUp.push(pCode);
          }
        });
      }
    }

    // 2. Trace downstream dependents (Unlocks)
    const dependentSet = new Set();
    const queueDown = [activeCode];
    while (queueDown.length > 0) {
      const curr = queueDown.shift();
      const dependents = unlocksMap[curr] || [];
      dependents.forEach(dCode => {
        if (!dependentSet.has(dCode)) {
          dependentSet.add(dCode);
          queueDown.push(dCode);
        }
      });
    }

    // 3. Apply classes to Course Cards
    const cards = document.querySelectorAll('.flow-course-card');
    cards.forEach(card => {
      const code = card.getAttribute('data-course-code');
      card.classList.remove('active-selected', 'feeder-highlight', 'dependent-highlight', 'dimmed');

      if (code === activeCode) {
        card.classList.add('active-selected');
      } else if (feederSet.has(code)) {
        card.classList.add('feeder-highlight');
      } else if (dependentSet.has(code)) {
        card.classList.add('dependent-highlight');
      }
    });

    // 4. Highlight connected SVG Arrows
    const paths = document.querySelectorAll('.dag-arrow');
    paths.forEach(path => {
      const from = path.getAttribute('data-from');
      const to = path.getAttribute('data-to');

      path.classList.remove('feeder-arrow', 'dependent-arrow', 'dimmed-arrow');

      const isFeederPath = (to === activeCode && feederSet.has(from)) || (feederSet.has(from) && feederSet.has(to));
      const isDependentPath = (from === activeCode && dependentSet.has(to)) || (dependentSet.has(from) && dependentSet.has(to));

      if (isFeederPath) {
        path.classList.add('feeder-arrow');
        path.setAttribute('marker-end', 'url(#diag-arrow-feeder)');
        path.style.opacity = '1';
      } else if (isDependentPath) {
        path.classList.add('dependent-arrow');
        path.setAttribute('marker-end', 'url(#diag-arrow-dependent)');
        path.style.opacity = '1';
      } else {
        path.classList.add('dimmed-arrow');
        path.style.opacity = '0.04';
      }
    });
  }

  function clearFlowchartHighlight() {
    currentSelectedCode = null;
    currentHoveredCode = null;

    // Reset card classes
    const cards = document.querySelectorAll('.flow-course-card');
    cards.forEach(card => {
      card.classList.remove('active-selected', 'feeder-highlight', 'dependent-highlight', 'dimmed');
    });

    // Reset arrow classes
    const paths = document.querySelectorAll('.dag-arrow');
    paths.forEach(path => {
      path.classList.remove('feeder-arrow', 'dependent-arrow', 'dimmed-arrow');
      const reqType = path.getAttribute('data-type');
      if (reqType === 'co') {
        path.setAttribute('marker-end', 'url(#diag-arrow-coreq)');
      } else if (reqType === 'soft') {
        path.setAttribute('marker-end', 'url(#diag-arrow-soft)');
      } else {
        path.setAttribute('marker-end', 'url(#diag-arrow-default)');
      }
      path.style.opacity = showAllArrowsEnabled ? '0.45' : '0';
    });

    closeDetailDrawer();
  }

  // =========================================================================
  // DETAIL DRAWER
  // =========================================================================

  function openFlowchartDrawer(code) {
    const courses = getCourses();
    const course = courses.find(c => c.code === code);
    if (!course) return;

    const drawer = document.getElementById('flowchartDetailDrawer');
    if (!drawer) return;

    const codeEl = document.getElementById('drawerCourseCode');
    const titleEl = document.getElementById('drawerCourseTitle');
    const metaEl = document.getElementById('drawerCourseMeta');
    const prereqsEl = document.getElementById('drawerPrereqsList');
    const dependentsEl = document.getElementById('drawerDependentsList');
    const soEl = document.getElementById('drawerSoList');
    const descEl = document.getElementById('drawerDescriptionText');

    if (codeEl) codeEl.innerText = course.code;
    if (titleEl) titleEl.innerText = course.title;
    if (metaEl) {
      metaEl.innerText = `Year ${course.year} • Term ${course.term} • ${Number(course.units || 0).toFixed(1)} Units (${course.lec || 0} Lec / ${course.lab || 0} Lab) • ${course.group || 'Core'}`;
    }

    // Upstream prerequisites
    if (prereqsEl) {
      if (Array.isArray(course.prereqs) && course.prereqs.length > 0) {
        prereqsEl.innerHTML = course.prereqs.map(p => {
          const pCode = (typeof p === 'object' && p !== null && p.code) ? p.code : String(p).trim();
          return `<button type="button" onclick="window.highlightPrereqChain('${pCode}')" class="inline-block px-2 py-0.5 bg-blue-100 text-blue-800 border border-blue-300 dark:bg-blue-900/80 dark:text-blue-200 dark:border-blue-700 text-xs font-mono mr-1 mb-1 hover:bg-blue-200 dark:hover:bg-blue-800 transition cursor-pointer">← ${pCode}</button>`;
        }).join('');
      } else {
        prereqsEl.innerText = 'None (Entry Subject)';
      }
    }

    // Downstream dependents
    const unlocksMap = getUnlocksMap(courses);
    const dependents = unlocksMap[course.code] || [];
    if (dependentsEl) {
      if (dependents.length > 0) {
        dependentsEl.innerHTML = dependents.map(d => {
          return `<button type="button" onclick="window.highlightPrereqChain('${d}')" class="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-900/80 dark:text-emerald-200 dark:border-emerald-700 text-xs font-mono mr-1 mb-1 hover:bg-emerald-200 dark:hover:bg-emerald-800 transition cursor-pointer">${d} </button>`;
        }).join('');
      } else {
        dependentsEl.innerText = 'None (Terminal Subject)';
      }
    }

    // Student outcomes (SO a-m)
    if (soEl) {
      const soLabels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
      const activeSos = [];
      if (Array.isArray(course.sos)) {
        course.sos.forEach((lvl, idx) => {
          if (lvl && lvl !== '-') {
            activeSos.push(`SO-${soLabels[idx]} [${lvl}]`);
          }
        });
      }
      soEl.innerText = activeSos.length > 0 ? activeSos.join(', ') : 'None mapped';
    }

    // Scope description
    if (descEl) {
      descEl.innerText = course.desc || 'Official course syllabus scope text goes here.';
    }

    drawer.classList.remove('hidden');
    if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
      window.spaRouter.onModalOpen('course-detail', { course: code });
    }
  }

  function closeDetailDrawer() {
    const drawer = document.getElementById('flowchartDetailDrawer');
    if (drawer) drawer.classList.add('hidden');
    if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
      window.spaRouter.onModalClose('course-detail');
    }
  }

  // =========================================================================
  // USER CONTROLS & NAVIGATION
  // =========================================================================

  function toggleShowAllArrows() {
    showAllArrowsEnabled = !showAllArrowsEnabled;
    const lbl = document.getElementById('allArrowsLabel');
    const btn = document.getElementById('btnToggleAllArrows');
    if (lbl) lbl.textContent = showAllArrowsEnabled ? 'All Arrows: ON' : 'All Arrows: OFF';
    if (btn) {
      if (showAllArrowsEnabled) {
        btn.className = 'px-3 py-1.5 bg-[#002855] text-[#E5A823] border border-[#002855] font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs';
      } else {
        btn.className = 'px-3 py-1.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs';
      }
    }
    drawAllArrows();
  }

  function switchRequisiteMode() {
    requisiteFilterMode = (requisiteFilterMode === 'direct') ? 'all' : 'direct';
    const lbl = document.getElementById('requisiteModeLabel');
    const btn = document.getElementById('btnToggleRequisiteMode');
    if (lbl) lbl.textContent = (requisiteFilterMode === 'direct') ? 'Direct Only' : 'All Transitive';
    if (btn) {
      if (requisiteFilterMode === 'all') {
        btn.className = 'px-3 py-1.5 bg-indigo-900 text-indigo-100 border border-indigo-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs';
      } else {
        btn.className = 'px-3 py-1.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer';
      }
    }
    drawAllArrows();
  }

  function setFlowchartYearFilter(yearNum) {
    flowchartActiveYear = (yearNum === 'all' || !yearNum) ? 'all' : parseInt(yearNum, 10);
    
    // Update toolbar buttons
    ['all', 1, 2, 3, 4].forEach(y => {
      const btn = document.getElementById(`flowYearBtn-${y}`);
      if (btn) {
        if (String(y) === String(flowchartActiveYear)) {
          btn.className = 'px-2.5 py-1 bg-[#002855] text-[#E5A823] font-bold transition cursor-pointer shadow-xs border border-[#002855]';
        } else {
          btn.className = 'px-2.5 py-1 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer';
        }
      }
    });

    renderFlowchartDiagram();

    // Reset horizontal scroll
    const wrapper = document.getElementById('vectorDiagramWrapper');
    if (wrapper) wrapper.scrollLeft = 0;

    if (typeof window.showToast === 'function') {
      const yLabel = (flowchartActiveYear === 'all') ? 'All 4 Academic Years' : `Year ${flowchartActiveYear}`;
      window.showToast(`Flowchart: Showing ${yLabel}`);
    }

    if (window.spaRouter && typeof window.spaRouter.updateParam === 'function') {
      window.spaRouter.updateParam('year', flowchartActiveYear);
    }
  }

  function diagramScrollToYear(yearNum) {
    const y = Math.max(1, Math.min(4, parseInt(yearNum, 10) || 1));
    if (flowchartActiveYear !== 'all') {
      setFlowchartYearFilter('all');
    }
    const wrapper = document.getElementById('vectorDiagramWrapper');
    if (!wrapper) return;

    setTimeout(() => {
      const banner = document.getElementById(`flowchartYearBanner-${y}`);
      if (banner) {
        const scrollPos = Math.max(0, banner.offsetLeft - 42);
        wrapper.scrollLeft = scrollPos;
        try {
          wrapper.scrollTo({ left: scrollPos, behavior: 'smooth' });
        } catch (e) {}

        banner.classList.add('flowchart-year-focus');
        setTimeout(() => banner.classList.remove('flowchart-year-focus'), 1800);
      }
    }, 40);
  }

  function handleCourseClick(code) {
    const courses = getCourses();
    const course = courses.find(c => c.code === code);
    if (course && flowchartActiveYear !== 'all') {
      const courseYear = course.year || Math.ceil((course.col || 1) / 3);
      if (courseYear !== flowchartActiveYear) {
        setFlowchartYearFilter(courseYear);
      }
    }
    currentSelectedCode = code;
    highlightPrereqTree(code);
    openFlowchartDrawer(code);
    setTimeout(() => {
      const node = document.getElementById(`node-${code}`);
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }, 50);
  }

  function highlightPrereqChain(code) {
    handleCourseClick(code);
  }

  function resetDiagramPositions() {
    clearFlowchartHighlight();
    setFlowchartYearFilter('all');
    if (typeof window.showToast === 'function') {
      window.showToast('Curriculum matrix reset to official sequence.');
    }
  }

  // =========================================================================
  // GLOBAL WINDOW EXPORTS
  // =========================================================================
  window.renderFlowchartDiagram = renderFlowchartDiagram;
  window.renderFlowchartGrid = renderFlowchartDiagram;
  window.drawAllArrows = drawAllArrows;
  window.toggleShowAllArrows = toggleShowAllArrows;
  window.switchRequisiteMode = switchRequisiteMode;
  window.setFlowchartYearFilter = setFlowchartYearFilter;
  window.getFlowchartActiveYear = () => flowchartActiveYear;
  window.diagramScrollToYear = diagramScrollToYear;
  window.highlightPrereqChain = highlightPrereqChain;
  window.highlightPrereqTree = highlightPrereqTree;
  window.clearFlowchartHighlight = clearFlowchartHighlight;
  window.handleCourseClick = handleCourseClick;
  window.openFlowchartDrawer = openFlowchartDrawer;
  window.closeDetailDrawer = closeDetailDrawer;
  window.resetDiagramPositions = resetDiagramPositions;

  // Init when DOM is ready
  function initFlowchart() {
    const view = document.getElementById('view-flowchart');
    if (view && !view.classList.contains('hidden')) {
      renderFlowchartDiagram();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFlowchart);
  } else {
    setTimeout(initFlowchart, 40);
  }

})(window);
