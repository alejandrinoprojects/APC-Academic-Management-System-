/**
 * APC Academic Architecture Suite
 * Historical Curriculum Editions Dataset & Dedicated Flowchart Engine
 * File: js/past_flowchart_engine.js
 * 
 * Contains verified authentic historical curriculums for Asia Pacific College:
 * 1. BSCpE Curriculum 2021 Edition (AY 2021–2025, REV 2, 12 Trimesters, 170.0 Units, 72 Courses)
 * 2. BSCpE Curriculum 2018 Edition (AY 2018–2021, REV 1, 12 Trimesters, 174.0 Units, 74 Courses)
 * 3. BSCpE Curriculum 2015 Heritage Edition (AY 2015–2018, HERITAGE, 15 Trimesters, 212.0 Units, 88 Courses)
 * 4. BSCpE Curriculum 2010 Foundation Edition (AY 2010–2015, LEGACY, 15 Trimesters, 216.0 Units, 90 Courses)
 */

(function(window) {
  'use strict';

  // =========================================================================
  // 1. HISTORICAL EDITIONS REGISTRY & METADATA
  // =========================================================================
  const PAST_EDITIONS_META = ((window.__APC_DB__ && window.__APC_DB__.pastEditionsMeta) || {});

  // =========================================================================
  // 2. DATASETS GENERATOR FOR THE 4 HISTORICAL EDITIONS
  // =========================================================================

  // --- BSCpE 2021 Edition (72 Courses, 170.0 Units, 12 Trimesters) ---
  const PAST_COURSES_2021 = ((window.__APC_DB__ && window.__APC_DB__.pastCourses2021) || []);
  const PAST_EDITIONS_DATA = ((window.__APC_DB__ && window.__APC_DB__.pastEditionsData) || {});

  // Active Flowchart State
  let currentActiveEditionId = 'BSCpE-2021';
  let pastFlowchartActiveYear = 'all';
  let pastSelectedCourseCode = null;
  let pastHoveredCourseCode = null;

  // Category Metadata helper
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

  // Precompute reverse unlocks
  function getUnlocksMap(courses) {
    const unlocksMap = {};
    courses.forEach(c => { unlocksMap[c.code] = []; });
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

  // =========================================================================
  // 3. CORE RENDERING ENGINE FOR DEDICATED HISTORICAL FLOWCHART
  // =========================================================================

  function renderPastFlowchart(editionId, yearFilter = 'all') {
    if (editionId) {
      currentActiveEditionId = editionId;
    }
    editionId = currentActiveEditionId || 'BSCpE-2021';
    pastFlowchartActiveYear = yearFilter;

    const meta = PAST_EDITIONS_META[editionId] || PAST_EDITIONS_META['BSCpE-2021'];
    const courses = PAST_EDITIONS_DATA[editionId] || PAST_EDITIONS_DATA['BSCpE-2021'];

    // 1. Update Header Badges and Titles
    const titleEl = document.getElementById('pastFlowchartTitle');
    const badgeEl = document.getElementById('pastFlowchartBadge');
    const ayEl = document.getElementById('pastFlowchartAY');
    const metaSubEl = document.getElementById('pastFlowchartMetaSub');
    const unitsEl = document.getElementById('pastFlowchartUnits');
    const coursesCountEl = document.getElementById('pastFlowchartCoursesCount');
    const termsEl = document.getElementById('pastFlowchartTerms');
    const generationEl = document.getElementById('pastFlowchartGeneration');

    if (titleEl) titleEl.innerText = meta.editionTitle;
    if (badgeEl) {
      badgeEl.className = `px-2 py-0.5 font-mono font-black text-xs border ${meta.badgeColor}`;
      badgeEl.innerText = meta.badge;
    }
    if (ayEl) ayEl.innerText = meta.academicYears;
    if (metaSubEl) metaSubEl.innerText = `${meta.generation} • Archived Official Registrar Flowchart Specification`;
    if (unitsEl) unitsEl.innerText = meta.totalUnits;
    if (coursesCountEl) coursesCountEl.innerText = meta.totalCourses;
    if (termsEl) termsEl.innerText = `${meta.totalTerms} Trimesters (${meta.totalYears} Academic Years)`;
    if (generationEl) generationEl.innerText = meta.generation;

    // 2. Render Year Filter Tabs (Support 4 or 5 Academic Years)
    renderPastYearButtons(meta.totalYears);

    // 3. Render Table Matrix DAG
    const table = document.getElementById('pastFlowchartMatrixTable');
    if (!table) return;

    const totalYears = meta.totalYears;
    const activeYears = (pastFlowchartActiveYear === 'all')
      ? Array.from({ length: totalYears }, (_, i) => i + 1)
      : [parseInt(pastFlowchartActiveYear, 10)];

    const activeCols = [];
    activeYears.forEach(y => {
      activeCols.push((y - 1) * 3 + 1, (y - 1) * 3 + 2, (y - 1) * 3 + 3);
    });

    // Slot map lookup
    const slotMap = {};
    let maxRow = 8;
    courses.forEach(c => {
      const col = c.col || ((c.year - 1) * 3 + c.term);
      const row = c.row || 1;
      slotMap[`${col}-${row}`] = c;
      if (row > maxRow) maxRow = row;
    });

    // ── THEAD ─────────────────────────────────────────────────────────────
    let theadHtml = '<thead>';
    theadHtml += '<tr class="text-xs select-none uppercase tracking-wider font-mono">';
    theadHtml += '<th class="flow-col-no py-2 px-1 bg-[#001733] text-[#E5A823] font-black text-center border-r border-slate-700">No</th>';
    activeYears.forEach(y => {
      const yh = meta.yearHeaders[y - 1] || { year: y, ay: `Year ${y}`, title: `Academic Year ${y}`, units: '', bg: 'bg-[#002855]', text: 'text-white' };
      theadHtml += `
        <th colspan="3" id="pastYearBanner-${yh.year}" class="${yh.bg} ${yh.text} py-2 px-3 border-r border-slate-700 transition-all">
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

    // Term headers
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

    // ── TBODY ─────────────────────────────────────────────────────────────
    let tbodyHtml = '<tbody>';
    for (let r = 1; r <= maxRow; r++) {
      tbodyHtml += `<tr class="border-b border-transparent">`;
      tbodyHtml += `
        <td class="flow-col-no text-center font-mono font-black text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 border-r border-slate-300 dark:border-slate-700 select-none">
          R${r}
        </td>
      `;

      activeCols.forEach(col => {
        const course = slotMap[`${col}-${r}`];
        tbodyHtml += `<td class="flow-col-term border-r border-slate-200 dark:border-slate-800 align-top">`;
        if (course) {
          const catMeta = getCategoryMeta(course.group);
          const borderClass = catMeta.border || `border-l-${catMeta.color || 'indigo'}-500`;
          const prereqCount = Array.isArray(course.prereqs) ? course.prereqs.length : 0;
          const unitsFormatted = Number(course.units || 0).toFixed(1);

          tbodyHtml += `
            <div id="past-node-${course.code}" 
                 data-past-course="${course.code}"
                 data-col="${col}"
                 data-row="${r}"
                 style="border-left-color: ${catMeta.hex || '#4f46e5'} !important; border-left-width: 6px !important;"
                 class="course-card past-flow-card select-none relative p-2 flex flex-col justify-between cursor-pointer border border-slate-300 dark:border-slate-700 ${borderClass} border-l-[6px] shadow-2xs ${catMeta.bg || ''}">
              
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

              <!-- Card Footer: Category + Requisite Counter -->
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

    // ── TFOOT ─────────────────────────────────────────────────────────────
    let tfootHtml = '<tfoot class="border-t-2 border-slate-300 dark:border-slate-700 font-mono text-xs select-none bg-slate-50 dark:bg-slate-900">';
    tfootHtml += '<tr class="font-bold text-slate-800 dark:text-slate-200">';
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

    table.innerHTML = theadHtml + tbodyHtml + tfootHtml;

    // Attach card event listeners
    setupPastNodeEventListeners();

    // Re-draw arrows
    setTimeout(drawPastFlowchartArrows, 70);
  }

  // Render Year Buttons (All, 1, 2, 3, 4, [5])
  function renderPastYearButtons(totalYears) {
    const container = document.getElementById('pastFlowchartYearButtons');
    if (!container) return;

    let html = `
      <button type="button" onclick="window.setPastFlowchartYear('all')" id="pastFlowYearBtn-all" 
        class="px-2.5 py-1 ${pastFlowchartActiveYear === 'all' ? 'bg-[#002855] text-[#E5A823] font-bold shadow-xs border border-[#002855]' : 'hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'} transition cursor-pointer text-xs">
        All ${totalYears} Years
      </button>
    `;

    for (let y = 1; y <= totalYears; y++) {
      const isActive = String(pastFlowchartActiveYear) === String(y);
      html += `
        <button type="button" onclick="window.setPastFlowchartYear(${y})" id="pastFlowYearBtn-${y}" 
          class="px-2.5 py-1 ${isActive ? 'bg-[#002855] text-[#E5A823] font-bold shadow-xs border border-[#002855]' : 'hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'} transition cursor-pointer text-xs">
          Year ${y}
        </button>
      `;
    }

    container.innerHTML = html;
  }

  function setPastFlowchartYear(yearNum) {
    pastFlowchartActiveYear = (yearNum === 'all' || !yearNum) ? 'all' : parseInt(yearNum, 10);
    renderPastFlowchart(currentActiveEditionId, pastFlowchartActiveYear);

    const wrapper = document.getElementById('pastVectorDiagramWrapper');
    if (wrapper) wrapper.scrollLeft = 0;

    if (typeof window.showToast === 'function') {
      const yLabel = (pastFlowchartActiveYear === 'all') ? 'All Years' : `Year ${pastFlowchartActiveYear}`;
      window.showToast(`Historical Flowchart: Showing ${yLabel}`);
    }
  }

  // =========================================================================
  // 4. SVG ARROW CONNECTOR ENGINE FOR HISTORICAL FLOWCHART
  // =========================================================================

  function drawPastFlowchartArrows() {
    const svgGroup = document.getElementById('pastDiagramSvgPathsGroup');
    const svg = document.getElementById('pastDiagramSvg');
    const tableInner = document.getElementById('pastFlowchartTableInner');
    if (!svgGroup || !svg || !tableInner) return;

    const courses = PAST_EDITIONS_DATA[currentActiveEditionId] || [];
    const innerRect = tableInner.getBoundingClientRect();
    if (innerRect.width === 0 || innerRect.height === 0) return;

    svg.style.width = innerRect.width + 'px';
    svg.style.height = innerRect.height + 'px';
    svgGroup.innerHTML = '';

    const gutterX = {};
    const colLeftX = {};
    const colRightX = {};

    const tbody = tableInner.querySelector('tbody');
    if (tbody) {
      const firstRow = tbody.querySelector('tr');
      if (firstRow) {
        const tds = firstRow.querySelectorAll('td.flow-col-term');
        tds.forEach((td, i) => {
          const colIdx = i + 1;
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

    const portMap = {};
    courses.forEach(c => {
      const el = document.getElementById(`past-node-${c.code}`);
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

    // ── Transitive prereq check ──────────────────────────────────────────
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

    const edges = [];
    Object.values(portMap).forEach(tgt => {
      tgt.prereqs.forEach(pItem => {
        const pCode = (typeof pItem === 'object' && pItem !== null && pItem.code) ? pItem.code : String(pItem);
        if (isTransitivePrereq(pCode, tgt.prereqs)) return;
        const src = portMap[pCode];
        if (!src) return;
        edges.push({ src, tgt });
      });
    });

    // Long-distance arcs render first (paint under short arcs)
    edges.sort((a, b) => {
      const distA = Math.abs(a.tgt.col - a.src.col) * 1000 + Math.abs(a.tgt.midY - a.src.midY);
      const distB = Math.abs(b.tgt.col - b.src.col) * 1000 + Math.abs(b.tgt.midY - b.src.midY);
      return distB - distA;
    });

    const R = 6;
    const ABOVE_LANE = 12;

    function roundedCorner(px, py, cx, cy, nx, ny) {
      const d1 = Math.hypot(px - cx, py - cy);
      const d2 = Math.hypot(nx - cx, ny - cy);
      const rr = Math.min(R, d1 * 0.45, d2 * 0.45);
      if (rr < 0.5) return `L ${cx.toFixed(1)} ${cy.toFixed(1)}`;
      const a1x = cx + (px - cx) / d1 * rr, a1y = cy + (py - cy) / d1 * rr;
      const a2x = cx + (nx - cx) / d2 * rr, a2y = cy + (ny - cy) / d2 * rr;
      return `L ${a1x.toFixed(1)} ${a1y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${a2x.toFixed(1)} ${a2y.toFixed(1)}`;
    }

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

    edges.forEach(edge => {
      const { src, tgt } = edge;
      const x1 = src.rightX;
      const y1 = src.midY;
      const x2 = tgt.leftX;
      const y2 = tgt.midY;
      const colDiff = tgt.col - src.col;

      let pathData = '';

      if (colDiff === 0) {
        // Same-column co-requisite: right-side loop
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
            { x: x2, y: y2 }
          ]);
        }

      } else if (colDiff > 1) {
        // Multi-column forward jump: route ABOVE the cards through open horizontal corridor
        const gx1 = gutterX[src.col + 1] !== undefined
          ? gutterX[src.col + 1]
          : src.rightX + 6;
        const gx2 = gutterX[tgt.col] !== undefined
          ? gutterX[tgt.col]
          : tgt.leftX - 6;
        
        // Offset lane slightly based on vertical span to prevent collinear stacking
        const laneY = Math.min(src.topY, tgt.topY) - ABOVE_LANE;

        pathData = orthoPath([
          { x: x1, y: y1 }, // source right port
          { x: gx1, y: y1 }, // enter gutter after src col
          { x: gx1, y: laneY }, // rise above row cards
          { x: gx2, y: laneY }, // travel horizontally through clearance lane
          { x: gx2, y: y2 }, // descend through gutter before tgt col
          { x: x2, y: y2 } // enter dest left port
        ]);

      } else {
        // Backward arrow (right→left): smooth arc above
        const topY = Math.min(y1, y2) - 28;
        pathData = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${topY.toFixed(1)}, ${x2.toFixed(1)} ${topY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      }

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', pathData);
      path.setAttribute('data-from', src.code);
      path.setAttribute('data-to', tgt.code);
      path.setAttribute('class', 'past-dag-arrow');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#1e40af');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('marker-end', 'url(#past-diag-arrow-default)');
      path.style.opacity = '0.55';
      svgGroup.appendChild(path);
    });

    if (pastSelectedCourseCode) {
      highlightPastPrereqTree(pastSelectedCourseCode);
    } else if (pastHoveredCourseCode) {
      highlightPastPrereqTree(pastHoveredCourseCode);
    }
  }

  // =========================================================================
  // 5. INTERACTION & DETAIL DRAWER
  // =========================================================================

  function setupPastNodeEventListeners() {
    const cards = document.querySelectorAll('.past-flow-card');
    cards.forEach(card => {
      const code = card.getAttribute('data-past-course');
      if (!code) return;

      card.addEventListener('mouseenter', () => {
        pastHoveredCourseCode = code;
        if (!pastSelectedCourseCode) {
          highlightPastPrereqTree(code);
        }
      });

      card.addEventListener('mouseleave', () => {
        pastHoveredCourseCode = null;
        if (!pastSelectedCourseCode) {
          clearPastFlowchartHighlight();
        } else {
          highlightPastPrereqTree(pastSelectedCourseCode);
        }
      });

      card.addEventListener('click', (e) => {
        e.stopPropagation();
        if (pastSelectedCourseCode === code) {
          clearPastFlowchartHighlight();
        } else {
          pastSelectedCourseCode = code;
          highlightPastPrereqTree(code);
          openPastFlowchartDrawer(code);
        }
      });
    });
  }

  function highlightPastPrereqTree(activeCode) {
    const courses = PAST_EDITIONS_DATA[currentActiveEditionId] || [];
    const unlocksMap = getUnlocksMap(courses);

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

    const cards = document.querySelectorAll('.past-flow-card');
    cards.forEach(card => {
      const code = card.getAttribute('data-past-course');
      card.classList.remove('active-selected', 'feeder-highlight', 'dependent-highlight', 'dimmed');
      if (code === activeCode) {
        card.classList.add('active-selected');
      } else if (feederSet.has(code)) {
        card.classList.add('feeder-highlight');
      } else if (dependentSet.has(code)) {
        card.classList.add('dependent-highlight');
      }
    });

    const paths = document.querySelectorAll('.past-dag-arrow');
    paths.forEach(path => {
      const from = path.getAttribute('data-from');
      const to = path.getAttribute('data-to');
      path.classList.remove('feeder-arrow', 'dependent-arrow', 'dimmed-arrow');

      const isFeeder = (to === activeCode && feederSet.has(from)) || (feederSet.has(from) && feederSet.has(to));
      const isDependent = (from === activeCode && dependentSet.has(to)) || (dependentSet.has(from) && dependentSet.has(to));

      if (isFeeder) {
        path.classList.add('feeder-arrow');
        path.setAttribute('marker-end', 'url(#past-diag-arrow-feeder)');
        path.style.opacity = '1';
      } else if (isDependent) {
        path.classList.add('dependent-arrow');
        path.setAttribute('marker-end', 'url(#past-diag-arrow-dependent)');
        path.style.opacity = '1';
      } else {
        path.classList.add('dimmed-arrow');
        path.style.opacity = '0.04';
      }
    });
  }

  function clearPastFlowchartHighlight() {
    pastSelectedCourseCode = null;
    pastHoveredCourseCode = null;

    const cards = document.querySelectorAll('.past-flow-card');
    cards.forEach(card => {
      card.classList.remove('active-selected', 'feeder-highlight', 'dependent-highlight', 'dimmed');
    });

    const paths = document.querySelectorAll('.past-dag-arrow');
    paths.forEach(path => {
      path.classList.remove('feeder-arrow', 'dependent-arrow', 'dimmed-arrow');
      path.setAttribute('marker-end', 'url(#past-diag-arrow-default)');
      path.style.opacity = '0.55';
    });

    closePastFlowchartDrawer();
  }

  function openPastFlowchartDrawer(code) {
    const courses = PAST_EDITIONS_DATA[currentActiveEditionId] || [];
    const course = courses.find(c => c.code === code);
    if (!course) return;

    const drawer = document.getElementById('pastFlowchartDetailDrawer');
    if (!drawer) return;

    const codeEl = document.getElementById('pastDrawerCourseCode');
    const titleEl = document.getElementById('pastDrawerCourseTitle');
    const metaEl = document.getElementById('pastDrawerCourseMeta');
    const prereqsEl = document.getElementById('pastDrawerPrereqsList');
    const dependentsEl = document.getElementById('pastDrawerDependentsList');
    const descEl = document.getElementById('pastDrawerDescriptionText');

    if (codeEl) codeEl.innerText = course.code;
    if (titleEl) titleEl.innerText = course.title;
    if (metaEl) {
      metaEl.innerText = `Year ${course.year} • Term ${course.term} • ${Number(course.units || 0).toFixed(1)} Units (${course.lec || 0} Lec / ${course.lab || 0} Lab) • ${course.group || 'Core'}`;
    }

    if (prereqsEl) {
      if (Array.isArray(course.prereqs) && course.prereqs.length > 0) {
        prereqsEl.innerHTML = course.prereqs.map(p => {
          const pCode = (typeof p === 'object' && p !== null && p.code) ? p.code : String(p).trim();
          return `<span class="inline-block px-2 py-0.5 bg-blue-900/80 text-blue-200 border border-blue-700 text-xs font-mono mr-1 mb-1">← ${pCode}</span>`;
        }).join('');
      } else {
        prereqsEl.innerText = 'None (Entry Subject)';
      }
    }

    const unlocksMap = getUnlocksMap(courses);
    const dependents = unlocksMap[course.code] || [];
    if (dependentsEl) {
      if (dependents.length > 0) {
        dependentsEl.innerHTML = dependents.map(d => {
          return `<span class="inline-block px-2 py-0.5 bg-emerald-900/80 text-emerald-200 border border-emerald-700 text-xs font-mono mr-1 mb-1">${d} </span>`;
        }).join('');
      } else {
        dependentsEl.innerText = 'None (Terminal Subject)';
      }
    }

    if (descEl) {
      descEl.innerText = course.desc || 'Official course syllabus scope text from historical curriculum record.';
    }

    drawer.classList.remove('hidden');
    if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
      window.spaRouter.onModalOpen('past-course-detail', { course: code });
    }
  }

  function closePastFlowchartDrawer() {
    const drawer = document.getElementById('pastFlowchartDetailDrawer');
    if (drawer) drawer.classList.add('hidden');
    if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
      window.spaRouter.onModalClose('past-course-detail');
    }
  }

  // =========================================================================
  // GLOBAL WINDOW EXPORTS
  // =========================================================================
  window.PAST_EDITIONS_META = PAST_EDITIONS_META;
  window.PAST_EDITIONS_DATA = PAST_EDITIONS_DATA;
  window.renderPastFlowchart = renderPastFlowchart;
  window.setPastFlowchartYear = setPastFlowchartYear;
  window.drawPastFlowchartArrows = drawPastFlowchartArrows;
  window.openPastFlowchartDrawer = openPastFlowchartDrawer;
  window.closePastFlowchartDrawer = closePastFlowchartDrawer;
  window.clearPastFlowchartHighlight = clearPastFlowchartHighlight;

})(window);
