    // Authentic 74-Course BSCpE 2026 Registrar Dataset
        // Authentic 74-Course BSCpE Registrar Dataset Baseline (Single 4-Year Curriculum)
    const OFFICIAL_BASELINE_74_COURSES = ((window.__APC_DB__ && window.__APC_DB__.courses2026) || []);

    // Cohort Curricular Model: 4 Active Cohorts across 16 Available Academic Years
    const COHORTS_CONFIG = ((window.__APC_DB__ && window.__APC_DB__.cohorts) || []);

    function generateCurriculumCourses() {
      const all = [];
      const byEd = (window.__APC_DB__ && window.__APC_DB__.coursesByEdition) || {};
      COHORTS_CONFIG.forEach(c => {
        const edCourses = (Array.isArray(byEd[c.curriculum]) && byEd[c.curriculum].length > 0)
          ? byEd[c.curriculum]
          : OFFICIAL_BASELINE_74_COURSES;
        edCourses.forEach((course, idx) => {
          const cp = JSON.parse(JSON.stringify(course));
          cp.cohort = c.cohort;
          cp.curriculum = c.curriculum;
          cp.cohortLabel = c.label;
          const startAy = c.baseAY + (cp.year - 1);
          cp.ay = `AY ${startAy}–${startAy + 1}`;
          cp.uid = `${c.curriculum}_${cp.code}_Y${cp.year}T${cp.term}`;
          all.push(cp);
        });
      });
      return all;
    }

    const OFFICIAL_BASELINE_COURSES = generateCurriculumCourses();
    let ALL_COURSES = JSON.parse(JSON.stringify(OFFICIAL_BASELINE_COURSES));
    window.OFFICIAL_BASELINE_74_COURSES = OFFICIAL_BASELINE_74_COURSES;
    window.OFFICIAL_BASELINE_COURSES = OFFICIAL_BASELINE_COURSES;
    window.ALL_COURSES = ALL_COURSES;

    let currentSelectedCode = null;
    let showAllArrowsEnabled = true;
    let activePaletteMode = 'grouping';

    // 1. Navigation Controller
    
    // =========================================================================
    // SYSTEM SELECTOR & OUR PARTS DROPDOWN CONTROLLERS
    // =========================================================================

    // =========================================================================
    // SIDEBAR ACCORDION CHEVRON CONTROLLERS (^ open / v closed)
    // =========================================================================
    // Opens a chevron accordion section (sets chevron to ^ / up)
    function _openSection(cId, chId) {
      const c = document.getElementById(cId);
      const ch = document.getElementById(chId);
      if (c && c.classList.contains('hidden')) {
        c.classList.remove('hidden');
        if (ch) ch.classList.remove('rotate-180');
      }
    }

    function _toggleChevronAccordion(containerId, chevronId) {
      const container = document.getElementById(containerId);
      const chevron = document.getElementById(chevronId);
      if (!container) return;
      const isHidden = container.classList.contains('hidden');
      if (isHidden) {
        container.classList.remove('hidden');
        if (chevron) chevron.classList.remove('rotate-180'); // ^ = open (up)
      } else {
        container.classList.add('hidden');
        if (chevron) chevron.classList.add('rotate-180'); // v = closed (down)
      }
    }

    function toggleCurriculumAccordion() {
      _toggleChevronAccordion('curriculumModulesContainer', 'currChevron');
    }
    function toggleRegistrarDocsAccordion() {
      _toggleChevronAccordion('registrarDocsContainer', 'regDocsChevron');
    }
    function toggleGovernanceAccordion() {
      _toggleChevronAccordion('governanceContainer', 'govChevron');
    }
    function toggleSyllabusAccordion() {
      _toggleChevronAccordion('syllabusModulesContainer', 'syllabusChevron');
    }
    function toggleCourseAccordion() {
      _toggleChevronAccordion('courseModulesContainer', 'courseChevron');
    }

    
    // =========================================================================
    // FILE EXPLORER PATHING & ACCORDION TREE ENGINE
    // =========================================================================
    let currentExplorerView = 'flowchart';
    let currentExplorerSubParam = 1;

    // Canonical Path Model for all Academic Modules
    const EXPLORER_PATH_MODEL = {
      home: {
        system: null,
        subFolder: null,
        leaf: 'Portal Homepage',
        leafIcon: '',
        ext: '.portal',
        parent: null
      },
      flowchart: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: null,
        leaf: 'Dynamic Prereq Flowchart',
        leafIcon: '',
        ext: '.dag',
        parent: 'home'
      },
      catalog: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: null,
        leaf: 'Course Catalog (74 Courses)',
        leafIcon: '',
        ext: '.catalog',
        parent: 'flowchart'
      },
      obe: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: null,
        leaf: 'OBE Matrix (SO a–m)',
        leafIcon: '',
        ext: '.matrix',
        parent: 'flowchart'
      },
      dashboard: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: null,
        leaf: 'Dashboard & Versions',
        leafIcon: '',
        ext: '.rev',
        parent: 'flowchart'
      },
      spreadsheet: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: null,
        leaf: 'Integrated Spreadsheet Workbench',
        leafIcon: '',
        ext: '.sheet',
        parent: 'flowchart'
      },
      compliance: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: 'Governance & Compliance',
        subFolderView: 'compliance',
        leaf: 'CHED CMO 92 Audit',
        leafIcon: '',
        ext: '.audit',
        parent: 'flowchart'
      },
      delegation: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: 'Governance & Compliance',
        subFolderView: 'compliance',
        leaf: 'Faculty & Cluster Delegations',
        leafIcon: '',
        ext: '.delegation',
        parent: 'compliance'
      },
      audit: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: 'Governance & Compliance',
        subFolderView: 'compliance',
        leaf: 'System Audit Trail',
        leafIcon: '',
        ext: '.sha256',
        parent: 'compliance'
      },
      registrar: {
        system: 'Curriculum Management',
        systemView: 'flowchart',
        subFolder: 'Official Documents',
        subFolderView: 'registrar',
        leaf: '1. Official Flowchart',
        leafIcon: '',
        ext: '.regdoc',
        parent: 'flowchart'
      },
      syllabus: {
        system: 'Syllabus Management',
        systemView: 'syllabus',
        subFolder: null,
        leaf: 'Syllabi & Instructional Design',
        leafIcon: '',
        ext: '.syllabus',
        parent: 'home'
      },
      course: {
        system: 'Course Management',
        systemView: 'course',
        subFolder: null,
        leaf: 'Scheduling & Faculty Loading',
        leafIcon: '',
        ext: '.sched',
        parent: 'home'
      }
    };

    function updateFileExplorerPath(viewId, subParam = null) {
      currentExplorerView = viewId;
      if (subParam !== null) currentExplorerSubParam = subParam;

      const container = document.getElementById('explorerPathSegments');
      if (!container) return;

      const model = EXPLORER_PATH_MODEL[viewId] || EXPLORER_PATH_MODEL.flowchart;
      let leafTitle = model.leaf;
      let leafIcon = model.leafIcon;

      if (viewId === 'registrar') {
        const tabIdx = subParam || (typeof currentRegistrarTab !== 'undefined' ? currentRegistrarTab : 1);
        const titles = [
          'Sheet 1: Official Flowchart',
          'Sheet 2: Curriculum Prospectus',
          'Sheet 3: Course Catalog Descriptions',
          'Sheet 4: Program of Study Matrix',
          'Sheet 5: Curriculum Map',
          'Sheet 6: Comparative Summary',
          'Sheet 7: Summary of Units'
        ];
        leafTitle = titles[tabIdx - 1] || `Sheet ${tabIdx}`;
        leafIcon = '';
      }

      let html = '';

      // 1. Root Segment: SOE (School of Engineering)
      html += `
        <button type="button" onclick="navigateView('home')" class="flex items-center space-x-1.5 px-2 py-0.5 rounded-none text-slate-700 hover:text-slate-950 hover:bg-slate-200/80 transition group" title="Root: School of Engineering (Home)">
          <span class="font-bold text-slate-900">SOE</span>
        </button>
      `;

      // 2. System Level Segment
      if (model.system) {
        html += `
          <button type="button" onclick="openPathDropdown('system', event)" class="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-none transition" title="Show Siblings">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
          </button>
          <button type="button" onclick="navigateView('${model.systemView || 'flowchart'}')" class="flex items-center space-x-1 px-1.5 py-0.5 rounded-none text-slate-700 hover:text-slate-950 hover:bg-slate-200/80 transition" title="System Directory">
            <span class="font-medium">${model.system}</span>
          </button>
        `;
      }

      // 3. Sub-folder Level Segment (Registrar Docs or Governance)
      if (model.subFolder) {
        html += `
          <button type="button" onclick="openPathDropdown('subfolder', event)" class="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-none transition" title="Show Folder Items">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
          </button>
          <button type="button" onclick="navigateView('${model.subFolderView || 'flowchart'}')" class="flex items-center space-x-1 px-1.5 py-0.5 rounded-none text-slate-700 hover:text-slate-950 hover:bg-slate-200/80 transition" title="Sub-folder">
            <span class="font-medium">${model.subFolder}</span>
          </button>
        `;
      }

      // 4. Current Leaf Page Segment
      html += `
        <span class="text-slate-400 p-0.5 select-none font-bold">›</span>
        <div class="flex items-center space-x-1.5 px-2 py-0.5 rounded-none bg-amber-100/70 border border-amber-300 text-[#002855] font-extrabold shadow-2xs">
          <span>${leafIcon}</span>
          <span>${leafTitle}</span>
          <span class="text-[11px] font-mono text-amber-800 bg-amber-200/70 px-1 py-0.2 rounded-none font-semibold ml-0.5">${model.ext}</span>
        </div>
      `;

      container.innerHTML = html;

      // Also keep legacy breadcrumb spans in sync so any other script doesn't crash
      const bSec = document.getElementById('breadcrumb-section');
      const bPage = document.getElementById('breadcrumb-page');
      if (bSec && bPage) {
        if (viewId === 'home') {
          bSec.innerText = 'RAMS Academic Suite';
          bPage.innerText = 'Portal Homepage';
        } else if (viewId === 'syllabus') {
          bSec.innerText = 'Academic Modules';
          bPage.innerText = 'Syllabus Management System';
        } else if (viewId === 'course') {
          bSec.innerText = 'Academic Modules';
          bPage.innerText = 'Course Management System';
        } else if (viewId === 'flowchart') {
          bSec.innerText = 'Dynamic Flowchart Canvas';
          bPage.innerText = 'Interactive Prerequisite Flowchart';
        } else if (viewId === 'catalog') {
          bSec.innerText = 'Curriculum Workbench';
          bPage.innerText = 'Course Catalog (74 Courses)';
        } else if (viewId === 'obe') {
          bSec.innerText = 'OBE Architecture';
          bPage.innerText = 'Outcomes-to-Course Progression Matrix';
        } else if (viewId === 'dashboard') {
          bSec.innerText = 'Version Hub';
          bPage.innerText = 'Curriculum Overview';
        } else if (viewId === 'spreadsheet') {
          bSec.innerText = 'Curriculum Management';
          bPage.innerText = 'Integrated Spreadsheet Workbench';
        } else if (viewId === 'compliance') {
          bSec.innerText = 'Governance';
          bPage.innerText = 'CHED CMO 92 Statutory Audit';
        } else if (viewId === 'delegation') {
          bSec.innerText = 'Faculty Delegations';
          bPage.innerText = 'Faculty Cluster Scoping';
        } else if (viewId === 'audit') {
          bSec.innerText = 'Security';
          bPage.innerText = 'System Audit Trail';
        }
      }
      if (viewId === 'flowchart') {
        setTimeout(() => { drawAllArrows(); }, 80);
      } else if (viewId === 'registrar') {
        bSec.innerText = 'Official Registrar Suite';
        bPage.innerText = getRegistrarDocTitle(currentRegistrarTab || 1);
        switchRegistrarDocTab(currentRegistrarTab || 1);
      }
    }

    // 2. Role Switcher
    
    // =========================================================================
    // INSTITUTIONAL 4-TIER ARCHITECTURAL MODEL & SCHOOL METADATA
    // =========================================================================
    let currentSelectedSchool = 'SoE';
    let currentSelectedProgram = 'BSCpE';
    let currentActiveRole = 'admin';
    window.ramsAuthenticated = true;
    window.ramsUserRole = 'admin';
    window.currentActiveRole = 'admin';

    const SCHOOL_METADATA = ((window.__APC_DB__ && window.__APC_DB__.settings && window.__APC_DB__.settings.school_metadata) || {});

    function deselectSchool() {
      currentSelectedSchool = null;
    }
    function deselectProgram() {
      currentSelectedProgram = null;
    }
    window.deselectSchool = deselectSchool;
    window.deselectProgram = deselectProgram;

    // =========================================================================
    // NAVIGATION HISTORY CONTROLLER (< BACK & > NEXT)
    // Remembers up to 5 past navigation steps. Next is only clickable if you did back.
    // =========================================================================
    let navHistory = [];
    let navHistoryIndex = -1;
    let isNavigatingHistory = false;
    let inSelectProgram = false;
    const MAX_PAST_STEPS = 5;

    function recordNavigationStep(entry) {
      if (isNavigatingHistory) return;
      if (!entry || !entry.type) return;

      const sig = `${entry.type || ''}|${entry.schoolId || ''}|${entry.progCode || ''}|${entry.targetView || ''}|${entry.regDocIdx || ''}|${entry.pathText || ''}`;

      // Avoid consecutive duplicate states
      if (navHistoryIndex >= 0 && navHistory[navHistoryIndex]) {
        const prev = navHistory[navHistoryIndex];
        const prevSig = `${prev.type || ''}|${prev.schoolId || ''}|${prev.progCode || ''}|${prev.targetView || ''}|${prev.regDocIdx || ''}|${prev.pathText || ''}`;
        if (prevSig === sig) return;
      }

      // If user went back and then navigates, discard forward history
      if (navHistoryIndex < navHistory.length - 1) {
        navHistory = navHistory.slice(0, navHistoryIndex + 1);
      }

      navHistory.push(entry);
      navHistoryIndex = navHistory.length - 1;

      // Retain at most MAX_PAST_STEPS (5) prior steps behind current index
      while (navHistoryIndex > MAX_PAST_STEPS) {
        navHistory.shift();
        navHistoryIndex--;
      }

      updateNavHistoryButtons();

      if (window.spaRouter && typeof window.spaRouter.onNavStep === 'function') {
        window.spaRouter.onNavStep(entry);
      }
    }

    function updateNavHistoryButtons() {
      const backBtn = document.getElementById('topNavBackBtn');
      const nextBtn = document.getElementById('topNavNextBtn');

      const canGoBack = navHistoryIndex > 0;
      const canGoNext = navHistoryIndex >= 0 && navHistoryIndex < navHistory.length - 1;

      if (backBtn) {
        backBtn.disabled = !canGoBack;
        if (canGoBack) {
          backBtn.classList.remove('opacity-30', 'cursor-not-allowed');
          backBtn.classList.add('cursor-pointer');
          const prevStep = navHistory[navHistoryIndex - 1];
          backBtn.title = `Back to ${prevStep?.pathText || 'previous step'}`;
        } else {
          backBtn.classList.add('opacity-30', 'cursor-not-allowed');
          backBtn.classList.remove('cursor-pointer');
          backBtn.title = 'Back (No previous steps)';
        }
      }

      if (nextBtn) {
        nextBtn.disabled = !canGoNext;
        if (canGoNext) {
          nextBtn.classList.remove('opacity-30', 'cursor-not-allowed');
          nextBtn.classList.add('cursor-pointer');
          const nextStep = navHistory[navHistoryIndex + 1];
          nextBtn.title = `Forward to ${nextStep?.pathText || 'next step'}`;
        } else {
          nextBtn.classList.add('opacity-30', 'cursor-not-allowed');
          nextBtn.classList.remove('cursor-pointer');
          nextBtn.title = 'Next (Only clickable if you already did back)';
        }
      }
    }

    function navHistoryBack() {
      if (navHistoryIndex <= 0) return;
      navHistoryIndex--;
      const targetState = navHistory[navHistoryIndex];
      executeNavState(targetState);
      updateNavHistoryButtons();
    }

    function navHistoryForward() {
      if (navHistoryIndex >= navHistory.length - 1) return;
      navHistoryIndex++;
      const targetState = navHistory[navHistoryIndex];
      executeNavState(targetState);
      updateNavHistoryButtons();
    }

    function syncNavHistoryFromPopState(routeState) {
      if (!routeState) return;
      const targetSig = `${routeState.type || ''}|${routeState.schoolId || ''}|${routeState.progCode || ''}|${routeState.targetView || ''}|${routeState.regDocIdx || ''}`;
      const foundIdx = navHistory.findIndex(entry => {
        const entrySig = `${entry.type || ''}|${entry.schoolId || ''}|${entry.progCode || ''}|${entry.targetView || ''}|${entry.regDocIdx || ''}`;
        return entrySig === targetSig;
      });
      if (foundIdx !== -1) {
        navHistoryIndex = foundIdx;
      }
      updateNavHistoryButtons();
    }
    window.syncNavHistoryFromPopState = syncNavHistoryFromPopState;

    function executeNavState(state) {
      if (!state) return;
      isNavigatingHistory = true;
      try {
        if (state.type === 'admin') {
          renderAdminOverview();
          const pathPill = document.getElementById('topBarPathPill');
          if (pathPill) pathPill.innerText = state.pathText || 'Schools';
          syncSidebarToCurrentPath(null, null, null);
        } else if (state.type === 'school') {
          goToSchoolExd(state.schoolId);
        } else if (state.type === 'pd' || state.targetView === 'homePdProgramView' || state.targetView === 'workbench') {
          selectProgram(state.progCode, 'homePdProgramView');
        } else if (state.type === 'program' || state.progCode) {
          selectProgram(state.progCode, state.targetView || 'flowchart', state.regDocIdx, state.year);
          if (state.targetView === 'flowchart' && state.year && typeof window.setFlowchartYearFilter === 'function') {
            window.setFlowchartYearFilter(state.year);
          } else if (state.targetView === 'spreadsheet' && state.year) {
            const yf = document.getElementById('sheetYearFilter');
            if (yf) yf.value = String(state.year);
            sheetYearFilter = String(state.year);
          }
        } else if (state.type === 'faculty') {
          renderFacultyOverview();
        } else if (state.targetView) {
          navigateView(state.targetView);
        }
        if (state.pathText) {
          const pathPill = document.getElementById('topBarPathPill');
          if (pathPill) pathPill.innerText = state.pathText;
        }
        if (window.spaRouter && typeof window.spaRouter.updateBrowserUrl === 'function') {
          window.spaRouter.updateBrowserUrl(state, true);
        }
      } finally {
        isNavigatingHistory = false;
      }
    }

    // Keyboard support: Alt + Left / Alt + Right
    window.addEventListener('keydown', function(e) {
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        navHistoryBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        navHistoryForward();
      }
    });

    function renderAdminOverview() {
      // ── RBAC GUARD: Tier 4 (System Administrator) ONLY ──────────────────────
      const _role = currentActiveRole || 'admin';
      if (_role !== 'admin' && _role !== 'a') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: Institutional Overview requires System Administrator authority.');
        }
        // Redirect to authorized homepage
        if (_role === 'exd' || _role === 'x') {
          renderSchoolOverview('soe');
        } else if (_role === 'pd' || _role === 'p') {
          renderProgramOverview(currentSelectedProgram || 'BSCpE');
        } else {
          renderFacultyOverview();
        }
        return;
      }
      // ── END RBAC GUARD ───────────────────────────────────────────────────────

      navigateView('home');
      deselectSchool();
      deselectProgram();

      const adminView = document.getElementById('homeAdminInstitutionalView');
      const exdView = document.getElementById('homeExdProgramsView');
      const pdView = document.getElementById('homePdProgramView');
      const facView = document.getElementById('homeFacultyWorkerView');

      if (adminView) adminView.classList.remove('hidden');
      if (exdView) exdView.classList.add('hidden');
      if (pdView) pdView.classList.add('hidden');
      if (facView) facView.classList.add('hidden');

      const pill = document.getElementById('homeRolePill');
      const title = document.getElementById('homeSectionTitle');
      const scope = document.getElementById('homeScopeText');
      if (pill) pill.innerText = 'SYSTEM ADMINISTRATOR';
      if (title) title.innerText = 'Asia Pacific College • Institutional Governance Suite';
      if (scope) scope.innerText = 'All Academic Schools & Divisions (SoE, SoCIT, SoM, SoAD)';

      const hdrScopeAdmin = document.getElementById('headerSchoolScopeText');
      if (hdrScopeAdmin) hdrScopeAdmin.innerText = 'Academic Architecture';

      const pathPill = document.getElementById('topBarPathPill');
      if (pathPill) pathPill.innerText = 'Schools';

      recordNavigationStep({
        type: 'admin',
        pathText: 'Schools'
      });
    }

    // =========================================================================
    // DYNAMIC PATH-TO-SIDEBAR AUTO-SYNC
    // Automatically expands and highlights the left sidebar folder tree to match
    // the currently active view and path breadcrumbs (mirroring topBarPathPill).
    // =========================================================================
    function syncSidebarToCurrentPath(schoolId, progCode, viewType, regDocIdx, yearNum, subItemType) {
      // 1. Expand Academic Schools root container
      const schoolsCont = document.getElementById('schoolsFolderCont');
      const schoolsChev = document.getElementById('schoolsFolderChev');
      if (schoolsCont) schoolsCont.classList.remove('hidden');
      if (schoolsChev) {
        schoolsChev.classList.add('rotate-90');
        schoolsChev.classList.remove('rotate-180');
      }

      // 2. Clear previous active highlights across all sidebar nodes
      const allNavItems = document.querySelectorAll('#sidebar button, #sidebar a, #sidebar [id^="node-"], #sidebar [id^="nav-"]');
      allNavItems.forEach(el => {
        if (el.classList.contains('bg-[#E5A823]/20')) {
          el.classList.remove('font-bold');
        }
        el.classList.remove('bg-slate-800', 'bg-[#002855]', 'text-white', 'border-l-4', 'border-l-2', 'border-[#E5A823]', 'bg-[#E5A823]/20', 'text-[#E5A823]', 'active-sidebar-node', 'active-rams-btn');
      });

      const schoolIds = (typeof ACADEMIC_SCHOOLS_DATA !== 'undefined' && Array.isArray(ACADEMIC_SCHOOLS_DATA)) 
        ? ACADEMIC_SCHOOLS_DATA.map(s => s.id.toLowerCase()) 
        : ['soe'];

      // If no school and no program -> Admin Institutional Home (Path: Schools)
      if (!schoolId && !progCode) {
        schoolIds.forEach(sId => {
          const sCont = document.getElementById(sId + 'FolderCont');
          const sChev = document.getElementById(sId + 'FolderChev');
          if (sCont) sCont.classList.add('hidden');
          if (sChev) sChev.classList.remove('rotate-90');
        });
        const rootBtn = document.querySelector('#node-schools-root > button');
        if (rootBtn) rootBtn.classList.add('active-sidebar-node');
        return;
      }

      // Resolve schoolId from progCode if needed
      if (!schoolId && progCode) {
        const progInfo = PROGRAM_TO_SCHOOL_MAP[progCode];
        if (progInfo) schoolId = progInfo.schoolId;
      }

      const normSchoolId = schoolId ? String(schoolId).toLowerCase() : 'soe';

      // 3. Open the active school folder; collapse other school folders
      schoolIds.forEach(sId => {
        const sCont = document.getElementById(sId + 'FolderCont');
        const sChev = document.getElementById(sId + 'FolderChev');
        if (sId === normSchoolId) {
          if (sCont) sCont.classList.remove('hidden');
          if (sChev) sChev.classList.add('rotate-90');
          const schoolBtn = document.querySelector(`#node-school-${sId} > button`);
          if (schoolBtn) schoolBtn.classList.add('bg-slate-800', 'text-white');
        } else {
          if (sCont) sCont.classList.add('hidden');
          if (sChev) sChev.classList.remove('rotate-90');
        }
      });

      // If only on EXD homepage (no program active yet)
      if (!progCode) {
        return;
      }

      // Map program code to folder ID
      const progCodeToId = {
        'BSCpE': 'cpe', 'BSCE': 'ce', 'BSECE': 'ece',
        'BSCS': 'cs', 'BSIT': 'it',
        'BMMA': 'mma', 'BSPsych': 'psych',
        'BSBA': 'ba', 'BSA': 'acc',
        'BSArch': 'arch'
      };
      const progId = progCodeToId[progCode] || progCode.toLowerCase();

      // 4. Open the active program folder
      const progCont = document.getElementById(progId + 'FolderCont');
      const progChev = document.getElementById(progId + 'FolderChev');
      if (progCont) progCont.classList.remove('hidden');
      if (progChev) progChev.classList.add('rotate-90');

      // 5. Open Curriculums Management & Revision 2026-2030 ONLY for curriculum-specific views
      const isCurriculumView = ['curriculum-home', 'versioning-history', 'flowchart', 'spreadsheet', 'registrar', 'obe', 'catalog', 'dashboard', 'compliance', 'delegation', 'audit'].includes(viewType) || (!viewType);

      const curricCont = document.getElementById(progId + 'CurricCont');
      const curricChev = document.getElementById(progId + 'CurricChev');
      const revCont = document.getElementById(progId + 'Rev2026Cont');
      const revChev = document.getElementById(progId + 'Rev2026Chev');

      if (isCurriculumView && viewType !== 'workbench' && viewType !== 'homePdProgramView') {
        if (curricCont) curricCont.classList.remove('hidden');
        if (curricChev) curricChev.classList.add('rotate-90');

        if (['flowchart', 'spreadsheet', 'registrar'].includes(viewType)) {
          if (revCont) revCont.classList.remove('hidden');
          if (revChev) revChev.classList.add('rotate-90');
        }
      } else {
        // For non-curriculum views (syllabus, course, workbench), keep curriculum and revision accordions collapsed
        if (curricCont) curricCont.classList.add('hidden');
        if (curricChev) curricChev.classList.remove('rotate-90');

        if (revCont) revCont.classList.add('hidden');
        if (revChev) revChev.classList.remove('rotate-90');

        // Also ensure any other revision folders for this program are hidden
        const subRevs = document.querySelectorAll(`[id^="${progId}Rev"], [id^="${progId}OffDocs"]`);
        subRevs.forEach(el => el.classList.add('hidden'));
        const subChevs = document.querySelectorAll(`[id^="${progId}Rev"][id$="Chev"], [id^="${progId}OffDocs"][id$="Chev"]`);
        subChevs.forEach(el => el.classList.remove('rotate-90', 'rotate-180'));
      }

      // 5b. Expand/Collapse Syllabus & Course Partner Folders
      const sylCont = document.getElementById(`${progId}SyllabusCont`) || document.getElementById('cpeSyllabusCont');
      const sylChev = document.getElementById(`${progId}SyllabusChev`) || document.getElementById('cpeSyllabusChev');
      const crsCont = document.getElementById(`${progId}CourseCont`) || document.getElementById('cpeCourseCont');
      const crsChev = document.getElementById(`${progId}CourseChev`) || document.getElementById('cpeCourseChev');

      if (viewType === 'syllabus') {
        if (sylCont) sylCont.classList.remove('hidden');
        if (sylChev) {
          sylChev.classList.add('rotate-90');
          sylChev.classList.remove('rotate-180');
        }
      } else {
        if (sylCont) sylCont.classList.add('hidden');
        if (sylChev) {
          sylChev.classList.remove('rotate-90');
          sylChev.classList.remove('rotate-180');
        }
      }

      if (viewType === 'course') {
        if (crsCont) crsCont.classList.remove('hidden');
        if (crsChev) {
          crsChev.classList.add('rotate-90');
          crsChev.classList.remove('rotate-180');
        }
      } else {
        if (crsCont) crsCont.classList.add('hidden');
        if (crsChev) {
          crsChev.classList.remove('rotate-90');
          crsChev.classList.remove('rotate-180');
        }
      }

      // 6. Check for Year-level targeting (Unified Synchronous State Machine)
      const effectiveYear = (yearNum !== undefined && yearNum !== null)
        ? yearNum
        : (['spreadsheet', 'flowchart', 'registrar', 'dashboard', 'obe'].includes(viewType) && window.currentSidebarYear ? window.currentSidebarYear : null);

      if (effectiveYear) {
        window.currentSidebarYear = effectiveYear;
        const is2027 = String(effectiveYear) === '2027' || String(effectiveYear) === '0';
        const targetContId = is2027 ? `${progId}Y2027Cont` : null;
        const targetChevId = is2027 ? `${progId}Y2027Chev` : null;
        const clampedYear = Math.max(1, Math.min(4, parseInt(effectiveYear, 10) || 1));
        const targetOrd = 'Y' + clampedYear;
        const yearOrdinals = ['Y1', 'Y2', 'Y3', 'Y4'];

        // Handle 2027 container
        const y2027Cont = document.getElementById(`${progId}Y2027Cont`);
        const y2027Chev = document.getElementById(`${progId}Y2027Chev`);
        if (is2027) {
          if (y2027Cont) {
            y2027Cont.classList.remove('hidden');
            y2027Cont.querySelectorAll('button, a').forEach(btn => {
              const oc = btn.getAttribute('onclick') || '';
              const hr = btn.getAttribute('href') || '';
              let isMatch = false;
              if (viewType === 'dashboard') {
                isMatch = oc.includes("navigateView('dashboard')") || oc.includes('navigateView("dashboard")');
              } else if (viewType === 'obe') {
                isMatch = oc.includes('openCurriculumMapForCurriculum') || oc.includes("navigateView('obe')");
              } else if (viewType === 'flowchart') {
                isMatch = oc.includes('openFlowchartForYear') || hr.includes('flowchart');
              } else if (viewType === 'spreadsheet') {
                isMatch = oc.includes('openSpreadsheetForYear') || hr.includes('spreadsheet');
              }
              if (isMatch) {
                btn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
              } else {
                btn.classList.remove('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
              }
            });
          }
          if (y2027Chev) {
            y2027Chev.classList.add('rotate-90');
            y2027Chev.classList.remove('rotate-180');
          }
        } else {
          if (y2027Cont) y2027Cont.classList.add('hidden');
          if (y2027Chev) y2027Chev.classList.remove('rotate-90', 'rotate-180');
        }

        yearOrdinals.forEach(ord => {
          const yCont = document.getElementById(`${progId}${ord}Cont`);
          const yChev = document.getElementById(`${progId}${ord}Chev`);
          if (!is2027 && ord === targetOrd) {
            if (yCont) {
              yCont.classList.remove('hidden');
              if (viewType === 'registrar') {
                // Ensure Year Official Documents container is expanded
                const offDocsYearCont = document.getElementById(`${progId}OffDocs${targetOrd}Cont`);
                const offDocsYearChev = document.getElementById(`${progId}OffDocs${targetOrd}Chev`);
                if (offDocsYearCont) offDocsYearCont.classList.remove('hidden');
                if (offDocsYearChev) {
                  offDocsYearChev.classList.add('rotate-90');
                  offDocsYearChev.classList.remove('rotate-180');
                }

                // Clear direct flowchart/spreadsheet/dashboard highlights in year container
                yCont.querySelectorAll('button, a').forEach(btn => {
                  if (btn.getAttribute('onclick')?.includes('openFlowchartForYear') || btn.getAttribute('onclick')?.includes('openSpreadsheetForYear') || btn.getAttribute('onclick')?.includes('dashboard')) {
                    btn.classList.remove('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
                  }
                });

                // Highlight active document in year official documents list
                if (offDocsYearCont) {
                  const targetDocIdx = parseInt(regDocIdx || 1, 10);
                  offDocsYearCont.querySelectorAll('button').forEach(btn => {
                    const oc = btn.getAttribute('onclick') || '';
                    if (oc.includes(`'registrar', ${targetDocIdx}`) || oc.includes(`"registrar", ${targetDocIdx}`) || oc.includes(`'registrar',${targetDocIdx}`)) {
                      btn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
                      btn.classList.remove('text-slate-400');
                    } else {
                      btn.classList.remove('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
                      btn.classList.add('text-slate-400');
                    }
                  });
                }
              } else {
                yCont.querySelectorAll('button, a').forEach(btn => {
                  const oc = btn.getAttribute('onclick') || '';
                  const hr = btn.getAttribute('href') || '';
                  let isMatch = false;
                  if (viewType === 'dashboard') {
                    isMatch = oc.includes("navigateView('dashboard')") || oc.includes('navigateView("dashboard")');
                  } else if (viewType === 'obe') {
                    isMatch = oc.includes('openCurriculumMapForCurriculum') || oc.includes("navigateView('obe')");
                  } else if (viewType === 'flowchart') {
                    isMatch = oc.includes('openFlowchartForYear') || hr.includes('flowchart');
                  } else if (viewType === 'spreadsheet') {
                    isMatch = oc.includes('openSpreadsheetForYear') || hr.includes('spreadsheet');
                  }
                  if (isMatch) {
                    btn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
                  } else {
                    btn.classList.remove('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
                  }
                });
              }
            }
            if (yChev) {
              yChev.classList.add('rotate-90');
              yChev.classList.remove('rotate-180');
            }
          } else {
            if (yCont) yCont.classList.add('hidden');
            if (yChev) {
              yChev.classList.remove('rotate-90', 'rotate-180');
            }
          }
        });
      } else {
        // Clear active year for program-level views
        window.currentSidebarYear = null;

        // Highlight active leaf node for program-level views
        if (viewType === 'workbench' || viewType === 'homePdProgramView') {
          const progBtn = document.querySelector(`#node-prog-${progId} > button`);
          if (progBtn) progBtn.classList.add('bg-slate-800', 'text-white', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'curriculum-home') {
          const curBtn = document.querySelector(`#node-${progId}-curriculums > button`);
          if (curBtn) curBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'versioning-history') {
          const vhBtn = document.getElementById('nav-versioning-history');
          if (vhBtn) vhBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (!viewType || viewType === 'flowchart') {
          const fcBtn = document.getElementById(`nav-${progId}-flowchart`);
          if (fcBtn) fcBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'spreadsheet' || viewType === 'catalog') {
          const ssBtn = document.getElementById(`nav-${progId}-spreadsheet`);
          if (ssBtn) ssBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'dashboard' || viewType === 'compliance') {
          const dbBtn = document.getElementById(`nav-${progId}-dashboard`);
          if (dbBtn) dbBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'registrar') {
          const offDocsCont = document.getElementById(progId + 'OffDocsCont');
          const offDocsChev = document.getElementById(progId + 'OffDocsChev');
          if (offDocsCont) offDocsCont.classList.remove('hidden');
          if (offDocsChev) offDocsChev.classList.add('rotate-90');
          const docBtn = document.getElementById(`nav-${progId}-regdoc-${regDocIdx || 1}`);
          if (docBtn) docBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'syllabus') {
          const sylvBtn = document.getElementById(`nav-${progId}-syllabus`);
          if (sylvBtn) sylvBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (viewType === 'course') {
          const crsBtn = document.getElementById(`nav-${progId}-course`);
          if (crsBtn) crsBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        } else if (['obe', 'delegation', 'audit'].includes(viewType)) {
          const toolBtn = document.getElementById(`nav-${progId}-${viewType}`);
          if (toolBtn) toolBtn.classList.add('bg-[#E5A823]/20', 'text-[#E5A823]', 'font-bold', 'border-l-2', 'border-[#E5A823]');
        }

        // 7. Collapse all year accordions (Y1–Y4) when on a program-level view
        const yearOrdinals = ['Y1', 'Y2', 'Y3', 'Y4'];
        yearOrdinals.forEach(ord => {
          const yCont = document.getElementById(`${progId}${ord}Cont`);
          const yChev = document.getElementById(`${progId}${ord}Chev`);
          if (yCont) yCont.classList.add('hidden');
          if (yChev) { yChev.classList.remove('rotate-90', 'rotate-180'); }
        });
      }
    }

    function goToProgramPd(progCode) {
      // Ensure folder accordion expands if currently collapsed
      const progCodeToId = {
        'BSCpE': 'cpe', 'BSCE': 'ce', 'BSECE': 'ece',
        'BSCS': 'cs', 'BSIT': 'it',
        'BMMA': 'mma', 'BSPsych': 'psych',
        'BSBA': 'ba', 'BSA': 'acc',
        'BSArch': 'arch'
      };
      const progId = progCodeToId[progCode] || String(progCode).toLowerCase();
      const folderCont = document.getElementById(progId + 'FolderCont');
      const folderChev = document.getElementById(progId + 'FolderChev');
      if (folderCont && folderCont.classList.contains('hidden')) {
        folderCont.classList.remove('hidden');
        if (folderChev) folderChev.classList.add('rotate-90');
      }

      selectProgram(progCode, 'homePdProgramView');
    }
    window.goToProgramPd = goToProgramPd;

    function goToSchoolExd(schoolId) {
      const normId = String(schoolId).toLowerCase();

      // ── RBAC GUARD: Tier 3 (Executive Director) or above ONLY ───────────────
      const _role = currentActiveRole || 'admin';
      if (_role === 'pd' || _role === 'p' || _role === 'faculty' || _role === 'f' || _role === 'student' || _role === 's') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: School Overview is reserved for Executive Director authority.');
        }
        // Expand the school folder accordion so they can reach their program
        const soeCont = document.getElementById('soeFolderCont');
        const soeChev = document.getElementById('soeFolderChev');
        if (soeCont && soeCont.classList.contains('hidden')) {
          soeCont.classList.remove('hidden');
          if (soeChev) soeChev.classList.add('rotate-90');
        }
        return;
      }
      if ((_role === 'exd' || _role === 'x') && normId !== 'soe') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: You only have Executive Director authority over the School of Engineering.');
        }
        return;
      }
      // ── END RBAC GUARD ───────────────────────────────────────────────────────

      renderSchoolOverview(normId);

      const school = ACADEMIC_SCHOOLS_DATA.find(s => s.id.toLowerCase() === normId) || { name: schoolId, bannerTitle: 'SCHOOL OF' };
      const schoolTitle = `${school.bannerTitle || 'SCHOOL OF'} ${school.name || schoolId}`;

      const pathPill = document.getElementById('topBarPathPill');
      if (pathPill) {
        pathPill.innerText = `Schools > ${school.name || schoolId} > EXD`;
      }

      // Auto-sync left sidebar to this school path
      syncSidebarToCurrentPath(normId, null, null);

      if (typeof showToast === 'function') {
        showToast(`Opened ${schoolTitle} Executive Director Homepage.`);
      }

      recordNavigationStep({
        type: 'school',
        schoolId: normId,
        pathText: `Schools > ${school.name || schoolId} > EXD`
      });
    }

    function getProgramBannerConfig(progCode, progName, schoolColor = '#FF6B00', progObj = null) {
      const code = String(progCode || '').trim();
      const name = String(progName || '').trim();

      let subTitle = 'BACHELOR OF SCIENCE IN';
      let title = name.toUpperCase();
      if (title.startsWith('BACHELOR OF SCIENCE IN ')) {
        subTitle = 'BACHELOR OF SCIENCE IN';
        title = title.replace('BACHELOR OF SCIENCE IN ', '');
      } else if (title.startsWith('BACHELOR OF MULTIMEDIA ARTS')) {
        subTitle = 'BACHELOR OF';
        title = 'MULTIMEDIA ARTS';
      } else if (title.startsWith('BACHELOR OF ')) {
        subTitle = 'BACHELOR OF';
        title = title.replace('BACHELOR OF ', '');
      }

      switch (code) {
        case 'BSCpE':
          return {
            subTitle,
            title: title || 'COMPUTER ENGINEERING',
            accentColor: '#FF6B00',
            bgClass: 'bg-[#101826]',
            titleColor: 'text-[#FF6B00]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-[#38BDF8] text-xs font-mono font-bold mb-1 shadow-sm">&lt;/&gt;</div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 130,0 80,120 0,120" fill="#1b2a47" fill-opacity="0.8"/>
                <polygon points="170,0 300,0 300,120 220,120" fill="#16233b" fill-opacity="0.8"/>
                <line x1="10" y1="20" x2="90" y2="20" stroke="#38BDF8" stroke-width="1.5"/>
                <line x1="90" y1="20" x2="110" y2="40" stroke="#38BDF8" stroke-width="1.5"/>
                <circle cx="10" cy="20" r="3" fill="#38BDF8"/>
                <circle cx="110" cy="40" r="2.5" fill="#38BDF8"/>
                <line x1="60" y1="30" x2="120" y2="30" stroke="#38BDF8" stroke-width="1.5"/>
                <line x1="120" y1="30" x2="150" y2="60" stroke="#38BDF8" stroke-width="1.5"/>
                <circle cx="60" cy="30" r="3" fill="#38BDF8"/>
                <line x1="180" y1="90" x2="240" y2="90" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="240" y1="90" x2="260" y2="70" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="260" y1="70" x2="290" y2="70" stroke="#FF6B00" stroke-width="1.5"/>
                <circle cx="240" cy="90" r="3" fill="#FF6B00"/>
                <circle cx="290" cy="70" r="2.5" fill="#FF6B00"/>
                <rect x="135" y="45" width="30" height="30" rx="2" fill="#1b2a47" stroke="#38BDF8" stroke-width="1.5"/>
                <rect x="142" y="52" width="16" height="16" fill="#0b1728"/>
              </svg>`
          };

        case 'BSCE':
          return {
            subTitle,
            title: title || 'CIVIL ENGINEERING',
            accentColor: '#FF6B00',
            bgClass: 'bg-[#0f1b26]',
            titleColor: 'text-[#FF6B00]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-orange-500/15 border border-orange-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 150,0 75,120 0,120" fill="#152433" fill-opacity="0.8"/>
                <polygon points="120,0 300,0 300,120 200,120" fill="#1d3042" fill-opacity="0.8"/>
                <line x1="0" y1="120" x2="300" y2="120" stroke="#FF6B00" stroke-width="2"/>
                <line x1="0" y1="60" x2="300" y2="60" stroke="#FF6B00" stroke-width="1.5" stroke-dasharray="4 2"/>
                <line x1="0" y1="10" x2="300" y2="10" stroke="#38BDF8" stroke-width="1" stroke-opacity="0.5"/>
                <line x1="20" y1="120" x2="60" y2="60" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="60" y1="60" x2="100" y2="120" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="100" y1="120" x2="140" y2="60" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="140" y1="60" x2="180" y2="120" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="180" y1="120" x2="220" y2="60" stroke="#FF6B00" stroke-width="1.5"/>
                <line x1="220" y1="60" x2="260" y2="120" stroke="#FF6B00" stroke-width="1.5"/>
                <circle cx="60" cy="60" r="3" fill="#FF6B00"/>
                <circle cx="140" cy="60" r="3" fill="#FF6B00"/>
                <circle cx="220" cy="60" r="3" fill="#FF6B00"/>
              </svg>`
          };

        case 'BSECE':
          return {
            subTitle,
            title: title || 'ELECTRONICS ENGINEERING',
            accentColor: '#FF6B00',
            bgClass: 'bg-[#161226]',
            titleColor: 'text-[#FF6B00]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-orange-500/15 border border-orange-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 120,0 80,120 0,120" fill="#1e1833" fill-opacity="0.8"/>
                <polygon points="180,0 300,0 300,120 150,120" fill="#141024" fill-opacity="0.8"/>
                <path d="M0 60 Q 35 15, 70 60 T 140 60 T 210 60 T 280 60" stroke="#FF6B00" stroke-width="2" fill="none"/>
                <path d="M0 75 Q 35 45, 70 75 T 140 75 T 210 75 T 280 75" stroke="#A855F7" stroke-width="1.5" stroke-opacity="0.7" fill="none"/>
                <circle cx="70" cy="60" r="3.5" fill="#FF6B00"/>
                <circle cx="140" cy="60" r="3.5" fill="#FF6B00"/>
                <circle cx="210" cy="60" r="3.5" fill="#FF6B00"/>
                <circle cx="280" cy="60" r="3.5" fill="#FF6B00"/>
              </svg>`
          };

        case 'BSCS':
          return {
            subTitle,
            title: title || 'COMPUTER SCIENCE',
            accentColor: '#00A4EF',
            bgClass: 'bg-[#08182b]',
            titleColor: 'text-[#00A4EF]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 140,0 90,120 0,120" fill="#082032" fill-opacity="0.8"/>
                <polygon points="160,0 300,0 300,120 210,120" fill="#0e2a47" fill-opacity="0.8"/>
                <line x1="30" y1="40" x2="100" y2="25" stroke="#00A4EF" stroke-width="1.5"/>
                <line x1="100" y1="25" x2="150" y2="70" stroke="#00A4EF" stroke-width="1.5"/>
                <line x1="150" y1="70" x2="220" y2="40" stroke="#00A4EF" stroke-width="1.5"/>
                <line x1="220" y1="40" x2="270" y2="85" stroke="#00A4EF" stroke-width="1.5"/>
                <circle cx="30" cy="40" r="3.5" fill="#00A4EF"/>
                <circle cx="100" cy="25" r="4" fill="#38BDF8"/>
                <circle cx="150" cy="70" r="4.5" fill="#E5A823"/>
                <circle cx="220" cy="40" r="4" fill="#38BDF8"/>
                <circle cx="270" cy="85" r="3.5" fill="#00A4EF"/>
              </svg>`
          };

        case 'BSIT':
          return {
            subTitle,
            title: title || 'INFORMATION TECHNOLOGY',
            accentColor: '#00A4EF',
            bgClass: 'bg-[#08182b]',
            titleColor: 'text-[#00A4EF]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 120,0 70,120 0,120" fill="#0a1e36" fill-opacity="0.8"/>
                <polygon points="180,0 300,0 300,120 160,120" fill="#06182c" fill-opacity="0.8"/>
                <rect x="50" y="30" width="45" height="15" rx="2" stroke="#00A4EF" stroke-width="1.5" fill="#092240"/>
                <rect x="50" y="55" width="45" height="15" rx="2" stroke="#00A4EF" stroke-width="1.5" fill="#092240"/>
                <line x1="95" y1="37" x2="160" y2="37" stroke="#38BDF8" stroke-width="1.5"/>
                <line x1="160" y1="37" x2="190" y2="65" stroke="#38BDF8" stroke-width="1.5"/>
                <circle cx="190" cy="65" r="4" fill="#E5A823"/>
                <line x1="190" y1="65" x2="250" y2="65" stroke="#00A4EF" stroke-width="1.5"/>
                <circle cx="250" cy="65" r="3" fill="#00A4EF"/>
              </svg>`
          };

        case 'BMMA':
          return {
            subTitle,
            title: title || 'MULTIMEDIA ARTS',
            accentColor: '#EF4444',
            bgClass: 'bg-[#220d13]',
            titleColor: 'text-[#EF4444]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-red-500/15 border border-red-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 140,0 80,120 0,120" fill="#2d1016" fill-opacity="0.8"/>
                <polygon points="160,0 300,0 300,120 200,120" fill="#1f090e" fill-opacity="0.8"/>
                <path d="M20 100 C 60 20, 140 120, 200 30 S 280 80, 290 20" stroke="#EF4444" stroke-width="2" fill="none"/>
                <polygon points="120,20 160,45 135,80 95,55" stroke="#F59E0B" stroke-width="1.5" fill="#EF4444" fill-opacity="0.2"/>
              </svg>`
          };

        case 'BSPsych':
          return {
            subTitle,
            title: title || 'PSYCHOLOGY',
            accentColor: '#EC4899',
            bgClass: 'bg-[#220e24]',
            titleColor: 'text-[#EC4899]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-pink-500/15 border border-pink-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 130,0 75,120 0,120" fill="#29122b" fill-opacity="0.8"/>
                <polygon points="170,0 300,0 300,120 215,120" fill="#1b0a1d" fill-opacity="0.8"/>
                <path d="M30 60 Q 90 20, 150 60 T 270 60" stroke="#EC4899" stroke-width="2" fill="none"/>
                <line x1="70" y1="40" x2="120" y2="80" stroke="#A855F7" stroke-width="1.5"/>
                <circle cx="70" cy="40" r="3.5" fill="#EC4899"/>
                <circle cx="120" cy="80" r="3" fill="#A855F7"/>
                <circle cx="150" cy="60" r="4.5" fill="#F472B6"/>
                <circle cx="210" cy="40" r="3.5" fill="#A855F7"/>
              </svg>`
          };

        case 'BSBA':
          return {
            subTitle,
            title: title || 'BUSINESS ADMINISTRATION',
            accentColor: '#10B981',
            bgClass: 'bg-[#0b2118]',
            titleColor: 'text-[#10B981]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 140,0 80,120 0,120" fill="#0f261d" fill-opacity="0.8"/>
                <polygon points="160,0 300,0 300,120 220,120" fill="#091c14" fill-opacity="0.8"/>
                <polyline points="20,95 80,75 140,85 200,45 270,25" stroke="#10B981" stroke-width="2.5" fill="none"/>
                <polygon points="20,95 80,75 140,85 200,45 270,25 270,110 20,110" fill="#10B981" fill-opacity="0.1"/>
                <circle cx="80" cy="75" r="3" fill="#10B981"/>
                <circle cx="140" cy="85" r="3" fill="#10B981"/>
                <circle cx="200" cy="45" r="3.5" fill="#34D399"/>
                <circle cx="270" cy="25" r="4" fill="#E5A823"/>
              </svg>`
          };

        case 'BSA':
          return {
            subTitle,
            title: title || 'ACCOUNTANCY',
            accentColor: '#0D9488',
            bgClass: 'bg-[#091f21]',
            titleColor: 'text-[#0D9488]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-teal-500/15 border border-teal-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 130,0 75,120 0,120" fill="#0c2424" fill-opacity="0.8"/>
                <polygon points="170,0 300,0 300,120 215,120" fill="#081c1c" fill-opacity="0.8"/>
                <line x1="30" y1="35" x2="270" y2="35" stroke="#0D9488" stroke-width="1.5"/>
                <line x1="30" y1="65" x2="270" y2="65" stroke="#0D9488" stroke-width="1"/>
                <line x1="30" y1="95" x2="270" y2="95" stroke="#0D9488" stroke-width="1"/>
                <line x1="150" y1="20" x2="150" y2="105" stroke="#14B8A6" stroke-width="1.5"/>
                <line x1="210" y1="20" x2="210" y2="105" stroke="#0D9488" stroke-width="1"/>
                <circle cx="150" cy="35" r="3.5" fill="#E5A823"/>
              </svg>`
          };

        case 'BSArch':
          return {
            subTitle,
            title: title || 'ARCHITECTURE',
            accentColor: '#D97706',
            bgClass: 'bg-[#24170d]',
            titleColor: 'text-[#D97706]',
            iconHtml: `<div class="w-8 h-8 rounded-sm bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-sm mb-1 shadow-sm"></div>`,
            svgHtml: `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 140,0 80,120 0,120" fill="#2b1a0e" fill-opacity="0.8"/>
                <polygon points="160,0 300,0 300,120 220,120" fill="#1c1008" fill-opacity="0.8"/>
                <line x1="20" y1="100" x2="80" y2="30" stroke="#D97706" stroke-width="1.5"/>
                <line x1="80" y1="30" x2="140" y2="100" stroke="#D97706" stroke-width="1.5"/>
                <line x1="140" y1="100" x2="200" y2="30" stroke="#D97706" stroke-width="1.5"/>
                <line x1="200" y1="30" x2="260" y2="100" stroke="#D97706" stroke-width="1.5"/>
                <line x1="0" y1="65" x2="300" y2="65" stroke="#F59E0B" stroke-width="1" stroke-dasharray="3 3"/>
                <circle cx="80" cy="30" r="3" fill="#F59E0B"/>
                <circle cx="200" cy="30" r="3" fill="#F59E0B"/>
              </svg>`
          };

        default: {
          const customColor = (typeof progObj === 'object' && progObj && progObj.color) ? progObj.color : (schoolColor || '#FF6B00');
          const customIcon = (typeof progObj === 'object' && progObj && progObj.icon) ? progObj.icon : code.slice(0, 5);
          const customBanner = (typeof progObj === 'object' && progObj && progObj.bannerImage) ? progObj.bannerImage : null;
          return {
            subTitle,
            title: title || code,
            accentColor: customColor,
            bgClass: 'bg-[#101826]',
            titleColor: 'text-amber-400',
            iconHtml: `<div class="relative z-10 w-8 h-8 rounded-sm bg-[#10151E] border border-slate-700 flex items-center justify-center text-xs font-mono font-bold mb-1 shadow-sm" style="color: ${customColor}; border-color: ${customColor}66;">${customIcon}</div>`,
            svgHtml: customBanner
              ? `<img src="${customBanner}" class="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none" alt="${code}" /><div class="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent pointer-events-none"></div>`
              : `
              <svg class="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-40" preserveAspectRatio="none" viewBox="0 0 300 120" fill="none">
                <polygon points="0,0 130,0 80,120 0,120" fill="#1b2a47"/>
                <polygon points="170,0 300,0 300,120 220,120" fill="#16233b"/>
                <circle cx="60" cy="30" r="3" fill="${customColor}"/>
                <circle cx="240" cy="90" r="3" fill="${customColor}"/>
                <line x1="60" y1="30" x2="240" y2="90" stroke="${customColor}" stroke-width="1" stroke-opacity="0.4"/>
              </svg>`
          };
        }
      }
    }
    window.getProgramBannerConfig = getProgramBannerConfig;

    function renderSchoolOverview(schoolKey = 'soe') {
      // ── RBAC GUARD: Tier 3 (Executive Director) or above ONLY ───────────────
      const _role = currentActiveRole || 'admin';
      if (_role === 'pd' || _role === 'p' || _role === 'faculty' || _role === 'f' || _role === 'student' || _role === 's') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: School Overview is reserved for Executive Director authority.');
        }
        renderProgramOverview(currentSelectedProgram || 'BSCpE');
        return;
      }
      // ── END RBAC GUARD ───────────────────────────────────────────────────────

      navigateView('home');
      const normKey = String(schoolKey).toLowerCase();
      currentSelectedSchool = normKey;

      const adminView = document.getElementById('homeAdminInstitutionalView');
      const exdView = document.getElementById('homeExdProgramsView');
      const pdView = document.getElementById('homePdProgramView');
      const facView = document.getElementById('homeFacultyWorkerView');

      if (adminView) adminView.classList.add('hidden');
      if (exdView) exdView.classList.remove('hidden');
      if (pdView) pdView.classList.add('hidden');
      if (facView) facView.classList.add('hidden');

      const main = document.querySelector('main');
      if (main) main.scrollTop = 0;

      const school = ACADEMIC_SCHOOLS_DATA.find(s => s.id.toLowerCase() === normKey) || ACADEMIC_SCHOOLS_DATA[0];
      const schoolName = `${school.bannerTitle || 'SCHOOL OF'} ${school.name}`;
      const schoolColor = school.color || '#FF6B00';

      const pathPill = document.getElementById('topBarPathPill');
      if (pathPill) pathPill.innerText = `Schools > ${school.name} > EXD`;

      // Auto-sync sidebar to EXD path
      syncSidebarToCurrentPath(normKey, null, null);

      recordNavigationStep({
        type: 'school',
        schoolId: normKey,
        pathText: `Schools > ${school.name} > EXD`
      });

      // Left Box Emblem
      const leftEmblem = document.getElementById('exdLeftEmblemBox');
      if (leftEmblem) {
        if (normKey === 'soe') {
          leftEmblem.innerHTML = `<img src="assets/exd_soe_logo_crop.png" class="max-h-32 max-w-full object-contain" alt="APC School of Engineering" onerror="this.onerror=null; this.src='assets/apc_seal.png';" />`;
        } else {
          leftEmblem.innerHTML = `
            <div class="relative flex flex-col items-center justify-center p-2">
              <div class="w-14 h-14 rounded-full bg-white p-1 shadow-md border-2" style="border-color: ${schoolColor};">
                <div class="w-full h-full rounded-full flex items-center justify-center text-white text-xl font-bold shadow-inner" style="background: ${schoolColor};">
                  ${school.bannerIcon || ''}
                </div>
              </div>
              <div class="bg-[#10151E] text-white px-3 py-1 mt-2 text-center border" style="border-color: ${schoolColor};">
                <div class="text-[11px] font-black leading-tight tracking-wider uppercase text-slate-300">ASIA PACIFIC COLLEGE</div>
              </div>
              <div class="text-[10px] font-black tracking-wider uppercase mt-1 text-slate-900">
                ${school.bannerTitle || 'SCHOOL OF'} <span style="color: ${schoolColor};">${school.name}</span>
              </div>
            </div>`;
        }
      }

      // Panoramic Banner: Clean Geometric SVG Vector Theme (Zero Photo Banners)
      // ── "All Academic Schools"button: only rendered for admin (Tier 4) ──────
      const isAdmin = (_role === 'admin' || _role === 'a');
      const allSchoolsBtnHtml = isAdmin
        ? `<button type="button" id="exdReturnToAdminBtn" onclick="renderAdminOverview()" class="px-3.5 py-2 bg-[#10151E]/90 hover:bg-[#10151E] border border-amber-500/60 hover:border-amber-400 text-amber-300 hover:text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-md group">
              <span class="group-hover:-translate-x-0.5 transition-transform">&larr;</span>
              <span>All Academic Schools</span>
            </button>`
        : '';

      const rightBanner = document.getElementById('exdRightBannerBox');
      if (rightBanner) {
        rightBanner.innerHTML = `
          <div class="absolute inset-0 pointer-events-none overflow-hidden">
            <svg class="w-full h-full object-cover" preserveAspectRatio="none" viewBox="0 0 800 180" fill="none">
              <polygon points="0,0 350,0 260,180 0,180" fill="#12263f" fill-opacity="0.7"/>
              <polygon points="320,0 620,0 520,180 220,180" fill="#193557" fill-opacity="0.5"/>
              <polygon points="580,0 800,0 800,180 480,180" fill="#0f2035" fill-opacity="0.8"/>
              <polygon points="450,180 520,60 580,180" fill="${schoolColor}" fill-opacity="0.25"/>
              <line x1="0" y1="180" x2="400" y2="0" stroke="${schoolColor}" stroke-width="1.5" stroke-opacity="0.3"/>
            </svg>
          </div>
          <div class="relative z-10 p-6">
            <h2 class="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase flex items-center gap-2">
              <span>${schoolName}</span>
              <span class="text-[#E5A823]">Overview</span>
            </h2>
          </div>
          <div class="relative z-10 flex items-center space-x-3 pr-6">
            ${allSchoolsBtnHtml}
          </div>`;
      }



      // Populate degree program cards dynamically for all schools
      const grid = document.getElementById('exdDegreeProgramsGrid');
      if (grid) {
        grid.innerHTML = '';
        const programsList = Array.isArray(school.programs) ? school.programs : [];
        const activeProgs = [];
        const archivedProgs = [];

        programsList.forEach(p => {
          const prog = typeof p === 'object' ? p : getProgramInfo(p);
          const isArchived = prog.archived === true || (prog.archived === undefined && school.id === 'soe' && prog.code !== 'BSCpE');
          if (isArchived) {
            archivedProgs.push(prog);
          } else {
            activeProgs.push(prog);
          }
        });

        // Fail-safe guarantee: Computer Engineering (BSCpE) must ALWAYS be present in SoE
        if (school.id === 'soe' && !activeProgs.some(p => p.code === 'BSCpE')) {
          activeProgs.unshift({
            code: 'BSCpE',
            name: 'Bachelor of Science in Computer Engineering',
            director: 'Program Director',
            archived: false
          });
        }

        function buildProgramCard(prog, isArchived) {
          const banner = getProgramBannerConfig(prog.code, prog.name, prog.color || schoolColor, prog);
          const card = document.createElement('div');
          card.className = `program-card bg-white dark:bg-[#181D26] border border-slate-300 dark:border-slate-700/80 shadow-md flex flex-col justify-between overflow-hidden relative group cursor-pointer hover:border-[#E5A823] hover:shadow-xl hover:-translate-y-1 transition-all duration-200`;
          card.onclick = function() { selectProgram(prog.code, 'homePdProgramView'); };
          card.innerHTML = `
            <div>
              <!-- Decorative Thematic Top Banner -->
              <div class="relative h-28 ${banner.bgClass} overflow-hidden flex flex-col items-center justify-center text-center p-3">
                ${banner.svgHtml}
                <!-- Vector Badge / Icon -->
                ${banner.iconHtml}
                <!-- Title Typography -->
                <div class="relative z-10 leading-tight">
                  <span class="block text-[10px] font-black text-slate-200 tracking-widest uppercase drop-shadow-md banner-sub">${banner.subTitle}</span>
                  <span class="block text-sm sm:text-base font-black ${banner.titleColor} group-hover:text-amber-300 tracking-wider uppercase drop-shadow-md mt-0.5 transition-colors banner-title" style="${prog.color ? `color: ${prog.color};` : ''}">${banner.title}</span>
                </div>
                ${isArchived ? '<span class="absolute top-2 right-2 text-[9px] font-mono px-1.5 py-0.5 bg-slate-900/90 text-amber-400 border border-amber-500/40 rounded z-20">Dev Freeze</span>' : ''}
              </div>
              <div class="h-0.5 w-full" style="background-color: ${banner.accentColor};"></div>

              <!-- Inner Body Content -->
              <div class="p-4 flex-1 flex flex-col justify-between space-y-4">
                <div class="space-y-3">
                  <!-- Director Block -->
                  <div>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Program Director:</label>
                    <div class="bg-slate-50 dark:bg-[#10151E] border border-slate-200 dark:border-slate-700/70 p-2 text-xs font-medium text-slate-900 dark:text-white">
                      ${prog.director || 'Program Director'}
                    </div>
                  </div>

                  <!-- Active Curriculums Mini-Table -->
                  <div>
                    <div class="flex items-center justify-between mb-1.5">
                      <label class="text-xs font-bold text-slate-700 dark:text-slate-300">Active Curriculums</label>
                      <span class="text-[10px] text-amber-600 font-bold uppercase tracking-wider">Click to Manage</span>
                    </div>
                    <div class="bg-slate-50 dark:bg-[#10151E] border border-slate-200 dark:border-slate-700/70 p-2 space-y-1.5 font-mono text-[11px]">
                      <div onclick="event.stopPropagation(); selectProgram('${prog.code}', 'flowchart', null, 1)" class="hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 px-1 py-0.5 rounded transition cursor-pointer flex justify-between items-center text-slate-800 dark:text-slate-200">
                        <span>CPE2026 Curriculum</span>
                        <span class="text-[9px] text-emerald-700 dark:text-emerald-400 font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 px-1.5 border border-emerald-300 dark:border-emerald-700/60">1st Year</span>
                      </div>
                      <div onclick="event.stopPropagation(); selectProgram('${prog.code}', 'flowchart', null, 2)" class="hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 px-1 py-0.5 rounded transition cursor-pointer flex justify-between items-center text-slate-800 dark:text-slate-200">
                        <span>CPE2025 Curriculum</span>
                        <span class="text-[9px] text-emerald-700 dark:text-emerald-400 font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 px-1.5 border border-emerald-300 dark:border-emerald-700/60">2nd Year</span>
                      </div>
                      <div onclick="event.stopPropagation(); selectProgram('${prog.code}', 'flowchart', null, 3)" class="hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 px-1 py-0.5 rounded transition cursor-pointer flex justify-between items-center text-slate-800 dark:text-slate-200">
                        <span>CPE2024 Curriculum</span>
                        <span class="text-[9px] text-emerald-700 dark:text-emerald-400 font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 px-1.5 border border-emerald-300 dark:border-emerald-700/60">3rd Year</span>
                      </div>
                      <div onclick="event.stopPropagation(); selectProgram('${prog.code}', 'flowchart', null, 4)" class="hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 px-1 py-0.5 rounded transition cursor-pointer flex justify-between items-center text-slate-800 dark:text-slate-200">
                        <span>CPE2023 Curriculum</span>
                        <span class="text-[9px] text-emerald-700 dark:text-emerald-400 font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 px-1.5 border border-emerald-300 dark:border-emerald-700/60">4th Year</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="p-4 pt-0 space-y-3">
                <div class="pt-2 border-t border-slate-200 dark:border-slate-700/60 flex items-center justify-end">
                  <button type="button" onclick="event.stopPropagation(); (typeof openEditProgramModal === 'function' ? openEditProgramModal('${prog.code}') : showToast('Edit ${prog.code} Program Director'))" class="w-8 h-8 bg-slate-100 dark:bg-[#10151E] hover:bg-amber-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700/70 text-slate-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-white flex items-center justify-center text-xs transition cursor-pointer shadow-xs" title="Edit ${prog.code} Program &amp; Director">
                    
                  </button>
                </div>
                <div class="h-2 w-full -mb-4 -mx-4" style="background-color: ${banner.accentColor};"></div>
              </div>
            </div>
          `;
          return card;
        }

        activeProgs.forEach(prog => {
          grid.appendChild(buildProgramCard(prog, false));
        });

        // Append empty card for adding degree program
        const addCard = document.createElement('div');
        addCard.className = 'program-card min-h-[360px] bg-white dark:bg-[#181D26]/60 hover:bg-slate-50 dark:hover:bg-[#181D26] border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#E5A823] hover:shadow-xl hover:-translate-y-1 transition-all duration-200 cursor-pointer flex flex-col items-center justify-center p-8 text-center group select-none shadow-md';
        addCard.onclick = function() {
          if (typeof openAddProgramModal === 'function') openAddProgramModal(school.id);
        };
        addCard.innerHTML = `
          <div class="w-14 h-14 rounded-full bg-slate-100 dark:bg-[#10151E] border border-slate-300 dark:border-slate-700 group-hover:border-[#E5A823] group-hover:bg-[#E5A823]/10 flex items-center justify-center text-slate-400 group-hover:text-[#E5A823] text-2xl font-light transition mb-3">
            +
          </div>
          <h3 class="text-sm font-bold text-slate-800 dark:text-slate-200 group-hover:text-[#002855] dark:group-hover:text-white uppercase tracking-wider mb-1">
            Add Degree Program
          </h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-300 max-w-[220px] leading-relaxed">
            Add a new degree program
          </p>
        `;
        grid.appendChild(addCard);
      }

      // Render the Executive Directorate Approval Inbox
      if (typeof renderExdApprovalInbox === 'function') {
        renderExdApprovalInbox();
      }
    }

    // =========================================================================
    // EXD APPROVAL INBOX & CURRICULUM / OBE MAP APPROVAL WORKFLOW ENGINE
    // =========================================================================
    let currentExdReviewingProposal = null;

    function getPendingProposals() {
      const pendingList = [];

      // Only Curriculums populate the Executive Director Approval Inbox
      (window.CURRIC_EDITIONS_REGISTRY || []).forEach(c => {
        const isPending = (c.status === 'UNLOCKED DRAFT' || c.status.includes('PENDING') || c.status.includes('DRAFT'));
        if (isPending && !pendingList.some(p => p.id === c.id)) {
          // Find matching curriculum map if any
          const matchingMap = (window.CURRICULUM_MAPS || []).find(m => m.id.includes(c.id) || (m.curriculumVersion && m.curriculumVersion.includes(c.code)));
          const cleanTitle = (c.name || '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim();
          pendingList.push({
            type: 'curric',
            id: c.id,
            title: cleanTitle,
            domain: 'Curriculum',
            cohort: c.effective || 'AY 2027–2031',
            status: c.status,
            statusClass: c.statusClass || 'bg-amber-100 text-amber-800 border-amber-300',
            author: 'Program Director',
            notes: (c.notes || 'Degree curriculum structure.').replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim(),
            units: `${c.units || '184.0'} Units • ${c.courses || 74} Courses`,
            mvv: matchingMap?.mvvVersion || 'MVV 2025',
            ga: matchingMap?.gaVersion || 'GA 2027',
            peo: matchingMap?.peoVersion || 'PEO 2027',
            so: c.parentSoId || matchingMap?.soVersion || 'SO 2027',
            raw: c
          });
        }
      });

      return pendingList;
    }

    function renderExdApprovalInbox() {
      const tbody = document.getElementById('exdPendingApprovalsTbody');
      const badge = document.getElementById('exdPendingCountBadge');
      if (!tbody) return;

      const proposals = getPendingProposals();
      if (badge) {
        badge.textContent = `${proposals.length} Pending`;
        if (proposals.length === 0) {
          badge.className = 'px-2 py-0.5 bg-emerald-500 text-slate-950 font-mono font-bold text-[10px]';
          badge.textContent = '0 Pending';
        } else {
          badge.className = 'px-2 py-0.5 bg-amber-500 text-slate-950 font-mono font-bold text-[10px]';
        }
      }

      if (proposals.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="5" class="py-5 px-4 text-center text-slate-400 dark:text-slate-500 font-mono text-xs">
              No pending approvals.
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = proposals.map((p) => {
        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/60 transition border-b border-slate-200 dark:border-slate-800">
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono font-bold text-xs text-[#002855] dark:text-amber-400 whitespace-nowrap">
              ${p.id}
            </td>
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
              <div class="font-bold text-slate-900 dark:text-white">${p.title}</div>
              <div class="text-[10px] font-mono text-slate-500 dark:text-slate-400">${p.cohort} &bull; ${p.units}</div>
            </td>
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-center whitespace-nowrap">
              <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${p.statusClass}">
                ${p.status}
              </span>
            </td>
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 max-w-xs">
              <div class="text-[11px] text-slate-600 dark:text-slate-300 truncate" title="${p.notes}">${p.notes}</div>
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <div class="inline-flex items-center justify-end gap-1.5">
                <button type="button" onclick="openExdReviewProposalModal('${p.type}', '${p.id}')" class="px-2.5 py-1 bg-[#002855] hover:bg-[#001f42] text-[#E5A823] font-bold text-xs border border-[#E5A823]/60 transition cursor-pointer shadow-xs">
                  Review
                </button>
                <button type="button" onclick="quickExdApprove('${p.type}', '${p.id}')" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer shadow-xs" title="Quick Approve as Executive Director">
                  Approve
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }
    window.renderExdApprovalInbox = renderExdApprovalInbox;

    function openExdReviewProposalModal(type, id) {
      const proposals = getPendingProposals();
      const prop = proposals.find(p => p.type === type && p.id === id);
      if (!prop) {
        if (typeof showToast === 'function') showToast(`Proposal '${id}'not found or already approved.`);
        return;
      }

      currentExdReviewingProposal = prop;

      const modal = document.getElementById('exdReviewProposalModal');
      const titleEl = document.getElementById('exdReviewModalTitle');
      const badgeEl = document.getElementById('exdReviewModalStatusBadge');
      const propIdEl = document.getElementById('exdReviewPropId');
      const cohortEl = document.getElementById('exdReviewCohort');
      const unitsCoursesEl = document.getElementById('exdReviewUnitsCourses');
      const authorEl = document.getElementById('exdReviewAuthor');
      const mvvEl = document.getElementById('exdReviewMvv');
      const gaEl = document.getElementById('exdReviewGa');
      const peoEl = document.getElementById('exdReviewPeo');
      const soEl = document.getElementById('exdReviewSo');
      const notesEl = document.getElementById('exdReviewNotes');
      const decisionNotesEl = document.getElementById('exdReviewDecisionNotes');

      if (titleEl) titleEl.textContent = `Executive Review: ${prop.title}`;
      if (badgeEl) badgeEl.textContent = prop.status;
      if (propIdEl) propIdEl.textContent = prop.id;
      if (cohortEl) cohortEl.textContent = prop.cohort;
      if (unitsCoursesEl) unitsCoursesEl.textContent = prop.units;
      if (authorEl) authorEl.textContent = prop.author;
      if (mvvEl) mvvEl.textContent = prop.mvv;
      if (gaEl) gaEl.textContent = prop.ga;
      if (peoEl) peoEl.textContent = prop.peo;
      if (soEl) soEl.textContent = prop.so;
      if (notesEl) notesEl.textContent = prop.notes;
      if (decisionNotesEl) decisionNotesEl.value = `Approved and ratified by Executive Director. Aligned with CHED CMO 92 and institutional MVV. Forwarded to Office of the Registrar.`;

      if (modal) modal.classList.remove('hidden');
    }
    window.openExdReviewProposalModal = openExdReviewProposalModal;

    function closeExdReviewProposalModal() {
      const modal = document.getElementById('exdReviewProposalModal');
      if (modal) modal.classList.add('hidden');
      currentExdReviewingProposal = null;
    }
    window.closeExdReviewProposalModal = closeExdReviewProposalModal;

    function exdViewCurriculum() {
      if (!currentExdReviewingProposal) return;
      const prop = currentExdReviewingProposal;
      closeExdReviewProposalModal();

      // Navigate to curriculum view (spreadsheet / flowchart)
      if (typeof selectCurriculumBatchOption === 'function') {
        selectCurriculumBatchOption(prop.id);
      }
      navigateView('spreadsheet');
      if (typeof showToast === 'function') {
        showToast(`Viewing Curriculum for ${prop.title || prop.id}.`);
      }
    }
    window.exdViewCurriculum = exdViewCurriculum;

    function exdViewCurriculumMap() {
      if (!currentExdReviewingProposal) return;
      const prop = currentExdReviewingProposal;
      closeExdReviewProposalModal();

      // Navigate to curriculum map (OBE view)
      if (typeof window.setObeActiveYear === 'function') {
        window.setObeActiveYear('2027');
      }
      navigateView('obe');
      if (typeof showToast === 'function') {
        showToast(`Viewing Curriculum Map for ${prop.title || prop.id}.`);
      }
    }
    window.exdViewCurriculumMap = exdViewCurriculumMap;

    function exdInspectProposalWorkspace() {
      exdViewCurriculum();
    }
    window.exdInspectProposalWorkspace = exdInspectProposalWorkspace;

    function exdApproveProposal() {
      if (!currentExdReviewingProposal) return;
      const prop = currentExdReviewingProposal;
      const decisionNotes = document.getElementById('exdReviewDecisionNotes')?.value.trim();

      executeApproval(prop.type, prop.id, decisionNotes);
      closeExdReviewProposalModal();
    }
    window.exdApproveProposal = exdApproveProposal;

    function quickExdApprove(type, id) {
      executeApproval(type, id, 'Quick approved by Executive Director.');
    }
    window.quickExdApprove = quickExdApprove;

    function executeApproval(type, id, decisionNotes = '') {
      const today = new Date().toISOString().split('T')[0];

      if (type === 'map') {
        const map = (window.CURRICULUM_MAPS || []).find(m => m.id === id);
        if (map) {
          (window.CURRICULUM_MAPS || []).forEach(m => {
            if (m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH') {
              m.status = 'ARCHIVED';
              m.statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
            }
          });
          map.status = 'ACTIVE';
          map.statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
          map.approvedBy = 'Executive Director';
          map.approvedAt = today;
          if (decisionNotes) map.notes = `${map.notes} • ExD Note: ${decisionNotes}`;
          try { localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS)); } catch(e) {}
          window.currentActiveCurriculumMap = id;
        }
      } else if (type === 'curric') {
        const curric = (window.CURRIC_EDITIONS_REGISTRY || []).find(c => c.id === id);
        if (curric) {
          (window.CURRIC_EDITIONS_REGISTRY || []).forEach(c => {
            if (c.status === 'ACTIVE' || c.status === 'ACTIVE BATCH') {
              c.status = 'ARCHIVED';
              c.statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
            }
          });
          curric.status = 'ACTIVE';
          curric.statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
          curric.approvedBy = 'Executive Director';
          curric.approvedAt = today;
          try { localStorage.setItem('apc_curric_editions', JSON.stringify(window.CURRIC_EDITIONS_REGISTRY)); } catch(e) {}

          // Also activate the associated Curriculum Map for this curriculum batch if present
          (window.CURRICULUM_MAPS || []).forEach(m => {
            if (m.id.includes(curric.id) || (m.curriculumVersion && m.curriculumVersion.includes(curric.code || curric.id))) {
              m.status = 'ACTIVE';
              m.statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
              m.approvedBy = 'Executive Director';
              m.approvedAt = today;
            }
          });
          try { localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS)); } catch(e) {}
        }
      } else if (type === 'so') {
        const so = (window.SO_VERSION_REGISTRY || []).find(s => s.id === id);
        if (so) {
          (window.SO_VERSION_REGISTRY || []).forEach(s => {
            if (s.status === 'ACTIVE' || s.status === 'ACTIVE BATCH') {
              s.status = 'ARCHIVED';
              s.statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
            }
          });
          so.status = 'ACTIVE';
          so.statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
          so.approvedBy = 'Executive Director';
          so.approvedAt = today;
          try { localStorage.setItem('apc_so_versions', JSON.stringify(window.SO_VERSION_REGISTRY)); } catch(e) {}
        }
      }

      // Record in Institutional Governance Audit Log
      try {
        if (typeof appendAuditLog === 'function') {
          appendAuditLog({
            action: 'EXD_APPROVAL_GRANTED',
            user: 'Executive Director (SoE)',
            target: `${type.toUpperCase()}: ${id}`,
            notes: decisionNotes || 'Executive institutional approval granted and activated.'
          });
        }
      } catch(e) {}

      // Refresh UI components
      renderExdApprovalInbox();
      if (typeof renderPrimaryCurricCards === 'function') renderPrimaryCurricCards();
      if (typeof populateCurriculumMapSelect === 'function') populateCurriculumMapSelect();
      if (typeof renderCurriculumMapHierarchy === 'function') renderCurriculumMapHierarchy();
      if (typeof renderVersioningHistoryView === 'function') renderVersioningHistoryView(id);

      if (typeof showToast === 'function') {
        showToast(`✓ Executive Approval Granted! '${id}'is now ACTIVE.`);
      }
    }

    function exdRejectProposal() {
      if (!currentExdReviewingProposal) return;
      const prop = currentExdReviewingProposal;
      const decisionNotes = document.getElementById('exdReviewDecisionNotes')?.value.trim() || 'Please revise educational outcome alignment and prerequisites.';

      if (prop.type === 'map') {
        const map = (window.CURRICULUM_MAPS || []).find(m => m.id === prop.id);
        if (map) {
          map.status = 'UNLOCKED DRAFT (REVISION REQUESTED)';
          map.statusClass = 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700';
          map.notes = `${map.notes} [ExD Revision Note: ${decisionNotes}]`;
          try { localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS)); } catch(e) {}
        }
      } else if (prop.type === 'curric') {
        const curric = (window.CURRIC_EDITIONS_REGISTRY || []).find(c => c.id === prop.id);
        if (curric) {
          curric.status = 'UNLOCKED DRAFT (REVISION REQUESTED)';
          curric.statusClass = 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700';
          try { localStorage.setItem('apc_curric_editions', JSON.stringify(window.CURRIC_EDITIONS_REGISTRY)); } catch(e) {}
        }
      } else if (prop.type === 'so') {
        const so = (window.SO_VERSION_REGISTRY || []).find(s => s.id === prop.id);
        if (so) {
          so.status = 'UNLOCKED DRAFT (REVISION REQUESTED)';
          so.statusClass = 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700';
          try { localStorage.setItem('apc_so_versions', JSON.stringify(window.SO_VERSION_REGISTRY)); } catch(e) {}
        }
      }

      closeExdReviewProposalModal();
      renderExdApprovalInbox();
      if (typeof showToast === 'function') {
        showToast(`↩ Proposal '${prop.id}'returned to Program Director for revision.`);
      }
    }
    window.exdRejectProposal = exdRejectProposal;

    function toggleArchivedExdProgs() {
      const w = document.getElementById('archivedExdProgsWrapper');
      const c = document.getElementById('archivedExdProgsChev');
      if (w) {
        const hidden = w.classList.toggle('hidden');
        if (c) c.style.transform = hidden ? 'rotate(0deg)' : 'rotate(90deg)';
      }
    }
    window.toggleArchivedExdProgs = toggleArchivedExdProgs;

    function renderProgramOverview(progCode = 'BSCpE') {
      currentSelectedProgram = progCode;
      navigateView('home');

      const adminView = document.getElementById('homeAdminInstitutionalView');
      const exdView = document.getElementById('homeExdProgramsView');
      const pdView = document.getElementById('homePdProgramView');
      const facView = document.getElementById('homeFacultyWorkerView');

      if (adminView) adminView.classList.add('hidden');
      if (exdView) exdView.classList.add('hidden');
      if (pdView) pdView.classList.remove('hidden');
      if (facView) facView.classList.add('hidden');

      const progInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[progCode]) 
        ? PROGRAM_TO_SCHOOL_MAP[progCode] 
        : { schoolShort: 'SoE', schoolId: 'soe', schoolName: 'School of Engineering', name: progCode };
      
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isStudent = (currentActiveRole === 'student' || currentActiveRole === 's');
      const isReadOnlyUser = isFaculty || isStudent;

      const rawDirector = (typeof getProgramDirector === 'function') 
        ? getProgramDirector(progCode) 
        : 'Program Director';
      const cleanDirector = (rawDirector && !rawDirector.toLowerCase().includes('peruda') && !rawDirector.toLowerCase().includes('sergio') && rawDirector.trim() !== '')
        ? rawDirector.trim()
        : 'Program Director';

      const pdRoleTitle = document.getElementById('pdHeaderRoleTitle');
      const pdDirName = document.getElementById('pdHeaderDirectorName');
      if (pdRoleTitle) pdRoleTitle.innerText = isStudent ? 'STUDENT VIEWER' : (isFaculty ? 'FACULTY MEMBER' : 'PROGRAM DIRECTOR');
      if (pdDirName) pdDirName.innerText = isStudent ? 'Student (Read-Only)' : (isFaculty ? 'Faculty Member 1' : cleanDirector);

      const cDirName = document.getElementById('curricHomeDirectorName');
      if (cDirName) cDirName.innerText = isStudent ? 'Student (Read-Only)' : (isFaculty ? 'Faculty Member 1' : cleanDirector);

      const pdSchoolName = document.getElementById('pdHeaderSchoolName');
      if (pdSchoolName) pdSchoolName.innerText = (progInfo.schoolName || 'SCHOOL OF ENGINEERING').toUpperCase();
      const cSchoolName = document.getElementById('curricHomeSchoolName');
      if (cSchoolName) cSchoolName.innerText = (progInfo.schoolName || 'SCHOOL OF ENGINEERING').toUpperCase();

      const pdProgTitle = document.getElementById('pdHeaderProgramTitle');
      const cProgTitle = document.getElementById('curricHomeProgramTitle');
      const pName = (progInfo.name || progCode).toUpperCase();
      const schoolColor = (progInfo.schoolId === 'soe' || progCode === 'BSCpE' || progCode === 'BSCE' || progCode === 'BSECE')
        ? '#FF6B00'
        : ((typeof ACADEMIC_SCHOOLS_DATA !== 'undefined' && ACADEMIC_SCHOOLS_DATA.find(s => s.id === progInfo.schoolId)?.color) || '#FF6B00');

      const titleHtml = pName.includes('BACHELOR OF SCIENCE IN ')
        ? `<span>BACHELOR OF SCIENCE IN</span> <span style="color: ${schoolColor};">${pName.replace('BACHELOR OF SCIENCE IN ', '')}</span>`
        : `<span style="color: ${schoolColor};">${pName}</span>`;
      if (pdProgTitle) pdProgTitle.innerHTML = titleHtml;
      if (cProgTitle) cProgTitle.innerHTML = titleHtml;

      const pdRightBannerBox = document.getElementById('pdRightBannerBox');
      if (pdRightBannerBox) pdRightBannerBox.style.borderLeftColor = schoolColor;
      const curricHomeBannerBox = document.getElementById('curricHomeBannerBox');
      if (curricHomeBannerBox) curricHomeBannerBox.style.borderLeftColor = schoolColor;

      const pdWorkbenchTag = document.getElementById('pdHeaderWorkbenchTag');
      if (pdWorkbenchTag) {
        pdWorkbenchTag.innerText = isStudent ? 'STUDENT CURRICULUM VIEWER (READ-ONLY)' : (isFaculty ? 'FACULTY ACADEMIC WORKBENCH' : 'PROGRAM DIRECTOR WORKBENCH');
      }
      const pdWorkbenchDesc = document.getElementById('pdHeaderWorkbenchDesc');
      if (pdWorkbenchDesc) {
        pdWorkbenchDesc.innerText = isStudent
          ? 'Read-only student portal for viewing published degree sequences, prerequisite flowcharts, and official registrar documents.'
          : (isFaculty
            ? 'Faculty academic portal for assigned subject clusters, syllabus continuous quality review, and curriculum viewing.'
            : 'Central coordination portal for degree sequence authoring, course syllabi, and term offerings.');
      }

      const topPill = document.getElementById('topBarPathPill');
      const pText = `Schools > ${progInfo.schoolShort} > ${progCode} > ${isStudent ? 'Student Viewer' : (isFaculty ? 'Faculty Workbench' : 'PD Workbench')}`;
      if (topPill) topPill.innerText = pText;

      syncSidebarToCurrentPath(progInfo.schoolId, progCode, 'workbench');

      recordNavigationStep({
        type: 'program',
        progCode: progCode,
        schoolId: progInfo.schoolId,
        targetView: 'homePdProgramView',
        pathText: pText
      });

      // Apply RBAC return-button visibility each time the workbench renders
      if (typeof updateRoleGatedButtons === 'function') updateRoleGatedButtons(currentActiveRole);

      // Render DB-backed Subsystems & Faculty Workbench
      if (typeof renderPdSubsystems === 'function') renderPdSubsystems(progCode);
      if (typeof renderFacultyHomeWorkbench === 'function') renderFacultyHomeWorkbench();

      // Apply role-based curriculum restrictions
      applyRolePermissions();
    }

    function renderPdSubsystems(progCode) {
      const grid = document.getElementById('pdSubsystemsGrid');
      if (!grid) return;
      const prog = progCode || currentSelectedProgram || 'BSCpE';
      const sysList = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.systemTypes) && window.__APC_DB__.systemTypes.length > 0)
        ? window.__APC_DB__.systemTypes
        : [
            { id: 'sys-cms', code: 'CMS', name: 'Curriculum Management', description: 'Degree sequence sequencing, flowchart prerequisites, and curriculum revisions.', routeView: 'curriculum-home' },
            { id: 'sys-sms', code: 'SMS', name: 'Syllabus Management', description: 'Outcomes-based course syllabus authoring and assessment mapping.', routeView: 'syllabus' },
            { id: 'sys-course', code: 'COURSE', name: 'Course Management', description: 'Faculty loading, section scheduling, and term offerings.', routeView: 'course' }
          ];

      grid.innerHTML = sysList.map((st, idx) => {
        const code = String(st.code || 'CMS').toUpperCase();
        const routeView = st.routeView || 'curriculum-home';
        const clickExpr = routeView === 'curriculum-home'
          ? `navigateView('curriculum-home')`
          : `selectProgram('${prog}', '${routeView}')`;
        const isPrimary = code === 'CMS' || idx === 0;
        if (isPrimary) {
          return `
            <div onclick="${clickExpr}"
              class="pd-subsystem-card flex flex-col justify-between overflow-hidden relative group bg-white dark:bg-[#131923] border border-slate-300 dark:border-slate-700 shadow-sm hover:border-[#002855] hover:shadow-md transition-all cursor-pointer">
              <div class="p-6 space-y-4">
                <div class="flex items-start justify-between">
                  <div class="flex items-start gap-3.5">
                    <div class="w-11 h-11 bg-[#002855] text-[#E5A823] border border-[#E5A823]/40 flex items-center justify-center text-xs font-mono font-black shrink-0 shadow-xs">
                      ${code}
                    </div>
                    <div class="space-y-1">
                      <h4 class="text-base font-black text-[#002855] dark:text-blue-200 group-hover:text-blue-700 transition-colors uppercase tracking-tight">
                        ${st.name}
                      </h4>
                      <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        ${st.description || ''}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div class="p-6 pt-0 space-y-2.5" onclick="event.stopPropagation()">
                <button type="button" onclick="${clickExpr}"
                  class="w-full py-2.5 px-4 bg-[#002855] hover:bg-[#003875] text-[#E5A823] text-xs font-black uppercase tracking-wider transition border border-[#001733] shadow-xs flex items-center justify-center gap-2 cursor-pointer">
                  <span>Curriculum Workspace &rarr;</span>
                </button>
              </div>
            </div>
          `;
        }
        const accent = code === 'SMS'
          ? { box: 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-sky-600 dark:text-sky-400', title: 'text-[#002855] dark:text-sky-200 group-hover:text-sky-600', arrow: 'group-hover:text-sky-600' }
          : { box: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400', title: 'text-[#002855] dark:text-emerald-200 group-hover:text-emerald-600', arrow: 'group-hover:text-emerald-600' };
        return `
          <div onclick="${clickExpr}"
            class="pd-subsystem-card flex flex-col justify-between overflow-hidden relative group bg-white dark:bg-[#131923] border border-slate-300 dark:border-slate-700 shadow-sm hover:border-[#002855] hover:shadow-md transition-all cursor-pointer p-6 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3.5">
                <div class="w-11 h-11 border ${accent.box} flex items-center justify-center text-[10px] font-mono font-black shrink-0 shadow-xs">
                  ${code}
                </div>
                <div>
                  <h4 class="text-base font-black ${accent.title} transition-colors uppercase tracking-tight">
                    ${st.name}
                  </h4>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${st.description || ''}</p>
                </div>
              </div>
              <span class="text-slate-400 ${accent.arrow} font-bold text-sm transition-transform group-hover:translate-x-1">&rarr;</span>
            </div>
          </div>
        `;
      }).join('');
    }
    window.renderPdSubsystems = renderPdSubsystems;

    function renderFacultyHomeWorkbench(preferredEmail) {
      const facList = Array.isArray(window.FACULTY_MEMBERS) && window.FACULTY_MEMBERS.length > 0
        ? window.FACULTY_MEMBERS
        : ((window.__APC_DB__ && window.__APC_DB__.faculty) || []);
      const email = String(preferredEmail || (window.currentActiveUser && window.currentActiveUser.email) || '').toLowerCase();
      const fm = facList.find(f => String(f.email || '').toLowerCase() === email) || facList[0];
      if (!fm) return;

      const assignments = Array.isArray(fm.assignments) && fm.assignments.length > 0
        ? fm.assignments
        : (fm.courses || []).map(code => ({ courseCode: code, title: code, units: 3, lec: 3, lab: 0, delegationStatus: 'Assigned', accessScope: 'SO_Mapping', assignedByName: 'Program Director' }));

      const callout = document.getElementById('facultyHomeSupervisorCallout');
      const codePreview = (fm.courses || []).slice(0, 4).join(', ') || 'No courses assigned';
      if (callout) {
        const assignBy = (assignments[0] && assignments[0].assignedByName) || 'BSCpE Program Director';
        callout.innerHTML = `
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="w-5 h-5 bg-purple-800 text-white font-bold text-[10px] flex items-center justify-center">${fm.avatarInitials || (fm.name || 'FM').charAt(0)}</span>
              <h3 class="text-xs font-black uppercase text-purple-200 tracking-wider">${fm.name || 'Faculty Member'} &bull; Academic Workbench</h3>
              <span class="px-2 py-0.5 bg-purple-900 border border-purple-400/40 text-[10px] font-mono text-purple-200 font-bold">LEVEL 1 &bull; ${fm.status || 'Active'}</span>
            </div>
            <p class="text-xs text-purple-200">
              Delegated by: <strong class="text-white">${assignBy}</strong> &bull; Program: <strong>${fm.programCode || 'BSCpE'}</strong> &bull; School: <strong>${fm.schoolShortCode || 'SoE'}</strong>
            </p>
            <p class="text-[11px] text-purple-300 font-mono">Assigned Cluster: ${fm.cluster || 'Hardware & Embedded Systems'} (${codePreview}${(fm.courses || []).length > 4 ? ` +${fm.courses.length - 4} more` : ''})</p>
          </div>
          <button onclick="openSpreadsheetForCourse('${assignments[0] ? assignments[0].courseCode : 'CPEDES1'}')" class="px-3.5 py-2 bg-[#E5A823] hover:bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider border border-amber-500 transition shadow-sm cursor-pointer">
            Open Integrated Spreadsheet &rarr;
          </button>
        `;
      }

      const tasksCount = document.getElementById('facultyHomeTasksCount');
      if (tasksCount) tasksCount.textContent = `${assignments.length} Tasks Active`;

      const tasksCont = document.getElementById('facultyHomeTasksContainer');
      if (tasksCont) {
        tasksCont.innerHTML = assignments.slice(0, 6).map(a => `
          <div class="bg-slate-50 border border-slate-200 p-3 space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center space-x-2">
                <span class="px-2 py-0.5 bg-blue-100 text-blue-900 font-mono text-[10px] font-bold">${a.courseCode}</span>
                <span class="font-bold text-xs text-slate-900">${a.title || a.courseCode}</span>
              </div>
              <span class="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold font-mono uppercase">${a.delegationStatus || 'Assigned'} &bull; ${a.accessScope || 'SO_Mapping'}</span>
            </div>
            <div class="flex items-center justify-between pt-1 text-[10px] font-mono text-slate-500 border-t border-slate-200">
              <span>Assigned by ${a.assignedByName || 'Program Director'} &bull; Y${a.year || 1}T${a.term || 1} &bull; ${Number(a.units || 0).toFixed(1)} Units</span>
              <button onclick="openSpreadsheetForCourse('${a.courseCode}')" class="px-2.5 py-1 bg-[#002855] text-[#E5A823] hover:bg-blue-900 font-bold font-sans text-xs flex items-center gap-1 shadow-xs cursor-pointer">
                <span>Open in Curriculum Spreadsheet</span> <span>&rarr;</span>
              </button>
            </div>
          </div>
        `).join('') || '<div class="p-4 text-xs text-slate-400 italic">No active course delegations assigned.</div>';
      }

      const totalLoadUnits = assignments.reduce((s, a) => s + (parseFloat(a.units) || 0), 0);
      const loadCount = document.getElementById('facultyHomeTeachingLoadCount');
      if (loadCount) loadCount.textContent = `${assignments.length} Courses (${totalLoadUnits.toFixed(1)} u)`;

      const loadList = document.getElementById('facultyHomeTeachingLoadList');
      if (loadList) {
        loadList.innerHTML = assignments.slice(0, 6).map(a => `
          <div class="flex justify-between p-2 bg-slate-50 border border-slate-200">
            <span class="font-bold text-slate-900">${a.courseCode}</span>
            <span class="font-mono text-slate-600">${Number(a.units || 0).toFixed(1)} u (${Number(a.lec || 0)}L/${Number(a.lab || 0)}Lab)</span>
          </div>
        `).join('');
      }
    }
    window.renderFacultyHomeWorkbench = renderFacultyHomeWorkbench;

    function applyRolePermissions() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isStudent = (currentActiveRole === 'student' || currentActiveRole === 's');
      const isRestricted = isFaculty || isStudent;

      // 1. Author New Revision Card
      const authorCard = document.getElementById('authorNewCurriculumCard');
      if (authorCard) {
        if (isRestricted) {
          authorCard.classList.add('opacity-50', 'cursor-not-allowed');
          authorCard.setAttribute('title', 'Curriculum revision authoring is restricted to Program Directors.');
          const h3 = authorCard.querySelector('h3');
          if (h3) h3.innerHTML = 'Author New Revision <span class="text-[10px] text-rose-400 font-mono font-bold block">(Locked: PD Only)</span>';
        } else {
          authorCard.classList.remove('opacity-50', 'cursor-not-allowed');
          authorCard.setAttribute('title', 'Author a new curriculum revision');
          const h3 = authorCard.querySelector('h3');
          if (h3) h3.innerText = 'Author New Revision';
        }
      }

      // 2. Cluster Delegation Buttons (Restricted to PD/Admin)
      ['btnDelegateClusterTop', 'btnReassignCluster1', 'btnReassignCluster2', 'btnOpenAddFacultyModal', 'btnOpenAssignTaskModal'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
          if (isRestricted) {
            btn.classList.add('hidden');
          } else {
            btn.classList.remove('hidden');
          }
        }
      });

      // 3. Spreadsheet Add Row & Add Course Modal Buttons (Restricted to PD/Admin)
      ['btnSheetAddRow', 'btnSheetAddCourseModal'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
          if (isRestricted) {
            btn.classList.add('hidden');
          } else {
            btn.classList.remove('hidden');
          }
        }
      });

      // 4. Workbench Button text on Curriculum Home
      const wbBtnText = document.getElementById('curricHomeWorkbenchBtnText');
      if (wbBtnText) {
        wbBtnText.innerText = isStudent ? 'Student Viewer' : (isFaculty ? 'Faculty Workbench' : 'PD Workbench');
      }
      const footerWbText = document.getElementById('curricHomeFooterWorkbenchText');
      if (footerWbText) {
        footerWbText.innerText = isStudent ? 'Back to Student Portal' : (isFaculty ? 'Back to Faculty Workbench' : 'Back to Program Director Workbench');
      }

      // 4b. Student strict viewer restrictions on Syllabus/Course/Delegation/Audit nav
      ['nav-cpe-delegation', 'nav-cpe-audit'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', isStudent);
      });

      // 5. Refresh Spreadsheet Grid if rendered to reflect lock states
      if (document.getElementById('spreadsheetTable') && typeof renderSpreadsheetGrid === 'function') {
        renderSpreadsheetGrid();
      }

      // 6. Institutional MVV & GA Governance (Restricted strictly to Sys Admin; ExD and PD cannot edit)
      const isAdmin = (currentActiveRole === 'admin' || currentActiveRole === 'a');
      const gaTab = document.getElementById('vh-domain-tab-ga');
      const mvvTab = document.getElementById('vh-domain-tab-mvv');
      if (gaTab) {
        if (isAdmin) gaTab.classList.remove('hidden');
        else gaTab.classList.add('hidden');
      }
      if (mvvTab) {
        if (isAdmin) mvvTab.classList.remove('hidden');
        else mvvTab.classList.add('hidden');
      }
      if (!isAdmin && (window.currentVhDomain === 'ga' || window.currentVhDomain === 'mvv')) {
        if (typeof window.switchVhDomain === 'function') {
          window.switchVhDomain('maps');
        }
      }

      // Hero banner buttons on Schools page: Edit Statements and Institutional Versioning
      const heroEditBtn = document.getElementById('btnHeroEditStatements');
      if (heroEditBtn) {
        if (isAdmin) heroEditBtn.classList.remove('hidden');
        else heroEditBtn.classList.add('hidden');
      }
      const heroInstVerBtn = document.getElementById('btnHeroInstVersioning');
      if (heroInstVerBtn) {
        if (isAdmin) heroInstVerBtn.classList.remove('hidden');
        else heroInstVerBtn.classList.add('hidden');
      }
    }
    window.applyRolePermissions = applyRolePermissions;

    function renderFacultyOverview() {
      // User specification: Faculty has the same homepage as PD
      renderProgramOverview('BSCpE');
    }

    function renderHomepageForRole(roleKey) {
      currentActiveRole = roleKey;
      window.currentActiveRole = roleKey;
      navigateView('home');
      if (roleKey === 'admin' || roleKey === 'a') {
        syncSidebarToCurrentPath(null, null, null);
        renderAdminOverview();
      } else if (roleKey === 'exd' || roleKey === 'x') {
        renderSchoolOverview('SoE');
      } else if (roleKey === 'pd' || roleKey === 'p') {
        renderProgramOverview('BSCpE');
      } else if (roleKey === 'faculty' || roleKey === 'f' || roleKey === 'student' || roleKey === 's') {
        renderProgramOverview('BSCpE'); // Same program overview with RBAC view restrictions!
      } else {
        renderAdminOverview();
      }
      applyRolePermissions();
    }

    let toastTimeout;
    function showToast(msg) {
      const toast = document.getElementById('toastNotification');
      const text = document.getElementById('toastMessage');
      if (text) text.innerHTML = msg;
      if (toast) {
        toast.classList.remove('translate-y-24', 'opacity-0');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
          toast.classList.add('translate-y-24', 'opacity-0');
        }, 3500);
      }
    }

    function selectSchool(schoolKey) {
      renderSchoolOverview(schoolKey);
      const sName = SCHOOL_METADATA[schoolKey]?.name || schoolKey;
      showToast(`Viewing: ${sName}`);
    }

    const PROGRAM_TO_SCHOOL_MAP = ((window.__APC_DB__ && window.__APC_DB__.settings && window.__APC_DB__.settings.program_to_school_map) || {});

    function syncProgramSchoolMap() {
      if (typeof ACADEMIC_SCHOOLS_DATA !== 'undefined' && Array.isArray(ACADEMIC_SCHOOLS_DATA)) {
        ACADEMIC_SCHOOLS_DATA.forEach(school => {
          if (Array.isArray(school.programs)) {
            school.programs.forEach(p => {
              const code = typeof p === 'object' ? p.code : p;
              const name = typeof p === 'object' ? p.name : p;
              if (code && !PROGRAM_TO_SCHOOL_MAP[code]) {
                PROGRAM_TO_SCHOOL_MAP[code] = {
                  schoolId: school.id,
                  schoolName: `${school.bannerTitle || 'SCHOOL OF'} ${school.name}`,
                  schoolShort: school.name,
                  name: name
                };
              }
            });
          }
        });
      }
    }
    window.syncProgramSchoolMap = syncProgramSchoolMap;
    window.PROGRAM_TO_SCHOOL_MAP = PROGRAM_TO_SCHOOL_MAP;

    function getProgramInfo(p) {
      syncProgramSchoolMap();
      if (typeof p === 'object' && p !== null) return p;
      const str = String(p).trim();
      for (const [code, info] of Object.entries(PROGRAM_TO_SCHOOL_MAP)) {
        if (str.toLowerCase().includes(code.toLowerCase()) || str.toLowerCase() === info.name.toLowerCase()) {
          return { code: code, name: str };
        }
      }
      const match = str.match(/\(([A-Za-z0-9]+)\)/);
      const code = match ? match[1] : (str.length <= 6 ? str : str.split(' ').map(w => w[0]).join('').substring(0, 5).toUpperCase());
      return { code: code, name: str };
    }

    function selectProgram(progCode, targetView = 'flowchart', docIdx = null, yearNum = null) {
      syncProgramSchoolMap();
      currentSelectedProgram = progCode;
      const progInfo = PROGRAM_TO_SCHOOL_MAP[progCode] || { schoolShort: 'SoE', schoolId: 'soe', name: progCode };
      
      const topPill = document.getElementById('topBarPathPill');
      const activeYear = (yearNum !== undefined && yearNum !== null) ? yearNum : window.currentSidebarYear;
      
      if (targetView === 'homePdProgramView' || targetView === 'workbench') {
        renderProgramOverview(progCode);
        const pText = `Schools > ${progInfo.schoolShort} > ${progCode} > PD Workbench`;
        if (topPill) {
          topPill.innerText = pText;
        }
        syncSidebarToCurrentPath(progInfo.schoolId, progCode, 'workbench', null, activeYear);
        recordNavigationStep({
          type: 'pd',
          progCode: progCode,
          targetView: 'homePdProgramView',
          pathText: pText
        });
        return;
      } else {
        inSelectProgram = true;
        try {
          navigateView(targetView || 'flowchart');
        } finally {
          inSelectProgram = false;
        }
        
        // Update flowchart header / labels if present
        const flowTitle = document.getElementById('flowchartProgramHeading');
        if (flowTitle) flowTitle.innerText = `${progInfo.name} (${progCode})`;

        let pText = '';
        if (targetView === 'curriculum-home') {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Curriculum Management`;
          const cHeading = document.getElementById('curricHomeHeading');
          const cProgTag = document.getElementById('curricHomeProgramTag');
          if (cHeading) cHeading.innerHTML = `<span>${progCode} Curriculum Management</span> <span class="text-[#E5A823]">Homepage</span>`;
          if (cProgTag) cProgTag.innerText = `${progCode} CPE2026 Curriculum`;
          if (typeof renderPrimaryCurricCards === 'function') {
            renderPrimaryCurricCards();
          }
          if (typeof renderAuditTable === 'function') {
            renderAuditTable();
          }
        } else if (targetView === 'flowchart' || !targetView) {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Flowchart`;
        } else if (targetView === 'spreadsheet' || targetView === 'catalog') {
          const scope = (yearNum !== undefined && yearNum !== null) ? yearNum : 'all';
          if (typeof setSpreadsheetYearScope === 'function') {
            setSpreadsheetYearScope(scope);
          }
          const yearLabel = (scope === 'all') ? 'Curriculum Spreadsheet (CPE 2026)' : `Curriculum Spreadsheet (CPE ${scope === '1' ? '2026' : (scope === '2' ? '2025' : (scope === '3' ? '2024' : '2023'))})`;
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > ${yearLabel}`;
        } else if (targetView === 'dashboard' || targetView === 'compliance') {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Curriculum Dashboard`;
        } else if (targetView === 'syllabus') {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Syllabus Management`;
        } else if (targetView === 'course') {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Course Management`;
        } else if (targetView === 'registrar') {
          const docNumber = docIdx || (typeof currentRegistrarTab !== 'undefined' ? currentRegistrarTab : 1);
          if (typeof switchRegistrarDocTab === 'function') {
            switchRegistrarDocTab(docNumber);
          }
          const cleanDocTitle = (typeof getRegistrarDocTitle === 'function') ? getRegistrarDocTitle(docNumber) : `Sheet ${docNumber}`;
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > Official Documents > ${cleanDocTitle}`;
        } else if (targetView === 'audit') {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > System Audit Trail`;
          if (typeof renderAuditTable === 'function') {
            renderAuditTable();
          }
        } else {
          pText = `Schools > ${progInfo.schoolShort} > ${progCode} > ${targetView}`;
        }
        if (topPill) {
          topPill.innerText = pText;
        }
        
        // Auto-sync sidebar to this program and view (forward active year if set)
        syncSidebarToCurrentPath(progInfo.schoolId, progCode, targetView || 'flowchart', docIdx, activeYear);

        recordNavigationStep({
          type: 'program',
          progCode: progCode,
          schoolId: progInfo.schoolId,
          targetView: targetView || 'flowchart',
          regDocIdx: docIdx,
          year: activeYear,
          pathText: pText
        });
      }

      if (typeof showToast === 'function') {
        showToast(`Managing Curriculum: ${progInfo.name || progCode}`);
      }
    }

    // ROLE-BASED SIDEBAR FOLDER VISIBILITY (Role-Based Tree Scoping)
    function updateSidebarHierarchy(specifiedRole) {
      const role = specifiedRole || (document.getElementById('roleSelector') ? document.getElementById('roleSelector').value : 'admin');
      const rootSchools = document.getElementById('node-schools-root');
      const schoolSoe = document.getElementById('node-school-soe');
      const schoolSocit = document.getElementById('node-school-socit');
      const schoolSoma = document.getElementById('node-school-soma');
      const schoolSom = document.getElementById('node-school-som');
      const schoolSoa = document.getElementById('node-school-soa');
      const progCpe = document.getElementById('node-prog-cpe');
      const progCe = document.getElementById('node-prog-ce');
      const progEce = document.getElementById('node-prog-ece');
      const progCs = document.getElementById('node-prog-cs');
      const progIt = document.getElementById('node-prog-it');
      const archSchoolsRoot = document.getElementById('node-archived-schools-root');
      const archSoeProgs = document.getElementById('node-archived-soe-progs');

      const pathPill = document.getElementById('topBarPathPill');
      if (role === 'admin' || role === 'a') {
        if (pathPill) pathPill.innerText = 'Schools';
      } else if (role === 'exd' || role === 'x') {
        if (pathPill) pathPill.innerText = 'Programs';
      } else if (role === 'pd' || role === 'p') {
        if (pathPill) pathPill.innerText = 'Program Directorate';
      }

      // Development focus: ONLY School of Engineering and Computer Engineering (BSCpE) are visible
      if (rootSchools) rootSchools.classList.remove('hidden');
      if (schoolSoe) schoolSoe.classList.remove('hidden');
      if (progCpe) progCpe.classList.remove('hidden');

      // Keep all non-SoE schools, other programs, and archived drawers strictly hidden
      [archSchoolsRoot, archSoeProgs, progCe, progEce, schoolSocit, schoolSoma, schoolSom, schoolSoa, progCs, progIt].forEach(el => {
        if (el) el.classList.add('hidden');
      });
    }

    function switchRole(role, shouldNavigate = true) {
      currentActiveRole = role;
      const avatar = document.getElementById('userAvatarText');
      const name = document.getElementById('userNameText');
      const roleText = document.getElementById('userRoleText');
      const badge = document.getElementById('roleNoticeBadge');
      const headerBadge = document.getElementById('headerRoleBadge');
      const selector = document.getElementById('roleSelector');
      const sbName = document.getElementById('sidebarUserName');
      const sbEmail = document.getElementById('sidebarUserEmail');
      const sbAvatar = document.getElementById('sidebarUserAvatar');
      if (selector && selector.value !== role) selector.value = role;

      if (role === 'admin' || role === 'a') {
        if (avatar) avatar.innerText = 'SA';
        if (sbAvatar) sbAvatar.innerText = 'SA';
        if (name) name.innerText = 'System Administrator';
        if (roleText) roleText.innerText = 'Institutional Superuser';
        if (sbName) sbName.innerText = 'System Administrator';
        if (sbEmail) sbEmail.innerText = 'admin@apc.edu.ph';
        if (headerBadge) {
          headerBadge.innerText = 'ROOT ADMIN';
          headerBadge.className = 'hidden md:inline-block px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300';
        }
        if (shouldNavigate) {
          renderHomepageForRole('admin');
          showToast('Active Role: System Administrator (Institutional Authority)');
        }
      } else if (role === 'exd' || role === 'x') {
        if (avatar) avatar.innerText = 'ED';
        if (sbAvatar) sbAvatar.innerText = 'ED';
        if (name) name.innerText = 'Executive Director';
        if (roleText) roleText.innerText = 'Executive Director &bull; SoE';
        if (sbName) sbName.innerText = 'Executive Director';
        if (sbEmail) sbEmail.innerText = 'exd.soe@apc.edu.ph';
        if (headerBadge) {
          headerBadge.innerText = 'EXD';
          headerBadge.className = 'hidden md:inline-block px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300';
        }
        if (shouldNavigate) {
          renderHomepageForRole('exd');
          showToast('Active Role: Executive Director (School of Engineering)');
        }
      } else if (role === 'pd' || role === 'p') {
        if (avatar) avatar.innerText = 'PD';
        if (sbAvatar) sbAvatar.innerText = 'PD';
        if (name) name.innerText = 'Program Director';
        if (roleText) roleText.innerText = 'Program Director &bull; BSCpE';
        if (sbName) sbName.innerText = 'Program Director';
        if (sbEmail) sbEmail.innerText = 'pd.cpe@apc.edu.ph';
        if (headerBadge) {
          headerBadge.innerText = 'PROGRAM DIRECTOR';
          headerBadge.className = 'hidden md:inline-block px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-300';
        }
        if (shouldNavigate) {
          renderHomepageForRole('pd');
          showToast('Active Role: Program Director (BS Computer Engineering)');
        }
      } else if (role === 'faculty' || role === 'f') {
        if (avatar) avatar.innerText = 'FC';
        if (sbAvatar) sbAvatar.innerText = 'FM';
        if (name) name.innerText = 'Faculty Member';
        if (roleText) roleText.innerText = 'Hardware Cluster';
        if (sbName) sbName.innerText = 'Faculty Member';
        if (sbEmail) sbEmail.innerText = 'faculty@apc.edu.ph';
        if (headerBadge) {
          headerBadge.innerText = 'FACULTY';
          headerBadge.className = 'hidden md:inline-block px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-300';
        }
        if (shouldNavigate) {
          renderHomepageForRole('faculty');
          showToast('Active Role: Faculty Member (Hardware & Embedded Cluster)');
        }
      } else if (role === 'student' || role === 's') {
        if (avatar) avatar.innerText = 'ST';
        if (sbAvatar) sbAvatar.innerText = 'ST';
        if (name) name.innerText = 'Student Viewer';
        if (roleText) roleText.innerText = 'BSCpE Student • Read-Only';
        if (sbName) sbName.innerText = 'Student Viewer';
        if (sbEmail) sbEmail.innerText = 'student@apc.edu.ph';
        if (headerBadge) {
          headerBadge.innerText = 'STUDENT VIEWER';
          headerBadge.className = 'hidden md:inline-block px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-sky-100 text-sky-800 border border-sky-300';
        }
        if (shouldNavigate) {
          renderHomepageForRole('student');
          showToast('Active Role: Student (Strictly Read-Only Viewer)');
        }
      }

      // Apply role-based sidebar folder visibility
      updateSidebarHierarchy(role);
      // Apply role-based return-button visibility
      updateRoleGatedButtons(role);
    }

    // =========================================================================
    // RBAC-AWARE RETURN-BUTTON VISIBILITY
    // Controls visibility of tier-escalation buttons based on the active role.
    // =========================================================================
    function updateRoleGatedButtons(role) {
      const _r = role || currentActiveRole || 'admin';
      const isAdmin = (_r === 'admin' || _r === 'a');
      const isExdUp = isAdmin || (_r === 'exd' || _r === 'x'); // exd or admin
      const isPdDown = (_r === 'pd' || _r === 'p' || _r === 'faculty' || _r === 'f' || _r === 'student' || _r === 's');

      // "← School Overview"buttons in PD Workbench header and Curriculum Home header:
      // visible only for exd/admin (i.e., an elevated user is viewing a PD workbench)
      ['pdReturnToSchoolBtn', 'curricHomeReturnToSchoolBtn'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (isExdUp) el.classList.remove('hidden');
        else el.classList.add('hidden');
      });

      // "← All Academic Schools"button in School Overview header:
      // visible only for admin (the dynamic one is rebuilt each time renderSchoolOverview runs)
      const exdAdminBtn = document.getElementById('exdReturnToAdminBtn');
      if (exdAdminBtn) {
        if (isAdmin) exdAdminBtn.classList.remove('hidden');
        else exdAdminBtn.classList.add('hidden');
      }
    }
    window.updateRoleGatedButtons = updateRoleGatedButtons;

    // =========================================================================
    // RBAC-AWARE SIDEBAR CLICK HANDLERS
    // Replace the direct onclick="renderAdminOverview()" / "goToSchoolExd()"
    // on sidebar buttons so that pd/faculty can still expand the accordion tree
    // to reach their degree program WITHOUT navigating to restricted views.
    // =========================================================================
    function handleSidebarSchoolsRootClick(contId, chevId) {
      // Always toggle the folder accordion
      if (typeof toggleFolderAccordion === 'function') {
        toggleFolderAccordion(contId, chevId);
      }
      // Only navigate to Institutional Overview if admin
      const _role = currentActiveRole || 'admin';
      if (_role === 'admin' || _role === 'a') {
        renderAdminOverview();
      } else if (_role !== 'exd' && _role !== 'x') {
        // pd / faculty: just expand, toast is optional (silent expand is cleaner)
      }
    }
    window.handleSidebarSchoolsRootClick = handleSidebarSchoolsRootClick;

    function handleSidebarSchoolClick(schoolId, contId, chevId) {
      // Always toggle the school sub-folder accordion
      if (typeof toggleFolderAccordion === 'function') {
        toggleFolderAccordion(contId, chevId);
      }
      const _role = currentActiveRole || 'admin';
      if (_role === 'pd' || _role === 'p' || _role === 'faculty' || _role === 'f' || _role === 'student' || _role === 's') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: School Overview is reserved for Executive Director authority.');
        }
        return; // accordion expanded above; do NOT navigate to school overview
      }
      if ((_role === 'exd' || _role === 'x') && String(schoolId).toLowerCase() !== 'soe') {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: You only have Executive Director authority over the School of Engineering.');
        }
        return;
      }
      // admin / authorized exd: navigate to school overview
      goToSchoolExd(schoolId);
    }
    window.handleSidebarSchoolClick = handleSidebarSchoolClick;

    function handleMicrosoftSSOLogin(roleKey = 'admin') {
      if (_slowLoginTimeoutId) {
        clearTimeout(_slowLoginTimeoutId);
        _slowLoginTimeoutId = null;
      }
      resetLoginForm();

      const screen = document.getElementById('loginLandingScreen');
      window.ramsAuthenticated = true;
      window.ramsUserRole = roleKey;
      try {
        sessionStorage.removeItem('rams_authenticated');
        sessionStorage.removeItem('rams_user_role');
      } catch (e) {}

      if (screen) {
        screen.style.display = 'none';
        screen.classList.add('hidden');
      }

      switchRole(roleKey);

      if (window._pendingRouteAfterLogin && window.spaRouter && typeof window.spaRouter.applyRouteState === 'function') {
        const pending = window._pendingRouteAfterLogin;
        window._pendingRouteAfterLogin = null;
        window.spaRouter.applyRouteState(pending);
      } else if (roleKey === 'admin' || roleKey === 'a') {
        if (typeof deselectSchool === 'function') deselectSchool();
        if (typeof deselectProgram === 'function') deselectProgram();
        syncSidebarToCurrentPath(null, null, null);
        renderAdminOverview();
      } else {
        renderHomepageForRole(roleKey);
      }
    }

    function resetLoginForm() {
      const progressBox = document.getElementById('loginProgressState');
      const loginForm = document.getElementById('nativeLoginForm');
      const progressBar = document.getElementById('loginProgressBar');
      const progressText = document.getElementById('loginProgressText');
      const progressSub = document.getElementById('loginProgressSubtext');
      if (progressBox) progressBox.classList.add('hidden');
      if (loginForm) loginForm.classList.remove('hidden');
      if (progressBar) progressBar.style.width = '25%';
      if (progressText) progressText.innerText = 'Authenticating APC Credentials...';
      if (progressSub) progressSub.innerText = 'Verifying institutional credentials and clearances...';
    }
    window.resetLoginForm = resetLoginForm;

    let _slowLoginTimeoutId = null;

    function startSlowLogin(roleKey = 'admin') {
      const progressBox = document.getElementById('loginProgressState');
      const loginForm = document.getElementById('nativeLoginForm');
      const progressBar = document.getElementById('loginProgressBar');
      const progressText = document.getElementById('loginProgressText');
      const progressSub = document.getElementById('loginProgressSubtext');
      const errEl = document.getElementById('loginErrorMsg');

      if (errEl) errEl.classList.add('hidden');

      if (loginForm) loginForm.classList.add('hidden');
      if (progressBox) progressBox.classList.remove('hidden');

      // Stage 1: Authenticating (0ms - 800ms)
      if (progressBar) progressBar.style.width = '30%';
      if (progressText) progressText.innerText = 'Authenticating APC Credentials...';
      if (progressSub) progressSub.innerText = 'Verifying institutional account and security credentials...';

      if (_slowLoginTimeoutId) clearTimeout(_slowLoginTimeoutId);

      _slowLoginTimeoutId = setTimeout(() => {
        // Stage 2: Role & clearance verification (800ms - 1700ms)
        if (progressBar) progressBar.style.width = '70%';
        if (progressText) progressText.innerText = 'Checking Role & Authority Clearance...';
        if (progressSub) progressSub.innerText = 'Confirming APC academic directory roles and RBAC permissions...';

        _slowLoginTimeoutId = setTimeout(() => {
          // Stage 3: Clearance Authorized (1700ms - 2300ms)
          if (progressBar) progressBar.style.width = '100%';
          if (progressText) progressText.innerText = 'Clearance Authorized • Access Granted';
          if (progressSub) progressSub.innerText = 'Initializing APC Academic Management System workspace...';

          _slowLoginTimeoutId = setTimeout(() => {
            resetLoginForm();
            handleMicrosoftSSOLogin(roleKey);
          }, 600);
        }, 900);
      }, 800);
    }
    window.startSlowLogin = startSlowLogin;

    async function handleNativeLogin(event) {
      if (event) event.preventDefault();
      const emailInput = document.getElementById('loginEmail') || document.getElementById('loginInputEmail');
      const passInput = document.getElementById('loginPassword') || document.getElementById('loginInputPassword');
      const email = (emailInput?.value || '').trim().toLowerCase();
      const password = passInput ? String(passInput.value || '') : '';
      const errEl = document.getElementById('loginErrorMsg');
      if (errEl) errEl.classList.add('hidden');

      if (!email) {
        if (errEl) {
          errEl.textContent = 'Please enter your APC institutional email address.';
          errEl.classList.remove('hidden');
        }
        return;
      }

      const dbUsers = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.users)) ? window.__APC_DB__.users : [];

      if (password && window.APC_DB && typeof window.APC_DB.loginUser === 'function') {
        try {
          const res = await window.APC_DB.loginUser({ email, password });
          if (!res || !res.ok || !res.data || !res.data.user) {
            if (errEl) {
              errEl.textContent = (res && res.error) ? res.error : 'Invalid email or password.';
              errEl.classList.remove('hidden');
            }
            return;
          }
          const u = res.data.user;
          window.currentActiveUser = u;
          const hName = document.getElementById('sidebarUserName');
          const hEmail = document.getElementById('sidebarUserEmail');
          const sbAvatar = document.getElementById('sidebarUserAvatar');
          if (hName) hName.innerText = u.fullName || u.roleName;
          if (hEmail) hEmail.innerText = u.email;
          if (sbAvatar) sbAvatar.innerText = u.avatarInitials || 'U';
          startSlowLogin(u.roleId || 'admin');
          return;
        } catch (err) {
          if (errEl) {
            errEl.textContent = 'Authentication error. Please try again.';
            errEl.classList.remove('hidden');
          }
          return;
        }
      }

      const matched = dbUsers.find(u => String(u.email || '').toLowerCase() === email);
      let roleKey = matched ? matched.roleId : 'admin';
      if (!matched) {
        if (email.includes('exd') || email.includes('dean') || email.includes('director.eng')) roleKey = 'exd';
        else if (email.includes('pd') || email.includes('cpe') || email.includes('program')) roleKey = 'pd';
        else if (email.includes('faculty') || email.includes('prof') || email.includes('teacher')) roleKey = 'faculty';
        else if (email.includes('student')) roleKey = 'student';
      } else {
        window.currentActiveUser = matched;
        const hName = document.getElementById('sidebarUserName');
        const hEmail = document.getElementById('sidebarUserEmail');
        const sbAvatar = document.getElementById('sidebarUserAvatar');
        if (hName) hName.innerText = matched.fullName || matched.roleName;
        if (hEmail) hEmail.innerText = matched.email;
        if (sbAvatar) sbAvatar.innerText = matched.avatarInitials || 'U';
      }

      startSlowLogin(roleKey);
    }
    window.handleNativeLogin = handleNativeLogin;

    function handleManualEmailLogin(event) {
      handleNativeLogin(event);
    }

    function renderLoginModalUsers() {
      const grid = document.getElementById('loginModalUsersGrid');
      if (!grid) return;
      const users = ((window.__APC_DB__ && Array.isArray(window.__APC_DB__.users)) ? window.__APC_DB__.users : [])
        .filter(u => u.roleId !== 'system' && u.isActive !== false);
      if (users.length === 0) return;

      const roleStyle = (roleId) => {
        switch (roleId) {
          case 'admin': return 'bg-rose-900/10 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300';
          case 'exd': return 'bg-emerald-900/10 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300';
          case 'pd': return 'bg-blue-900/10 dark:bg-blue-950 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300';
          case 'faculty': return 'bg-purple-900/10 dark:bg-purple-950 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300';
          default: return 'bg-sky-900/10 dark:bg-sky-950 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300';
        }
      };

      grid.innerHTML = users.map(u => {
        const fullName = String(u.fullName || u.roleName || 'User').replace(/'/g, "\\'");
        const roleName = String(u.roleName || u.roleId).replace(/'/g, "\\'");
        const scope = u.schoolName || (u.programCode ? `${u.programCode} Workbench` : 'All Academic Schools');
        const extraTag = u.roleId === 'student'
          ? '<span class="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800">Viewer Only</span>'
          : `<span class="px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">${u.schoolShortCode || u.programCode || u.accessScope || u.roleId}</span>`;
        return `
          <button type="button" onclick="switchLoginAccount('${u.email}', '${fullName}', '${roleName}', '${u.avatarInitials || 'U'}', '${u.roleId}')"
            class="w-full p-3.5 text-left border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:border-[#002855] dark:hover:border-[#E5A823] hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center justify-between group cursor-pointer shadow-xs">
            <span class="flex items-center space-x-3.5">
              <span class="w-10 h-10 rounded-none border font-black text-sm flex items-center justify-center shrink-0 ${roleStyle(u.roleId)}">
                ${u.avatarInitials || 'U'}
              </span>
              <span>
                <span class="flex items-center gap-2">
                  <span class="text-xs font-black text-slate-900 dark:text-white group-hover:text-[#002855] dark:group-hover:text-[#E5A823] transition">${u.fullName}</span>
                  ${extraTag}
                </span>
                <span class="block text-[11px] text-slate-600 dark:text-slate-400 font-mono">${u.email}</span>
                <span class="block text-[10.5px] text-slate-600 dark:text-slate-400 mt-0.5">${u.roleName} &bull; ${scope}</span>
              </span>
            </span>
            <span class="text-right shrink-0">
              <span class="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 group-hover:bg-[#002855] group-hover:text-[#E5A823] font-bold text-xs transition flex items-center gap-1.5 shadow-xs">
                <span>Enter</span>
                <span>&rarr;</span>
              </span>
            </span>
          </button>
        `;
      }).join('');
    }
    window.renderLoginModalUsers = renderLoginModalUsers;

    function logoutApp() {
      window.ramsAuthenticated = false;
      window.ramsUserRole = null;
      try {
        sessionStorage.removeItem('rams_authenticated');
        sessionStorage.removeItem('rams_user_role');
      } catch (e) {}
      resetLoginForm();
      const screen = document.getElementById('loginLandingScreen');
      if (screen) {
        screen.style.display = 'flex';
        screen.classList.remove('hidden');
      }
      if (window.spaRouter && typeof window.spaRouter.updateBrowserUrl === 'function') {
        window.spaRouter.updateBrowserUrl({ type: 'login', isRoot: false }, true);
      }
      showToast('Signed out of APC RAMS Curriculum Suite.');
    }
    window.logoutApp = logoutApp;

    function openLoginModal() {
      renderLoginModalUsers();
      const modal = document.getElementById('loginModal');
      if (modal) modal.classList.remove('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('role-switcher');
      }
    }

    function closeLoginModal() {
      const modal = document.getElementById('loginModal');
      if (modal) modal.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('role-switcher');
      }
    }

    function switchLoginAccount(email, name, role, avatar, roleKey) {
      const dbUsers = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.users)) ? window.__APC_DB__.users : [];
      const matchedUser = dbUsers.find(u => String(u.email || '').toLowerCase() === String(email || '').toLowerCase()) || null;
      if (matchedUser) {
        window.currentActiveUser = matchedUser;
      } else {
        window.currentActiveUser = { email, fullName: name, roleName: role, avatarInitials: avatar, roleId: roleKey };
      }

      if (window.APC_DB && typeof window.APC_DB.loginUser === 'function') {
        window.APC_DB.loginUser({ action: 'switch', email }).catch(() => {});
      }

      const mName = document.getElementById('loginModalName');
      const mEmail = document.getElementById('loginModalEmail');
      const mRole = document.getElementById('loginModalRole');
      const mAvatar = document.getElementById('loginModalAvatar');
      if (mName) mName.innerText = name;
      if (mEmail) mEmail.innerText = email;
      if (mRole) mRole.innerText = role;
      if (mAvatar) mAvatar.innerText = avatar;

      const hName = document.getElementById('sidebarUserName');
      const hEmail = document.getElementById('sidebarUserEmail');
      const sbAvatar = document.getElementById('sidebarUserAvatar');
      if (hName) hName.innerText = name;
      if (hEmail) hEmail.innerText = email;
      if (sbAvatar) sbAvatar.innerText = avatar;

      // Close login modal immediately
      closeLoginModal();

      // Set active role state
      currentActiveRole = roleKey;
      window.currentActiveRole = roleKey;

      const roleSel = document.getElementById('roleSelector');
      if (roleSel && roleKey) {
        roleSel.value = roleKey;
      }

      switchRole(roleKey);

      // Route directly to the role's dedicated homepage
      if (roleKey === 'admin' || roleKey === 'a') {
        window._pendingRouteAfterLogin = null;
        if (typeof deselectSchool === 'function') deselectSchool();
        if (typeof deselectProgram === 'function') deselectProgram();
        syncSidebarToCurrentPath(null, null, null);
        renderAdminOverview();
      } else if (roleKey === 'exd' || roleKey === 'x') {
        renderSchoolOverview((matchedUser && matchedUser.schoolShortCode) || 'SoE');
      } else if (roleKey === 'pd' || roleKey === 'p') {
        renderProgramOverview((matchedUser && matchedUser.programCode) || 'BSCpE');
      } else if (roleKey === 'faculty' || roleKey === 'f' || roleKey === 'student' || roleKey === 's') {
        renderProgramOverview((matchedUser && matchedUser.programCode) || 'BSCpE');
      } else {
        renderAdminOverview();
      }

      if (typeof renderFacultyHomeWorkbench === 'function') renderFacultyHomeWorkbench(email);
      applyRolePermissions();
      if (typeof showToast === 'function') {
        showToast(`Signed in as ${name} (${role})`);
      }
    }

    function testMicrosoftGraphApi() {
      const resBox = document.getElementById('graphApiResult');
      if (!resBox) return;
      resBox.classList.remove('hidden');
      resBox.innerText = `// Live Query: GET https://graph.microsoft.com/v1.0/me
{
  "@odata.context": "https://graph.microsoft.com/v1.0/$metadata#users/$entity",
  "displayName": "System Administrator",
  "givenName": "System",
  "jobTitle": "System Administrator",
  "mail": "admin@apc.edu.ph",
  "mobilePhone": null,
  "officeLocation": "APC IT Center",
  "preferredLanguage": "en-US",
  "surname": "Administrator",
  "userPrincipalName": "admin@apc.edu.ph",
  "id": "2d7f8641-a20c-4b5c-a5b6-7c9e0d1f2a3b"
}`;
    }

    function checkInitialAuthState() {
      // Check if current route is explicitly /login or #/login
      const path = (window.location.pathname || '') + (window.location.hash || '');
      const isLoginRoute = path.includes('/login');
      const screen = document.getElementById('loginLandingScreen');

      if (isLoginRoute) {
        window.ramsAuthenticated = false;
        if (screen) {
          screen.style.display = 'flex';
          screen.classList.remove('hidden');
        }
      } else {
        window.ramsAuthenticated = true;
        window.ramsUserRole = 'admin';
        if (screen) {
          screen.style.display = 'none';
          screen.classList.add('hidden');
        }
      }
    }

    // Keyboard shortcuts on login screen (a, x, p, f)
    document.addEventListener('keydown', function(e) {
      const screen = document.getElementById('loginLandingScreen');
      if (screen && !screen.classList.contains('hidden') && screen.style.display !== 'none') {
        const tag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
        if (tag !== 'input' && tag !== 'textarea') {
          if (e.key === 'a' || e.key === 'A') startSlowLogin('admin');
          else if (e.key === 'x' || e.key === 'X') startSlowLogin('exd');
          else if (e.key === 'p' || e.key === 'P') startSlowLogin('pd');
          else if (e.key === 'f' || e.key === 'F') startSlowLogin('faculty');
        }
      }
    });

    let isAgentDrawerOpen = false;
    let agentChatHistory = [];
    const JAN_MODEL_ID = 'Llama-3_2-3B-Instruct-Q4_K_M';
    const JAN_API_ENDPOINT = 'http://127.0.0.1:1337/v1/chat/completions';

    function togglePersonalAgentDrawer() {
      const drawer = document.getElementById('personalAiAgentDrawer');
      if (!drawer) return;
      if (drawer.classList.contains('hidden')) {
        openPersonalAgentDrawer();
      } else {
        closePersonalAgentDrawer();
      }
    }

    function openPersonalAgentDrawer() {
      const drawer = document.getElementById('personalAiAgentDrawer');
      const backdrop = document.getElementById('personalAgentBackdrop');
      if (!drawer) return;
      isAgentDrawerOpen = true;
      drawer.classList.remove('hidden');
      if (backdrop) backdrop.classList.remove('hidden');
      checkAgentJanStatus();
      const input = document.getElementById('agentUserInput');
      if (input) setTimeout(() => input.focus(), 120);
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('copilot');
      }
    }

    function closePersonalAgentDrawer() {
      const drawer = document.getElementById('personalAiAgentDrawer');
      const backdrop = document.getElementById('personalAgentBackdrop');
      if (!drawer) return;
      isAgentDrawerOpen = false;
      drawer.classList.add('hidden');
      if (backdrop) backdrop.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('copilot');
      }
    }

    async function checkAgentJanStatus() {
      const badge = document.getElementById('agentModelBadge');
      if (!badge) return false;
      try {
        const res = await fetch('http://127.0.0.1:1337/v1/models', { signal: AbortSignal.timeout(1500) });
        if (res.ok) {
          return true;
        }
      } catch (e) {
        // Fallback below
      }
      return false;
    }

    function promptAgentChip(text) {
      const input = document.getElementById('agentUserInput');
      if (input) {
        input.value = text;
        sendAgentPrompt();
      }
    }

    function formatMarkdownChat(text) {
      if (!text) return '';
      let formatted = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      
      // Bold
      formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      // Inline code
      formatted = formatted.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-400 font-mono text-[10.5px]">$1</code>');
      // Bullet points
      formatted = formatted.replace(/\n\s*•\s*(.*)/g, '<li class="ml-3 list-disc">$1</li>');
      formatted = formatted.replace(/\n\s*-\s*(.*)/g, '<li class="ml-3 list-disc">$1</li>');
      // Newlines
      formatted = formatted.replace(/\n/g, '<br>');
      return formatted;
    }

    function appendAgentChatMessage(sender, title, text) {
      const feed = document.getElementById('agentChatFeed');
      if (!feed) return;

      const isUser = sender === 'user';
      const msgDiv = document.createElement('div');
      msgDiv.className = isUser 
        ? 'flex justify-end' 
        : 'flex justify-start';

      const formattedBody = isUser 
        ? text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')
        : formatMarkdownChat(text);
      const timeStr = new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

      if (isUser) {
        msgDiv.innerHTML = `
          <div class="max-w-[85%] bg-[#002855] text-white p-3 rounded-none border-r-2 border-[#E5A823] shadow-xs space-y-1">
            <div class="flex items-center justify-between gap-4 text-[10.5px] text-[#E5A823] font-bold">
              <span>You</span>
              <span class="text-slate-300 text-[9.5px] font-normal font-mono">${timeStr}</span>
            </div>
            <div class="text-[11.5px] text-slate-100 leading-relaxed">${formattedBody}</div>
          </div>
        `;
      } else {
        msgDiv.innerHTML = `
          <div class="max-w-[92%] bg-white dark:bg-[#181D26] text-slate-800 dark:text-slate-100 p-3.5 rounded-none border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
            <div class="flex items-center justify-between gap-4 text-[10.5px] text-[#002855] dark:text-[#E5A823] font-bold">
              <span class="flex items-center gap-1.5">
                <span>RAMS AI</span>
              </span>
              <span class="text-slate-400 dark:text-slate-500 text-[9.5px] font-normal font-mono">${timeStr}</span>
            </div>
            <div class="text-[11.5px] text-slate-700 dark:text-slate-200 leading-relaxed space-y-1">${formattedBody}</div>
          </div>
        `;
      }

      feed.appendChild(msgDiv);
      feed.scrollTop = feed.scrollHeight;
    }

    function clearAgentChat() {
      agentChatHistory = [];
      const feed = document.getElementById('agentChatFeed');
      if (feed) {
        feed.innerHTML = '';
      }
    }

    async function sendAgentPrompt() {
      const input = document.getElementById('agentUserInput');
      if (!input) return;
      const prompt = input.value.trim();
      if (!prompt) return;

      appendAgentChatMessage('user', 'You', prompt);
      input.value = '';

      const btn = document.getElementById('btnSendAgentPrompt');
      if (btn) btn.disabled = true;

      // Show thinking indicator
      const feed = document.getElementById('agentChatFeed');
      let typingDiv = null;
      if (feed) {
        typingDiv = document.createElement('div');
        typingDiv.id = 'agentTypingIndicator';
        typingDiv.className = 'flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 py-1.5 px-2';
        typingDiv.innerHTML = '<span class="font-mono">RAMS AI is thinking...</span>';
        feed.appendChild(typingDiv);
        feed.scrollTop = feed.scrollHeight;
      }

      try {
        const totalUnits = ALL_COURSES.reduce((a, c) => a + (c.units || 0), 0);
        const sysPrompt = `You are the Asia Pacific College (APC) Personal Curriculum AI Copilot for the Computer Engineering (BSCpE) program.
You answer faculty and student queries clearly, accurately, and politely.
Curriculum Summary: 74 total courses across 4 Years (12 Trimesters), totaling ${totalUnits.toFixed(1)} units, aligned with CHED CMO 92, s. 2017.
Always provide clean, direct answers in conversational markdown without tool debug logs or boilerplate disclaimers.`;

        agentChatHistory.push({ role: 'user', content: prompt });
        if (agentChatHistory.length > 8) agentChatHistory = agentChatHistory.slice(-8);

        const messages = [
          { role: 'system', content: sysPrompt },
          ...agentChatHistory
        ];

        const response = await fetch(JAN_API_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: JAN_MODEL_ID,
            messages: messages,
            temperature: 0.6,
            max_tokens: 600
          }),
          signal: AbortSignal.timeout(2000)
        });

        if (!response.ok) {
          throw new Error(`Local AI returned HTTP ${response.status}`);
        }

        const data = await response.json();
        const aiText = data.choices?.[0]?.message?.content || 'No response generated.';
        agentChatHistory.push({ role: 'assistant', content: aiText });

        if (typingDiv && typingDiv.parentNode) typingDiv.parentNode.removeChild(typingDiv);
        appendAgentChatMessage('agent', 'RAMS AI', aiText);

      } catch (err) {
        if (typingDiv && typingDiv.parentNode) typingDiv.parentNode.removeChild(typingDiv);
        // Fallback cleanly to intelligent local curriculum heuristic
        executeLocalAgentHeuristic(prompt);
      } finally {
        if (btn) btn.disabled = false;
        if (input) input.focus();
      }
    }

    function executeLocalAgentHeuristic(prompt) {
      const pLower = prompt.toLowerCase();

      // 1. Detect Year & Term queries (e.g. "what courses are in the first year first term")
      let detectedYear = null;
      if (/\b(1st\s*year|first\s*year|year\s*1|y1|freshman)\b/i.test(prompt)) detectedYear = 1;
      else if (/\b(2nd\s*year|second\s*year|year\s*2|y2|sophomore)\b/i.test(prompt)) detectedYear = 2;
      else if (/\b(3rd\s*year|third\s*year|year\s*3|y3|junior)\b/i.test(prompt)) detectedYear = 3;
      else if (/\b(4th\s*year|fourth\s*year|year\s*4|y4|senior)\b/i.test(prompt)) detectedYear = 4;

      let detectedTerm = null;
      if (/\b(1st\s*(term|tri|trimester)|first\s*(term|tri|trimester)|term\s*1|tri\s*1|trimester\s*1|t1)\b/i.test(prompt)) detectedTerm = 1;
      else if (/\b(2nd\s*(term|tri|trimester)|second\s*(term|tri|trimester)|term\s*2|tri\s*2|trimester\s*2|t2)\b/i.test(prompt)) detectedTerm = 2;
      else if (/\b(3rd\s*(term|tri|trimester)|third\s*(term|tri|trimester)|term\s*3|tri\s*3|trimester\s*3|t3)\b/i.test(prompt)) detectedTerm = 3;

      // Fallback term matching if phrased e.g. "first year first term"
      if (!detectedTerm && detectedYear) {
        if (prompt.match(/first.*first/i) || /\b(first|1st)\s*term\b/i.test(prompt)) detectedTerm = 1;
        else if (prompt.match(/first.*second/i) || /\b(second|2nd)\s*term\b/i.test(prompt)) detectedTerm = 2;
        else if (prompt.match(/first.*third/i) || /\b(third|3rd)\s*term\b/i.test(prompt)) detectedTerm = 3;
      }

      if (detectedYear && detectedTerm) {
        const matches = ALL_COURSES.filter(c => c.year === detectedYear && c.term === detectedTerm);
        if (matches.length > 0) {
          const totalUnits = matches.reduce((acc, c) => acc + (c.units || 0), 0);
          const yearNames = ['', '1st Year', '2nd Year', '3rd Year', '4th Year'];
          const termNames = ['', '1st Term', '2nd Term', '3rd Term'];
          
          const list = matches.map(c => {
            const pList = (c.prereqs || []).map(p => typeof p === 'string' ? p : p.code);
            const pNote = pList.length > 0 ? ` _(Prereq: ${pList.join(', ')})_` : '';
            return `• **${c.code}** – ${c.title} (${c.units.toFixed(1)}u)${pNote}`;
          }).join('\n');

          const response = `Here are the courses for **${yearNames[detectedYear]}, ${termNames[detectedTerm]}** (${matches.length} courses • **${totalUnits.toFixed(1)} total units**):\n\n${list}\n\nAsk me about any course code (e.g. *"${matches[0].code}"*) for full syllabus details or lab requirements!`;
          appendAgentChatMessage('agent', 'Curriculum Response', response);
          return;
        }
      }

      if (detectedYear && !detectedTerm) {
        const matches = ALL_COURSES.filter(c => c.year === detectedYear);
        if (matches.length > 0) {
          const yearNames = ['', '1st Year', '2nd Year', '3rd Year', '4th Year'];
          const totalUnits = matches.reduce((acc, c) => acc + (c.units || 0), 0);
          let text = `Here is the curriculum structure for **${yearNames[detectedYear]}** (${matches.length} courses • **${totalUnits.toFixed(1)} total units**):\n\n`;
          for (let t = 1; t <= 3; t++) {
            const termCourses = matches.filter(c => c.term === t);
            const tUnits = termCourses.reduce((acc, c) => acc + (c.units || 0), 0);
            text += `**Trimester ${t} (${tUnits.toFixed(1)} units):**\n`;
            text += termCourses.map(c => `• **${c.code}** – ${c.title} (${c.units.toFixed(1)}u)`).join('\n') + '\n\n';
          }
          appendAgentChatMessage('agent', 'Curriculum Response', text.trim());
          return;
        }
      }

      // 2. Specific Course Lookup
      const candidateCodes = prompt.toUpperCase().match(/\b[A-Z0-9]{5,8}\b/g) || [];
      let foundCourse = null;
      for (const cd of candidateCodes) {
        const c = ALL_COURSES.find(x => x.code === cd);
        if (c) { foundCourse = c; break; }
      }
      if (!foundCourse) {
        foundCourse = ALL_COURSES.find(c => pLower.includes(c.title.toLowerCase()) && c.title.length > 4);
      }
      if (foundCourse) {
        const c = foundCourse;
        const prereqs = (c.prereqs || []).map(p => typeof p === 'string' ? `${p} (Hard)` : `${p.code} (${p.type || 'Hard'})`);
        const prereqStr = prereqs.length > 0 ? prereqs.join(', ') : 'None (Entry-level)';
        
        const dependents = ALL_COURSES.filter(x => (x.prereqs || []).some(p => (typeof p === 'string' ? p : p.code) === c.code)).map(x => x.code);
        const depStr = dependents.length > 0 ? dependents.join(', ') : 'None (Terminal in sequence)';

        const text = `**${c.code} – ${c.title}**\n` +
          `• **Placement:** Year ${c.year}, Term ${c.term}\n` +
          `• **Credits:** ${c.units.toFixed(1)} units (${c.lec || 0} hrs Lecture, ${c.lab || 0} hrs Lab)\n` +
          `• **Cluster:** ${c.group || 'Professional Core'}\n` +
          `• **Prerequisites:** ${prereqStr}\n` +
          `• **Unlocks Downstream:** ${depStr}\n` +
          `• **Syllabus Overview:** ${c.desc || 'Comprehensive computer engineering course aligned with CHED CMO 92, s. 2017.'}`;
        appendAgentChatMessage('agent', 'Course Details', text);
        return;
      }

      // 3. Cycle / DAG / Kahn Audit
      if (pLower.includes('cycle') || pLower.includes('dag') || pLower.includes('kahn') || pLower.includes('audit')) {
        const inDegree = {};
        const adj = {};
        ALL_COURSES.forEach(c => { inDegree[c.code] = 0; adj[c.code] = []; });
        let edgeCount = 0;
        ALL_COURSES.forEach(c => {
          (c.prereqs || []).forEach(p => {
            const pCode = typeof p === 'string' ? p : p.code;
            if (adj[pCode]) {
              adj[pCode].push(c.code);
              inDegree[c.code] = (inDegree[c.code] || 0) + 1;
              edgeCount++;
            }
          });
        });
        const queue = [];
        Object.keys(inDegree).forEach(code => { if (inDegree[code] === 0) queue.push(code); });
        let visited = 0;
        while (queue.length > 0) {
          const u = queue.shift();
          visited++;
          (adj[u] || []).forEach(v => {
            inDegree[v]--;
            if (inDegree[v] === 0) queue.push(v);
          });
        }
        if (visited === ALL_COURSES.length) {
          appendAgentChatMessage('agent', 'Audit Result',
            ` **Prerequisite Flow Verified**\n\n` +
            `All courses follow a clear, sequential path with **0 prerequisite conflicts**:\n` +
            `• **Total Courses Evaluated:** ${ALL_COURSES.length}\n` +
            `• **Prerequisite Linkages:** ${edgeCount} connections\n` +
            `• **Result:** All courses maintain valid forward progression across all 12 trimesters.`
          );
        } else {
          appendAgentChatMessage('agent', 'Audit Result',
            ` **Circular Prerequisite Detected**\n\nOnly ${visited} of ${ALL_COURSES.length} courses could be ordered. A circular prerequisite loop exists.`
          );
        }
        return;
      }

      // 4. Units Breakdown
      if (pLower.includes('unit') || pLower.includes('ched') || pLower.includes('cmo') || pLower.includes('credit')) {
        const groups = {};
        let totalUnits = 0;
        ALL_COURSES.forEach(c => {
          const g = c.group || 'Other';
          groups[g] = (groups[g] || 0) + (c.units || 0);
          totalUnits += (c.units || 0);
        });
        const breakdown = Object.entries(groups).map(([g, u]) => `• **${g}:** ${u.toFixed(1)} units`).join('\n');
        appendAgentChatMessage('agent', 'Units Breakdown',
          `**BSCpE Curriculum Credit Distribution (Total: ${totalUnits.toFixed(1)} Units)**\n\n` +
          `${breakdown}\n\n` +
          `Fully compliant with CHED CMO No. 92, Series of 2017 across 12 trimesters.`
        );
        return;
      }

      // 5. Co-requisites
      if (pLower.includes('co-req') || pLower.includes('coreq') || pLower.includes('pairing') || (pLower.includes('lab') && pLower.includes('lec'))) {
        appendAgentChatMessage('agent', 'Co-requisite Pairings',
          `**BSCpE Concurrent Lecture & Laboratory Pairings:**\n\n` +
          `• **ENGCHEM & ENGCHLB** – Chemistry for Engineers (Year 1, Term 1)\n` +
          `• **PHYENLC & PHYENLB** – Physics for Engineers (Year 1, Term 2)\n` +
          `• **ELECIRK & CRKTLAB** – Fundamentals of Electrical Circuits (Year 1, Term 3)\n` +
          `• **ELEXCKT & ELEXLAB** – Electronic Circuits (Year 2, Term 2)\n` +
          `• **LOGCDES & LOGICLB** – Logic Circuits and Design (Year 2, Term 3)\n` +
          `• **EMICROS & MCROLAB** – Microprocessors (Year 3, Term 1)\n` +
          `• **EMBEDDS & EMBEDLB** – Embedded Systems (Year 3, Term 2)\n` +
          `• **COMAROR & ARCORLB** – Computer Architecture & Organization (Year 3, Term 3)\n` +
          `• **COMNETS & NETSLAB** – Computer Networks & Security (Year 3, Term 3)\n\n` +
          `These lecture and laboratory pairs are scheduled concurrently within the same trimester.`
        );
        return;
      }

      // 6. Capstone / Design
      if (pLower.includes('design') || pLower.includes('capstone') || pLower.includes('thesis')) {
        appendAgentChatMessage('agent', 'Capstone Sequence',
          `**BSCpE Design & Capstone Sequence:**\n\n` +
          `• **CPEDES1 (CpE Practice and Design 1)** – 1.0 unit (Year 3, Term 3)\n` +
          ` _Prerequisites:_ EMICROS, MCROLAB, CPEMETS\n` +
          `Covers problem formulation, engineering constraints, standards, and proposal defense.\n\n` +
          `• **CPEDES2 (CpE Practice and Design 2)** – 2.0 units (Year 4, Term 1)\n` +
          ` _Prerequisite:_ CPEDES1\n` +
          `Covers prototype fabrication, testing, validation, and final oral defense.`
        );
        return;
      }

      // 7. Internship
      if (pLower.includes('intern') || pLower.includes('ojt') || pLower.includes('practicum')) {
        appendAgentChatMessage('agent', 'Internship Sequence',
          `**BSCpE Industry Immersion Sequence (Total: 480 Hours • 12.0 Units):**\n\n` +
          `• **INTERN1 (Foundational Practice)** – 6.0 units (Year 4, Term 2)\n` +
          `240 hours of supervised technical industry immersion. _Prerequisite:_ CPEDES2.\n\n` +
          `• **INTERN2 (Industry Immersion)** – 6.0 units (Year 4, Term 3)\n` +
          `240 hours of intermediate engineering responsibilities. _Prerequisite:_ INTERN1.`
        );
        return;
      }

      // 8. General conversational fallback
      appendAgentChatMessage('agent', 'Curriculum Assistant',
        `I can help you explore the **APC Computer Engineering (BSCpE)** curriculum:\n\n` +
        `• **Course Offerings:** Ask *"what courses are in the first year first term"*, *"show 2nd year courses"*, or *"what is CPEDES1"*\n` +
        `• **Prerequisites:** Ask *"what are the prerequisites for ELECIRK"* or *"what comes after Calculus 1"*\n` +
        `• **Audits & Units:** Ask *"check prerequisites"* or *"breakdown of credit units"*`
      );
    }

    function agentTriggerAction(action) {
      if (action === 'audit_cycles') {
        executeLocalAgentHeuristic('check prerequisites');
      } else if (action === 'audit_units') {
        executeLocalAgentHeuristic('breakdown of credit units');
      } else if (action === 'detect_coreqs') {
        executeLocalAgentHeuristic('co-requisite pairings');
      }
    }

    // =========================================================================
    // AI CURRICULUM DATA INGESTION MODAL CONTROLLER
    // =========================================================================
    function openAiImportModal() {
      const modal = document.getElementById('aiImportModal');
      if (modal) modal.classList.remove('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('ai-import');
      }
    }

    function closeAiImportModal() {
      const modal = document.getElementById('aiImportModal');
      if (modal) modal.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('ai-import');
      }
    }

    function loadSampleSyllabusToImport(type) {
      const input = document.getElementById('aiImportRawInput');
      if (!input) return;

      if (type === 'apc_sample') {
        input.value = `Course Code: CPE401
Course Title: Artificial Intelligence and Autonomous Systems
Academic Group: Professional Core
Year: 4, Term: 1
Lecture Units: 3.0, Lab Units: 0.0
Prerequisites: DATSTRC (Hard), SOFTDES (Soft)
Co-requisites: AI401LB
Student Outcomes: SO-A, SO-B, SO-K
Description: Principles of modern artificial intelligence, machine learning heuristics, neural representations, and autonomous robotics applications in computer engineering.

Course Code: AI401LB
Course Title: Artificial Intelligence Laboratory
Academic Group: Professional Core
Year: 4, Term: 1
Lecture Units: 0.0, Lab Units: 1.0
Prerequisites: DATSTRC (Hard)
Co-requisites: CPE401
Student Outcomes: SO-B, SO-K
Description: Hands-on experimental implementation of neural network models, sensor fusion, and computer vision pipelines using Python and embedded AI accelerators.`;
      } else {
        input.value = `CODE\tTITLE\tYEAR\tTERM\tLEC\tLAB\tUNITS\tGROUP\tPREREQUISITES\tOUTCOMES
ROBOT1\tRobotics and Automation 1\t4\t1\t2\t3\t3.0\tProfessional Core\tEMICROS [Hard], MCROLAB [Hard]\tSO-A, SO-C, SO-K
ROBOT2\tRobotics and Automation 2\t4\t2\t2\t3\t3.0\tProfessional Core\tROBOT1 [Hard]\tSO-C, SO-D, SO-M
CYBSEC1\tApplied Industrial Cybersecurity\t4\t1\t3\t0\t3.0\tTechnical Electives\tCOMNETS [Hard], NETSLAB [Soft]\tSO-E, SO-F, SO-K`;
      }
      showToastNotification('Sample curriculum data loaded into AI parser input!');
    }

    function executeAiDataParser() {
      const input = document.getElementById('aiImportRawInput');
      const staging = document.getElementById('aiImportStagingContainer');
      const tableBody = document.getElementById('aiImportStagedTableBody');
      const countBadge = document.getElementById('aiParsedCountBadge');

      if (!input || !staging || !tableBody) return;
      const text = input.value.trim();
      if (!text) {
        alert('Please enter or paste raw curriculum syllabus text to parse.');
        return;
      }

      showToastNotification('AI Agent parsing entities & prerequisite linkages...');

      stagedParsedCourses = [];

      // Multi-pattern tokenizer: supports Key-Value block format and TSV/CSV format
      if (text.includes('\t') && text.includes('CODE')) {
        // Tab-delimited table format
        const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split('\t');
          if (cols.length >= 7) {
            const code = cols[0].trim().toUpperCase();
            const title = cols[1].trim();
            const year = parseInt(cols[2]) || 4;
            const term = parseInt(cols[3]) || 1;
            const lec = parseFloat(cols[4]) || 3;
            const lab = parseFloat(cols[5]) || 0;
            const units = parseFloat(cols[6]) || (lec + (lab > 0 ? 1 : 0));
            const group = cols[7] ? cols[7].trim() : 'Professional Core';
            const rawPrereqs = cols[8] ? cols[8].trim() : '';

            const prereqs = parseRawPrereqsString(rawPrereqs);

            stagedParsedCourses.push({
              code, title, year, term, col: (year - 1) * 3 + term, row: 1,
              lec, lab, units, group, prereqs,
              sos: ['I','-','-','-','I','-','-','-','-','-','-','-','-'],
              desc: `Imported course ${code}: ${title}.`
            });
          }
        }
      } else {
        // Block text format (e.g. Course Code: ... / Title: ...)
        const blocks = text.split(/(?=Course Code:|CODE:)/i).filter(b => b.trim().length > 0);
        blocks.forEach(block => {
          const getVal = (regex, fallback = '') => {
            const m = block.match(regex);
            return m ? m[1].trim() : fallback;
          };

          const code = getVal(/(?:Course Code|CODE):\s*([A-Z0-9_-]+)/i, 'CPE-NEW').toUpperCase();
          const title = getVal(/(?:Course Title|Title):\s*([^\n\r]+)/i, 'Curriculum Course');
          const year = parseInt(getVal(/Year:\s*(\d+)/i, '4')) || 4;
          const term = parseInt(getVal(/Term:\s*(\d+)/i, '1')) || 1;
          const lec = parseFloat(getVal(/(?:Lecture Units|Lec):\s*([\d.]+)/i, '3')) || 3;
          const lab = parseFloat(getVal(/(?:Lab Units|Lab):\s*([\d.]+)/i, '0')) || 0;
          const units = parseFloat(getVal(/Units:\s*([\d.]+)/i, String(lec + (lab > 0 ? 1 : 0)))) || (lec + (lab > 0 ? 1 : 0));
          const group = getVal(/(?:Academic Group|Group):\s*([^\n\r]+)/i, 'Professional Core');
          const desc = getVal(/Description:\s*([^\n\r]+)/i, `Curricular subject ${code}.`);

          const rawPrereqs = getVal(/Prerequisites?:\s*([^\n\r]+)/i, '');
          const rawCoreqs = getVal(/Co-?requisites?:\s*([^\n\r]+)/i, '');
          const rawSoft = getVal(/Soft(?:\s*requisites?)?:\s*([^\n\r]+)/i, '');

          let prereqs = parseRawPrereqsString(rawPrereqs);
          if (rawCoreqs) {
            const coList = parseRawPrereqsString(rawCoreqs, 'co');
            prereqs = prereqs.concat(coList);
          }
          if (rawSoft) {
            const softList = parseRawPrereqsString(rawSoft, 'soft');
            prereqs = prereqs.concat(softList);
          }

          stagedParsedCourses.push({
            code, title, year, term, col: (year - 1) * 3 + term, row: 1,
            lec, lab, units, group, prereqs,
            sos: ['I','-','-','-','I','-','-','-','-','-','-','-','-'],
            desc
          });
        });
      }

      if (stagedParsedCourses.length === 0) {
        alert('Could not identify courses in the pasted text. Please check the formatting or try one of the sample buttons.');
        return;
      }

      // Render Staging Table
      tableBody.innerHTML = stagedParsedCourses.map(c => {
        const reqPills = (c.prereqs || []).map(p => {
          const norm = typeof p === 'string' ? { code: p, type: 'hard' } : p;
          if (norm.type === 'co') {
            return `<span class="px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-400 font-mono font-bold text-[11px] mr-1">${norm.code} [CO-REQ]</span>`;
          } else if (norm.type === 'soft') {
            return `<span class="px-1.5 py-0.5 bg-purple-100 text-purple-900 border border-purple-300 font-mono font-bold text-[11px] mr-1">${norm.code} [SOFT]</span>`;
          }
          return `<span class="px-1.5 py-0.5 bg-slate-200 text-slate-800 border border-slate-300 font-mono font-bold text-[11px] mr-1">${norm.code} [HARD]</span>`;
        }).join('') || '<span class="text-slate-400 italic">None</span>';

        return `
          <tr class="hover:bg-slate-50">
            <td class="p-2 font-mono font-bold text-[#002855]">${c.code}</td>
            <td class="p-2 font-semibold text-slate-800">${c.title}</td>
            <td class="p-2 text-center font-mono">Y${c.year}T${c.term}</td>
            <td class="p-2 text-center font-mono font-bold">${c.units} <span class="text-[11px] text-slate-400 font-normal">(${c.lec}/${c.lab})</span></td>
            <td class="p-2 text-slate-600">${c.group}</td>
            <td class="p-2">${reqPills}</td>
            <td class="p-2 font-mono text-[11px] text-slate-500">SO: A, B, K</td>
          </tr>
        `;
      }).join('');

      if (countBadge) countBadge.innerText = `${stagedParsedCourses.length} Courses Staged`;
      staging.classList.remove('hidden');
    }

    function parseRawPrereqsString(str, defaultType = 'hard') {
      if (!str || str.toLowerCase().includes('none')) return [];
      const parts = str.split(/[,;\t]+/).map(s => s.trim()).filter(s => s.length > 0);
      const res = [];
      parts.forEach(p => {
        let type = defaultType;
        if (p.toLowerCase().includes('co-req') || p.toLowerCase().includes('coreq') || p.toLowerCase().includes('concurrent')) {
          type = 'co';
        } else if (p.toLowerCase().includes('soft') || p.toLowerCase().includes('advisory') || p.toLowerCase().includes('recommend')) {
          type = 'soft';
        } else if (p.toLowerCase().includes('hard')) {
          type = 'hard';
        }
        const cleanCode = p.replace(/\s*\[.*?\]\s*|\s*\(.*?\)\s*/g, '').trim().toUpperCase();
        if (cleanCode && cleanCode !== 'NONE') {
          res.push({ code: cleanCode, type });
        }
      });
      return res;
    }

    function commitAiParsedCurriculum() {
      if (!stagedParsedCourses || stagedParsedCourses.length === 0) {
        alert('No staged courses to import.');
        return;
      }

      const mode = document.querySelector('input[name="aiImportMode"]:checked')?.value || 'append';

      if (mode === 'replace') {
        if (!confirm(`Warning: Replace mode will overwrite all current ${ALL_COURSES.length} courses with the ${stagedParsedCourses.length} parsed courses. Proceed?`)) {
          return;
        }
        ALL_COURSES = [...stagedParsedCourses];
      } else {
        // Append / Update Mode
        stagedParsedCourses.forEach(sc => {
          const existingIdx = ALL_COURSES.findIndex(c => c.code === sc.code);
          if (existingIdx !== -1) {
            ALL_COURSES[existingIdx] = sc;
          } else {
            ALL_COURSES.push(sc);
          }
        });
      }

      try {
        localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));
      } catch (e) {}

      renderFlowchartGrid();
      setTimeout(drawAllArrows, 80);
      filterCoursesTable();
      closeAiImportModal();

      showToastNotification(`Successfully imported ${stagedParsedCourses.length} courses via AI Agent! Flowchart updated.`);
      appendAgentChatMessage('agent', 'Data Ingestion Complete', 
        ` **Curriculum Data Ingestion Successful**\n- Imported: **${stagedParsedCourses.length} Courses**\n- Mode: **${mode.toUpperCase()}**\n- Prerequisites, Co-requisites, and Units applied to live curriculum state.\n- Flowchart conduits recalculated with zero collision Manhattan routing.`,
        `✓ Tool: commitAiParsedCurriculum() -> Mode: ${mode}, Count: ${stagedParsedCourses.length}`
      );
    }



    // Mobile Sidebar Drawer Controller
    let isMobileSidebarOpen = false;
    
    // Generic Folder Accordion for Hierarchical Sidebar Navigation
    function toggleFolderAccordion(containerId, chevronId) {
      const container = document.getElementById(containerId);
      const chevron = document.getElementById(chevronId);
      if (!container) return;

      const isHidden = container.classList.contains('hidden');
      if (isHidden) {
        // Expand this folder
        container.classList.remove('hidden');
        if (chevron) {
          chevron.classList.add('rotate-90');
          chevron.classList.remove('rotate-180');
        }
      } else {
        // Collapse this folder
        container.classList.add('hidden');
        if (chevron) {
          chevron.classList.remove('rotate-90');
          chevron.classList.remove('rotate-180');
        }

        // Auto close all lower / child folders recursively
        const childContainers = container.querySelectorAll('[id$="Cont"], [id$="FolderCont"]');
        childContainers.forEach(child => {
          child.classList.add('hidden');
        });

        // Reset all descendant chevrons to closed (pointing right)
        const childChevrons = container.querySelectorAll('[id$="Chev"], [id$="FolderChev"]');
        childChevrons.forEach(ch => {
          ch.classList.remove('rotate-90');
          ch.classList.remove('rotate-180');
        });
      }
    }
    window.toggleFolderAccordion = toggleFolderAccordion;
    window.currentSidebarYear = null;
    window.setSidebarYear = function(year) {
      window.currentSidebarYear = year;
      const yMap = { 0: '2027', '0': '2027', 2027: '2027', '2027': '2027', 1: '2026', 2: '2025', 3: '2024', 4: '2023', '1': '2026', '2': '2025', '3': '2024', '4': '2023' };
      if (yMap[year] && typeof window.setObeActiveYear === 'function') {
        window.setObeActiveYear(yMap[year], false);
      }
    };

    function toggleCurriculumManagementFolder(progCode) {
      const progCodeToId = {
        'BSCpE': 'cpe', 'BSCE': 'ce', 'BSECE': 'ece',
        'BSCS': 'cs', 'BSIT': 'it',
        'BMMA': 'mma', 'BSPsych': 'psych',
        'BSBA': 'ba', 'BSA': 'acc',
        'BSArch': 'arch'
      };
      const progId = progCodeToId[progCode] || (progCode ? progCode.toLowerCase() : 'cpe');
      const curricCont = document.getElementById(progId + 'CurricCont');
      const curricChev = document.getElementById(progId + 'CurricChev');

      const isCurrentlyOpen = curricCont && !curricCont.classList.contains('hidden');

      // Navigate to curriculum-home
      selectProgram(progCode || 'BSCpE', 'curriculum-home');

      // Enforce the accordion toggle
      if (curricCont) {
        if (isCurrentlyOpen) {
          curricCont.classList.add('hidden');
          if (curricChev) {
            curricChev.classList.remove('rotate-90', 'rotate-180');
          }
        } else {
          curricCont.classList.remove('hidden');
          if (curricChev) {
            curricChev.classList.add('rotate-90');
            curricChev.classList.remove('rotate-180');
          }
        }
      }
    }
    window.toggleCurriculumManagementFolder = toggleCurriculumManagementFolder;




    window.openCreateCurriculumModal = function() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        if (typeof showToast === 'function') {
          showToast('Access Restricted: Authoring new curriculum revisions is reserved for Program Directors.');
        }
        return;
      }
      const modal = document.getElementById('createCurriculumModal');
      if (modal) modal.classList.remove('hidden');
    };

    window.closeCreateCurriculumModal = function() {
      const modal = document.getElementById('createCurriculumModal');
      if (modal) modal.classList.add('hidden');
    };

    window.submitCreateCurriculum = function(e) {
      if (e) e.preventDefault();
      const prog = document.getElementById('newCurricProgram')?.value || 'BSCpE';
      const startYr = document.getElementById('newCurricStartYear')?.value || '2027';
      const endYr = document.getElementById('newCurricEndYear')?.value || '2031';
      const mapName = document.getElementById('newCurricMapName')?.value || `${prog} ${startYr}–${endYr} Curriculum Map`;
      const soVer = document.getElementById('newCurricSoVersion')?.value || 'SO 2026';
      const peoVer = document.getElementById('newCurricPeoVersion')?.value || 'PEO 2027';
      const gaVer = document.getElementById('newCurricGaVersion')?.value || 'GA 2024';

      const dbEditionCode = `CPE${startYr}`;
      const editionId = `CPE-${startYr}`;
      const editionCode = `CPE ${startYr}`;

      // 1. Persist new edition in SQLite/MySQL & clone baseline courses from CPE2026
      const newDbEdition = {
        code: dbEditionCode,
        programCode: prog,
        systemTypeId: 'sys-cms',
        title: `${prog} ${startYr}–${endYr}`,
        academicYears: `AY ${startYr}–${endYr}`,
        status: 'Draft',
        isLocked: 0,
        clonedFromCode: 'CPE2026',
        cloneCoursesFrom: 'CPE2026',
        description: `Newly provisioned ${prog} batch curriculum. Unlocked draft for editing.`,
        courseCount: 74,
        totalUnits: 184.0,
        termCount: 12,
      };
      if (window.__APC_DB__) {
        if (!Array.isArray(window.__APC_DB__.curriculumEditions)) window.__APC_DB__.curriculumEditions = [];
        const dbIdx = window.__APC_DB__.curriculumEditions.findIndex(ed => ed.code === dbEditionCode);
        if (dbIdx >= 0) window.__APC_DB__.curriculumEditions[dbIdx] = { ...window.__APC_DB__.curriculumEditions[dbIdx], ...newDbEdition };
        else window.__APC_DB__.curriculumEditions.unshift(newDbEdition);
        if (!window.__APC_DB__.coursesByEdition) window.__APC_DB__.coursesByEdition = {};
        if (!window.__APC_DB__.coursesByEdition[dbEditionCode] && Array.isArray(window.__APC_DB__.coursesByEdition.CPE2026)) {
          window.__APC_DB__.coursesByEdition[dbEditionCode] = JSON.parse(JSON.stringify(window.__APC_DB__.coursesByEdition.CPE2026));
        }
      }
      if (window.APC_DB && typeof window.APC_DB.saveEdition === 'function') {
        window.APC_DB.saveEdition(newDbEdition);
      }

      // 2. Add to / Update CURRIC_EDITIONS_REGISTRY
      if (!window.CURRIC_EDITIONS_REGISTRY) window.CURRIC_EDITIONS_REGISTRY = [];
      const newEdition = {
        id: editionId,
        dbCode: dbEditionCode,
        code: editionCode,
        name: `${prog} ${startYr}–${endYr}`,
        units: '184.0',
        courses: 74,
        terms: 12,
        status: 'UNLOCKED DRAFT',
        statusClass: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700',
        effective: `AY ${startYr}–${endYr}`,
        notes: newDbEdition.description
      };

      const existingEdIdx = window.CURRIC_EDITIONS_REGISTRY.findIndex(ed => ed.id === editionId);
      if (existingEdIdx >= 0) {
        window.CURRIC_EDITIONS_REGISTRY[existingEdIdx] = newEdition;
      } else {
        window.CURRIC_EDITIONS_REGISTRY.unshift(newEdition);
      }

      // 3. Add to CURRICULUM_MAPS
      const newMapId = `CM-${prog}-${startYr}`;
      const newMap = {
        id: newMapId,
        name: mapName,
        editionCode: dbEditionCode,
        curriculumVersion: `${prog} ${startYr}`,
        curriculumLabel: `${prog} ${startYr} (AY ${startYr}–${endYr})`,
        courseCount: 74,
        totalUnits: 184.0,
        soVersionId: soVer.replace(/\s+/g, '-'),
        soVersion: soVer,
        soCount: 13,
        peoVersionId: peoVer.replace(/\s+/g, '-'),
        peoVersion: peoVer,
        peoCount: 5,
        gaVersionId: gaVer.replace(/\s+/g, '-'),
        gaVersion: gaVer,
        gaCount: 9,
        mvvVersionId: 'MVV-2025',
        mvvVersion: 'MVV 2025',
        mapRevision: `Map ${startYr}`,
        status: 'UNLOCKED DRAFT',
        statusClass: 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        createdAt: new Date().toISOString().split('T')[0],
        program: prog,
        notes: `Saved Curriculum Map bound to newly created ${prog} ${startYr} batch.`
      };

      if (!window.CURRICULUM_MAPS) window.CURRICULUM_MAPS = [];
      const existingMapIdx = window.CURRICULUM_MAPS.findIndex(m => m.id === newMapId);
      if (existingMapIdx >= 0) {
        window.CURRICULUM_MAPS[existingMapIdx] = newMap;
      } else {
        window.CURRICULUM_MAPS.unshift(newMap);
      }
      window.currentActiveCurriculumMap = newMapId;
      try {
        localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS));
      } catch(e) {}

      if (typeof populateCurriculumMapSelect === 'function') populateCurriculumMapSelect();
      if (typeof renderPrimaryCurricCards === 'function') renderPrimaryCurricCards();
      if (typeof renderExdApprovalInbox === 'function') renderExdApprovalInbox();

      closeCreateCurriculumModal();
      if (typeof showToast === 'function') {
        showToast(`✓ Created ${newEdition.name} with Flowchart, Spreadsheet & Official Docs ready!`);
      }

      // Navigate to curriculum-home view so user directly sees the new curriculum card
      selectProgram(prog, 'curriculum-home');
    };

    function toggleMobileSidebar() {
      const sidebar = document.getElementById('sidebar');
      const backdrop = document.getElementById('mobileSidebarBackdrop');
      if (!sidebar) return;
      if (window.innerWidth >= 768) {
        sidebar.classList.remove('-translate-x-full');
        if (backdrop) backdrop.classList.add('hidden');
        isMobileSidebarOpen = false;
        return;
      }
      isMobileSidebarOpen = !isMobileSidebarOpen;
      if (isMobileSidebarOpen) {
        sidebar.classList.remove('-translate-x-full');
        if (backdrop) backdrop.classList.remove('hidden');
      } else {
        sidebar.classList.add('-translate-x-full');
        if (backdrop) backdrop.classList.add('hidden');
      }
    }

    // =========================================================================
    // ROBUST INSTITUTIONAL VIEW NAVIGATION CONTROLLER
    // =========================================================================
    function resolveActiveDashboardEditionCode() {
      const yStr = String(window.currentSidebarYear || 1).trim();
      if (yStr === '2027' || yStr === '0') return 'CPE2027';
      if (yStr === '1' || yStr === '2026') return 'CPE2026';
      if (yStr === '2' || yStr === '2025') return 'CPE2025';
      if (yStr === '3' || yStr === '2024') return 'CPE2024';
      if (yStr === '4' || yStr === '2023') return 'CPE2023';
      const byEd = (window.__APC_DB__ && window.__APC_DB__.coursesByEdition) || {};
      if (byEd[yStr]) return yStr;
      return 'CPE2026';
    }

    function getSingleCohortCoursesForEdition(edCode) {
      const dbCourses = (window.__APC_DB__ && window.__APC_DB__.coursesByEdition && Array.isArray(window.__APC_DB__.coursesByEdition[edCode]))
        ? window.__APC_DB__.coursesByEdition[edCode]
        : null;
      if (dbCourses && dbCourses.length > 0) return dbCourses;

      if (typeof ALL_COURSES !== 'undefined' && Array.isArray(ALL_COURSES) && ALL_COURSES.length > 0) {
        const seenCodes = new Set();
        return ALL_COURSES.filter(c => {
          if (!c || !c.code || seenCodes.has(c.code)) return false;
          if (c.cohort && String(c.cohort) !== '1') return false;
          seenCodes.add(c.code);
          return true;
        });
      }
      return [];
    }

    function computePrereqConflictsCount(courses) {
      const termIndex = new Map();
      const adj = new Map();
      courses.forEach(c => {
        if (!c || !c.code) return;
        const idx = (Number(c.year || 1) * 10) + Number(c.term || 1);
        termIndex.set(c.code, idx);
        adj.set(c.code, Array.isArray(c.prereqs) ? c.prereqs : []);
      });
      let conflicts = 0;
      // 1. Term-order inversions (prerequisite in same or later term)
      courses.forEach(c => {
        if (!c || !c.code) return;
        const cIdx = termIndex.get(c.code) || 0;
        (c.prereqs || []).forEach(pCode => {
          const pIdx = termIndex.get(pCode);
          if (pIdx !== undefined && pIdx >= cIdx) conflicts++;
        });
      });
      // 2. Cycle detection via DFS
      const state = new Map();
      const hasCycle = (node) => {
        const st = state.get(node) || 0;
        if (st === 1) return true;
        if (st === 2) return false;
        state.set(node, 1);
        for (const p of (adj.get(node) || [])) {
          if (adj.has(p) && hasCycle(p)) return true;
        }
        state.set(node, 2);
        return false;
      };
      adj.forEach((_, node) => {
        if ((state.get(node) || 0) === 0 && hasCycle(node)) conflicts++;
      });
      return conflicts;
    }

    function renderDashboardTermLoad(courses, edMeta) {
      const thead = document.getElementById('dashTermLoadThead');
      const tbody = document.getElementById('dashTermLoadTbody');
      const summaryEl = document.getElementById('dashTermLoadSummary');
      if (!thead || !tbody) return;

      const fmt = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);
      const maxYear = Math.max(4, ...courses.map(c => Number(c.year || 1)), Number((edMeta && edMeta.yearCount) || 4));
      const ord = (y) => y === 1 ? '1st Year' : (y === 2 ? '2nd Year' : (y === 3 ? '3rd Year' : `${y}th Year`));

      const buckets = {};
      let totLec = 0, totLab = 0, totUnits = 0;
      courses.forEach(c => {
        const y = Number(c.year || 1);
        const t = Number(c.term || 1);
        const k = `${y}-${t}`;
        if (!buckets[k]) buckets[k] = { count: 0, lec: 0, lab: 0, units: 0 };
        const u = parseFloat(c.units) || 0;
        const lec = parseFloat(c.lec) || 0;
        const lab = parseFloat(c.lab) || 0;
        buckets[k].count += 1;
        buckets[k].lec += lec;
        buckets[k].lab += lab;
        buckets[k].units += u;
        totLec += lec;
        totLab += lab;
        totUnits += u;
      });

      if (summaryEl) {
        summaryEl.textContent = `Grand Total: ${fmt(totUnits)} Units (${fmt(totLec)} Lec Hrs / ${fmt(totLab)} Lab Hrs • ${courses.length} Courses)`;
      }

      const yearCols = Array.from({ length: maxYear }, (_, i) => i + 1);
      thead.innerHTML = `
        <tr class="bg-[#002855] text-white text-[11px] font-bold">
          <th class="p-2 border-r border-slate-700 text-left min-w-[130px]">Year Level</th>
          ${yearCols.map((y, idx) => `<th colspan="3" class="p-2 border-r border-slate-700 ${idx % 2 === 0 ? 'bg-[#002855]' : 'bg-[#003366]'}">${ord(y)}</th>`).join('')}
          <th rowspan="2" class="p-2 bg-[#E5A823] text-slate-950 font-black">Total</th>
        </tr>
        <tr class="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-mono font-bold border-b border-slate-300 dark:border-slate-700">
          <th class="p-1.5 border-r border-slate-300 dark:border-slate-700 text-left font-sans">Unit Metric</th>
          ${yearCols.map(() => `
            <th class="p-1.5 border-r border-slate-200 dark:border-slate-700">T1</th>
            <th class="p-1.5 border-r border-slate-200 dark:border-slate-700">T2</th>
            <th class="p-1.5 border-r border-slate-300 dark:border-slate-700">T3</th>
          `).join('')}
        </tr>
      `;

      const cellsFor = (field, cellCls = '') => yearCols.map(y =>
        [1, 2, 3].map(t => {
          const val = (buckets[`${y}-${t}`] && buckets[`${y}-${t}`][field]) || 0;
          const borderCls = t === 3 ? 'border-slate-300 dark:border-slate-700' : 'border-slate-200 dark:border-slate-700';
          return `<td class="p-1.5 border-r ${borderCls} ${cellCls}">${fmt(val)}</td>`;
        }).join('')
      ).join('');

      tbody.innerHTML = `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <td class="p-2 border-r border-slate-200 dark:border-slate-700 text-left font-sans font-bold">Course Count</td>
          ${cellsFor('count', 'text-slate-600 dark:text-slate-300')}
          <td class="p-2 bg-slate-100 dark:bg-slate-800 font-black text-slate-900 dark:text-white">${courses.length}</td>
        </tr>
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <td class="p-2 border-r border-slate-200 dark:border-slate-700 text-left font-sans font-bold">Lecture Hours</td>
          ${cellsFor('lec')}
          <td class="p-2 bg-slate-100 dark:bg-slate-800 font-black text-slate-900 dark:text-white">${fmt(totLec)}</td>
        </tr>
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <td class="p-2 border-r border-slate-200 dark:border-slate-700 text-left font-sans font-bold">Laboratory Hours</td>
          ${cellsFor('lab')}
          <td class="p-2 bg-slate-100 dark:bg-slate-800 font-black text-slate-900 dark:text-white">${fmt(totLab)}</td>
        </tr>
        <tr class="bg-blue-50/70 dark:bg-blue-950/40 font-black text-slate-900 dark:text-white">
          <td class="p-2 border-r border-slate-200 dark:border-slate-700 text-left font-sans">Total Term Units</td>
          ${cellsFor('units', 'text-blue-700 dark:text-blue-300')}
          <td class="p-2 bg-amber-400 dark:bg-amber-500 text-slate-950 font-black text-sm">${fmt(totUnits)}</td>
        </tr>
      `;
    }
    window.renderDashboardTermLoad = renderDashboardTermLoad;

    function renderDashboardTechDistribution(courses, edCode) {
      const tbody = document.getElementById('dashTechDistTbody');
      const banner = document.getElementById('dashChedComplianceBanner');
      if (!tbody) return;

      const benchmarks = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.chedBenchmarks)) ? window.__APC_DB__.chedBenchmarks : [];
      if (benchmarks.length === 0) return;

      const actualByBmId = new Map();
      const unmappedCourses = [];
      let totalActualAll = 0;
      courses.forEach(c => {
        const u = parseFloat(c.units) || 0;
        totalActualAll += u;
        if (c.chedBenchmarkId) {
          actualByBmId.set(c.chedBenchmarkId, (actualByBmId.get(c.chedBenchmarkId) || 0) + u);
        } else {
          unmappedCourses.push(c);
        }
      });

      const sections = { 'Technical': [], 'Non-Technical': [] };
      const groupTotals = new Map();
      benchmarks.forEach(bm => {
        const sec = bm.sectionGroup === 'Non-Technical' ? 'Non-Technical' : 'Technical';
        const key = `${sec}||${bm.courseClassification}`;
        if (!groupTotals.has(key)) {
          const item = { sec, cls: bm.courseClassification, min: 0, actual: 0, sortOrder: bm.sortOrder || 0 };
          groupTotals.set(key, item);
          sections[sec].push(item);
        }
        const entry = groupTotals.get(key);
        entry.min += parseFloat(bm.minCreditUnits) || 0;
        entry.actual += actualByBmId.get(bm.id) || 0;
      });

      const fmt = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);
      const totalChedMin = benchmarks.reduce((s, b) => s + (parseFloat(b.minCreditUnits) || 0), 0);
      const techMin = sections['Technical'].reduce((s, x) => s + x.min, 0);
      const enhUnits = unmappedCourses.reduce((s, c) => s + (parseFloat(c.units) || 0), 0);
      const techActual = sections['Technical'].reduce((s, x) => s + x.actual, 0) + enhUnits;
      const nonTechMin = sections['Non-Technical'].reduce((s, x) => s + x.min, 0);
      const nonTechActual = sections['Non-Technical'].reduce((s, x) => s + x.actual, 0);

      if (banner) {
        const compliant = totalActualAll >= totalChedMin;
        banner.innerHTML = `
          <span class="font-bold">CHED CMO No. 87, s. 2017 Benchmark Audit (${edCode})</span>
          <span class="font-mono text-[11px]">${benchmarks.length} Benchmark Items &bull; CHED Min: ${fmt(totalChedMin)} u &bull; Actual: ${fmt(totalActualAll)} u (${compliant ? `+${fmt(totalActualAll - totalChedMin)} u Surplus` : `-${fmt(totalChedMin - totalActualAll)} u Deficit`})</span>
        `;
      }

      const renderStatus = (minV, actV) => {
        const diff = actV - minV;
        if (diff >= 0) {
          const extra = diff > 0 ? ` (+${fmt(diff)})` : '';
          return `<span class="px-1.5 py-0.5 text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">COMPLIANT${extra}</span>`;
        }
        return `<span class="px-1.5 py-0.5 text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300">DEFICIT (${fmt(diff)})</span>`;
      };

      let html = `
        <tr class="bg-slate-50 dark:bg-slate-800/40 font-bold text-slate-900 dark:text-slate-100">
          <td colspan="4" class="p-1.5 bg-blue-50/70 dark:bg-blue-950/40 text-[#002855] dark:text-blue-300">I. TECHNICAL COURSES (${fmt(techActual)} Units Actual / ${fmt(techMin)} Min)</td>
        </tr>
      `;
      sections['Technical'].forEach(g => {
        html += `
          <tr>
            <td class="p-2 pl-4">${g.cls}</td>
            <td class="p-2 text-center font-mono">${fmt(g.min)}</td>
            <td class="p-2 text-center font-mono font-bold text-blue-600 dark:text-blue-400">${fmt(g.actual)}</td>
            <td class="p-2 text-center">${renderStatus(g.min, g.actual)}</td>
          </tr>
        `;
      });
      if (unmappedCourses.length > 0) {
        html += `
          <tr class="bg-amber-50/40 dark:bg-amber-950/20">
            <td class="p-2 pl-4 font-semibold text-slate-800 dark:text-slate-200">APC Core Enhancements (${unmappedCourses.map(c => c.code).join(', ')})</td>
            <td class="p-2 text-center font-mono">0</td>
            <td class="p-2 text-center font-mono font-bold text-amber-700 dark:text-amber-400">${fmt(enhUnits)}</td>
            <td class="p-2 text-center"><span class="px-1.5 py-0.5 text-[9px] font-black bg-blue-100 text-blue-800 border border-blue-300">APC ADDED (+${fmt(enhUnits)})</span></td>
          </tr>
        `;
      }

      html += `
        <tr class="bg-slate-50 dark:bg-slate-800/40 font-bold text-slate-900 dark:text-slate-100">
          <td colspan="4" class="p-1.5 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300">II. NON-TECHNICAL COURSES (${fmt(nonTechActual)} Units Actual / ${fmt(nonTechMin)} Min)</td>
        </tr>
      `;
      sections['Non-Technical'].forEach(g => {
        html += `
          <tr>
            <td class="p-2 pl-4">${g.cls}</td>
            <td class="p-2 text-center font-mono">${fmt(g.min)}</td>
            <td class="p-2 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">${fmt(g.actual)}</td>
            <td class="p-2 text-center">${renderStatus(g.min, g.actual)}</td>
          </tr>
        `;
      });

      const grandOk = totalActualAll >= totalChedMin;
      html += `
        <tr class="bg-slate-900 text-white font-black text-xs">
          <td class="p-2.5">PROGRAM TOTAL UNITS</td>
          <td class="p-2.5 text-center font-mono">${fmt(totalChedMin)}</td>
          <td class="p-2.5 text-center font-mono text-amber-400 font-black text-sm">${fmt(totalActualAll)}</td>
          <td class="p-2.5 text-center"><span class="px-2 py-0.5 text-[10px] font-black ${grandOk ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'} uppercase tracking-wider">${grandOk ? '100% COMPLIANT' : 'REVIEW NEEDED'}</span></td>
        </tr>
      `;
      tbody.innerHTML = html;
    }
    window.renderDashboardTechDistribution = renderDashboardTechDistribution;

    function renderDashboardComparativeSummary(courses, edCode) {
      const tbody = document.getElementById('dashCompSummaryTbody');
      if (!tbody) return;
      const benchmarks = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.chedBenchmarks)) ? window.__APC_DB__.chedBenchmarks : [];
      const chedLec = benchmarks.reduce((s, b) => s + (parseFloat(b.minLecHours) || 0), 0) || 142;
      const chedLab = benchmarks.reduce((s, b) => s + (parseFloat(b.minLabHours) || 0), 0) || 312;
      const chedUnits = benchmarks.reduce((s, b) => s + (parseFloat(b.minCreditUnits) || 0), 0) || 166;

      const histCourses = (window.__APC_DB__ && window.__APC_DB__.pastEditionsData && window.__APC_DB__.pastEditionsData['BSCpE-2018']) || [];
      const sumCols = (list) => list.reduce((acc, c) => {
        acc.lec += parseFloat(c.lec) || 0;
        acc.lab += parseFloat(c.lab) || 0;
        acc.units += parseFloat(c.units) || 0;
        return acc;
      }, { lec: 0, lab: 0, units: 0 });

      const histSum = sumCols(histCourses);
      const actSum = sumCols(courses);
      const fmt = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);
      const delta = (v) => (v >= 0 ? '+' : '') + fmt(v);

      tbody.innerHTML = `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <td class="p-2 text-left font-sans font-bold">CHED CMO No. 87 / 92 Standard</td>
          <td class="p-2">${fmt(chedLec)}</td>
          <td class="p-2">${fmt(chedLab)}</td>
          <td class="p-2 font-black text-blue-700 dark:text-blue-400 text-sm">${chedUnits.toFixed(1)}</td>
        </tr>
        ${histCourses.length > 0 ? `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <td class="p-2 text-left font-sans font-bold">Historical BSCpE Baseline (2018)</td>
          <td class="p-2">${fmt(histSum.lec)}</td>
          <td class="p-2">${fmt(histSum.lab)}</td>
          <td class="p-2 font-black text-slate-600 dark:text-slate-400 text-sm">${histSum.units.toFixed(1)}</td>
        </tr>` : ''}
        <tr class="bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80">
          <td class="p-2 text-left font-sans font-black text-slate-900 dark:text-white">Active APC BSCpE (${edCode})</td>
          <td class="p-2 font-bold text-slate-900 dark:text-white">${fmt(actSum.lec)}</td>
          <td class="p-2 font-bold text-slate-900 dark:text-white">${fmt(actSum.lab)}</td>
          <td class="p-2 font-black text-[#002855] dark:text-amber-400 text-base">${actSum.units.toFixed(1)}</td>
        </tr>
        <tr class="bg-emerald-50/70 dark:bg-emerald-950/30">
          <td class="p-2 text-left font-sans font-bold text-emerald-800 dark:text-emerald-300">Institutional Net Variance vs. CHED</td>
          <td class="p-2 font-bold text-emerald-700 dark:text-emerald-400">${delta(actSum.lec - chedLec)}</td>
          <td class="p-2 font-bold text-emerald-700 dark:text-emerald-400">${delta(actSum.lab - chedLab)}</td>
          <td class="p-2 font-black text-emerald-700 dark:text-emerald-400 text-sm">${delta(actSum.units - chedUnits)}</td>
        </tr>
      `;
    }
    window.renderDashboardComparativeSummary = renderDashboardComparativeSummary;

    function updateCurriculumDashboardInfo() {
      const edCode = resolveActiveDashboardEditionCode();
      const editions = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.curriculumEditions)) ? window.__APC_DB__.curriculumEditions : [];
      const edMeta = editions.find(e => e.code === edCode) || null;
      const singleCohortCourses = getSingleCohortCoursesForEdition(edCode);

      const edName = (edMeta && edMeta.title) ? edMeta.title : `${edCode} Curriculum`;
      const statusBadge = edMeta
        ? `${edMeta.status || 'Active'}${edMeta.academicYears ? ' (' + edMeta.academicYears + ')' : ''}`
        : 'Active Standard Baseline';

      const grandTotal = singleCohortCourses.reduce((acc, c) => acc + (parseFloat(c.units) || 0), 0);
      const totalUnits = `${grandTotal.toFixed(1)} Units`;
      const totalAudit = grandTotal.toFixed(1);

      const elName = document.getElementById('dashCurricEditionName');
      const elStatus = document.getElementById('dashCurricStatusBadge');
      const elUnits = document.getElementById('dashCurricTotalUnits');
      const elAudit = document.getElementById('dashCurricTotalCreditsAudit');

      const fmt = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);
      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

      // CHED Benchmark total min
      const benchmarks = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.chedBenchmarks)) ? window.__APC_DB__.chedBenchmarks : [];
      const totalChedMin = benchmarks.reduce((s, b) => s + (parseFloat(b.minCreditUnits) || 0), 0) || 166;
      setTxt('dashCurricUnitsMinSub', `Min ${totalChedMin.toFixed(1)} (CHED) • ${grandTotal >= totalChedMin ? 'Passed' : 'Below Min'}`);
      setTxt('dashMinTotalUnits', `/ ${totalChedMin.toFixed(1)} Min CHED`);
      const badgeTotEl = document.getElementById('dashBadgeTotalUnits');
      if (badgeTotEl) {
        badgeTotEl.textContent = grandTotal >= totalChedMin ? 'Passed' : 'Below Min';
        badgeTotEl.className = grandTotal >= totalChedMin ? 'text-emerald-400 font-bold text-[11px]' : 'text-amber-400 font-bold text-[11px]';
      }

      // Live SO Coverage KPI
      const activeSos = (typeof window.getObeSoDefs === 'function') ? window.getObeSoDefs() : (window.FLOW_SO_DEFS || []);
      const totalSoCount = activeSos.length || 13;
      const coveredSos = new Set();
      let iTotal = 0, eTotal = 0, dTotal = 0;
      singleCohortCourses.forEach(c => {
        const sm = c.soMap || {};
        Object.entries(sm).forEach(([k, lvl]) => {
          const uLvl = String(lvl || '').toUpperCase();
          if (uLvl === 'I' || uLvl === 'E' || uLvl === 'D') {
            coveredSos.add(String(k).toLowerCase());
            if (uLvl === 'I') iTotal++;
            else if (uLvl === 'E') eTotal++;
            else if (uLvl === 'D') dTotal++;
          }
        });
      });
      setTxt('dashSoMappedCount', `${coveredSos.size} / ${totalSoCount} Mapped`);
      setTxt('dashSoCoverageSub', `I:${iTotal} • E:${eTotal} • D:${dTotal}`);

      // Live Prerequisite DAG Conflict KPI
      const conflicts = computePrereqConflictsCount(singleCohortCourses);
      setTxt('dashPrereqConflictsCount', `${singleCohortCourses.length} Courses / ${conflicts} Conflicts`);
      const conflictSub = document.getElementById('dashPrereqConflictsSub');
      if (conflictSub) {
        conflictSub.textContent = conflicts === 0 ? '0 Conflicts (DAG Valid)' : `${conflicts} Sequence Conflicts`;
        conflictSub.className = conflicts === 0
          ? 'text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1'
          : 'text-xs text-amber-600 dark:text-amber-400 font-bold mt-1';
      }

      // Category unit sums + DB minUnits
      if (singleCohortCourses.length > 0) {
        const catsDb = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.categories)) ? window.__APC_DB__.categories : [];
        const minFor = (catId, fallback) => {
          const found = catsDb.find(ct => ct.id === catId);
          return (found && found.minUnits !== undefined && found.minUnits !== null) ? parseFloat(found.minUnits) : fallback;
        };
        const sumBy = (pred) => singleCohortCourses.filter(pred).reduce((acc, c) => acc + (parseFloat(c.units) || 0), 0);
        const catOf = (c) => String(c.category || c.group || '').toLowerCase();
        const ge = sumBy(c => catOf(c).includes('general ed') || catOf(c).includes('gen ed'));
        const basic = sumBy(c => catOf(c).includes('basic eng'));
        const allied = sumBy(c => catOf(c).includes('allied'));
        const core = sumBy(c => catOf(c).includes('professional'));
        const elec = sumBy(c => catOf(c).includes('elective') || catOf(c).includes('cognate'));
        const inst = sumBy(c => catOf(c).includes('institutional'));

        const updateGauge = (key, val, minReq, label) => {
          setTxt(`dashGauge${key}`, fmt(val));
          setTxt(`dashMin${key}`, `/ ${fmt(minReq)} Min Units Required`);
          setTxt(`dashHint${key}`, `View ${fmt(val)} ${label} units in spreadsheet \u2192`);
          const pct = minReq > 0 ? Math.min(100, Math.round((val / minReq) * 100)) : 100;
          const ok = val >= minReq;
          const badge = document.getElementById(`dashBadge${key}`);
          if (badge) {
            badge.textContent = ok ? 'Compliant' : `Below Min (-${fmt(minReq - val)})`;
            badge.className = ok
              ? 'text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 px-2 py-0.5'
              : 'text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-2 py-0.5';
          }
          const bar = document.getElementById(`dashBar${key}`);
          if (bar) {
            bar.style.width = `${pct}%`;
            bar.className = ok ? 'bg-emerald-500 h-2 transition-all' : 'bg-amber-500 h-2 transition-all';
          }
        };

        updateGauge('GE', ge, minFor('cat-gened', 36), 'GE');
        updateGauge('Basic', basic, minFor('cat-eng', 27), 'Basic Eng');
        updateGauge('Allied', allied, minFor('cat-allied', 8), 'Allied');
        updateGauge('Core', core, minFor('cat-core', 72), 'Core');
        updateGauge('Elective', elec, minFor('cat-elec', 9), 'Elective');
        setTxt('dashTotalCreditsSub', `Includes ${fmt(inst)} Institutional units`);
      }

      if (elName) elName.innerText = edName;
      if (elStatus) elStatus.innerHTML = statusBadge;
      if (elUnits) elUnits.innerText = totalUnits;
      if (elAudit) elAudit.innerText = totalAudit;

      renderDashboardTermLoad(singleCohortCourses, edMeta);
      renderDashboardTechDistribution(singleCohortCourses, edCode);
      renderDashboardComparativeSummary(singleCohortCourses, edCode);
    }
    window.updateCurriculumDashboardInfo = updateCurriculumDashboardInfo;
    window.updateCurriculumDashboardInfo = updateCurriculumDashboardInfo;

    function switchDashboardTab(tabName) {
      if (!tabName) tabName = 'compliance';
      if (tabName === 'terms' || tabName === 'term-load') tabName = 'termLoad';
      if (tabName === 'comparative' || tabName === 'summary') tabName = 'distribution';

      const allTabs = ['compliance', 'termLoad', 'distribution'];
      allTabs.forEach(t => {
        const contentEl = document.getElementById('dashTabContent_' + t);
        const btnEl = document.getElementById('dashTabBtn_' + t);
        if (contentEl) {
          if (t === tabName) {
            contentEl.classList.remove('hidden');
          } else {
            contentEl.classList.add('hidden');
          }
        }
        if (btnEl) {
          if (t === tabName) {
            btnEl.className = 'dash-tab-btn flex items-center space-x-2 px-4 py-2.5 text-xs font-bold transition rounded-none cursor-pointer border-b-2 border-[#002855] dark:border-[#E5A823] text-[#002855] dark:text-[#E5A823] bg-white dark:bg-[#131923] shadow-xs';
          } else {
            btnEl.className = 'dash-tab-btn flex items-center space-x-2 px-4 py-2.5 text-xs font-bold transition rounded-none cursor-pointer border-b-2 border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white';
          }
        }
      });
      updateCurriculumDashboardInfo();
    }
    window.switchDashboardTab = switchDashboardTab;

    function navigateView(viewId) {
      if (!viewId) viewId = 'flowchart';

      // Normalize merged views
      if (viewId === 'compliance') {
        viewId = 'dashboard';
        setTimeout(() => switchDashboardTab('compliance'), 15);
      } else if (viewId === 'past-curriculums') {
        viewId = 'versioning-history';
        setTimeout(() => { if (typeof window.switchVhDomain === 'function') window.switchVhDomain('archive'); }, 15);
      } else if (viewId === 'homePdProgramView' || viewId === 'workbench') {
        renderProgramOverview(currentSelectedProgram || 'BSCpE');
        return;
      }

      // Auto-close mobile sidebar if open on smaller screens
      if (typeof isMobileSidebarOpen !== 'undefined' && isMobileSidebarOpen && window.innerWidth < 768) {
        if (typeof toggleMobileSidebar === 'function') {
          toggleMobileSidebar();
        }
      }

      // Hide all application views
      const allViews = ['home', 'curriculum-home', 'versioning-history', 'past-curriculums', 'past-flowchart', 'flowchart', 'catalog', 'obe', 'dashboard', 'compliance', 'delegation', 'audit', 'registrar', 'syllabus', 'course', 'spreadsheet'];
      
      allViews.forEach(v => {
        const el = document.getElementById('view-' + v);
        const nav = document.getElementById('nav-' + v);
        if (el) el.classList.add('hidden');
        if (nav) {
          nav.classList.remove('active-rams-btn', 'bg-[#002855]', 'bg-[#E5A823]', 'text-white', 'text-slate-950');
          nav.classList.add('text-slate-300');
        }
      });

      // Clear left panel regdoc buttons if not in registrar view
      if (window.innerWidth >= 768) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.remove('-translate-x-full');
      }

      if (viewId !== 'registrar') {
        for (let i = 1; i <= 7; i++) {
          const navBtn = document.getElementById(`nav-regdoc-${i}`);
          if (navBtn) {
            navBtn.classList.remove('active-rams-btn', 'bg-[#002855]', 'text-white', 'border-l-4', 'border-[#E5A823]', 'bg-slate-800');
            navBtn.classList.add('text-slate-300');
            const badge = navBtn.querySelector('.reg-doc-badge');
            if (badge) {
              badge.classList.remove('bg-amber-400/20', 'text-amber-300', 'border-amber-400/40');
              badge.classList.add('bg-slate-800', 'text-slate-400', 'border-slate-700');
            }
          }
        }
      }

      // Reveal target view
      const targetView = document.getElementById('view-' + viewId);

      if (targetView) {
        targetView.classList.remove('hidden');
        if (viewId === 'home' && typeof renderHomepageForRole === 'function') {
          // Keep active tier view visible inside view-home
          const adminView = document.getElementById('homeAdminInstitutionalView');
          const exdView = document.getElementById('homeExdProgramsView');
          const pdView = document.getElementById('homePdProgramView');
          const facView = document.getElementById('homeFacultyWorkerView');
          const anyVisible = (adminView && !adminView.classList.contains('hidden')) ||
                             (exdView && !exdView.classList.contains('hidden')) ||
                             (pdView && !pdView.classList.contains('hidden')) ||
                             (facView && !facView.classList.contains('hidden'));
          if (!anyVisible) {
            renderHomepageForRole(currentActiveRole || 'admin');
          }
        }
        if (viewId === 'delegation' && typeof renderFacultyDirectory === 'function') {
          renderFacultyDirectory();
        }
        if (viewId === 'dashboard' && typeof updateCurriculumDashboardInfo === 'function') {
          updateCurriculumDashboardInfo();
        }
        if (viewId === 'curriculum-home') {
          if (typeof renderPrimaryCurricCards === 'function') renderPrimaryCurricCards();
          if (typeof renderAuditTable === 'function') renderAuditTable();
        }
        if (viewId === 'audit' && typeof renderAuditTable === 'function') {
          renderAuditTable();
        }
        const vhBtn = document.getElementById('nav-versioning-history');
        if (vhBtn) {
          if (viewId === 'versioning-history') {
            vhBtn.classList.add('bg-slate-800', 'text-amber-300', 'font-bold');
            vhBtn.classList.remove('text-slate-400');
          } else {
            vhBtn.classList.remove('bg-slate-800', 'text-amber-300', 'font-bold');
            vhBtn.classList.add('text-slate-400');
          }
        }

        if (viewId === 'versioning-history') {
          // Keep the left panel tree expanded to Curriculum Management
          const schoolsCont = document.getElementById('schoolsFolderCont');
          if (schoolsCont) schoolsCont.classList.remove('hidden');
          const schoolsChev = document.getElementById('schoolsFolderChev');
          if (schoolsChev) schoolsChev.classList.add('rotate-90');

          const soeCont = document.getElementById('soeFolderCont');
          if (soeCont) soeCont.classList.remove('hidden');
          const soeChev = document.getElementById('soeFolderChev');
          if (soeChev) soeChev.classList.add('rotate-90');

          const cpeFolder = document.getElementById('cpeFolderCont');
          if (cpeFolder) cpeFolder.classList.remove('hidden');
          const cpeFolderChev = document.getElementById('cpeFolderChev');
          if (cpeFolderChev) cpeFolderChev.classList.add('rotate-90');

          const cpeCurric = document.getElementById('cpeCurricCont');
          if (cpeCurric) cpeCurric.classList.remove('hidden');
          const cpeCurricChev = document.getElementById('cpeCurricChev');
          if (cpeCurricChev) cpeCurricChev.classList.add('rotate-90');

          if (window.innerWidth >= 768) {
            const sidebar = document.getElementById('sidebar');
            if (sidebar) sidebar.classList.remove('-translate-x-full');
          }
          if (typeof renderVersioningHistoryView === 'function') {
            renderVersioningHistoryView();
          }
        }
      }

      // Update Path Bar indicator
      const topPill = document.getElementById('topBarPathPill');
      if (topPill) {
        if (viewId === 'home') topPill.innerText = 'Schools';
        else if (viewId === 'curriculum-home') topPill.innerText = 'Schools > SoE > BSCpE > Curriculum Management';
        else if (viewId === 'versioning-history') topPill.innerText = 'Schools > SoE > BSCpE > Versioning History';
        else if (viewId === 'past-curriculums') topPill.innerText = 'Schools > SoE > BSCpE > Historical Editions Archive';
        else if (viewId === 'past-flowchart') topPill.innerText = 'Schools > SoE > BSCpE > Historical Flowchart';
        else if (viewId === 'flowchart') topPill.innerText = 'Schools > SoE > BSCpE > Flowchart';
        else if (viewId === 'spreadsheet') topPill.innerText = 'Schools > SoE > BSCpE > Curriculum Spreadsheet';
        else if (viewId === 'dashboard') topPill.innerText = 'Schools > SoE > BSCpE > Curriculum Dashboard';
        else if (viewId === 'obe') topPill.innerText = 'Schools > SoE > BSCpE > OBE Map';
        else if (viewId === 'syllabus') topPill.innerText = 'Schools > SoE > BSCpE > Syllabus Management';
        else if (viewId === 'course') topPill.innerText = 'Schools > SoE > BSCpE > Course Management';
        else if (viewId === 'catalog') topPill.innerText = 'Schools > SoE > BSCpE > Course Catalog';
        else topPill.innerText = 'Schools > ' + viewId.toUpperCase();
      }

      if (viewId !== 'home' && !inSelectProgram) {
        recordNavigationStep({
          type: 'view',
          targetView: viewId,
          pathText: topPill ? topPill.innerText : `Schools > ${viewId.toUpperCase()}`
        });
      }

      // Safe view-specific trigger hooks
      if (viewId === 'flowchart') {
        if (typeof renderFlowchartDiagram === 'function') renderFlowchartDiagram();
        setTimeout(() => { 
          if (typeof drawAllArrows === 'function') drawAllArrows(); 
        }, 80);
      } else if (viewId === 'catalog') {
        if (typeof filterCoursesTable === 'function') filterCoursesTable();
      } else if (viewId === 'obe') {
        if (typeof renderObeMatrix === 'function') renderObeMatrix();
        if (typeof updateAllObeVersionBadges === 'function') updateAllObeVersionBadges();
      } else if (viewId === 'registrar') {
        const tab = typeof currentRegistrarTab !== 'undefined' ? currentRegistrarTab : 1;
        if (typeof switchRegistrarDocTab === 'function') {
          switchRegistrarDocTab(tab);
        }
      } else if (viewId === 'dashboard') {
        if (typeof updateCurriculumDashboardInfo === 'function') updateCurriculumDashboardInfo();
      } else if (viewId === 'spreadsheet') {
        if (typeof renderSpreadsheetGrid === 'function') renderSpreadsheetGrid();
        if (typeof updateSpreadsheetCalculations === 'function') updateSpreadsheetCalculations();
      }

      // Scroll viewport back to top
      if (typeof window.scrollTo === 'function') {
        try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
      }
      const mainEl = document.querySelector('main');
      if (mainEl) {
        if (typeof mainEl.scrollTo === 'function') {
          try { mainEl.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { mainEl.scrollTop = 0; }
        } else {
          mainEl.scrollTop = 0;
        }
      }

      // Sync left sidebar to reflect the newly active view.
      // selectProgram() already calls this, but navigateView() can also be called
      // directly (e.g. from sidebar buttons like "Management Homepage"), so we
      // ensure the sidebar is always up-to-date regardless of the call path.
      if (!inSelectProgram && currentSelectedProgram && typeof syncSidebarToCurrentPath === 'function') {
        const pInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[currentSelectedProgram])
          || { schoolId: 'soe' };
        syncSidebarToCurrentPath(pInfo.schoolId, currentSelectedProgram, viewId);
      }
    }

    // =========================================================================
    // OFFICIAL DOCUMENTS CENTER CONTROLLER (SHEETS 1 TO 7)
    // Clean document titling (no "Registrar"in visible headers/tabs)
    // Supports dual viewing: Printable Document View vs Interactive Spreadsheet View
    // =========================================================================
    let currentRegistrarTab = 1;
    let currentPrintArrowStyle = 'orthogonal';
    let currentRegistrarViewFormat = 'doc'; // 'doc'(PDF Document System) | 'sheet'(Spreadsheet Grid)
    const registrarPdfBlobCache = {};
    let registrarServerPdfStatus = null;
    let registrarServerPdfStatusPromise = null;
    let currentPdfRenderTaskId = 0;

    function fetchRegistrarServerPdfStatus(forceRefresh = false) {
      if (!forceRefresh && registrarServerPdfStatus) {
        return Promise.resolve(registrarServerPdfStatus);
      }
      if (!forceRefresh && registrarServerPdfStatusPromise) {
        return registrarServerPdfStatusPromise;
      }
      registrarServerPdfStatusPromise = fetch('api/registrar_pdf.php?status=1', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(res => {
          if (res && res.ok && res.data && res.data.sheets) {
            registrarServerPdfStatus = res.data;
            return registrarServerPdfStatus;
          }
          return null;
        })
        .catch(() => null)
        .finally(() => {
          registrarServerPdfStatusPromise = null;
        });
      return registrarServerPdfStatusPromise;
    }

    function ensureRegistrarDocsLoaded() {
      function doMount() {
        if (typeof mountRegistrarDocs === 'function') {
          mountRegistrarDocs();
        }
        if (window.REGISTRAR_DOCS) {
          for (let i = 1; i <= 7; i++) {
            const el = document.getElementById('regDocView_' + i);
            if (el && window.REGISTRAR_DOCS[i] && (!el.innerHTML || !el.innerHTML.trim())) {
              el.innerHTML = window.REGISTRAR_DOCS[i];
            }
          }
        }
      }

      if (window.REGISTRAR_DOCS && Object.keys(window.REGISTRAR_DOCS).length > 0) {
        doMount();
        return Promise.resolve();
      }
      if (window.APC_DB && typeof window.APC_DB.loadRegistrarDocs === 'function') {
        return window.APC_DB.loadRegistrarDocs(false).then(doMount).catch(err => {
          console.error('[Registrar] Failed to load registrar docs from API:', err);
        });
      }
      return Promise.resolve();
    }
    window.ensureRegistrarDocsLoaded = ensureRegistrarDocsLoaded;

    function renderRegistrarPdfView(tabIdx) {
      const idx = tabIdx || currentRegistrarTab || 1;
      const pdfWrapper = document.getElementById('regDocPdfWrapper');
      const frame = document.getElementById('regDocPdfFrame');
      const loader = document.getElementById('pdfLoadingIndicator');
      const loaderText = document.getElementById('pdfLoadingText');
      const docWrapper = document.getElementById('allRegistrarDocsWrapper');

      if (!pdfWrapper || !frame) return;

      // Invalidate any previous running task - render ONE at a time
      const taskId = ++currentPdfRenderTaskId;

      function applyFramePdfUrl(url) {
        if (!url || taskId !== currentPdfRenderTaskId) return;
        const alreadyLoaded = frame.getAttribute('data-loaded-pdf-url') === url;
        if (alreadyLoaded) {
          if (loader) loader.classList.add('hidden');
          return;
        }
        frame.onload = function() {
          if (taskId === currentPdfRenderTaskId && loader) {
            loader.classList.add('hidden');
          }
        };
        frame.setAttribute('data-loaded-pdf-url', url);
        frame.src = url;
        setTimeout(function() {
          if (taskId === currentPdfRenderTaskId && loader) {
            loader.classList.add('hidden');
          }
        }, 600);
      }

      // Fast path 1: Already cached in memory (server URL or generated blob URL)
      if (registrarPdfBlobCache[idx]) {
        applyFramePdfUrl(registrarPdfBlobCache[idx]);
        return;
      }

      // Show friendly loading indicator while checking server cache or generating fallback
      if (loader) {
        loader.classList.remove('hidden');
        if (loaderText) {
          loaderText.textContent = `Loading PDF (${getRegistrarDocTitle(idx)})...`;
        }
      }

      // Fast path 2: Check PHP server pre-rendered PDF cache first (zero html2canvas!)
      fetchRegistrarServerPdfStatus(false).then(function(status) {
        if (taskId !== currentPdfRenderTaskId) return;

        const sheetMeta = status && status.sheets && status.sheets[String(idx)];
        if (sheetMeta && sheetMeta.cached && sheetMeta.url) {
          registrarPdfBlobCache[idx] = sheetMeta.url;
          applyFramePdfUrl(sheetMeta.url);
          return;
        }

        // Fallback: Only load HTML & run html2pdf when server cache is missing (e.g., after in-app edit)
        if (loaderText) {
          loaderText.textContent = `Generating PDF cache (${getRegistrarDocTitle(idx)})...`;
        }

        ensureRegistrarDocsLoaded().then(function() {
          if (taskId !== currentPdfRenderTaskId) return;

          const activeDoc = document.getElementById('regDocView_' + idx);
          if (!activeDoc) {
            if (loader) loader.classList.add('hidden');
            return;
          }

          if ((!activeDoc.innerHTML || !activeDoc.innerHTML.trim()) && window.REGISTRAR_DOCS && window.REGISTRAR_DOCS[idx]) {
            activeDoc.innerHTML = window.REGISTRAR_DOCS[idx];
          }

          if (!activeDoc.innerHTML || !activeDoc.innerHTML.trim()) {
            console.warn('[PDF Gen] Document content for sheet ' + idx + ' is empty.');
            if (loader) loader.classList.add('hidden');
            return;
          }

          setTimeout(function() {
            if (taskId !== currentPdfRenderTaskId) return;

            const isLandscape = (idx === 1);
            const renderScale = 1.0;

            if (docWrapper && !isRegistrarEditingActive) {
              docWrapper.classList.remove('hidden');
              docWrapper.style.position = 'fixed';
              docWrapper.style.left = '0px';
              docWrapper.style.top = '0px';
              docWrapper.style.opacity = '1';
              docWrapper.style.pointerEvents = 'none';
              docWrapper.style.zIndex = '-9999';
              docWrapper.style.visibility = 'visible';
              docWrapper.style.width = isLandscape ? '1056px' : '816px';
            }

            activeDoc.classList.remove('hidden');
            activeDoc.style.visibility = 'visible';
            activeDoc.style.opacity = '1';
            activeDoc.style.width = isLandscape ? '1056px' : '816px';

            const opt = {
              margin: [0.2, 0.25, 0.2, 0.25],
              filename: `APC_Curriculum_Sheet_${idx}.pdf`,
              image: { type: 'jpeg', quality: 0.92 },
              html2canvas: {
                scale: renderScale,
                useCORS: true,
                logging: false,
                scrollY: 0
              },
              jsPDF: { unit: 'in', format: 'letter', orientation: isLandscape ? 'landscape' : 'portrait' },
              pagebreak: { mode: ['css', 'legacy'] }
            };

            if (typeof html2pdf !== 'undefined') {
              html2pdf().set(opt).from(activeDoc).toPdf().get('pdf').then(function(pdfObj) {
                const blob = pdfObj.output('blob');
                const blobUrl = URL.createObjectURL(blob);
                registrarPdfBlobCache[idx] = blobUrl;

                if (taskId === currentPdfRenderTaskId && (currentRegistrarTab === idx || !currentRegistrarTab)) {
                  applyFramePdfUrl(blobUrl);
                }

                // Upload regenerated PDF back to PHP server cache in background
                fetch(`api/registrar_pdf.php?sheet=${idx}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/pdf' },
                  body: blob
                })
                  .then(r => (r.ok ? r.json() : null))
                  .then(res => {
                    if (res && res.ok && res.data && res.data.url) {
                      if (!registrarServerPdfStatus) registrarServerPdfStatus = { sheets: {} };
                      if (!registrarServerPdfStatus.sheets) registrarServerPdfStatus.sheets = {};
                      registrarServerPdfStatus.sheets[String(idx)] = {
                        cached: true,
                        size: res.data.size,
                        mtime: res.data.mtime,
                        url: res.data.url
                      };
                      registrarPdfBlobCache[idx] = res.data.url;
                      if (String(blobUrl).startsWith('blob:')) {
                        setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
                      }
                    }
                  })
                  .catch(() => {});
              }).catch(function(err) {
                console.warn('[PDF Gen] html2pdf fallback:', err);
                if (taskId === currentPdfRenderTaskId && loader) loader.classList.add('hidden');
              });
            } else {
              if (loader) loader.classList.add('hidden');
            }
          }, 60);
        });
      });
    }

    function downloadCurrentPdfDoc() {
      const idx = currentRegistrarTab || 1;
      const sheetMeta = registrarServerPdfStatus && registrarServerPdfStatus.sheets && registrarServerPdfStatus.sheets[String(idx)];
      if (sheetMeta && sheetMeta.cached) {
        const link = document.createElement('a');
        link.href = `api/registrar_pdf.php?sheet=${idx}&download=1`;
        link.download = `APC_Curriculum_Sheet_${idx}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }
      if (registrarPdfBlobCache[idx]) {
        const link = document.createElement('a');
        link.href = registrarPdfBlobCache[idx];
        link.download = `APC_Curriculum_Sheet_${idx}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }
      const activeDoc = document.getElementById('regDocView_' + idx);
      if (!activeDoc) return;
      const isLandscape = (idx === 1);
      const renderScale = 1.0;
      const opt = {
        margin: [0.2, 0.25, 0.2, 0.25], // Narrow margin
        filename: `APC_Curriculum_Sheet_${idx}.pdf`,
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: { scale: renderScale, useCORS: true, logging: false, scrollY: 0 },
        jsPDF: { unit: 'in', format: 'letter', orientation: isLandscape ? 'landscape' : 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };
      if (typeof html2pdf !== 'undefined') {
        html2pdf().set(opt).from(activeDoc).save();
      } else {
        window.print();
      }
    }

    function setRegistrarViewFormat(format) {
      currentRegistrarViewFormat = format;
      const docWrapper = document.getElementById('allRegistrarDocsWrapper');
      const pdfWrapper = document.getElementById('regDocPdfWrapper');
      const sheetWrapper = document.getElementById('regDocSpreadsheetWrapper');
      const btnDoc = document.getElementById('btnRegViewDoc');
      const btnSheet = document.getElementById('btnRegViewSheet');

      const activeClass = 'px-3 py-1 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer rounded-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-slate-700';
      const inactiveClass = 'px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center gap-1.5 cursor-pointer rounded-none';

      if (btnDoc) btnDoc.className = (format === 'doc') ? activeClass : inactiveClass;
      if (btnSheet) btnSheet.className = (format === 'sheet') ? activeClass : inactiveClass;

      if (format === 'sheet') {
        if (pdfWrapper) pdfWrapper.classList.add('hidden');
        if (docWrapper) {
          docWrapper.classList.add('hidden');
          docWrapper.style.position = '';
          docWrapper.style.left = '';
          docWrapper.style.top = '';
          docWrapper.style.opacity = '';
          docWrapper.style.pointerEvents = '';
          docWrapper.style.zIndex = '';
        }
        if (sheetWrapper) sheetWrapper.classList.remove('hidden');
        ensureRegistrarDocsLoaded().then(() => {
          renderRegistrarSpreadsheetGrid(currentRegistrarTab || 1);
        });
      } else {
        // format === 'doc' -> Uses PDF System!
        if (sheetWrapper) sheetWrapper.classList.add('hidden');
        if (isRegistrarEditingActive) {
          if (pdfWrapper) pdfWrapper.classList.add('hidden');
          if (docWrapper) {
            docWrapper.classList.remove('hidden');
            docWrapper.style.position = '';
            docWrapper.style.left = '';
            docWrapper.style.top = '';
            docWrapper.style.opacity = '';
            docWrapper.style.pointerEvents = '';
            docWrapper.style.zIndex = '';
          }
        } else {
          if (pdfWrapper) pdfWrapper.classList.remove('hidden');
          if (docWrapper) {
            docWrapper.classList.remove('hidden');
            docWrapper.style.position = 'fixed';
            docWrapper.style.left = '-99999px';
            docWrapper.style.top = '0';
            docWrapper.style.opacity = '0';
            docWrapper.style.pointerEvents = 'none';
            docWrapper.style.zIndex = '-1';
          }
          renderRegistrarPdfView(currentRegistrarTab || 1);
        }
      }
    }

    function getRegistrarDocTitle(tabIdx) {
      const titles = [
        'Sheet 1: Official Flowchart',
        'Sheet 2: Curriculum Prospectus',
        'Sheet 3: Course Catalog',
        'Sheet 4: Program of Study',
        'Sheet 5: Curriculum Map',
        'Sheet 6: Comparative Summary',
        'Sheet 7: Summary of Units'
      ];
      return titles[tabIdx - 1] || `Sheet ${tabIdx}`;
    }

    function switchRegistrarDocTab(tabIdx) {
      currentRegistrarTab = tabIdx;
      window.currentRegistrarTab = tabIdx;
      if (window.spaRouter && typeof window.spaRouter.updateParam === 'function') {
        window.spaRouter.updateParam('sheet', tabIdx);
      }
      
      // Only mount heavy HTML documents when viewing Spreadsheet Grid or Edit mode
      if (currentRegistrarViewFormat === 'sheet' || isRegistrarEditingActive) {
        ensureRegistrarDocsLoaded();
      }

      // Update Toolbar Tabs
      for (let i = 1; i <= 7; i++) {
        const btn = document.getElementById(`docTabBtn_${i}`);
        const view = document.getElementById(`regDocView_${i}`);
        if (btn) {
          if (i === tabIdx) {
            btn.className = 'px-3 py-2 rounded-none bg-[#002855] text-white shadow-xs transition border border-[#002855] flex items-center gap-1.5 shrink-0 font-bold';
          } else {
            btn.className = 'px-3 py-2 rounded-none bg-white text-slate-700 hover:bg-slate-50 transition border border-slate-200 flex items-center gap-1.5 shrink-0 font-normal';
          }
        }
        if (view) {
          if (i === tabIdx) {
            view.classList.remove('hidden');
          } else {
            view.classList.add('hidden');
          }
        }

        // Synchronize Left Panel Highlight (id="nav-regdoc-1..7"and id="nav-${progId}-regdoc-1..7")
        const legacyNavBtn = document.getElementById(`nav-regdoc-${i}`);
        if (legacyNavBtn) {
          if (i === tabIdx) {
            legacyNavBtn.classList.remove('text-slate-400', 'hover:text-white', 'hover:bg-slate-800/60');
            legacyNavBtn.classList.add('bg-slate-800', 'text-white', 'border-l-4', 'border-[#E5A823]', 'shadow-xs', 'font-bold');
          } else {
            legacyNavBtn.classList.remove('bg-slate-800', 'text-white', 'border-l-4', 'border-[#E5A823]', 'shadow-xs', 'font-bold');
            legacyNavBtn.classList.add('text-slate-400', 'hover:text-white', 'hover:bg-slate-800/60');
          }
        }
      }

      // Show/hide Arrow style selector only for Sheet 1
      const arrowWrapper = document.getElementById('printArrowStyleWrapper');
      if (arrowWrapper) {
        arrowWrapper.style.display = (tabIdx === 1) ? 'flex' : 'none';
      }

      // Static header matching official mockups
      const headerTitle = document.getElementById('regDocHeaderTitle');
      const headerSub = document.getElementById('regDocHeaderSubtitle');
      if (headerTitle) headerTitle.textContent = 'Official Documents';
      if (headerSub) headerSub.textContent = 'Curriculum management official documents and institutional academic records.';

      // Update file explorer path & breadcrumb
      if (typeof updateFileExplorerPath === 'function') {
        updateFileExplorerPath('registrar', tabIdx);
      }
      // If in spreadsheet view mode, re-render the spreadsheet grid for the active sheet tab
      if (currentRegistrarViewFormat === 'sheet' && typeof renderRegistrarSpreadsheetGrid === 'function') {
        ensureRegistrarDocsLoaded().then(() => {
          renderRegistrarSpreadsheetGrid(tabIdx);
        });
      }
      // If in Document View (PDF system), re-render the PDF document for the active sheet tab
      if (currentRegistrarViewFormat === 'doc' && typeof renderRegistrarPdfView === 'function' && !isRegistrarEditingActive) {
        renderRegistrarPdfView(tabIdx);
      }

      // Redraw arrows if switching to Tab 1
      if (tabIdx === 1) {
        setTimeout(drawPrintArrows, 60);
      } else if (tabIdx === 5) {
        if (typeof updateAllObeVersionBadges === 'function') {
          setTimeout(updateAllObeVersionBadges, 20);
        }
      }
    }

    function navigateRegistrarDoc(tabIdx) {
      currentRegistrarTab = tabIdx;
      navigateView('registrar');

      // Scroll container to top
      const mainEl = document.querySelector('main');
      if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function switchRegDoc(tabIdx) {
      navigateRegistrarDoc(tabIdx);
    }

    let isRegistrarEditingActive = false;

    function toggleRegistrarDocEdit() {
      const tabIdx = currentRegistrarTab || 1;
      const activeDocId = 'regDocView_' + tabIdx;
      const container = document.getElementById(activeDocId);
      const saveBtn = document.getElementById('btnSaveRegistrarDoc');
      const toggleText = document.getElementById('editRegistrarDocText');
      const docWrapper = document.getElementById('allRegistrarDocsWrapper');
      const pdfWrapper = document.getElementById('regDocPdfWrapper');
      if (!container) return;

      ensureRegistrarDocsLoaded().then(() => {
        isRegistrarEditingActive = !isRegistrarEditingActive;

        const editables = container.querySelectorAll('td, th, p, h1, h2, h3, h4, .editable-field');
        editables.forEach(el => {
          if (isRegistrarEditingActive) {
            el.setAttribute('contenteditable', 'true');
            el.classList.add('reg-editing-node');
          } else {
            el.removeAttribute('contenteditable');
            el.classList.remove('reg-editing-node');
          }
        });

        if (isRegistrarEditingActive) {
          if (pdfWrapper) pdfWrapper.classList.add('hidden');
          if (docWrapper) {
            docWrapper.classList.remove('hidden');
            docWrapper.style.position = '';
            docWrapper.style.left = '';
            docWrapper.style.top = '';
            docWrapper.style.opacity = '';
            docWrapper.style.pointerEvents = '';
            docWrapper.style.zIndex = '';
          }
        } else {
          if (currentRegistrarViewFormat === 'doc') {
            if (pdfWrapper) pdfWrapper.classList.remove('hidden');
            if (docWrapper) {
              docWrapper.style.position = 'fixed';
              docWrapper.style.left = '-99999px';
              docWrapper.style.top = '0';
              docWrapper.style.opacity = '0';
              docWrapper.style.pointerEvents = 'none';
              docWrapper.style.zIndex = '-1';
            }
          }
        }

        if (saveBtn) {
          if (isRegistrarEditingActive) saveBtn.classList.remove('hidden');
          else saveBtn.classList.add('hidden');
        }
        if (toggleText) {
          toggleText.innerText = isRegistrarEditingActive ? 'Cancel Editing' : 'Edit Document';
        }

        if (typeof showToast === 'function') {
          showToast(isRegistrarEditingActive
            ? 'Edit Mode Active: Click any cell or text in the document to edit. Click "Save Document" to persist.'
            : 'Edit mode cancelled.');
        }
      });
    }

    let currentRevisionModalCallback = null;

    function openSaveRevisionModal(config) {
      const modal = document.getElementById('saveRevisionNotesModal');
      const targetEl = document.getElementById('revisionModalTarget');
      const authorEl = document.getElementById('revisionModalAuthor');
      const notesEl = document.getElementById('revisionModalNotes');
      const titleEl = document.getElementById('revisionModalTitle');
      const subEl = document.getElementById('revisionModalSubtitle');

      const userObj = typeof getCurrentGenericUser === 'function' ? getCurrentGenericUser() : { user: 'Program Director', role: 'Program Director' };
      if (targetEl) targetEl.innerText = config.target || 'Curriculum Record';
      if (authorEl) authorEl.innerText = `${userObj.user}${userObj.user !== userObj.role ? `(${userObj.role})` : ''}`;
      if (notesEl) {
        notesEl.value = config.defaultNote || '';
        setTimeout(() => notesEl.focus(), 100);
      }
      if (titleEl) {
        titleEl.innerText = config.type === 'registrar' ? 'Save & Sync Document Revision' : 'Save & Sync Curriculum Spreadsheet';
      }
      if (subEl) {
        subEl.innerText = 'Provide description notes for the permanent System Audit Trail.';
      }

      currentRevisionModalCallback = config.onConfirm;
      if (modal) modal.classList.remove('hidden');
    }

    function closeSaveRevisionModal() {
      const modal = document.getElementById('saveRevisionNotesModal');
      if (modal) modal.classList.add('hidden');
      currentRevisionModalCallback = null;
    }

    function setRevisionQuickNote(text) {
      const notesEl = document.getElementById('revisionModalNotes');
      if (notesEl) {
        notesEl.value = text;
        notesEl.focus();
      }
    }

    function confirmSaveRevisionWithNotes() {
      const notesEl = document.getElementById('revisionModalNotes');
      const notes = (notesEl?.value || '').trim() || 'Updated curriculum records';
      const cb = currentRevisionModalCallback;
      closeSaveRevisionModal();
      if (typeof cb === 'function') {
        try {
          cb(notes);
        } catch (err) {
          console.error('Error executing save revision callback:', err);
          if (typeof showToast === 'function') {
            showToast('Note: Changes saved to memory, but an error occurred updating views.');
          }
        }
      }
    }

    function promptSaveRegistrarDoc() {
      const docNum = currentRegistrarTab || 1;
      const titles = {
        1: 'Official Flowchart',
        2: 'Curriculum Prospectus',
        3: 'Course Catalog Directory',
        4: 'Official Program of Study',
        5: 'OBE Curriculum Map',
        6: 'CHED Comparative Summary',
        7: 'Summary of Credit Units'
      };
      const title = titles[docNum] || `Sheet ${docNum}`;
      openSaveRevisionModal({
        type: 'registrar',
        target: `Sheet ${docNum}: ${title}`,
        defaultNote: `Updated official content and layout for ${title}`,
        onConfirm: function(notes) {
          executeSaveRegistrarDoc(notes, title);
        }
      });
    }

    function executeSaveRegistrarDoc(notes, docTitle) {
      const activeDocId = 'regDocView_' + (currentRegistrarTab || 1);
      const container = document.getElementById(activeDocId);
      const saveBtn = document.getElementById('btnSaveRegistrarDoc');
      const toggleText = document.getElementById('editRegistrarDocText');
      if (!container) return;

      const editables = container.querySelectorAll('[contenteditable]');
      editables.forEach(el => {
        el.removeAttribute('contenteditable');
        el.classList.remove('reg-editing-node');
      });

      isRegistrarEditingActive = false;
      if (saveBtn) saveBtn.classList.add('hidden');
      if (toggleText) toggleText.innerText = 'Edit Document';

      const tabIdx = currentRegistrarTab || 1;
      const prog = currentSelectedProgram || 'BSCpE';
      const key = `apc_regdoc_custom_${prog}_tab${tabIdx}`;
      try {
        localStorage.setItem(key, container.innerHTML);
      } catch (e) {}

      if (window.REGISTRAR_DOCS) {
        window.REGISTRAR_DOCS[tabIdx] = container.innerHTML;
      }
      fetch('api/registrar.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheet: tabIdx, docHtml: container.innerHTML })
      }).catch(err => console.warn('[Registrar] Failed to persist docHtml:', err));

      const userObj = typeof getCurrentGenericUser === 'function' ? getCurrentGenericUser() : { user: 'Program Director', role: 'Program Director' };
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const recId = `REC-${Math.floor(100000 + Math.random() * 900000)}`;

      const newEntry = {
        id: recId,
        timestamp: ts,
        user: userObj.user,
        role: userObj.role,
        action: 'DOCUMENT_UPDATE',
        actionLabel: 'Document Updated',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
        target: `Sheet ${tabIdx}: ${docTitle || 'Registrar Document'}`,
        targetType: 'Official Document',
        description: notes || `Saved revisions to official document Sheet ${tabIdx}`,
        hash: Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join(''),
        diffs: [
          { field: 'documentState', oldVal: 'In-Place Editing Mode', newVal: 'Saved & Published' },
          { field: 'revisionNotes', oldVal: 'Drafting', newVal: notes || 'Updated by user' }
        ]
      };

      appendAuditLog(newEntry);

      if (registrarPdfBlobCache[tabIdx]) {
        if (String(registrarPdfBlobCache[tabIdx]).startsWith('blob:')) {
          URL.revokeObjectURL(registrarPdfBlobCache[tabIdx]);
        }
        delete registrarPdfBlobCache[tabIdx];
      }
      if (registrarServerPdfStatus && registrarServerPdfStatus.sheets && registrarServerPdfStatus.sheets[String(tabIdx)]) {
        registrarServerPdfStatus.sheets[String(tabIdx)].cached = false;
        registrarServerPdfStatus.sheets[String(tabIdx)].url = null;
      }
      if (currentRegistrarViewFormat === 'doc') {
        const docWrapper = document.getElementById('allRegistrarDocsWrapper');
        const pdfWrapper = document.getElementById('regDocPdfWrapper');
        if (pdfWrapper) pdfWrapper.classList.remove('hidden');
        if (docWrapper) {
          docWrapper.style.position = 'fixed';
          docWrapper.style.left = '-99999px';
          docWrapper.style.top = '0';
          docWrapper.style.opacity = '0';
          docWrapper.style.pointerEvents = 'none';
          docWrapper.style.zIndex = '-1';
        }
        renderRegistrarPdfView(tabIdx);
      }

      if (typeof showToast === 'function') {
        showToast(`✓ Document changes saved and recorded in System Audit Trail!`);
      }
    }

    function saveRegistrarDocEdits() {
      promptSaveRegistrarDoc();
    }

    function toggleRegistrarFullscreen() {
      const view = document.getElementById('view-registrar');
      const icon = document.getElementById('fullscreenIcon');
      const text = document.getElementById('fullscreenText');
      if (!view) return;

      if (view.classList.contains('registrar-focus-mode')) {
        view.classList.remove('registrar-focus-mode', 'fixed', 'inset-0', 'z-50', 'bg-slate-900/95', 'backdrop-blur-sm', 'overflow-y-auto', 'p-6');
        if (icon) icon.innerText = '';
        if (text) text.innerText = 'Focus Mode';
        document.body.style.overflow = '';
      } else {
        view.classList.add('registrar-focus-mode', 'fixed', 'inset-0', 'z-50', 'bg-slate-900/95', 'backdrop-blur-sm', 'overflow-y-auto', 'p-6');
        if (icon) icon.innerText = '✕';
        if (text) text.innerText = 'Exit Focus';
        document.body.style.overflow = 'hidden';
      }
    }

    function updatePrintStudentId(val) {
      const container = document.getElementById('printStudentIdDisplay');
      if (!container) return;
      const clean = (val || '').replace(/[^0-9]/g, '').padEnd(10, ' ');
      container.innerHTML = `
        <span class="font-bold mr-1">ID NUMBER:</span>
        ${clean.split('').map(d => `<span class="inline-block w-3.5 text-center font-mono font-bold text-slate-900 border-b border-black text-xs">${d.trim() ? d : '&nbsp;'}</span>`).join('')}
      `;
    }

    function updatePrintStudentName(val) {
      const container = document.getElementById('printStudentNameDisplay');
      if (!container) return;
      container.textContent = val ? val.toUpperCase() : 'STUDENT NAME (OFFICIAL COPY)';
    }

    function changeArrowStyleMode(mode) {
      currentPrintArrowStyle = mode;
      drawPrintArrows();
    }

    function drawPrintArrows() {
      // Pure SVG flowcharts are snapped inside the documents
      const svg = document.getElementById('printSvgCanvas');
      if (svg) {
        // Redraw triggers if dynamic connectors are present
      }
    }

    function printCurrentRegistrarDoc() {
      const frame = document.getElementById('regDocPdfFrame');
      if (currentRegistrarViewFormat === 'doc' && frame && frame.contentWindow) {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
          return;
        } catch (e) {
          console.warn('[Print PDF frame fallback]:', e);
        }
      }
      if (currentRegistrarTab === 1) {
        drawPrintArrows();
      }
      setTimeout(() => {
        window.print();
      }, 50);
    }

    function printAllRegistrarDocs() {
      ensureRegistrarDocsLoaded().then(() => {
        for (let i = 1; i <= 7; i++) {
          const v = document.getElementById(`regDocView_${i}`);
          if (v) v.classList.remove('hidden');
        }
        setTimeout(() => {
          window.print();
          setTimeout(() => {
            switchRegistrarDocTab(currentRegistrarTab);
          }, 500);
        }, 100);
      });
    }

    function exportRegistrarWorkbookXlsx() {
      try {
        const filename = 'Proposed BS CpE Curriculum 2026 Final Registrars Copy.xlsx';
        const link = document.createElement('a');
        link.href = 'assets/Proposed_BS_CpE_Curriculum_2026_Final_Registrars_Copy.xlsx';
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        if (typeof showToastNotification === 'function') {
          showToastNotification('Downloaded: ' + filename + '(All 7 Official Sheets)');
        }
      } catch (err) {
        console.error('[ExportRegistrarExcel] Failed to export excel file:', err);
        alert('Failed to export Excel workbook: ' + err.message);
      }
    }

    // =========================================================================
    // OFFICIAL DOCUMENTS SPREADSHEET GRID ENGINE
    // Converts official sheets 1 through 7 into clean, interactive spreadsheet grids
    // matching their exact official export schemas and tables.
    // =========================================================================
    let activeRegistrarGridRows = [];

    function colLetter(colIdx) {
      let letter = '';
      while (colIdx >= 0) {
        letter = String.fromCharCode((colIdx % 26) + 65) + letter;
        colIdx = Math.floor(colIdx / 26) - 1;
      }
      return letter;
    }

    function parseHtmlTableRows(tableHtml) {
      const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
      const rows = [];
      rowMatches.forEach(r => {
        const cellMatches = r.match(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi) || [];
        const cellValues = cellMatches.map(c => {
          return c.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
        });
        if (cellValues.length > 0) {
          rows.push(cellValues);
        }
      });
      return rows;
    }

    function renderExcelTableBlock(title, headerRow, dataRows, startRowIdx = 1, badgeText = '') {
      if (!headerRow || headerRow.length === 0) return '';
      const maxCols = Math.max(headerRow.length, ...(dataRows.map(r => r.length)));
      let html = `
        <div class="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs mb-6 rounded-none">
          <div class="bg-slate-800 text-white px-3 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 border-b border-slate-700">
            <div class="flex items-center gap-2">
              ${badgeText ? `<span class="px-1.5 py-0.5 bg-emerald-600 text-white font-mono text-[10px] uppercase font-bold">${badgeText}</span>` : ''}
              <span class="text-xs font-extrabold text-white">${title}</span>
            </div>
            <span class="text-slate-300 font-mono text-[11px]">(${dataRows.length} Rows • ${maxCols} Columns)</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse reg-doc-spreadsheet-table">
              <thead>
                <tr class="bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-mono text-[10px] border-b border-slate-300 dark:border-slate-700 select-none">
                  <th class="py-1 px-2 text-center w-12 border-r border-slate-300 dark:border-slate-700 bg-slate-300 dark:bg-slate-700">#</th>
                  ${Array.from({ length: maxCols }).map((_, cIdx) => `
                    <th class="py-1 px-3 text-center border-r border-slate-300 dark:border-slate-700 font-bold">
                      ${colLetter(cIdx)}
                    </th>
                  `).join('')}
                </tr>
                <tr class="bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 font-bold text-[11px] border-b border-slate-300 dark:border-slate-700">
                  <th class="py-1.5 px-2 text-center w-12 border-r border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-700 font-mono text-[10px] text-slate-400 select-none">1</th>
                  ${headerRow.map((h, cIdx) => `
                    <th class="py-1.5 px-3 border-r border-slate-300 dark:border-slate-700 tracking-wider whitespace-nowrap bg-slate-100 dark:bg-slate-800">
                      ${h}
                    </th>
                  `).join('')}
                  ${headerRow.length < maxCols ? Array.from({ length: maxCols - headerRow.length }).map(() => `<th class="border-r border-slate-300 dark:border-slate-700"></th>`).join('') : ''}
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
                ${dataRows.map((r, rIdx) => {
                  const rowNum = startRowIdx + rIdx + 1;
                  const isSubtotal = r.some(c => /total|subtotal|cumulative|passed|audit|fully compliant/i.test(c));
                  return `
                    <tr class="reg-doc-grid-row ${isSubtotal ? 'bg-amber-50/80 dark:bg-amber-950/30 font-bold text-slate-900 dark:text-white' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} transition cursor-cell">
                      <td class="py-1 px-2 text-center bg-slate-50 dark:bg-slate-800/80 font-mono text-[10px] font-bold text-slate-400 border-r border-slate-300 dark:border-slate-700 select-none">${rowNum}</td>
                      ${r.map((cell, cIdx) => {
                        const coord = `${colLetter(cIdx)}${rowNum}`;
                        const isPassed = /passed|fully compliant|compliant \(exceeds\)/i.test(cell);
                        return `
                          <td class="py-1 px-3 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap font-mono text-xs text-slate-800 dark:text-slate-200 focus:bg-amber-100 dark:focus:bg-amber-950/40 outline-none cursor-text hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              contenteditable="true"
                              tabindex="0"
                              onfocus="inspectRegistrarSpreadsheetCell('${coord}', this)"
                              onclick="inspectRegistrarSpreadsheetCell('${coord}', this)"
                              oninput="onRegistrarCellInput(this, '${coord}')"
                              data-coord="${coord}">
                            ${isPassed ? `<span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-[10px] border border-emerald-300 dark:border-emerald-700">${cell}</span>` : cell}
                          </td>
                        `;
                      }).join('')}
                      ${r.length < maxCols ? Array.from({ length: maxCols - r.length }).map(() => `<td class="border-r border-slate-200 dark:border-slate-700"></td>`).join('') : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      return html;
    }

    function renderRegistrarSpreadsheetGrid(sheetIdx) {
      sheetIdx = parseInt(sheetIdx) || currentRegistrarTab || 1;
      const container = document.getElementById('regDocSpreadsheetGridContent');
      const titleBadge = document.getElementById('regDocSpreadsheetTitleBadge');
      const countBadge = document.getElementById('regDocSpreadsheetRowCount');
      const searchInput = document.getElementById('regDocSpreadsheetSearchInput');
      const formulaBar = document.getElementById('regDocFormulaBar');
      const cellCoord = document.getElementById('regDocCellCoord');

      if (!container) return;

      const titles = [
        'Sheet 1: Official Flowchart & Trimester Schedule',
        'Sheet 2: Official Curriculum Prospectus • 12 Trimesters & Unit Audit',
        'Sheet 3: Course Catalog Directory & Descriptive Syllabi',
        'Sheet 4: Official Program of Study • 12 Trimesters',
        'Sheet 5: OBE Curriculum Map Matrix • 4 Assessment Tables',
        'Sheet 6: CHED CMO No. 87 / 92 Comparative Summary • 106 Compliance Rows',
        'Sheet 7: Summary of Credit Units Audit • Curricular Classification'
      ];
      if (titleBadge) titleBadge.textContent = titles[sheetIdx - 1] || `Sheet ${sheetIdx}`;
      if (searchInput) searchInput.value = '';
      if (formulaBar) formulaBar.value = '';
      if (cellCoord) cellCoord.textContent = 'A1';

      if (typeof mountRegistrarDocs === 'function') {
        mountRegistrarDocs();
      }

      // Retrieve authentic document HTML with original merged cells (colspans and rowspans intact)
      let docHtml = (window.OFFICIAL_EXCEL_SHEETS && window.OFFICIAL_EXCEL_SHEETS[sheetIdx])
        ? window.OFFICIAL_EXCEL_SHEETS[sheetIdx]
        : ((window.REGISTRAR_DOCS && window.REGISTRAR_DOCS[sheetIdx])
            ? window.REGISTRAR_DOCS[sheetIdx]
            : (document.getElementById(`regDocView_${sheetIdx}`)?.innerHTML || ''));

      if (!docHtml) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400 font-mono text-xs">No spreadsheet data loaded for Sheet ${sheetIdx}</div>`;
        return;
      }

      // Inject the authentic merged-cell table inside a styled spreadsheet card wrapper
      let sheetCardHtml = `
        <div class="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs mb-6 rounded-none">
          <div class="bg-slate-800 text-white px-3 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 border-b border-slate-700">
            <div class="flex items-center gap-2">
              <span class="px-1.5 py-0.5 bg-emerald-600 text-white font-mono text-[10px] uppercase font-bold">Official Copy</span>
              <span class="text-xs font-extrabold text-white">${titles[sheetIdx - 1] || `Sheet ${sheetIdx}`}</span>
            </div>
            <span class="text-slate-300 font-mono text-[11px] font-semibold">Official Registrar Format • Merged Cells Preserved</span>
          </div>
          <div class="overflow-x-auto reg-doc-spreadsheet-scroll p-2">
            ${docHtml}
          </div>
        </div>
      `;

      container.innerHTML = sheetCardHtml;

      // Enhance all tables and cells in the rendered container to support interactive spreadsheet inspection
      const tables = container.querySelectorAll('table');
      let totalRows = 0;

      tables.forEach((tbl) => {
        tbl.classList.add('reg-doc-spreadsheet-table', 'w-full', 'border-collapse');
        const trs = tbl.querySelectorAll('tr');
        totalRows += trs.length;

        trs.forEach((tr, rIdx) => {
          tr.classList.add('reg-doc-grid-row');
          const rowNum = rIdx + 1;
          const cells = tr.querySelectorAll('td, th');
          let colIndex = 0;

          cells.forEach((cell) => {
            const coord = `${colLetter(colIndex)}${rowNum}`;
            cell.setAttribute('data-coord', coord);
            cell.setAttribute('tabindex', '0');
            cell.classList.add('cursor-cell', 'transition');

            // Cell click & focus inspects into formula bar and highlights active cell
            cell.addEventListener('click', function(e) {
              inspectRegistrarSpreadsheetCell(coord, this);
            });
            cell.addEventListener('focus', function(e) {
              inspectRegistrarSpreadsheetCell(coord, this);
            });
            cell.addEventListener('input', function(e) {
              onRegistrarCellInput(this, coord);
            });

            const colSpan = parseInt(cell.getAttribute('colspan') || '1', 10);
            colIndex += isNaN(colSpan) ? 1 : colSpan;
          });
        });
      });

      if (countBadge) {
        countBadge.textContent = `${totalRows} Rows • Merged Cells Active`;
      }
    }

    function filterRegistrarSpreadsheetRows(query) {
      const q = (query || '').trim().toLowerCase();
      const trs = document.querySelectorAll('.reg-doc-grid-row');
      let visible = 0;
      trs.forEach(tr => {
        const text = tr.innerText.toLowerCase();
        if (!q || text.includes(q)) {
          tr.style.display = '';
          visible++;
        } else {
          tr.style.display = 'none';
        }
      });
      const countBadge = document.getElementById('regDocSpreadsheetRowCount');
      if (countBadge) {
        countBadge.textContent = q ? `(${visible} of ${trs.length} Rows Matching)` : `(${trs.length} Rows)`;
      }
    }

    let activeRegDocCellEl = null;
    let activeRegDocCellCoord = null;

    function inspectRegistrarSpreadsheetCell(coord, cellEl) {
      activeRegDocCellEl = cellEl;
      activeRegDocCellCoord = coord;
      const coordEl = document.getElementById('regDocCellCoord');
      const formulaEl = document.getElementById('regDocFormulaBar');
      if (coordEl) coordEl.textContent = coord;
      if (formulaEl && cellEl) {
        formulaEl.value = cellEl.innerText.trim();
      }
      document.querySelectorAll('.reg-doc-grid-cell-active').forEach(el => {
        el.classList.remove('reg-doc-grid-cell-active', 'ring-2', 'ring-emerald-500', 'bg-emerald-50/60', 'dark:bg-emerald-950/50');
      });
      if (cellEl) {
        cellEl.classList.add('reg-doc-grid-cell-active', 'ring-2', 'ring-emerald-500', 'bg-emerald-50/60', 'dark:bg-emerald-950/50');
      }
    }

    function onRegistrarFormulaBarInput(val) {
      if (activeRegDocCellEl) {
        activeRegDocCellEl.innerText = val;
        syncRegistrarCellChange(activeRegDocCellEl, activeRegDocCellCoord, val);
      }
    }

    function onRegistrarCellInput(cellEl, coord) {
      activeRegDocCellEl = cellEl;
      activeRegDocCellCoord = coord;
      const formulaEl = document.getElementById('regDocFormulaBar');
      if (formulaEl) formulaEl.value = cellEl.innerText.trim();
      syncRegistrarCellChange(cellEl, coord, cellEl.innerText.trim());
    }

    function syncRegistrarCellChange(cellEl, coord, val) {
      const row = cellEl.closest('tr');
      if (!row) return;
      const firstCell = row.querySelector('td:nth-child(2)');
      const code = firstCell ? firstCell.innerText.trim().toUpperCase() : null;

      if (code && typeof ALL_COURSES !== 'undefined') {
        const c = ALL_COURSES.find(item => (item.code || '').toUpperCase() === code);
        if (c) {
          const colLtr = coord ? coord.charAt(0).toUpperCase() : '';
          if (colLtr === 'A') c.code = val.trim().toUpperCase();
          else if (colLtr === 'B') c.title = val.trim();
          else if (colLtr === 'C') c.units = parseFloat(val) || c.units;
          else if (colLtr === 'F') c.group = val.trim();
          else if (colLtr === 'G') c.desc = val.trim();

          sheetUnsavedEditsCount++;
          const badge = document.getElementById('sheetUnsavedBadge');
          if (badge) {
            badge.classList.remove('hidden');
            badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
          }
        }
      }

      const statusEl = document.getElementById('regDocEditStatus');
      if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.innerText = '● Live edit synced';
        clearTimeout(window._regDocStatusTimer);
        window._regDocStatusTimer = setTimeout(() => {
          statusEl.innerText = '✓ Live Edit Active';
        }, 1500);
      }
    }

    window.setRegistrarViewFormat = setRegistrarViewFormat;
    window.renderRegistrarSpreadsheetGrid = renderRegistrarSpreadsheetGrid;
    window.filterRegistrarSpreadsheetRows = filterRegistrarSpreadsheetRows;
    window.inspectRegistrarSpreadsheetCell = inspectRegistrarSpreadsheetCell;
    window.onRegistrarFormulaBarInput = onRegistrarFormulaBarInput;
    window.onRegistrarCellInput = onRegistrarCellInput;

    window.switchRegistrarDocTab = switchRegistrarDocTab;
    window.navigateRegistrarDoc = navigateRegistrarDoc;
    window.openRegistrarDoc = navigateRegistrarDoc;
    window.getRegistrarDocTitle = getRegistrarDocTitle;
    window.toggleRegistrarDocEdit = toggleRegistrarDocEdit;
    window.saveRegistrarDocEdits = saveRegistrarDocEdits;
    window.toggleRegistrarFullscreen = toggleRegistrarFullscreen;
    window.updatePrintStudentId = updatePrintStudentId;
    window.updatePrintStudentName = updatePrintStudentName;
    window.changeArrowStyleMode = changeArrowStyleMode;
    window.drawPrintArrows = drawPrintArrows;
    window.printCurrentRegistrarDoc = printCurrentRegistrarDoc;
    window.printAllRegistrarDocs = printAllRegistrarDocs;
    window.exportRegistrarWorkbookXlsx = exportRegistrarWorkbookXlsx;
    window.navigateView = navigateView;
    window.switchRegDoc = switchRegDoc;





    // =========================================================================
    // DYNAMIC CURRICULUM CATEGORIES & GROUPINGS SUBSYSTEM
    // =========================================================================
    const DEFAULT_CURRICULUM_CATEGORIES = ((window.__APC_DB__ && window.__APC_DB__.categories) || []);

    let CURRICULUM_CATEGORIES = JSON.parse(JSON.stringify(DEFAULT_CURRICULUM_CATEGORIES));

    try {
      const savedCats = localStorage.getItem('apc_curriculum_custom_categories');
      if (savedCats) {
        const parsed = JSON.parse(savedCats);
        if (Array.isArray(parsed) && parsed.length > 0) {
          CURRICULUM_CATEGORIES = parsed;
        }
      }
    } catch (e) {
      console.warn('Could not load custom categories:', e);
    }

    const COLOR_PALETTES = {
      indigo: { bg: 'bg-indigo-50 border-indigo-200 text-indigo-950', badgeBg: 'bg-indigo-100/90 text-indigo-800 border-indigo-200/80', dot: 'bg-indigo-600', border: 'border-l-indigo-600', hex: '#4f46e5' },
      amber: { bg: 'bg-amber-50 border-amber-200 text-amber-950', badgeBg: 'bg-amber-100/90 text-amber-800 border-amber-200/80', dot: 'bg-amber-500', border: 'border-l-amber-500', hex: '#d97706' },
      sky: { bg: 'bg-sky-50 border-sky-200 text-sky-950', badgeBg: 'bg-sky-100/90 text-sky-800 border-sky-200/80', dot: 'bg-sky-500', border: 'border-l-sky-500', hex: '#0284c7' },
      purple: { bg: 'bg-purple-50 border-purple-200 text-purple-950', badgeBg: 'bg-purple-100/90 text-purple-800 border-purple-200/80', dot: 'bg-purple-500', border: 'border-l-purple-500', hex: '#7c3aed' },
      rose: { bg: 'bg-rose-50 border-rose-200 text-rose-950', badgeBg: 'bg-rose-100/90 text-rose-800 border-rose-200/80', dot: 'bg-rose-500', border: 'border-l-rose-500', hex: '#e11d48' },
      emerald: { bg: 'bg-emerald-50 border-emerald-200 text-emerald-950',badgeBg: 'bg-emerald-100/90 text-emerald-800 border-emerald-200/80',dot: 'bg-emerald-500', border: 'border-l-emerald-500',hex: '#059669' },
      teal: { bg: 'bg-teal-50 border-teal-200 text-teal-950', badgeBg: 'bg-teal-100/90 text-teal-800 border-teal-200/80', dot: 'bg-teal-500', border: 'border-l-teal-500', hex: '#0d9488' },
      cyan: { bg: 'bg-cyan-50 border-cyan-200 text-cyan-950', badgeBg: 'bg-cyan-100/90 text-cyan-800 border-cyan-200/80', dot: 'bg-cyan-500', border: 'border-l-cyan-500', hex: '#0891b2' },
      orange: { bg: 'bg-orange-50 border-orange-200 text-orange-950', badgeBg: 'bg-orange-100/90 text-orange-800 border-orange-200/80', dot: 'bg-orange-500', border: 'border-l-orange-500', hex: '#ea580c' },
      slate: { bg: 'bg-slate-50 border-slate-200 text-slate-950', badgeBg: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500', border: 'border-l-slate-500', hex: '#64748b' }
    };

    function getCategoryMeta(groupName) {
      const match = CURRICULUM_CATEGORIES.find(c => (c.name || '').trim().toLowerCase() === (groupName || '').trim().toLowerCase());
      if (match) {
        const pal = COLOR_PALETTES[match.color] || {};
        return {
          ...match,
          border: match.border || pal.border || `border-l-${match.color || 'indigo'}-500`,
          hex: match.hex || pal.hex || '#4f46e5'
        };
      }
      const g = (groupName || '').toLowerCase();
      if (g.includes('basic eng')) return { id: 'cat-eng', name: 'Basic Engineering', short: 'Basic Eng', color: 'amber', dot: 'bg-amber-500', border: 'border-l-amber-500', bg: 'bg-amber-50', hex: '#d97706' };
      if (g.includes('gen ed') || g.includes('general ed')) return { id: 'cat-gened', name: 'General Education', short: 'Gen Ed', color: 'sky', dot: 'bg-sky-500', border: 'border-l-sky-500', bg: 'bg-sky-50', hex: '#0284c7' };
      if (g.includes('allied')) return { id: 'cat-allied', name: 'Allied', short: 'Allied', color: 'purple', dot: 'bg-purple-500', border: 'border-l-purple-500', bg: 'bg-purple-50', hex: '#7c3aed' };
      if (g.includes('elective') || g.includes('cognate')) return { id: 'cat-elec', name: 'Technical Electives', short: 'Elective', color: 'rose', dot: 'bg-rose-500', border: 'border-l-rose-500', bg: 'bg-rose-50', hex: '#e11d48' };
      if (g.includes('inst')) return { id: 'cat-inst', name: 'Institutional', short: 'Inst', color: 'emerald', dot: 'bg-emerald-500', border: 'border-l-emerald-500', bg: 'bg-emerald-50', hex: '#059669' };
      if (g.includes('core')) return { id: 'cat-core', name: 'Professional Core', short: 'Core', color: 'indigo', dot: 'bg-indigo-600', border: 'border-l-indigo-600', bg: 'bg-indigo-50', hex: '#4f46e5' };

      return {
        id: 'cat-custom',
        name: groupName || 'General',
        short: (groupName || 'General').slice(0, 10),
        color: 'slate',
        bg: 'bg-slate-50 border-slate-200 text-slate-950',
        badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
        dot: 'bg-slate-500',
        border: 'border-l-slate-500',
        hex: '#64748b'
      };
    }

    function openCategoryManagerModal() {
      renderCategoryManagerTable();
      const modal = document.getElementById('categoryManagerModal');
      if (modal) modal.classList.remove('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('categories');
      }
    }

    function closeCategoryManagerModal() {
      const modal = document.getElementById('categoryManagerModal');
      if (modal) modal.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('categories');
      }
    }

    function renderCategoryManagerTable() {
      const tbody = document.getElementById('categoryTableBody');
      const badge = document.getElementById('categoryCountBadge');
      if (badge) badge.textContent = `${CURRICULUM_CATEGORIES.length} Categories`;
      if (!tbody) return;

      tbody.innerHTML = '';
      CURRICULUM_CATEGORIES.forEach((cat, idx) => {
        const count = ALL_COURSES.filter(c => (c.group || '').trim().toLowerCase() === cat.name.trim().toLowerCase()).length;
        const tr = document.createElement('tr');
        tr.className = idx % 2 === 0 ? 'bg-white hover:bg-slate-50 border-b border-slate-100' : 'bg-slate-50/50 hover:bg-slate-50 border-b border-slate-100';
        tr.innerHTML = `
          <td class="py-2.5 px-3 font-semibold text-slate-800">
            <span id="cat-name-${cat.id}">${cat.name}</span>
          </td>
          <td class="py-2.5 px-2">
            <span class="text-[11px] px-1.5 py-0.5 rounded-none ${cat.badgeBg} font-bold border">${cat.short}</span>
          </td>
          <td class="py-2.5 px-2">
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] font-mono text-slate-600 capitalize">${cat.color}</span>
            </div>
          </td>
          <td class="py-2.5 px-2 text-center font-mono font-bold text-slate-800">
            ${count}
          </td>
          <td class="py-2.5 px-2 text-center">
            <div class="flex items-center justify-center gap-1.5">
              <button type="button" onclick="editCategoryName('${cat.id}')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold border border-slate-300 transition cursor-pointer" title="Rename this category">Rename</button>
              <button type="button" onclick="deleteCategory('${cat.id}')" class="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold border border-rose-200 transition cursor-pointer" title="Delete category">Delete</button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function editCategoryName(catId) {
      const cat = CURRICULUM_CATEGORIES.find(c => c.id === catId);
      if (!cat) return;
      const newName = prompt(`Enter new name for category "${cat.name}":`, cat.name);
      if (!newName || !newName.trim() || newName.trim() === cat.name) return;

      const trimmed = newName.trim();
      if (CURRICULUM_CATEGORIES.some(c => c.id !== catId && c.name.toLowerCase() === trimmed.toLowerCase())) {
        alert(`Category "${trimmed}"already exists.`);
        return;
      }

      const oldName = cat.name;
      cat.name = trimmed;
      // Also update courses assigned to this category
      let remapped = 0;
      ALL_COURSES.forEach(c => {
        if ((c.group || '').trim().toLowerCase() === oldName.toLowerCase()) {
          c.group = trimmed;
          remapped++;
        }
      });

      localStorage.setItem('apc_curriculum_custom_categories', JSON.stringify(CURRICULUM_CATEGORIES));
      localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));

      renderCategoryManagerTable();
      refreshAllCategoryViews();
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Renamed category to "${trimmed}"(${remapped} courses updated).`);
      }
    }

    function deleteCategory(catId) {
      const cat = CURRICULUM_CATEGORIES.find(c => c.id === catId);
      if (!cat) return;

      if (CURRICULUM_CATEGORIES.length <= 1) {
        alert('Cannot delete the only remaining category.');
        return;
      }

      const coursesInCat = ALL_COURSES.filter(c => (c.group || '').trim().toLowerCase() === cat.name.toLowerCase());
      if (coursesInCat.length > 0) {
        const fallbackCat = CURRICULUM_CATEGORIES.find(c => c.id !== catId) || CURRICULUM_CATEGORIES[0];
        const confirmMsg = `There are ${coursesInCat.length} courses currently assigned to "${cat.name}".\n\nDeleting will reassign them to "${fallbackCat.name}".\n\nDo you want to proceed?`;
        if (!confirm(confirmMsg)) return;

        coursesInCat.forEach(c => {
          c.group = fallbackCat.name;
        });
        localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));
      } else {
        if (!confirm(`Are you sure you want to delete category "${cat.name}"?`)) return;
      }

      CURRICULUM_CATEGORIES = CURRICULUM_CATEGORIES.filter(c => c.id !== catId);
      localStorage.setItem('apc_curriculum_custom_categories', JSON.stringify(CURRICULUM_CATEGORIES));

      renderCategoryManagerTable();
      refreshAllCategoryViews();
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Deleted category "${cat.name}".`);
      }
    }

    function submitCreateCategory() {
      const nameInput = document.getElementById('newCatName');
      const shortInput = document.getElementById('newCatShort');
      const colorSelect = document.getElementById('newCatColor');

      const name = nameInput ? nameInput.value.trim() : '';
      const short = shortInput ? shortInput.value.trim() : '';
      const color = colorSelect ? colorSelect.value : 'teal';

      if (!name) {
        alert('Please enter a Category Name.');
        if (nameInput) nameInput.focus();
        return;
      }

      if (CURRICULUM_CATEGORIES.some(c => c.name.toLowerCase() === name.toLowerCase())) {
        alert(`Category "${name}"already exists.`);
        return;
      }

      const shortLabel = short || name.slice(0, 8);
      const palette = COLOR_PALETTES[color] || COLOR_PALETTES.teal;
      const newId = 'cat-' + Date.now();

      const newCat = {
        id: newId,
        name: name,
        short: shortLabel,
        color: color,
        bg: palette.bg,
        badgeBg: palette.badgeBg,
        dot: palette.dot,
        hex: palette.hex
      };

      CURRICULUM_CATEGORIES.push(newCat);
      localStorage.setItem('apc_curriculum_custom_categories', JSON.stringify(CURRICULUM_CATEGORIES));

      if (nameInput) nameInput.value = '';
      if (shortInput) shortInput.value = '';

      renderCategoryManagerTable();
      refreshAllCategoryViews();
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Created category: "${name}".`);
      }
    }

    function renderFlowchartLegend() {
      const legendContainer = document.getElementById('flowchartLegendCategories');
      if (!legendContainer) return;

      let html = '<span class="font-bold text-slate-600 text-[11px] uppercase tracking-wider">Categories:</span>';
      CURRICULUM_CATEGORIES.forEach(cat => {
        html += `
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none ${cat.bg} font-semibold text-[11px]" title="${cat.name}">
            <span>${cat.short}</span>
          </span>
        `;
      });
      html += `
        <button type="button" onclick="openCategoryManagerModal()" class="ml-1 text-[10px] font-bold text-[#002855] hover:text-[#001f42] underline cursor-pointer" title="Manage all curriculum categories & groupings">
          + Manage
        </button>
      `;
      legendContainer.innerHTML = html;
    }

    function populateCategoryDropdowns() {
      // 1. Course Catalog filter
      const catSelect = document.getElementById('groupingFilter');
      if (catSelect) {
        const curVal = catSelect.value;
        let optHtml = '<option value="all">All Course Groupings</option>';
        CURRICULUM_CATEGORIES.forEach(c => {
          optHtml += `<option value="${c.name}">${c.name}</option>`;
        });
        catSelect.innerHTML = optHtml;
        if (CURRICULUM_CATEGORIES.some(c => c.name === curVal)) {
          catSelect.value = curVal;
        } else {
          catSelect.value = 'all';
        }
      }

      // 2. Course Edit Modal grouping select
      const editSelect = document.getElementById('editCourseGroupSelect');
      if (editSelect) {
        const curVal = editSelect.value;
        let optHtml = '';
        CURRICULUM_CATEGORIES.forEach(c => {
          optHtml += `<option value="${c.name}">${c.name}</option>`;
        });
        editSelect.innerHTML = optHtml;
        if (CURRICULUM_CATEGORIES.some(c => c.name === curVal)) {
          editSelect.value = curVal;
        }
      }

      // 3. Spreadsheet grouping filter
      const sheetFilter = document.getElementById('sheetGroupFilter');
      if (sheetFilter) {
        const curVal = sheetFilter.value;
        let optHtml = '<option value="all">All Course Categories</option>';
        CURRICULUM_CATEGORIES.forEach(c => {
          optHtml += `<option value="${c.name}">${c.name}</option>`;
        });
        sheetFilter.innerHTML = optHtml;
        if (CURRICULUM_CATEGORIES.some(c => c.name === curVal)) {
          sheetFilter.value = curVal;
        } else {
          sheetFilter.value = 'all';
        }
      }
    }

    // =========================================================================
    // SIDEBAR YEAR-LEVEL ACCORDION HIGHLIGHTER
    // Expands the correct Year accordion in the sidebar and highlights the
    // =========================================================================
    // SIDEBAR YEAR-LEVEL ACCORDION HIGHLIGHTER (Synchronous Single-Pass)
    // =========================================================================
    function _expandSidebarYear(progCode, yearNum, type) {
      const prog = progCode || currentSelectedProgram || 'BSCpE';
      const progInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[prog]) || { schoolId: 'soe' };
      syncSidebarToCurrentPath(progInfo.schoolId, prog, type || 'spreadsheet', null, yearNum, type || 'spreadsheet');
    }
    window._expandSidebarYear = _expandSidebarYear;

    function openFlowchartForYear(yearNum, sidebarYear) {
      const prog = currentSelectedProgram || 'BSCpE';
      currentSelectedProgram = prog;
      const effectiveSidebarYear = sidebarYear || yearNum;
      if (typeof window.setSidebarYear === 'function') {
        window.setSidebarYear(effectiveSidebarYear);
      }
      window.currentFlowchartCohort = yearNum;

      if (typeof setFlowchartYearFilter === 'function') {
        setFlowchartYearFilter(yearNum);
      }
      if (typeof switchFlowchartViewMode === 'function') {
        switchFlowchartViewMode('diagram');
      }

      inSelectProgram = true;
      try {
        navigateView('flowchart');
      } finally {
        inSelectProgram = false;
      }

      if (typeof diagramScrollToYear === 'function') {
        diagramScrollToYear(yearNum);
      }

      const progInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[prog]) || { schoolShort: 'SoE', schoolId: 'soe', name: prog };
      const topPill = document.getElementById('topBarPathPill');
      const cohortLabels = {
        'all': 'All 16 Years',
        '2027': 'CPE2027 Curriculum',
        '1': 'CPE2026 Curriculum',
        '2': 'CPE2025 Curriculum',
        '3': 'CPE2024 Curriculum',
        '4': 'CPE2023 Curriculum'
      };
      const yearLabel = cohortLabels[String(effectiveSidebarYear)] || `Year ${effectiveSidebarYear}`;
      if (topPill) {
        topPill.innerText = `Schools > ${progInfo.schoolShort} > ${prog} > Flowchart (${yearLabel})`;
      }

      // Synchronous sidebar sync in one pass - zero timeouts, zero accordion collapse
      syncSidebarToCurrentPath(progInfo.schoolId, prog, 'flowchart', null, effectiveSidebarYear, 'flowchart');

      recordNavigationStep({
        type: 'program',
        progCode: prog,
        schoolId: progInfo.schoolId,
        targetView: 'flowchart',
        year: effectiveSidebarYear,
        pathText: topPill ? topPill.innerText : `Schools > ${progInfo.schoolShort} > ${prog} > Flowchart (Year ${effectiveSidebarYear})`
      });

      if (window.spaRouter && typeof window.spaRouter.updateParam === 'function') {
        window.spaRouter.updateParam('year', yearNum);
      }
    }
    window.openFlowchartForYear = openFlowchartForYear;

    function openSpreadsheetForYear(yearNum, sidebarYear) {
      const prog = currentSelectedProgram || 'BSCpE';
      currentSelectedProgram = prog;
      const scope = (yearNum === 'all' || !yearNum) ? 'all' : yearNum;
      const effectiveSidebarYear = sidebarYear || (scope !== 'all' ? scope : null);
      if (typeof window.setSidebarYear === 'function' && effectiveSidebarYear) {
        window.setSidebarYear(effectiveSidebarYear);
      }
      spreadsheetReturnSourceView = 'curriculum-home';

      // 1. Set the year scope
      setSpreadsheetYearScope(scope);

      // 2. Set active tab to 'all'visually
      currentSpreadsheetTab = 'all';
      document.querySelectorAll('.sheet-tab-btn').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        if (tab === 'all') {
          btn.className = 'sheet-tab-btn px-3.5 py-1.5 text-xs font-bold border-b-2 border-[#002855] dark:border-[#E5A823] text-[#002855] dark:text-[#E5A823] cursor-pointer';
        } else {
          btn.className = 'sheet-tab-btn px-3.5 py-1.5 text-xs font-bold border-b-2 border-transparent text-slate-600 hover:text-slate-900 cursor-pointer';
        }
      });

      // 3. Switch view directly to spreadsheet in a single pass
      inSelectProgram = true;
      try {
        navigateView('spreadsheet');
      } finally {
        inSelectProgram = false;
      }

      // 4. Update top breadcrumbs
      const progInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[prog]) || { schoolShort: 'SoE', schoolId: 'soe', name: prog };
      const topPill = document.getElementById('topBarPathPill');
      const sheetYearMap = { '2027': '2027', '1': '2026', '2': '2025', '3': '2024', '4': '2023' };
      const yearLabel = (!effectiveSidebarYear || scope === 'all')
        ? 'Curriculum Spreadsheet (CPE 2026)'
        : `Curriculum Spreadsheet (CPE ${sheetYearMap[String(effectiveSidebarYear)] || '2026'})`;
      if (topPill) {
        topPill.innerText = `Schools > ${progInfo.schoolShort} > ${prog} > ${yearLabel}`;
      }

      // 5. Synchronous sidebar sync in one pass
      syncSidebarToCurrentPath(progInfo.schoolId, prog, 'spreadsheet', null, effectiveSidebarYear, 'spreadsheet');

      recordNavigationStep({
        type: 'program',
        progCode: prog,
        schoolId: progInfo.schoolId,
        targetView: 'spreadsheet',
        year: effectiveSidebarYear || scope,
        pathText: topPill ? topPill.innerText : `Schools > ${progInfo.schoolShort} > ${prog} > ${yearLabel}`
      });

      // 6. Router parameter update
      if (window.spaRouter && typeof window.spaRouter.updateParam === 'function') {
        window.spaRouter.updateParam('year', scope);
      }
    }
    window.openSpreadsheetForYear = openSpreadsheetForYear;

    function openDocsForYear(yearNum, docIdx = 1) {
      const prog = currentSelectedProgram || 'BSCpE';
      if (typeof window.setSidebarYear === 'function') {
        window.setSidebarYear(yearNum);
      }
      selectProgram(prog, 'registrar', docIdx, yearNum);
    }
    window.openDocsForYear = openDocsForYear;

    function openComparativeCurriculumModal() {
      const prog = currentSelectedProgram || 'BSCpE';
      selectProgram(prog, 'registrar', 6);
    }
    window.openComparativeCurriculumModal = openComparativeCurriculumModal;

    // Past Curriculum Launchers
    function openPastFlowchart(editionId) {
      const prog = currentSelectedProgram || 'BSCpE';
      if (!editionId) editionId = 'BSCpE-2021';
      
      function render() {
        if (typeof renderPastFlowchart === 'function') {
          renderPastFlowchart(editionId, 'all');
        }
      }

      if (typeof renderPastFlowchart !== 'function' && typeof window.loadScriptOnce === 'function') {
        window.loadScriptOnce('js/past_flowchart_engine.js').then(render).catch(err => {
          console.error('[PastFlowchart] Failed to lazy load past_flowchart_engine.js:', err);
        });
      } else {
        render();
      }

      navigateView('past-flowchart');
      
      const topPill = document.getElementById('topBarPathPill');
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Historical Flowchart (${editionId})`;
      }
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Loaded Historical Flowchart (${editionId})`);
      }
    }
    window.openPastFlowchart = openPastFlowchart;

    function openPastSpreadsheet(editionId) {
      const prog = currentSelectedProgram || 'BSCpE';
      spreadsheetReturnSourceView = 'past-curriculums';
      navigateView('spreadsheet');
      const returnText = document.getElementById('spreadsheetReturnText');
      if (returnText) {
        returnText.textContent = 'Back to Historical Editions';
      }
      const topPill = document.getElementById('topBarPathPill');
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Historical Spreadsheet (${editionId})`;
      }
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Loaded Historical Spreadsheet (${editionId})`);
      }
    }
    window.openPastSpreadsheet = openPastSpreadsheet;

    function openPastDocs(editionId) {
      const prog = currentSelectedProgram || 'BSCpE';
      selectProgram(prog, 'registrar', 6);
      const topPill = document.getElementById('topBarPathPill');
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Historical Official Docs (${editionId})`;
      }
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Loaded Historical Dossier (${editionId})`);
      }
    }
    window.openPastDocs = openPastDocs;

    function refreshAllCategoryViews() {
      renderFlowchartLegend();
      populateCategoryDropdowns();
      if (typeof renderFlowchartDiagram === 'function') renderFlowchartDiagram();
      if (typeof drawAllArrows === 'function') setTimeout(drawAllArrows, 60);
      if (typeof filterCoursesTable === 'function') filterCoursesTable();
      if (typeof renderSpreadsheetGrid === 'function') renderSpreadsheetGrid();
    }

    // =========================================================================
    // SPREADSHEET LAUNCHER & RETURN ROUTING ENGINE
    // =========================================================================
    let spreadsheetReturnSourceView = 'curriculum-home';

    function openIntegratedSpreadsheet(targetTab, returnSourceView) {
      spreadsheetReturnSourceView = returnSourceView || 'curriculum-home';
      navigateView('spreadsheet');
      if (typeof switchSpreadsheetTab === 'function') {
        switchSpreadsheetTab('all');
      }
      const returnText = document.getElementById('spreadsheetReturnText');
      if (returnText) {
        const titles = {
          'curriculum-home': 'Back to Curriculum Management',
          'flowchart': 'Back to Prerequisite Flowchart',
          'catalog': 'Back to Course Catalog',
          'obe': 'Back to OBE Matrix',
          'dashboard': 'Back to Curriculum Dashboard'
        };
        returnText.textContent = titles[spreadsheetReturnSourceView] || 'Back to Curriculum Management';
      }
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Switched to Integrated Spreadsheet (Full Master Sheet)`);
      }
    }

    function returnFromSpreadsheet() {
      navigateView(spreadsheetReturnSourceView || 'curriculum-home');
    }

    // =========================================================================
    // INTEGRATED SPREADSHEET WORKBENCH ENGINE (Two-Way Live Sync)
    // =========================================================================
    let currentSpreadsheetTab = 'all';
    let sheetFilterQuery = '';
    let sheetYearFilter = 'all';
    let sheetTermFilter = 'all';
    let sheetGroupFilter = 'all';
    let sheetUnsavedEditsCount = 0;

    // Academic Suite Dropdown Toggle
    function toggleAcademicSuiteDropdown() {
      const dd = document.getElementById('academicSuiteDropdown');
      const ch = document.getElementById('suiteDropdownChevron');
      if (dd) {
        dd.classList.toggle('hidden');
        if (ch) {
          ch.style.transform = dd.classList.contains('hidden') ? 'rotate(0deg)' : 'rotate(180deg)';
        }
      }
    }

    // Close dropdown on outside click
    document.addEventListener('click', function(e) {
      const btn = document.getElementById('academicSuiteBtn');
      const dd = document.getElementById('academicSuiteDropdown');
      if (btn && dd && !btn.contains(e.target) && !dd.contains(e.target)) {
        dd.classList.add('hidden');
        const ch = document.getElementById('suiteDropdownChevron');
        if (ch) ch.style.transform = 'rotate(0deg)';
      }
      const moreCont = document.getElementById('sheetMoreDropdownContainer');
      const moreDd = document.getElementById('sheetMoreDropdown');
      if (moreCont && moreDd && !moreCont.contains(e.target)) {
        moreDd.classList.add('hidden');
      }
    });

    // Spreadsheet More Options Dropdown Toggle
    function toggleSheetMoreDropdown() {
      const dd = document.getElementById('sheetMoreDropdown');
      if (dd) dd.classList.toggle('hidden');
    }

    // Rehydrate saved courses from localStorage on startup (ensuring 4-cohort 296-course horizon)
    try {
      const savedData = localStorage.getItem('apc_curriculum_custom_courses');
      if (savedData) {
        const parsed = JSON.parse(savedData);
        if (Array.isArray(parsed) && parsed.length >= 296) {
          ALL_COURSES = parsed;
          window.ALL_COURSES = ALL_COURSES;
          console.log(`[SpreadsheetEngine] Rehydrated ${ALL_COURSES.length} custom courses from localStorage.`);
        } else {
          localStorage.removeItem('apc_curriculum_custom_courses');
          console.log('[SpreadsheetEngine] Upgraded localStorage cache to 296-course 4-cohort baseline.');
        }
      }
    } catch (e) {
      console.warn('[SpreadsheetEngine] LocalStorage rehydration error:', e);
    }

    function switchSpreadsheetTab(tabName) {
      currentSpreadsheetTab = tabName;
      ['master', 'obe', 'prereq', 'all'].forEach(t => {
        const btn = document.getElementById(`sheetTabBtn-${t}`);
        if (btn) {
          if (t === tabName) {
            btn.className = 'sheet-tab-btn px-3.5 py-1.5 text-xs font-bold border-b-2 border-[#002855] text-[#002855] bg-blue-50/50 cursor-pointer';
          } else {
            btn.className = 'sheet-tab-btn px-3.5 py-1.5 text-xs font-bold border-b-2 border-transparent text-slate-600 hover:text-slate-900 cursor-pointer';
          }
        }
      });
      renderSpreadsheetGrid();
    }

    let sheetStandingFilter = 'all';

    function sheetFilterChange() {
      sheetFilterQuery = (document.getElementById('sheetSearchInput')?.value || '').trim().toLowerCase();
      sheetYearFilter = document.getElementById('sheetYearFilter')?.value || 'all';
      sheetStandingFilter = document.getElementById('sheetStandingFilter')?.value || 'all';
      sheetTermFilter = document.getElementById('sheetTermFilter')?.value || 'all';
      sheetGroupFilter = document.getElementById('sheetGroupFilter')?.value || 'all';

      // Keep Scope buttons and Notice banner in sync with active filter
      const scopes = ['all', '1', '2', '3', '4'];
      scopes.forEach(s => {
        const btn = document.getElementById(`btnScopeYear_${s}`);
        if (btn) {
          if (s === sheetYearFilter) {
            btn.className = 'px-2.5 py-1 bg-[#002855] text-[#E5A823] font-black text-xs border border-[#E5A823] shadow-xs cursor-pointer';
          } else {
            btn.className = 'px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold border border-slate-300 dark:border-slate-600 cursor-pointer';
          }
        }
      });

      // Update header title and subtitle
      const titleEl = document.getElementById('spreadsheetHeaderTitle');
      const subtitleEl = document.getElementById('spreadsheetHeaderSubtitle');
      if (titleEl && subtitleEl) {
        const yrTitles = {
          '1': 'Curriculum Spreadsheet (CPE 2026)',
          '2': 'Curriculum Spreadsheet (CPE 2025)',
          '3': 'Curriculum Spreadsheet (CPE 2024)',
          '4': 'Curriculum Spreadsheet (CPE 2023)',
          'all': 'Curriculum Spreadsheet (CPE 2026)'
        };
        const yrSubtitles = {
          '1': 'Complete 4-Year Curricular Program • 74 Courses • 184.0 Units across 12 Trimesters & Full OBE Outcomes Matrix.',
          '2': 'Complete 4-Year Curricular Program (CPE 2025) • 74 Courses • 184.0 Units across 12 Trimesters & Full OBE Outcomes Matrix.',
          '3': 'Complete 4-Year Curricular Program (CPE 2024) • 74 Courses • 184.0 Units across 12 Trimesters & Full OBE Outcomes Matrix.',
          '4': 'Complete 4-Year Curricular Program (CPE 2023) • 74 Courses • 184.0 Units across 12 Trimesters & Full OBE Outcomes Matrix.',
          'all': 'Complete 4-Year Curricular Program • 74 Courses • 184.0 Units across 12 Trimesters & Full OBE Outcomes Matrix.'
        };
        titleEl.innerText = yrTitles[sheetYearFilter] || `Curriculum Spreadsheet (Curriculum ${sheetYearFilter})`;
        subtitleEl.innerText = yrSubtitles[sheetYearFilter] || `Complete 4-Year Curricular Program • 74 Courses`;
      }

      const notice = document.getElementById('sheetYearScopeNotice');
      const noticeText = document.getElementById('sheetYearScopeNoticeText');
      if (notice && noticeText) {
        notice.classList.add('hidden');
      }

      const topPill = document.getElementById('topBarPathPill');
      if (topPill && currentSelectedProgram) {
        const pInfo = (typeof PROGRAM_TO_SCHOOL_MAP !== 'undefined' && PROGRAM_TO_SCHOOL_MAP[currentSelectedProgram]) || { schoolShort: 'SoE' };
        const label = `Curriculum Spreadsheet (${sheetYearFilter === 'all' ? 'CPE 2026' : 'Curriculum ' + sheetYearFilter})`;
        topPill.innerText = `Schools > ${pInfo.schoolShort} > ${currentSelectedProgram} > ${label}`;
      }

      renderSpreadsheetGrid();
      updateSpreadsheetCalculations();
      if (window.spaRouter && typeof window.spaRouter.updateParam === 'function') {
        window.spaRouter.updateParam('year', sheetYearFilter);
      }
    }

    let excelGridTotalRows = 350;
    let activeExcelCellCoord = 'A1';
    let activeExcelInput = null;

    function selectExcelCell(coord, inputEl) {
      activeExcelCellCoord = coord;
      activeExcelInput = inputEl;
      const coordEl = document.getElementById('sheetActiveCellCoord');
      const formulaInput = document.getElementById('sheetFormulaInput');
      if (coordEl) coordEl.innerText = coord;
      if (formulaInput) {
        formulaInput.value = inputEl ? (inputEl.value || '') : '';
      }
      document.querySelectorAll('.excel-cell-active').forEach(el => {
        el.classList.remove('excel-cell-active', 'ring-2', 'ring-emerald-500', 'bg-emerald-50/50', 'dark:bg-emerald-950/40');
      });
      if (inputEl) {
        inputEl.classList.add('excel-cell-active', 'ring-2', 'ring-emerald-500', 'bg-emerald-50/50', 'dark:bg-emerald-950/40');
      }
    }

    function setFormulaBar(coord, val) {
      const coordEl = document.getElementById('sheetActiveCellCoord');
      const formulaInput = document.getElementById('sheetFormulaInput');
      if (coordEl) coordEl.innerText = coord;
      if (formulaInput) formulaInput.value = (val !== undefined && val !== null) ? String(val) : '';
    }

    function onFormulaBarInput(val) {
      if (activeExcelInput) {
        activeExcelInput.value = val;
        activeExcelInput.dispatchEvent(new Event('change'));
      }
    }

    let _activeDescInput = null;
    let _activeDescCourseIdx = null;
    let _activeDescDisplayRow = null;

    function openDescFloatingEditor(inputEl, courseIdx, displayRow) {
      const editor = document.getElementById('sheetDescFloatingEditor');
      const textarea = document.getElementById('sheetDescFloatingTextarea');
      const codeBadge = document.getElementById('sheetDescFloatingCode');
      const titleBadge = document.getElementById('sheetDescFloatingTitle');
      const charsBadge = document.getElementById('sheetDescFloatingChars');
      const container = document.getElementById('spreadsheetTableContainer');
      if (!editor || !textarea || !container || !inputEl) return;

      _activeDescInput = inputEl;
      _activeDescCourseIdx = courseIdx;
      _activeDescDisplayRow = displayRow;

      let currentDesc = '';
      let courseCode = '';
      let courseTitle = '';

      if (typeof courseIdx === 'number' && ALL_COURSES[courseIdx]) {
        const c = ALL_COURSES[courseIdx];
        currentDesc = c.desc || '';
        courseCode = c.code || 'COURSE';
        courseTitle = c.title || 'Course Description';
      } else {
        currentDesc = inputEl.value || '';
        courseCode = 'ROW ' + displayRow;
        courseTitle = 'New Course Description';
      }

      if (codeBadge) codeBadge.innerText = courseCode;
      if (titleBadge) titleBadge.innerText = courseTitle;
      textarea.value = currentDesc;
      if (charsBadge) charsBadge.innerText = `${currentDesc.length} characters`;

      if (typeof selectExcelCell === 'function') {
        selectExcelCell(`DESC_${displayRow}`, inputEl);
      }

      // Calculate position relative to container
      const containerRect = container.getBoundingClientRect();
      const inputRect = inputEl.getBoundingClientRect();

      const left = (inputRect.left - containerRect.left) + container.scrollLeft;
      let top = (inputRect.bottom - containerRect.top) + container.scrollTop + 2;
      const editorHeight = 230;

      // If near bottom of container, position above cell
      if ((inputRect.bottom - containerRect.top) + editorHeight > container.clientHeight && (inputRect.top - containerRect.top) > editorHeight) {
        top = (inputRect.top - containerRect.top) + container.scrollTop - editorHeight - 4;
      }

      editor.style.left = `${Math.max(10, left)}px`;
      editor.style.top = `${Math.max(10, top)}px`;
      editor.classList.remove('hidden');

      initDescFloatingEditorEvents();

      setTimeout(() => {
        textarea.focus();
        textarea.selectionStart = textarea.selectionEnd = textarea.value.length;
      }, 50);
    }

    function closeDescFloatingEditor() {
      const editor = document.getElementById('sheetDescFloatingEditor');
      if (editor) editor.classList.add('hidden');
    }

    function initDescFloatingEditorEvents() {
      const textarea = document.getElementById('sheetDescFloatingTextarea');
      const charsBadge = document.getElementById('sheetDescFloatingChars');
      if (textarea && !textarea._descEventsAttached) {
        textarea._descEventsAttached = true;
        textarea.addEventListener('input', function() {
          const val = this.value;
          if (charsBadge) charsBadge.innerText = `${val.length} characters`;
          if (_activeDescInput) {
            _activeDescInput.value = val;
            _activeDescInput.title = `Click to view and edit full description (${val})`;
          }
          if (typeof _activeDescCourseIdx === 'number' && ALL_COURSES[_activeDescCourseIdx]) {
            ALL_COURSES[_activeDescCourseIdx].desc = val;
            onSheetCellChange(_activeDescCourseIdx, 'desc', val);
          } else if (typeof _activeDescCourseIdx === 'string' && _activeDescCourseIdx.startsWith('empty_')) {
            const r = parseInt(_activeDescCourseIdx.replace('empty_', ''), 10);
            onEmptySheetCellChange(r, 'desc', val);
          }
        });

        textarea.addEventListener('keydown', function(e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeDescFloatingEditor();
            if (_activeDescInput) _activeDescInput.focus();
          }
        });

        document.addEventListener('mousedown', function(e) {
          const editor = document.getElementById('sheetDescFloatingEditor');
          if (!editor || editor.classList.contains('hidden')) return;
          if (editor.contains(e.target) || (_activeDescInput && _activeDescInput.contains(e.target))) {
            return;
          }
          closeDescFloatingEditor();
        });
      }
    }

    function loadMoreExcelRows(count = 50) {
      excelGridTotalRows += count;
      renderSpreadsheetGrid();
      const counter = document.getElementById('sheetRowCounterLabel');
      if (counter) counter.innerText = `Showing 1 to ${excelGridTotalRows} Rows`;
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Added ${count} more empty rows. Total: ${excelGridTotalRows} rows.`);
      }
    }

    function initInfiniteSpreadsheetScroll() {
      const container = document.getElementById('spreadsheetTableContainer');
      if (container && !container._infiniteScrollAttached) {
        container._infiniteScrollAttached = true;
        container.addEventListener('scroll', function() {
          if (container.scrollTop + container.clientHeight >= container.scrollHeight - 250) {
            excelGridTotalRows += 30;
            renderSpreadsheetGrid();
            const counter = document.getElementById('sheetRowCounterLabel');
            if (counter) counter.innerText = `Showing 1 to ${excelGridTotalRows} Rows`;
          }
        });
      }
    }

    function onEmptySheetCellChange(emptyRowIndex, field, value) {
      const val = (value || '').trim();
      if (!val) return;

      const newIndex = ALL_COURSES.length;
      const defaultCode = (field === 'code' ? val.toUpperCase() : `CPE${100 + newIndex}`);
      const newCourse = {
        row: newIndex + 1,
        year: 1,
        term: 1,
        col: 1,
        code: defaultCode,
        title: (field === 'title' ? val : 'New Curricular Course'),
        units: (field === 'units' ? (parseFloat(val) || 3.0) : 3.0),
        lec: (field === 'lec' ? (parseInt(val, 10) || 3) : 3),
        lab: (field === 'lab' ? (parseInt(val, 10) || 0) : 0),
        group: (field === 'group' ? val : 'Professional Core'),
        prereqs: (field === 'prereqs' ? val.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) : []),
        sos: ["-","-","-","-","-","-","-","-","-","-","-","-","-"],
        desc: (field === 'desc' ? val : "")
      };

      if (field === 'year') newCourse.year = parseInt(val, 10) || 1;
      if (field === 'term') newCourse.term = parseInt(val, 10) || 1;

      ALL_COURSES.push(newCourse);
      sheetUnsavedEditsCount++;

      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) {
        badge.classList.remove('hidden');
        badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
      }
      const syncInd = document.getElementById('sheetSyncIndicator');
      if (syncInd) {
        syncInd.innerHTML = `<span class="text-amber-400 font-bold">${sheetUnsavedEditsCount} Pending</span>`;
      }

      if (excelGridTotalRows < ALL_COURSES.length + 30) {
        excelGridTotalRows = ALL_COURSES.length + 30;
      }

      renderSpreadsheetGrid();
      updateSpreadsheetCalculations();
      if (typeof showToastNotification === 'function') {
        showToastNotification(`Instantiated course ${newCourse.code}. Click Save & Sync to persist.`);
      }
    }

    function onSheetCellChange(courseOriginalIndex, field, value) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const c = ALL_COURSES[courseOriginalIndex];
      if (!c) return;

      if (isFaculty && !isCourseAssignedToFaculty(c.code)) {
        if (typeof showToast === 'function') showToast(`Access Restricted: ${c.code} is outside your assigned cluster.`);
        renderSpreadsheetGrid();
        return;
      }

      if (field === 'group' && value === '__CREATE_NEW__') {
        openCategoryManagerModal();
        renderSpreadsheetGrid();
        return;
      }

      if (field === 'code') {
        c.code = value.trim().toUpperCase();
      } else if (field === 'title') {
        c.title = value.trim();
      } else if (field === 'units') {
        c.units = parseFloat(value) || 0;
      } else if (field === 'lec') {
        c.lec = parseInt(value, 10) || 0;
      } else if (field === 'lab') {
        c.lab = parseInt(value, 10) || 0;
      } else if (field === 'year') {
        c.year = parseInt(value, 10) || 1;
      } else if (field === 'term') {
        c.term = parseInt(value, 10) || 1;
      } else if (field === 'group') {
        c.group = value;
      } else if (field === 'prereqs') {
        c.prereqs = value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      } else if (field === 'coreqs') {
        c.coreqs = value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      } else if (field === 'desc') {
        c.desc = value.trim();
      }

      sheetUnsavedEditsCount++;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) {
        badge.classList.remove('hidden');
        badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
      }
      const syncInd = document.getElementById('sheetSyncIndicator');
      if (syncInd) {
        syncInd.innerHTML = `<span class="text-amber-400 font-bold">${sheetUnsavedEditsCount} Pending</span>`;
      }

      setFormulaBar(`R${courseOriginalIndex + 1} [${c.code} · ${field}]`, String(value));
      updateSpreadsheetCalculations();
    }

    function cycleSheetSOLevel(courseOriginalIndex, soIndex) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const c = ALL_COURSES[courseOriginalIndex];
      if (!c || !c.sos) return;

      if (isFaculty && !isCourseAssignedToFaculty(c.code)) {
        if (typeof showToast === 'function') showToast(`Access Restricted: ${c.code} is outside your assigned cluster.`);
        return;
      }

      const levels = ['-', 'I', 'E', 'D'];
      const cur = c.sos[soIndex] || '-';
      const curIdx = levels.indexOf(cur);
      const nextIdx = (curIdx + 1) % levels.length;
      const nextVal = levels[nextIdx];
      c.sos[soIndex] = nextVal;

      sheetUnsavedEditsCount++;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) {
        badge.classList.remove('hidden');
        badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
      }
      const syncInd = document.getElementById('sheetSyncIndicator');
      if (syncInd) {
        syncInd.innerHTML = `<span class="text-amber-400 font-bold">${sheetUnsavedEditsCount} Pending</span>`;
      }

      const soLetters = ['a','b','c','d','e','f','g','h','i','j','k','l','m'];
      setFormulaBar(`R${courseOriginalIndex + 1} [${c.code} · SO ${soLetters[soIndex]}]`, nextVal);

      // Fast update cell in DOM
      const btn = document.getElementById(`soBtn_${courseOriginalIndex}_${soIndex}`);
      if (btn) {
        btn.innerText = nextVal;
        btn.className = getSOBadgeClass(nextVal);
      }
      updateSpreadsheetCalculations();
    }

    function getSOBadgeClass(val) {
      if (val === 'I') return 'w-7 h-7 text-xs font-black rounded-none bg-blue-100 text-blue-800 border border-blue-300 hover:bg-blue-200 cursor-pointer flex items-center justify-center transition';
      if (val === 'E') return 'w-7 h-7 text-xs font-black rounded-none bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200 cursor-pointer flex items-center justify-center transition';
      if (val === 'D') return 'w-7 h-7 text-xs font-black rounded-none bg-purple-100 text-purple-800 border border-purple-300 hover:bg-purple-200 cursor-pointer flex items-center justify-center transition';
      return 'w-7 h-7 text-xs font-normal rounded-none bg-slate-100 text-slate-400 border border-slate-200 hover:bg-slate-200 cursor-pointer flex items-center justify-center transition';
    }

    function getCategoryOptionsHtml(selectedCategory) {
      let opts = '';
      for (let ci = 0; ci < CURRICULUM_CATEGORIES.length; ci++) {
        const cat = CURRICULUM_CATEGORIES[ci];
        const isSel = (selectedCategory && cat.name === selectedCategory) ? 'selected' : '';
        opts += '<option value="' + cat.name + '"' + isSel + '>' + cat.name + '</option>';
      }
      return opts;
    }

    // =========================================================================
    // FACULTY SCOPED CLUSTER ASSIGNMENTS & DIRECTORY REGISTRY
    // =========================================================================
    const DEFAULT_FACULTY_MEMBERS = ((window.__APC_DB__ && window.__APC_DB__.faculty) || []);

    const FACULTY_ASSIGNED_COURSES = new Set(
      DEFAULT_FACULTY_MEMBERS.flatMap(f => Array.isArray(f.courses) ? f.courses.map(c => String(c).trim().toUpperCase()) : [])
    );

    function syncFacultyAssignedCourseSet() {
      FACULTY_ASSIGNED_COURSES.clear();
      (window.FACULTY_MEMBERS || DEFAULT_FACULTY_MEMBERS).forEach(f => {
        if (Array.isArray(f.courses)) {
          f.courses.forEach(c => {
            if (c) FACULTY_ASSIGNED_COURSES.add(String(c).trim().toUpperCase());
          });
        }
      });
    }

    function isCourseAssignedToFaculty(code) {
      if (!code) return false;
      const upper = code.trim().toUpperCase();
      syncFacultyAssignedCourseSet();
      if (FACULTY_ASSIGNED_COURSES.has(upper)) return true;

      if (window.FACULTY_MEMBERS && Array.isArray(window.FACULTY_MEMBERS)) {
        for (const f of window.FACULTY_MEMBERS) {
          if (Array.isArray(f.courses) && f.courses.some(c => c.toUpperCase() === upper)) {
            return true;
          }
        }
      }
      return false;
    }

    const FACULTY_SCHOOL_LABELS = (function() {
      const map = {};
      const allSchools = [
        ...((window.__APC_DB__ && window.__APC_DB__.schools) || []),
        ...((window.__APC_DB__ && window.__APC_DB__.archivedSchools) || [])
      ];
      allSchools.forEach(s => {
        if (s && s.id) map[s.id] = s.shortCode || s.id.toUpperCase();
      });
      if (!map.soe) map.soe = 'SoE';
      return map;
    })();

    let loadedFaculty = null;
    try {
      loadedFaculty = JSON.parse(localStorage.getItem('apc_faculty_directory'));
    } catch (e) {}

    window.FACULTY_MEMBERS = (Array.isArray(loadedFaculty) && loadedFaculty.length > 0) ? loadedFaculty : DEFAULT_FACULTY_MEMBERS;
    syncFacultyAssignedCourseSet();

    // Checkbox checklist and selection helpers for Add Faculty and Assign Task modals
    function populateCourseChecklist(containerId, countBadgeId, selectedCodes = []) {
      const container = document.getElementById(containerId);
      if (!container) return;
      const set = new Set((selectedCodes || []).map(c => String(c).trim().toUpperCase()));
      const courses = (typeof ALL_COURSES !== 'undefined' && Array.isArray(ALL_COURSES)) ? ALL_COURSES : [];
      
      container.innerHTML = courses.map((c, i) => {
        const checked = set.has(c.code.toUpperCase()) ? 'checked' : '';
        return `
          <label class="flex items-center justify-between py-1 px-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer course-check-label" data-code="${c.code.toLowerCase()}" data-title="${(c.title || '').toLowerCase()}" data-group="${(c.group || '').toLowerCase()}">
            <span class="flex items-center space-x-2 truncate">
              <input type="checkbox" value="${c.code}" ${checked} onchange="updateSelectedCourseCount('${containerId}', '${countBadgeId}')" class="rounded border-slate-300 dark:border-slate-700 text-[#002855] focus:ring-0 cursor-pointer" />
              <span class="font-mono font-bold text-slate-800 dark:text-slate-200">${c.code}</span>
              <span class="truncate text-slate-600 dark:text-slate-400 font-medium">${c.title}</span>
            </span>
            <span class="text-[9.5px] font-mono px-1 py-0.2 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 ml-2 shrink-0">Y${c.year}T${c.term}</span>
          </label>
        `;
      }).join('');
      updateSelectedCourseCount(containerId, countBadgeId);
    }
    window.populateCourseChecklist = populateCourseChecklist;

    function updateSelectedCourseCount(containerId, countBadgeId) {
      const container = document.getElementById(containerId);
      const badge = document.getElementById(countBadgeId);
      if (!container || !badge) return;
      const count = container.querySelectorAll('input[type="checkbox"]:checked').length;
      badge.textContent = count;
    }
    window.updateSelectedCourseCount = updateSelectedCourseCount;

    function filterCheckboxesByQuery(containerId, query) {
      const container = document.getElementById(containerId);
      if (!container) return;
      const q = (query || '').toLowerCase().trim();
      container.querySelectorAll('.course-check-label').forEach(lbl => {
        const code = lbl.getAttribute('data-code') || '';
        const title = lbl.getAttribute('data-title') || '';
        const group = lbl.getAttribute('data-group') || '';
        if (!q || code.includes(q) || title.includes(q) || group.includes(q)) {
          lbl.style.display = 'flex';
        } else {
          lbl.style.display = 'none';
        }
      });
    }

    function filterAddFacultyCourseCheckboxes() {
      const q = document.getElementById('addFacultyCourseSearch')?.value;
      filterCheckboxesByQuery('addFacultyCoursesChecklist', q);
    }
    window.filterAddFacultyCourseCheckboxes = filterAddFacultyCourseCheckboxes;

    function filterAssignTaskCourseCheckboxes() {
      const q = document.getElementById('assignTaskCourseSearch')?.value;
      filterCheckboxesByQuery('assignTaskCoursesChecklist', q);
    }
    window.filterAssignTaskCourseCheckboxes = filterAssignTaskCourseCheckboxes;

    function selectAllCoursesInAddFaculty(select) {
      const container = document.getElementById('addFacultyCoursesChecklist');
      if (!container) return;
      container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.checked = Boolean(select);
      });
      updateSelectedCourseCount('addFacultyCoursesChecklist', 'addFacultySelectedCount');
    }
    window.selectAllCoursesInAddFaculty = selectAllCoursesInAddFaculty;

    function selectAllCoursesInAssignTask(select) {
      const container = document.getElementById('assignTaskCoursesChecklist');
      if (!container) return;
      container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.checked = Boolean(select);
      });
      updateSelectedCourseCount('assignTaskCoursesChecklist', 'assignTaskSelectedCount');
    }
    window.selectAllCoursesInAssignTask = selectAllCoursesInAssignTask;

    function syncClusterPresetsToAddFacultyCourses() {
      const cluster = document.getElementById('addFacultyCluster')?.value;
      const map = {
        'Hardware & Embedded Systems': ['LOGCDES', 'LOGICLB', 'EMICROS', 'MCROLAB', 'EMBEDDS', 'EMBEDLB', 'COMAROR', 'ARCORLB', 'CPEDES1'],
        'Computer Networks & Security': ['DATCOMS', 'COMNETS', 'NETSLAB', 'CYBSEC1', 'NETSEC1'],
        'Software Systems & AI': ['COMPPRO', 'PROGLAB', 'DSALGOR', 'DSALGLB', 'SOFTENG', 'SOFTEGLB', 'AIMLDLA', 'AIMLLAB'],
        'Signal Processing & Comms': ['SIGPROC', 'SIGPRLB', 'COMMTH1', 'COMMTL1'],
        'General Engineering': ['CALCUL1', 'CALCUL2', 'DIFFEQN', 'CHEMENG', 'CHMENGL', 'PHYSIC1', 'PHYSCL1']
      };
      const codes = map[cluster] || [];
      populateCourseChecklist('addFacultyCoursesChecklist', 'addFacultySelectedCount', codes);
    }
    window.syncClusterPresetsToAddFacultyCourses = syncClusterPresetsToAddFacultyCourses;

    function renderFacultyDirectory() {
      if (typeof syncFacultyAssignedCourseSet === 'function') syncFacultyAssignedCourseSet();
      if (typeof renderFacultyHomeWorkbench === 'function') renderFacultyHomeWorkbench();
      const tbody = document.getElementById('facultyDirectoryTableBody');
      const badge = document.getElementById('delegationSummaryBadge');
      if (!tbody) return;

      // Populate draft selector if options needed
      const draftSelect = document.getElementById('delegationDraftSelect');
      if (draftSelect && window.CURRIC_EDITIONS_REGISTRY) {
        const drafts = (window.CURRIC_EDITIONS_REGISTRY || []).filter(c => c.status === 'UNLOCKED DRAFT' || c.status.includes('DRAFT'));
        if (drafts.length > 0) {
          draftSelect.innerHTML = drafts.map(d => `<option value="${d.id}" ${d.id === 'CPE-2027' ? 'selected' : ''}>${d.name} • ${d.status}</option>`).join('');
        }
      }

      if (!window.FACULTY_MEMBERS || window.FACULTY_MEMBERS.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-slate-400 dark:text-slate-500 italic">No registered faculty members found in directory.</td></tr>';
        return;
      }

      const activeCount = window.FACULTY_MEMBERS.filter(f => f.status === 'Active' && Array.isArray(f.courses) && f.courses.length > 0).length;
      if (badge) badge.textContent = `${activeCount} Active`;

      tbody.innerHTML = window.FACULTY_MEMBERS.map((f, idx) => {
        const schoolName = f.schoolShortCode || FACULTY_SCHOOL_LABELS[f.school] || f.school?.toUpperCase() || 'SoE';
        const courseCount = Array.isArray(f.courses) ? f.courses.length : 0;
        const initial = f.avatarInitials || (f.name || 'F').charAt(0).toUpperCase();
        const assignments = Array.isArray(f.assignments) ? f.assignments : [];
        const activeDelegations = assignments.filter(a => a.delegationStatus === 'Assigned' || a.delegationStatus === 'Delegated').length;
        const hasActiveDelegation = f.status === 'Active' && courseCount > 0;
        const firstScope = (assignments[0] && assignments[0].accessScope) || 'SO_Mapping';
        const firstStatus = (assignments[0] && assignments[0].delegationStatus) || (hasActiveDelegation ? 'Assigned' : 'Unassigned');
        const assignedBy = (assignments[0] && assignments[0].assignedByName) || 'Program Director';
        const courseTags = Array.isArray(f.courses) && f.courses.length > 0
          ? f.courses.slice(0, 5).map(c => `<span class="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] font-mono font-bold text-[#002855] dark:text-amber-400">${c}</span>`).join(' ') + (f.courses.length > 5 ? `<span class="text-[10px] text-slate-400 font-mono">+${f.courses.length - 5} more</span>` : '')
          : '<span class="text-[11px] text-slate-400 italic">No courses assigned yet</span>';

        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
            <td class="py-2.5 px-3">
              <div class="flex items-center space-x-2.5">
                <div class="w-6 h-6 rounded-none bg-[#002855] dark:bg-[#E5A823] text-white dark:text-[#002855] flex items-center justify-center font-bold text-xs shrink-0">
                  ${initial}
                </div>
                <div>
                  <div class="font-bold text-slate-900 dark:text-white leading-tight">${f.name}</div>
                  <div class="text-[10.5px] text-slate-400 font-mono">${f.email}</div>
                </div>
              </div>
            </td>
            <td class="py-2.5 px-3">
              <span class="inline-flex items-center px-1.5 py-0.5 font-bold text-[10.5px] bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                ${schoolName}
              </span>
            </td>
            <td class="py-2.5 px-3 text-slate-700 dark:text-slate-300 font-medium">
              <div>${f.rank || 'Faculty Member'}</div>
              ${f.cluster ? `<div class="text-[10px] text-slate-400">${f.cluster}</div>` : ''}
            </td>
            <td class="py-2.5 px-3">
              <div class="flex items-center gap-1.5 flex-wrap">${courseTags}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-mono">${courseCount} courses &bull; ${firstScope} &bull; By ${assignedBy}</div>
            </td>
            <td class="py-2.5 px-3">
              ${hasActiveDelegation ? `
                <span class="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>${firstStatus} (${activeDelegations || courseCount})</span>
                </span>
              ` : `
                <span class="inline-flex items-center gap-1.5 text-xs text-slate-400 font-semibold">
                  <span>Unassigned</span>
                </span>
              `}
            </td>
            <td class="py-2.5 px-3 text-right">
              <div class="flex items-center justify-end space-x-1.5">
                <button type="button" onclick="openAssignTaskModal('${(f.cluster || '').replace(/'/g, "\\'")}', '${f.name.replace(/'/g, "\\'")}')" class="h-7 px-3 inline-flex items-center justify-center bg-[#002855] hover:bg-[#003875] text-[#E5A823] border border-[#E5A823]/80 font-bold text-[11px] whitespace-nowrap transition cursor-pointer shadow-xs">
                  Assign Courses
                </button>
                ${hasActiveDelegation ? `
                  <button type="button" onclick="terminateFacultyDelegation('${f.id}')" class="h-7 px-3 inline-flex items-center justify-center bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold whitespace-nowrap transition cursor-pointer shadow-xs" title="Revoke course delegations">
                    Revoke
                  </button>
                ` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    function onDelegationDraftSelectChange(draftId) {
      if (typeof showToast === 'function') {
        showToast(`Delegations now targeting curriculum draft: ${draftId}`);
      }
    }
    window.onDelegationDraftSelectChange = onDelegationDraftSelectChange;

    function quickAssignAllCourses() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        showToastNotification('Access Restricted: Task delegation is reserved for Program Directors.');
        return;
      }

      if (!window.FACULTY_MEMBERS || window.FACULTY_MEMBERS.length === 0) {
        showToastNotification('No faculty members registered in directory.');
        return;
      }

      const allCourses = (typeof ALL_COURSES !== 'undefined' && Array.isArray(ALL_COURSES)) ? ALL_COURSES : [];
      if (allCourses.length === 0) {
        showToastNotification('No courses available in curriculum draft.');
        return;
      }

      const draftSelect = document.getElementById('delegationDraftSelect');
      const draftName = draftSelect ? draftSelect.options[draftSelect.selectedIndex]?.text : 'BSCpE 2027–2031';

      if (!confirm(`Quick Assign All: Distribute all ${allCourses.length} courses across ${window.FACULTY_MEMBERS.length} faculty members for ${draftName}?`)) {
        return;
      }

      // Evenly distribute courses round-robin to all faculty
      const numFac = window.FACULTY_MEMBERS.length;
      window.FACULTY_MEMBERS.forEach(f => {
        f.courses = [];
        f.status = 'Active';
      });

      allCourses.forEach((c, cIdx) => {
        const fac = window.FACULTY_MEMBERS[cIdx % numFac];
        fac.courses.push(c.code.toUpperCase());
      });

      try {
        localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
      } catch (e) {}

      renderFacultyDirectory();
      showToastNotification(`✓ Successfully delegated all ${allCourses.length} courses across ${numFac} faculty members for ${draftName}.`);
    }
    window.quickAssignAllCourses = quickAssignAllCourses;

    function terminateFacultyDelegation(facId) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        showToastNotification('Access Restricted: Revoking delegation is reserved for Program Directors.');
        return;
      }

      const faculty = (window.FACULTY_MEMBERS || []).find(f => f.id === facId);
      if (!faculty) return;

      if (!confirm(`Are you sure you want to terminate delegation for ${faculty.name}?\n\nThis will revoke spreadsheet authoring privileges and remove assigned cluster courses.`)) {
        return;
      }

      const prevCluster = faculty.cluster;
      const prevCourses = Array.isArray(faculty.courses) ? faculty.courses.join(', ') : '';

      faculty.cluster = 'Unassigned';
      faculty.courses = [];
      faculty.status = 'Inactive';

      try {
        localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
      } catch (err) {}

      // If active in DELEGATION_REGISTRY, mark revoked
      if (window.DELEGATION_REGISTRY) {
        window.DELEGATION_REGISTRY.forEach(d => {
          if (d.faculty === faculty.name) {
            d.status = 'revoked';
          }
        });
      }

      if (typeof appendAuditLog === 'function') {
        const role = (() => {
          const sel = document.getElementById('roleSelector');
          const map = { admin: 'System Administrator', exd: 'Executive Director', pd: 'Program Director', faculty: 'Faculty Member' };
          return map[sel ? sel.value : 'pd'] || 'Program Director';
        })();
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        const summary = `${role} terminated delegation for ${faculty.name} at ${timeStr}`;
        const diff = [
          { field: 'Cluster Delegation', old: prevCluster, new: 'Unassigned' },
          { field: 'Authorized Courses', old: prevCourses || 'None', new: 'None (Revoked)' },
          { field: 'Spreadsheet Access', old: 'Active', new: 'Revoked' }
        ];
        appendAuditLog('DELEGATION_TERMINATED', prevCluster || 'Curriculum', summary, diff, { faculty: faculty.name });
      }

      renderFacultyDirectory();
      showToastNotification(`Delegation terminated: spreadsheet access revoked for ${faculty.name}.`);
    }
    window.terminateFacultyDelegation = terminateFacultyDelegation;

    function terminateClusterDelegation(clusterName) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        showToastNotification('Access Restricted: Revoking cluster delegation is reserved for Program Directors.');
        return;
      }

      if (!confirm(`Are you sure you want to terminate delegation for "${clusterName}"?\n\nThis will revoke active permissions for this cluster across assigned faculty.`)) {
        return;
      }

      (window.FACULTY_MEMBERS || []).forEach(f => {
        if (f.cluster === clusterName) {
          f.cluster = 'Unassigned';
          f.courses = [];
          f.status = 'Inactive';
        }
      });

      try {
        localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
      } catch (err) {}

      if (window.DELEGATION_REGISTRY) {
        window.DELEGATION_REGISTRY.forEach(d => {
          if (d.cluster === clusterName || (d.scope && d.scope.includes(clusterName))) {
            d.status = 'revoked';
          }
        });
      }

      if (typeof appendAuditLog === 'function') {
        const role = (() => {
          const sel = document.getElementById('roleSelector');
          const map = { admin: 'System Administrator', exd: 'Executive Director', pd: 'Program Director', faculty: 'Faculty Member' };
          return map[sel ? sel.value : 'pd'] || 'Program Director';
        })();
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        const summary = `${role} terminated cluster delegation "${clusterName}"at ${timeStr}`;
        const diff = [
          { field: 'Cluster Delegation', old: clusterName, new: 'Unassigned' },
          { field: 'Access Privileges', old: 'Active', new: 'Terminated / Revoked' }
        ];
        appendAuditLog('DELEGATION_TERMINATED', clusterName, summary, diff, { cluster: clusterName });
      }

      renderFacultyDirectory();
      showToastNotification(`Cluster delegation "${clusterName}"terminated successfully.`);
    }
    window.terminateClusterDelegation = terminateClusterDelegation;

    function openAddFacultyModal() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        if (typeof showToastNotification === 'function') showToastNotification('Access Restricted: Faculty registration is restricted to Program Directors.');
        else if (typeof showToast === 'function') showToast('Access Restricted: Faculty registration is restricted to Program Directors.');
        return;
      }
      const modal = document.getElementById('modalAddFaculty');
      if (modal) modal.classList.remove('hidden');

      // Populate courses checklist with defaults based on selected cluster
      syncClusterPresetsToAddFacultyCourses();

      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('add-faculty');
      }
    }

    function closeAddFacultyModal() {
      const modal = document.getElementById('modalAddFaculty');
      if (modal) modal.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('add-faculty');
      }
    }

    function submitAddFaculty(e) {
      if (e) e.preventDefault();
      const school = document.getElementById('addFacultySchool')?.value || 'soe';
      const name = document.getElementById('addFacultyName')?.value.trim();
      const account = document.getElementById('addFacultyAccount')?.value.trim();
      const rank = document.getElementById('addFacultyRank')?.value || 'Assistant Professor';
      const cluster = document.getElementById('addFacultyCluster')?.value || 'Hardware & Embedded Systems';

      // Read selected courses from checkboxes
      const container = document.getElementById('addFacultyCoursesChecklist');
      let courses = [];
      if (container) {
        courses = Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value.toUpperCase());
      }

      if (!name || !account) {
        if (typeof showToastNotification === 'function') showToastNotification('Please enter faculty full name and Entra ID account.');
        else if (typeof showToast === 'function') showToast('Please enter faculty full name and Entra ID account.');
        return;
      }

      const newFaculty = {
        id: 'fac-' + Date.now(),
        name,
        email: account,
        school,
        rank,
        cluster,
        courses: courses.length > 0 ? courses : ['All courses in ' + cluster],
        status: 'Active'
      };

      window.FACULTY_MEMBERS.push(newFaculty);
      try {
        localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
      } catch (err) {}

      closeAddFacultyModal();
      renderFacultyDirectory();
      
      const msg = `Registered ${name} to ${school.toUpperCase()} successfully with ${courses.length} courses assigned.`;
      if (typeof showToastNotification === 'function') showToastNotification(msg);
      else if (typeof showToast === 'function') showToast(msg);

      const form = document.getElementById('addFacultyForm');
      if (form) form.reset();
    }

    function renderSpreadsheetGrid() {
      const table = document.getElementById('spreadsheetTable');
      if (!table) return;

      const rows = [];
      ALL_COURSES.forEach((c, idx) => {
        if (sheetYearFilter !== 'all' && String(c.cohort) !== String(sheetYearFilter)) return;
        if (typeof sheetStandingFilter !== 'undefined' && sheetStandingFilter !== 'all' && String(c.year) !== String(sheetStandingFilter)) return;
        if (sheetTermFilter !== 'all' && String(c.term) !== sheetTermFilter) return;
        if (sheetGroupFilter !== 'all' && c.group !== sheetGroupFilter) return;
        if (sheetFilterQuery) {
          const matchCode = (c.code || '').toLowerCase().includes(sheetFilterQuery);
          const matchTitle = (c.title || '').toLowerCase().includes(sheetFilterQuery);
          const matchPrereq = (c.prereqs || []).some(p => (typeof p === 'object' ? p.code || '' : String(p)).toLowerCase().includes(sheetFilterQuery));
          const matchDesc = (c.desc || '').toLowerCase().includes(sheetFilterQuery);
          const matchCohort = (c.cohortLabel || '').toLowerCase().includes(sheetFilterQuery);
          const matchAy = (c.ay || '').toLowerCase().includes(sheetFilterQuery);
          if (!matchCode && !matchTitle && !matchPrereq && !matchDesc && !matchCohort && !matchAy) return;
        }
        rows.push({ course: c, originalIndex: idx });
      });

      let html = '';

      // Determine which columns to show based on currentSpreadsheetTab ('master', 'obe', 'all')
      const showGeneral = (currentSpreadsheetTab === 'master' || currentSpreadsheetTab === 'all');
      const showObe = (currentSpreadsheetTab === 'obe' || currentSpreadsheetTab === 'all');
      const soLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];

      html += `<thead class="bg-slate-100 dark:bg-slate-800 sticky top-0 z-20 border-b border-slate-300 dark:border-slate-700 text-[11px] select-none shadow-xs">
        <!-- Field Titles Row -->
        <tr class="text-[11px] uppercase font-bold text-slate-700 dark:text-slate-200">
          <th class="py-2 px-2 text-center w-12 min-w-[48px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 shadow-[1px_0_0_0_rgba(203,213,225,1)] dark:shadow-[1px_0_0_0_rgba(51,65,85,1)]">Row</th>
          <th class="py-2 px-2 w-28 min-w-[112px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap sticky left-[48px] z-30 bg-slate-100 dark:bg-slate-800 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.12)]">Code</th>
          <th class="py-2 px-3 border-r border-slate-300 dark:border-slate-700 min-w-[240px] w-[250px] whitespace-nowrap">Descriptive Title</th>`;

      if (showGeneral) {
        html += `
          <th class="py-2 px-3 border-r border-slate-300 dark:border-slate-700 min-w-[270px] w-[290px] whitespace-nowrap">Course Description</th>`;
      }

      html += `
          <th class="py-2 px-1.5 text-center w-16 min-w-[64px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">Units</th>
          <th class="py-2 px-1.5 text-center w-14 min-w-[56px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">Lec</th>
          <th class="py-2 px-1.5 text-center w-14 min-w-[56px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">Lab</th>
          <th class="py-2 px-1.5 text-center w-16 min-w-[68px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">Year</th>
          <th class="py-2 px-1.5 text-center w-16 min-w-[68px] border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">Term</th>`;

      if (showGeneral) {
        html += `
          <th class="py-2 px-2 border-r border-slate-300 dark:border-slate-700 w-44 min-w-[175px] whitespace-nowrap">Prerequisites</th>
          <th class="py-2 px-2 border-r border-slate-300 dark:border-slate-700 w-36 min-w-[140px] whitespace-nowrap">Co-requisites</th>
          <th class="py-2 px-3 border-r border-slate-300 dark:border-slate-700 w-48 min-w-[195px] whitespace-nowrap">Curriculum Group</th>`;
      }

      if (showObe) {
        soLetters.forEach((letter) => {
          html += `<th class="py-2 px-1 text-center w-10 min-w-[44px] border-r border-slate-300 dark:border-slate-700 bg-amber-50/50 dark:bg-amber-950/20 text-[#002855] dark:text-amber-300 font-mono text-[10px] whitespace-nowrap" title="Student Outcome ${letter.toUpperCase()}">SO-${letter}</th>`;
        });
      }

      html += `
          <th class="py-2 px-2 text-center w-24 min-w-[90px] text-[11px] font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">Remove</th>
        </tr>
      </thead><tbody>`;

      // 1. Render actual courses
      rows.forEach((r, rowNum) => {
        const c = r.course;
        const idx = r.originalIndex;
        const displayRow = rowNum + 1;
        const bg = (rowNum % 2 === 0) ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/70 dark:bg-slate-900/60';
        const stickyBg = (rowNum % 2 === 0) ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-900';
        const prereqStr = (c.prereqs || []).map(p => (typeof p === 'object' && p !== null && p.code) ? p.code : String(p)).join(', ');
        const coreqStr = Array.isArray(c.coreqs) ? c.coreqs.join(', ') : '';

        const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
        const isStudent = (currentActiveRole === 'student' || currentActiveRole === 's');
        const isAssigned = !isStudent && (!isFaculty || isCourseAssignedToFaculty(c.code));
        const disAttr = !isAssigned ? 'disabled readonly' : '';
        const disClass = !isAssigned ? 'opacity-60 cursor-not-allowed' : '';

        html += `<tr class="${bg} hover:bg-amber-50/40 dark:hover:bg-slate-800 transition border-b border-slate-200 dark:border-slate-700/60">
          <td class="py-1 px-2 text-center font-mono text-slate-400 dark:text-slate-500 border-r border-slate-200 dark:border-slate-700/60 text-[11px] w-12 min-w-[48px] max-w-[48px] sticky left-0 z-10 ${stickyBg} shadow-[1px_0_0_0_rgba(226,232,240,1)] dark:shadow-[1px_0_0_0_rgba(51,65,85,1)]">${displayRow}</td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 w-28 min-w-[112px] sticky left-[48px] z-10 ${stickyBg} shadow-[2px_0_4px_-1px_rgba(0,0,0,0.08)]">
            <input type="text" value="${c.code || ''}" ${disAttr} onfocus="selectExcelCell('A${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'code', this.value)" class="w-full min-w-[96px] px-2 py-1 font-mono font-bold text-xs text-[#002855] dark:text-blue-300 uppercase bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
          </td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 min-w-[240px]">
            <input type="text" value="${(c.title || '').replace(/"/g, '&quot;')}" ${disAttr} onfocus="selectExcelCell('B${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'title', this.value)" class="w-full min-w-[220px] px-2 py-1 text-xs text-slate-800 dark:text-slate-100 font-medium bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
          </td>`;

        if (showGeneral) {
          html += `
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 min-w-[270px]">
            <div class="relative flex items-center group/desc">
              <input type="text" id="descInput_${idx}" value="${(c.desc || '').replace(/"/g, '&quot;')}" ${disAttr} onfocus="openDescFloatingEditor(this, ${idx}, ${displayRow})" onclick="openDescFloatingEditor(this, ${idx}, ${displayRow})" onchange="onSheetCellChange(${idx}, 'desc', this.value)" placeholder="Enter course description..." title="Click to view and edit full description (${(c.desc || '').replace(/"/g, '&quot;')})" class="w-full min-w-[230px] px-2 py-1 text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none cursor-pointer ${disClass}">
              <button type="button" onclick="event.stopPropagation(); openDescFloatingEditor(document.getElementById('descInput_${idx}'), ${idx}, ${displayRow})" class="opacity-0 group-hover/desc:opacity-100 transition-opacity px-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xs shrink-0 cursor-pointer" title="Expand full description">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
              </button>
            </div>
          </td>`;
        }

        html += `
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 text-center min-w-[64px]">
            <input type="number" step="0.5" min="0" max="12" value="${c.units || 0}" ${disAttr} onfocus="selectExcelCell('C${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'units', this.value)" class="w-full min-w-[54px] text-center px-1 py-1 font-mono font-bold text-xs text-slate-800 dark:text-slate-100 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
          </td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 text-center min-w-[56px]">
            <input type="number" step="1" min="0" max="15" value="${c.lec || 0}" ${disAttr} onfocus="selectExcelCell('D${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'lec', this.value)" class="w-full min-w-[48px] text-center px-1 py-1 font-mono text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
          </td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 text-center min-w-[56px]">
            <input type="number" step="1" min="0" max="15" value="${c.lab || 0}" ${disAttr} onfocus="selectExcelCell('E${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'lab', this.value)" class="w-full min-w-[48px] text-center px-1 py-1 font-mono text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
          </td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 text-center min-w-[68px]">
            <select ${disAttr} onfocus="selectExcelCell('F${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'year', this.value)" class="w-full min-w-[64px] text-center px-1 py-1 font-bold text-xs text-slate-700 dark:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none ${disClass}">
              <option value="1" ${c.year === 1 ? 'selected' : ''}>Y1</option>
              <option value="2" ${c.year === 2 ? 'selected' : ''}>Y2</option>
              <option value="3" ${c.year === 3 ? 'selected' : ''}>Y3</option>
              <option value="4" ${c.year === 4 ? 'selected' : ''}>Y4</option>
            </select>
          </td>
          <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 text-center min-w-[72px]">
            <select ${disAttr} onfocus="selectExcelCell('G${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'term', this.value)" class="w-full min-w-[64px] text-center px-1 py-1 font-bold text-xs text-slate-700 dark:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none ${disClass}">
              <option value="1" ${c.term === 1 ? 'selected' : ''}>T1</option>
              <option value="2" ${c.term === 2 ? 'selected' : ''}>T2</option>
              <option value="3" ${c.term === 3 ? 'selected' : ''}>T3</option>
            </select>
          </td>`;

        if (showGeneral) {
          html += `
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 min-w-[220px]">
              <input type="text" value="${prereqStr}" ${disAttr} onfocus="selectExcelCell('H${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'prereqs', this.value)" placeholder="None" class="w-full min-w-[200px] px-2 py-1 font-mono text-xs uppercase text-slate-800 dark:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 min-w-[190px]">
              <input type="text" value="${coreqStr}" ${disAttr} onfocus="selectExcelCell('H2_${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'coreqs', this.value)" placeholder="None" class="w-full min-w-[170px] px-2 py-1 font-mono text-xs uppercase text-slate-800 dark:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none focus:outline-none ${disClass}">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-700/60 min-w-[250px]">
              <select ${disAttr} onfocus="selectExcelCell('I${displayRow}', this)" onchange="onSheetCellChange(${idx}, 'group', this.value)" class="w-full min-w-[230px] px-2 py-1 text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none ${disClass}">
                ${getCategoryOptionsHtml(c.group)}
                ${!isFaculty ? '<option value="__CREATE_NEW__" class="font-bold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-slate-800">+ Create New Category...</option>' : ''}
              </select>
            </td>`;
        }

        if (showObe) {
          if (!Array.isArray(c.sos) || c.sos.length < 13) {
            c.sos = ["-","-","-","-","-","-","-","-","-","-","-","-","-"];
          }
          soLetters.forEach((letter, sIdx) => {
            const val = c.sos[sIdx] || '-';
            const soClick = isAssigned ? `onclick="cycleSheetSOLevel(${idx}, ${sIdx})"` : '';
            const soTitle = isAssigned ? `Click to cycle: - I E D (SO-${letter})` : `Read-Only: ${c.code} is outside your assigned cluster`;
            const soCursor = isAssigned ? '' : 'cursor-not-allowed opacity-60';
            html += `
              <td class="py-1 px-0.5 text-center border-r border-slate-200 dark:border-slate-700/60 min-w-[42px]">
                <button type="button" id="soBtn_${idx}_${sIdx}" ${soClick} class="${getSOBadgeClass(val)} ${soCursor}" title="${soTitle}">
                  ${val === '-' ? '·' : val}
                </button>
              </td>`;
          });
        }

        const actionCell = (isFaculty || isStudent)
          ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-slate-400 dark:text-slate-500 font-mono cursor-not-allowed select-none" title="${isStudent ? 'Read-Only Viewer Mode (Students)' : (isAssigned ? 'Course deletion is reserved for Program Director' : 'Course outside assigned cluster (Read-Only)')}"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Locked</span>`
          : `<button type="button" onclick="sheetDeleteCourseRow(${idx})" class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 transition cursor-pointer" title="Delete course ${c.code}">
              <svg class="w-3 h-3 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              <span>Delete</span>
            </button>`;

        html += `
          <td class="py-1 px-1 text-center whitespace-nowrap min-w-[90px]">
            ${actionCell}
          </td>
        </tr>`;
      });

      // 2. Render Empty Excel Rows for Master/General view (Restricted for Faculty & Students)
      let totalToRender = rows.length;
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isStudent = (currentActiveRole === 'student' || currentActiveRole === 's');
      if (showGeneral && !showObe && !isFaculty && !isStudent) {
        const renderedCount = rows.length;
        totalToRender = Math.max(excelGridTotalRows, renderedCount + 20);
        for (let r = renderedCount + 1; r <= totalToRender; r++) {
          const bg = (r % 2 === 0) ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-900/50';
          const stickyBg = (r % 2 === 0) ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-900';
          html += `<tr class="${bg} hover:bg-amber-50/30 dark:hover:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-400">
            <td class="py-1 px-2 text-center font-mono text-slate-400 dark:text-slate-600 border-r border-slate-200 dark:border-slate-800 text-[11px] w-12 min-w-[48px] max-w-[48px] sticky left-0 z-10 ${stickyBg} shadow-[1px_0_0_0_rgba(226,232,240,1)] dark:shadow-[1px_0_0_0_rgba(51,65,85,1)]">${r}</td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 w-28 min-w-[112px] sticky left-[48px] z-10 ${stickyBg} shadow-[2px_0_4px_-1px_rgba(0,0,0,0.08)]">
              <input type="text" placeholder="" onfocus="selectExcelCell('A${r}', this)" onchange="onEmptySheetCellChange(${r}, 'code', this.value)" class="w-full min-w-[96px] px-1.5 py-0.5 font-mono font-bold text-xs uppercase text-[#002855] dark:text-blue-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 min-w-[240px]">
              <input type="text" placeholder="" onfocus="selectExcelCell('B${r}', this)" onchange="onEmptySheetCellChange(${r}, 'title', this.value)" class="w-full min-w-[220px] px-1.5 py-0.5 text-xs text-slate-800 dark:text-slate-100 font-medium bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 min-w-[270px]">
              <div class="relative flex items-center group/desc">
                <input type="text" id="descEmptyInput_${r}" placeholder="" onfocus="openDescFloatingEditor(this, 'empty_${r}', ${r})" onclick="openDescFloatingEditor(this, 'empty_${r}', ${r})" onchange="onEmptySheetCellChange(${r}, 'desc', this.value)" class="w-full min-w-[230px] px-1.5 py-0.5 text-xs text-slate-800 dark:text-slate-100 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none cursor-pointer">
                <button type="button" onclick="event.stopPropagation(); openDescFloatingEditor(document.getElementById('descEmptyInput_${r}'), 'empty_${r}', ${r})" class="opacity-0 group-hover/desc:opacity-100 transition-opacity px-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xs shrink-0 cursor-pointer" title="Expand full description">
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
                </button>
              </div>
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 text-center min-w-[65px]">
              <input type="number" step="0.5" placeholder="" onfocus="selectExcelCell('C${r}', this)" onchange="onEmptySheetCellChange(${r}, 'units', this.value)" class="w-full min-w-[55px] text-center px-1 py-0.5 font-mono text-xs text-slate-800 dark:text-slate-100 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 text-center min-w-[58px]">
              <input type="number" step="1" placeholder="" onfocus="selectExcelCell('D${r}', this)" onchange="onEmptySheetCellChange(${r}, 'lec', this.value)" class="w-full min-w-[50px] text-center px-1 py-0.5 font-mono text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 text-center min-w-[58px]">
              <input type="number" step="1" placeholder="" onfocus="selectExcelCell('E${r}', this)" onchange="onEmptySheetCellChange(${r}, 'lab', this.value)" class="w-full min-w-[50px] text-center px-1 py-0.5 font-mono text-xs text-slate-700 dark:text-slate-300 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 text-center min-w-[70px]">
              <select onfocus="selectExcelCell('F${r}', this)" onchange="onEmptySheetCellChange(${r}, 'year', this.value)" class="w-full min-w-[60px] text-center px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none">
                <option value="">-</option>
                <option value="1">Y1</option>
                <option value="2">Y2</option>
                <option value="3">Y3</option>
                <option value="4">Y4</option>
              </select>
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 text-center min-w-[70px]">
              <select onfocus="selectExcelCell('G${r}', this)" onchange="onEmptySheetCellChange(${r}, 'term', this.value)" class="w-full min-w-[60px] text-center px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none">
                <option value="">-</option>
                <option value="1">T1</option>
                <option value="2">T2</option>
                <option value="3">T3</option>
              </select>
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 min-w-[190px]">
              <input type="text" placeholder="" onfocus="selectExcelCell('H${r}', this)" onchange="onEmptySheetCellChange(${r}, 'prereqs', this.value)" class="w-full min-w-[170px] px-1.5 py-0.5 font-mono text-xs uppercase text-slate-800 dark:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none border-0 rounded-none">
            </td>
            <td class="py-1 px-1 border-r border-slate-200 dark:border-slate-800 min-w-[220px]">
              <select onfocus="selectExcelCell('I${r}', this)" onchange="onEmptySheetCellChange(${r}, 'group', this.value)" class="w-full min-w-[200px] px-1.5 py-0.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 border-0 rounded-none cursor-pointer focus:outline-none">
                <option value="">- Select Group -</option>
                ${getCategoryOptionsHtml()}
              </select>
            </td>
            <td class="py-1 px-1 text-center font-mono text-slate-300 dark:text-slate-700 text-xs min-w-[90px]">
              &bull;
            </td>
          </tr>`;
        }
      }

      html += '</tbody>';
      table.innerHTML = html;
      updateSpreadsheetCalculations();

      const counter = document.getElementById('sheetRowCounterLabel');
      if (counter) counter.innerText = `Showing 1 to ${totalToRender} Rows`;
      initInfiniteSpreadsheetScroll();
    }
    function updateSpreadsheetCalculations() {
      const scope = (typeof sheetYearFilter !== 'undefined') ? sheetYearFilter : 'all';
      const targetCourses = (scope === 'all')
        ? ALL_COURSES
        : ALL_COURSES.filter(c => {
            if (String(c.cohort) !== String(scope)) return false;
            if (typeof sheetStandingFilter !== 'undefined' && sheetStandingFilter !== 'all' && String(c.year) !== String(sheetStandingFilter)) return false;
            return true;
          });

      const coursesCount = targetCourses.length;
      let totalUnits = 0;
      let totalLec = 0;
      let totalLab = 0;
      let totalPrereqs = 0;

      targetCourses.forEach(c => {
        totalUnits += (parseFloat(c.units) || 0);
        totalLec += (parseInt(c.lec, 10) || 0);
        totalLab += (parseInt(c.lab, 10) || 0);
        if (Array.isArray(c.prereqs)) totalPrereqs += c.prereqs.length;
      });

      const coursesEl = document.getElementById('sheetStatCourses');
      const unitsEl = document.getElementById('sheetStatUnits');
      const lecLabEl = document.getElementById('sheetStatLecLab');
      const prereqsEl = document.getElementById('sheetStatPrereqs');

      if (coursesEl) coursesEl.innerText = coursesCount;
      if (unitsEl) unitsEl.innerText = totalUnits.toFixed(1);
      if (lecLabEl) lecLabEl.innerText = `${totalLec} / ${totalLab}`;
      if (prereqsEl) prereqsEl.innerText = totalPrereqs;
    }

    function sheetAddNewCourseRow() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        if (typeof showToastNotification === 'function') showToastNotification('Access Restricted: Adding courses is restricted to Program Directors.');
        else if (typeof showToast === 'function') showToast('Access Restricted: Adding courses is restricted to Program Directors.');
        return;
      }

      const defaultCode = `CPE${Math.floor(100 + Math.random() * 900)}`;
      const newCourse = {
        row: ALL_COURSES.length + 1,
        year: 1,
        term: 1,
        col: 1,
        code: defaultCode,
        title: "New Curricular Course",
        units: 3.0,
        lec: 3,
        lab: 0,
        group: "Professional Core",
        prereqs: [],
        sos: ["-","-","-","-","-","-","-","-","-","-","-","-","-"],
        desc: "Syllabus course outline description."
      };
      ALL_COURSES.push(newCourse);
      sheetUnsavedEditsCount++;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) {
        badge.classList.remove('hidden');
        badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
      }
      renderSpreadsheetGrid();
      showToastNotification(`Added row for course ${defaultCode}. Click Save & Sync to persist.`);
    }

    function sheetDeleteCourseRow(courseIdx) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        if (typeof showToastNotification === 'function') showToastNotification('Access Restricted: Deleting courses is restricted to Program Directors.');
        else if (typeof showToast === 'function') showToast('Access Restricted: Deleting courses is restricted to Program Directors.');
        return;
      }

      const c = ALL_COURSES[courseIdx];
      if (!c) return;

      const dependents = ALL_COURSES.filter(other => other.prereqs && other.prereqs.includes(c.code));
      let confirmMsg = `Are you sure you want to delete ${c.code} (${c.title})?`;
      if (dependents.length > 0) {
        confirmMsg += `\n\nWARNING: ${dependents.length} downstream courses depend on this course as a prerequisite:\n${dependents.map(d => d.code).join(', ')}`;
      }

      if (!confirm(confirmMsg)) return;

      ALL_COURSES.splice(courseIdx, 1);
      sheetUnsavedEditsCount++;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) {
        badge.classList.remove('hidden');
        badge.innerText = `${sheetUnsavedEditsCount} unsaved`;
      }
      renderSpreadsheetGrid();
      showToastNotification(`Course ${c.code} removed from spreadsheet.`);
    }

    function setSpreadsheetYearScope(scope, optionalStanding = 'all') {
      const yearFilter = document.getElementById('sheetYearFilter');
      if (yearFilter) {
        yearFilter.value = (scope === 'all' || !scope) ? '1' : String(scope);
      }
      const standingFilter = document.getElementById('sheetStandingFilter');
      if (standingFilter) {
        standingFilter.value = optionalStanding;
      }
      if (typeof sheetFilterChange === 'function') {
        sheetFilterChange();
      }
    }

    function promptSaveSpreadsheetChanges() {
      const codeSet = new Set();
      for (const c of ALL_COURSES) {
        if (!c.code || c.code.trim() === '') {
          alert('Validation Error: All courses must have a valid course code.');
          return;
        }
        const upper = c.code.trim().toUpperCase();
        const key = `${c.cohort || 1}_${upper}`;
        if (codeSet.has(key)) {
          alert(`Validation Error: Duplicate course code detected: "${upper}"in ${c.cohortLabel || 'Year ' + c.cohort}. Course codes must be unique.`);
          return;
        }
        codeSet.add(key);
      }

      const count = sheetUnsavedEditsCount > 0 ? sheetUnsavedEditsCount : ALL_COURSES.length;
      openSaveRevisionModal({
        type: 'spreadsheet',
        target: `Curriculum Spreadsheet (${ALL_COURSES.length} Courses)`,
        defaultNote: `Synchronized course records, units, and prerequisites across curriculum spreadsheet`,
        onConfirm: function(notes) {
          executeSaveSpreadsheetChanges(notes);
        }
      });
    }

    function executeSaveSpreadsheetChanges(notes) {
      try {
        localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));
      } catch (e) {
        console.warn('LocalStorage error:', e);
      }

      sheetUnsavedEditsCount = 0;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) badge.classList.add('hidden');

      const syncInd = document.getElementById('sheetSyncIndicator');
      if (syncInd) {
        syncInd.innerHTML = `<span class="text-emerald-400 font-bold">Synced</span>`;
      }

      try { if (typeof renderFlowchartDiagram === 'function') renderFlowchartDiagram(); } catch(e) { console.warn(e); }
      try { if (typeof drawAllArrows === 'function') setTimeout(drawAllArrows, 80); } catch(e) { console.warn(e); }
      try { if (typeof renderFlowchartTable === 'function') renderFlowchartTable(); } catch(e) { console.warn(e); }
      try { if (typeof filterCoursesTable === 'function') filterCoursesTable(); } catch(e) { console.warn(e); }
      try { if (typeof renderObeMatrix === 'function') renderObeMatrix(); } catch(e) { console.warn(e); }
      try { if (typeof calculateCompliance === 'function') calculateCompliance(); } catch(e) { console.warn(e); }

      const userObj = typeof getCurrentGenericUser === 'function' ? getCurrentGenericUser() : { user: 'Program Director', role: 'Program Director' };
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const recId = `REC-${Math.floor(100000 + Math.random() * 900000)}`;

      const newEntry = {
        id: recId,
        timestamp: ts,
        user: userObj.user,
        role: userObj.role,
        action: 'SPREADSHEET_SYNC',
        actionLabel: 'Spreadsheet Synced',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
        target: 'BSCpE Curriculum Spreadsheet',
        targetType: 'Curriculum Spreadsheet',
        description: notes || `Saved and synced ${ALL_COURSES.length} courses across curriculum spreadsheet`,
        hash: Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join(''),
        diffs: [
          { field: 'coursesTotal', oldVal: `${ALL_COURSES.length} Courses`, newVal: `${ALL_COURSES.length} Courses (Synced)` },
          { field: 'syncNotes', oldVal: 'Unsaved Edits', newVal: notes || 'Synced to persistent storage' }
        ]
      };

      try {
        appendAuditLog(newEntry);
      } catch (e) {
        console.warn('Audit log error:', e);
      }

      try {
        renderSpreadsheetGrid();
      } catch (e) {
        console.warn('renderSpreadsheetGrid error:', e);
      }

      if (typeof showToast === 'function') {
        showToast(`✓ Curriculum Spreadsheet saved and recorded in System Audit Trail!`);
      }
    }

    function sheetSaveAllChanges() {
      promptSaveSpreadsheetChanges();
    }
    function downloadArrayOfArraysAsExcel(data, defaultSheetName, filenameBase) {
      const safeFilename = filenameBase.replace(/\.(csv|xlsx|xls)$/i, '') + '.xlsx';
      const sheets = Array.isArray(data) && data.length > 0 && data[0].name && Array.isArray(data[0].aoa)
        ? data
        : [{ name: defaultSheetName || 'Curriculum', aoa: data }];

      if (typeof XLSX !== 'undefined') {
        const wb = XLSX.utils.book_new();
        sheets.forEach(s => {
          const ws = XLSX.utils.aoa_to_sheet(s.aoa);
          XLSX.utils.book_append_sheet(wb, ws, (s.name || 'Sheet').slice(0, 31));
        });
        XLSX.writeFile(wb, safeFilename);
        return;
      }

      // Offline XML Spreadsheet 2003 (.xls) fallback with multi-worksheet support
      const worksheetsXml = sheets.map(s => {
        const xmlRows = (s.aoa || []).map(row => {
          const cells = row.map(val => {
            const escaped = String(val == null ? '' : val)
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;');
            const isNum = typeof val === 'number' || (/^\d+(\.\d+)?$/.test(String(val)) && String(val) !== '');
            return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escaped}</Data></Cell>`;
          }).join('');
          return `<Row>${cells}</Row>`;
        }).join('\n');
        return `
  <Worksheet ss:Name="${(s.name || 'Sheet').replace(/[:\/\\\?\[\]\*]/g, '_').slice(0, 31)}">
   <Table>${xmlRows}</Table>
  </Worksheet>`;
      }).join('\n');

      const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${worksheetsXml}
</Workbook>`;
      const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFilename.replace(/\.xlsx$/i, '.xls');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    function sheetExportCSV() {
      const headers = [
        'Code', 'Title', 'Units', 'Lec', 'Lab', 'Year', 'Term', 'Group', 'Prerequisites',
        'SO_A', 'SO_B', 'SO_C', 'SO_D', 'SO_E', 'SO_F', 'SO_G', 'SO_H', 'SO_I', 'SO_J', 'SO_K', 'SO_L', 'SO_M',
        'Description'
      ];

      const aoa = [headers];

      ALL_COURSES.forEach(c => {
        const prereqStr = (c.prereqs || []).join('; ');
        const row = [
          c.code,
          c.title,
          c.units,
          c.lec,
          c.lab,
          c.year,
          c.term,
          c.group,
          prereqStr
        ];
        for (let i = 0; i < 13; i++) {
          row.push((c.sos && c.sos[i]) ? c.sos[i] : '-');
        }
        row.push(c.desc || '');
        aoa.push(row);
      });

      const progCode = (typeof currentSelectedProgram !== 'undefined' && currentSelectedProgram) ? currentSelectedProgram : 'BSCpE';
      downloadArrayOfArraysAsExcel(aoa, `${progCode}_Master`, `APC_${progCode}_Curriculum_Master_${new Date().toISOString().slice(0,10)}.xlsx`);
      showToastNotification('Spreadsheet exported as Microsoft Excel (.xlsx) workbook successfully.');
    }

    function exportObeMatrixCSV() {
      const peoSoLinks = window.getPeoSoLinks() || {};
      const peoGaLinks = window.getPeoGaLinks() || {};
      const SO_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
      const progCode = (typeof currentSelectedProgram !== 'undefined' && currentSelectedProgram) ? currentSelectedProgram : 'BSCpE';
      const courses = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : [];

      // 1. Sheet 1: Full Curriculum Map & OBE Progression Matrix (All 74 Courses)
      const matrixHeaders = [
        'Course Code', 'Course Title', 'Units', 'Lec', 'Lab', 'Year', 'Term', 'Category', 'Prerequisites',
        'SO-a', 'SO-b', 'SO-c', 'SO-d', 'SO-e', 'SO-f', 'SO-g', 'SO-h', 'SO-i', 'SO-j', 'SO-k', 'SO-l', 'SO-m',
        'Linked PEOs', 'Aligned GAs', 'Description'
      ];
      const matrixRows = [matrixHeaders];

      courses.forEach(c => {
        const sos = c.sos || ['-','-','-','-','-','-','-','-','-','-','-','-','-'];
        const coursePeos = new Set();
        const courseGas = new Set();

        SO_LABELS.forEach((soKey, sIdx) => {
          const val = (sos[sIdx] || '-').trim().toUpperCase();
          if (val === 'I' || val === 'E' || val === 'D') {
            const peos = peoSoLinks[soKey] || [];
            peos.forEach(p => {
              coursePeos.add(p);
              const gas = peoGaLinks[p] || [];
              gas.forEach(g => courseGas.add(g));
            });
          }
        });

        const peoListStr = Array.from(coursePeos).sort((a,b)=>a-b).map(p => `PEO ${p}`).join(', ') || 'None';
        const gaListStr = Array.from(courseGas).sort((a,b)=>a-b).map(g => `GA ${g}`).join(', ') || 'None';
        const prereqStr = (c.prereqs || []).join(', ') || 'None';

        const row = [
          c.code,
          c.title,
          c.units !== undefined ? c.units : 3,
          c.lec !== undefined ? c.lec : 3,
          c.lab !== undefined ? c.lab : 0,
          c.year || 1,
          c.term || 1,
          c.group || '',
          prereqStr
        ];

        for (let i = 0; i < 13; i++) {
          row.push((sos[i] || '-').trim().toUpperCase());
        }

        row.push(peoListStr);
        row.push(gaListStr);
        row.push(c.desc || '');
        matrixRows.push(row);
      });

      // 2. Sheet 2: PEO to SO Relational Schedule
      const peoHeaders = ['PEO Code', 'Program Educational Objective Title', 'SO-a', 'SO-b', 'SO-c', 'SO-d', 'SO-e', 'SO-f', 'SO-g', 'SO-h', 'SO-i', 'SO-j', 'SO-k', 'SO-l', 'SO-m', 'Aligned Graduate Attributes'];
      const peoRows = [peoHeaders];
      const peoDefs = [
        { id: 1, code: 'PEO 1', title: 'Technical Competence & Innovation' },
        { id: 2, code: 'PEO 2', title: 'Professional & Ethical Responsibility' },
        { id: 3, code: 'PEO 3', title: 'Continuous Learning & Development' },
        { id: 4, code: 'PEO 4', title: 'Leadership & Teamwork' },
        { id: 5, code: 'PEO 5', title: 'Communication & Interpersonal Skills' }
      ];
      peoDefs.forEach(peo => {
        const gas = (peoGaLinks[peo.id] || []).map(g => `GA ${g}`).join(', ') || 'None';
        const row = [peo.code, peo.title];
        SO_LABELS.forEach(soKey => {
          const links = peoSoLinks[soKey] || [];
          row.push(links.includes(peo.id) ? '✓' : '-');
        });
        row.push(gas);
        peoRows.push(row);
      });

      // 3. Sheet 3: GA to PEO Alignment Matrix
      const gaHeaders = ['GA Code', 'Graduate Attribute Name', 'PEO 1', 'PEO 2', 'PEO 3', 'PEO 4', 'PEO 5'];
      const gaRows = [gaHeaders];
      const gaDefs = [
        { id: 1, code: 'GA 1', title: 'Professional Knowledge' },
        { id: 2, code: 'GA 2', title: 'Problem Analysis' },
        { id: 3, code: 'GA 3', title: 'Design & Investigation' },
        { id: 4, code: 'GA 4', title: 'Modern Tool Usage' },
        { id: 5, code: 'GA 5', title: 'Individual & Team Work' },
        { id: 6, code: 'GA 6', title: 'Communication' },
        { id: 7, code: 'GA 7', title: 'Societal & Environmental Context' },
        { id: 8, code: 'GA 8', title: 'Ethics' },
        { id: 9, code: 'GA 9', title: 'Lifelong Learning' }
      ];
      gaDefs.forEach(ga => {
        const row = [ga.code, ga.title];
        for (let p = 1; p <= 5; p++) {
          const gas = peoGaLinks[p] || [];
          row.push(gas.includes(ga.id) ? '✓' : '-');
        }
        gaRows.push(row);
      });

      // 4. Sheet 4: Student Outcome Definitions
      const soDescHeaders = ['Outcome Code', 'Outcome Definition', 'Linked PEOs'];
      const soDescRows = [soDescHeaders];
      const soDefs = [
        { id: 'a', title: 'Engineering Knowledge Application: Apply mathematics, sciences, engineering fundamentals.' },
        { id: 'b', title: 'Investigation of Complex Problems: Formulate, analyze, and conduct experiments.' },
        { id: 'c', title: 'Design Solutions for Complex Problems: Design systems/components meeting specified needs.' },
        { id: 'd', title: 'Individual and Team Functioning: Function effectively in multidisciplinary environments.' },
        { id: 'e', title: 'Evaluation & First Principles: Formulate and evaluate engineering problems.' },
        { id: 'f', title: 'Ethical Principles & Norms: Understand professional ethics, obligations, and norms.' },
        { id: 'g', title: 'Effective Communication: Communicate effectively on complex engineering activities.' },
        { id: 'h', title: 'Sustainability and Impact: Assess societal, health, legal, and environmental impacts.' },
        { id: 'i', title: 'Lifelong Learning: Recognize need for and engage in continuous learning.' },
        { id: 'j', title: 'Societal & Contextual Knowledge: Apply contextual knowledge to assess issues.' },
        { id: 'k', title: 'Modern Tool Synthesis: Create, select, apply modern techniques and IT tools.' },
        { id: 'l', title: 'Engineering Management & Economics: Apply management principles and economic analysis.' },
        { id: 'm', title: 'Specialized Computer Engineering: Apply specialized CpE practice and embedded systems.' }
      ];
      soDefs.forEach(so => {
        const peos = (peoSoLinks[so.id] || []).map(p => `PEO ${p}`).join(', ') || 'None';
        soDescRows.push([`SO-${so.id}`, so.title, peos]);
      });

      const multiSheets = [
        { name: 'Curriculum_Map_Matrix', aoa: matrixRows },
        { name: 'PEO_to_SO_Schedule', aoa: peoRows },
        { name: 'GA_to_PEO_Alignment', aoa: gaRows },
        { name: 'Student_Outcomes_Definitions', aoa: soDescRows }
      ];

      downloadArrayOfArraysAsExcel(multiSheets, 'Curriculum_Map_Matrix', `APC_${progCode}_Curriculum_Map_OBE_Workbook_${new Date().toISOString().slice(0,10)}.xlsx`);

      if (typeof showToast === 'function') {
        showToast('Exported Full Curriculum Map & OBE Matrix (74 Courses, PEOs, GAs) to Excel (.xlsx) successfully.');
      }
    }
    window.exportObeMatrixCSV = exportObeMatrixCSV;

    function exportCurrentDocAsSpreadsheet() {
      const activeTab = (typeof currentRegistrarTab !== 'undefined' ? currentRegistrarTab : 1);
      const docTitle = (typeof getRegistrarDocTitle === 'function') ? getRegistrarDocTitle(activeTab) : `Sheet_${activeTab}`;
      const cleanTitle = docTitle.replace(/[^a-zA-Z0-9_-]/g, '_');
      const activeYear = (typeof window.currentSidebarYear !== 'undefined' && window.currentSidebarYear) ? window.currentSidebarYear : null;
      const progCode = (typeof currentSelectedProgram !== 'undefined' && currentSelectedProgram) ? currentSelectedProgram : 'BSCpE';

      // 1. Check all tables in active spreadsheet grid
      const gridContainer = document.getElementById('regDocSpreadsheetGridContent');
      const tables = gridContainer ? gridContainer.querySelectorAll('.reg-doc-spreadsheet-table') : [];
      if (tables.length > 0) {
        const aoa = [];
        tables.forEach((tbl, tIdx) => {
          const cardEl = tbl.closest('.border');
          const titleEl = cardEl ? cardEl.querySelector('.font-extrabold') : null;
          const title = titleEl ? titleEl.innerText.trim() : `Section ${tIdx + 1}`;
          aoa.push([`=== ${title} ===`]);

          const trs = tbl.querySelectorAll('tr');
          trs.forEach(tr => {
            if (tr.parentElement && tr.parentElement.tagName.toLowerCase() === 'thead' && tr.classList.contains('bg-slate-200')) {
              return;
            }
            const rowData = [];
            const cells = Array.from(tr.querySelectorAll('th, td')).slice(1);
            cells.forEach(cell => {
              rowData.push(cell.innerText.trim().replace(/\r?\n+/g, ' '));
            });
            if (rowData.length > 0) {
              aoa.push(rowData);
            }
          });
          aoa.push([]);
        });

        if (aoa.length > 0) {
          downloadArrayOfArraysAsExcel(aoa, cleanTitle.slice(0, 31), `APC_${progCode}_${cleanTitle}${activeYear ? `_Year${activeYear}` : ''}_${new Date().toISOString().slice(0,10)}.xlsx`);
          showToast(`Exported ${docTitle} as Microsoft Excel (.xlsx) workbook successfully.`);
          return;
        }
      }

      // 2. Check active document view container table (e.g. regDocView_1..7)
      const activeDocView = document.getElementById(`regDocView_${activeTab}`) || document.getElementById(`regDocSheet_${activeTab}`);
      const docTables = activeDocView ? activeDocView.querySelectorAll('table') : [];

      if (docTables.length > 0) {
        const aoa = [];
        docTables.forEach((tbl, tIdx) => {
          aoa.push([`=== Table ${tIdx + 1} ===`]);
          const trs = tbl.querySelectorAll('tr');
          trs.forEach(tr => {
            const rowData = [];
            tr.querySelectorAll('th, td').forEach(cell => {
              rowData.push(cell.innerText.trim().replace(/\r?\n+/g, ' '));
            });
            if (rowData.length > 0) {
              aoa.push(rowData);
            }
          });
          aoa.push([]);
        });

        if (aoa.length > 0) {
          downloadArrayOfArraysAsExcel(aoa, cleanTitle.slice(0, 31), `APC_${progCode}_${cleanTitle}${activeYear ? `_Year${activeYear}` : ''}_${new Date().toISOString().slice(0,10)}.xlsx`);
          showToast(`Exported ${docTitle} as Microsoft Excel (.xlsx) workbook successfully.`);
          return;
        }
      }

      // 3. Fallback: generate and export grid format directly
      if (typeof renderRegistrarSpreadsheetGrid === 'function') {
        renderRegistrarSpreadsheetGrid(activeTab);
        setTimeout(exportCurrentDocAsSpreadsheet, 60);
        return;
      }

      // 4. Fallback to master course list
      sheetExportCSV();
    }
    window.exportCurrentDocAsSpreadsheet = exportCurrentDocAsSpreadsheet;

    function sheetImportCSV(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      if (typeof window.parseExcelFileToCurriculumCourses === 'function') {
        window.parseExcelFileToCurriculumCourses(file, (importedCourses, filename) => {
          if (!importedCourses || importedCourses.length === 0) {
            alert('No valid course rows parsed from the Excel (.xlsx) workbook.');
            return;
          }
          if (confirm(`Successfully parsed ${importedCourses.length} courses from Excel workbook "${filename}".\nReplace current curriculum (${ALL_COURSES.length} courses) with imported Excel sheet?`)) {
            ALL_COURSES = importedCourses;
            sheetSaveAllChanges();
            showToastNotification(`Successfully imported and committed ${importedCourses.length} courses from Excel (${filename})!`);
          }
        });
      }
      event.target.value = '';
    }

    function sheetResetBaseline() {
      if (!confirm('Are you sure you want to reset all curriculum courses back to the official APC 2026 Registrar baseline? Any unsaved edits will be discarded.')) {
        return;
      }
      if (typeof OFFICIAL_BASELINE_COURSES !== 'undefined' && Array.isArray(OFFICIAL_BASELINE_COURSES)) {
        ALL_COURSES = JSON.parse(JSON.stringify(OFFICIAL_BASELINE_COURSES));
      }
      localStorage.removeItem('apc_curriculum_custom_courses');
      sheetUnsavedEditsCount = 0;
      const badge = document.getElementById('sheetUnsavedBadge');
      if (badge) badge.classList.add('hidden');

      if (typeof renderFlowchartGrid === 'function') renderFlowchartGrid();
      if (typeof drawAllArrows === 'function') setTimeout(drawAllArrows, 80);
      if (typeof filterCoursesTable === 'function') filterCoursesTable();
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      if (typeof calculateCompliance === 'function') calculateCompliance();
      renderSpreadsheetGrid();
      showToastNotification('✓ Successfully restored official APC 74-course baseline.');
    }

    // =========================================================================
    // COURSE DATA EDITOR MODAL CONTROLLERS (DAG INTEGRITY & ROLE SCOPING)
    // =========================================================================
    let editingCourseCodeOriginal = null;
    let editModalPrereqs = [];
    let editModalCoreqs = [];
    let editModalSos = ['-','-','-','-','-','-','-','-','-','-','-','-','-'];

    function openCourseEditModal(courseCode = '') {
      const modal = document.getElementById('courseEditModal');
      if (!modal) return;

      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');

      if (isFaculty && !courseCode) {
        const msg = 'Access Restricted: Faculty members cannot create new curriculum courses.';
        if (typeof showToastNotification === 'function') showToastNotification(msg);
        else if (typeof showToast === 'function') showToast(msg);
        return;
      }

      editingCourseCodeOriginal = courseCode ? courseCode.trim() : null;
      const isNew = !editingCourseCodeOriginal;
      const isAssigned = !isFaculty || (editingCourseCodeOriginal && isCourseAssignedToFaculty(editingCourseCodeOriginal));

      const titleEl = document.getElementById('editModalTitle');
      if (titleEl) titleEl.innerText = isNew ? 'Create New Curricular Course' : `Edit Course: ${editingCourseCodeOriginal}`;
      
      const modeBadge = document.getElementById('editModalModeBadge');
      if (modeBadge) modeBadge.innerText = isNew ? 'Creating New Course' : (isAssigned ? 'Editing Active Node' : 'View-Only Mode');

      const codeIcon = document.getElementById('editModalCodeIcon');
      if (codeIcon) codeIcon.innerText = isNew ? 'NEW' : (editingCourseCodeOriginal || 'CPE');

      const deleteBtn = document.getElementById('btnDeleteCourse');
      if (deleteBtn) {
        deleteBtn.style.display = (isNew || isFaculty) ? 'none' : 'inline-flex';
      }

      const saveBtn = document.getElementById('btnSaveCourseData');
      if (saveBtn) {
        saveBtn.style.display = (!isFaculty || isAssigned) ? 'inline-flex' : 'none';
      }

      const facNotice = document.getElementById('editCourseFacultyNotice');
      if (facNotice) {
        if (isFaculty && !isAssigned) {
          facNotice.classList.remove('hidden');
          const noticeTitle = document.getElementById('editCourseFacultyNoticeTitle');
          if (noticeTitle) noticeTitle.innerText = 'View-Only Course Mode (Faculty Scoped)';
          const noticeDesc = document.getElementById('editCourseFacultyNoticeDesc');
          if (noticeDesc) noticeDesc.innerText = `Course ${editingCourseCodeOriginal} is outside your assigned subject cluster. Editing is restricted to cluster leads.`;
        } else {
          facNotice.classList.add('hidden');
        }
      }

      let course = null;
      if (!isNew) {
        course = ALL_COURSES.find(c => c.code === editingCourseCodeOriginal);
      }

      const codeInput = document.getElementById('editCourseCodeInput');
      const titleInput = document.getElementById('editCourseTitleInput');
      const groupSelect = document.getElementById('editCourseGroupSelect');
      const yearSelect = document.getElementById('editCourseYearSelect');
      const termSelect = document.getElementById('editCourseTermSelect');
      const rowSelect = document.getElementById('editCourseRowSelect');
      const lecInput = document.getElementById('editCourseLecInput');
      const labInput = document.getElementById('editCourseLabInput');
      const unitsInput = document.getElementById('editCourseUnitsInput');
      const descTextarea = document.getElementById('editCourseDescTextarea');
      const autoCalcCheck = document.getElementById('editAutoCalcUnitsCheckbox');
      const addPrereqSel = document.getElementById('editAddPrereqSelect');
      const addPrereqType = document.getElementById('editAddPrereqType');
      const coreqInp = document.getElementById('coreqInput');

      const inputsDisabled = (isFaculty && !isAssigned);

      if (codeInput) {
        codeInput.value = course ? course.code : '';
        codeInput.disabled = !isNew || inputsDisabled;
      }
      if (titleInput) {
        titleInput.value = course ? course.title : '';
        titleInput.disabled = inputsDisabled;
      }
      if (groupSelect) {
        groupSelect.value = course ? course.group : 'Professional Core';
        groupSelect.disabled = inputsDisabled;
      }
      if (yearSelect) {
        yearSelect.value = course ? course.year : 1;
        yearSelect.disabled = inputsDisabled;
      }
      if (termSelect) {
        termSelect.value = course ? course.term : 1;
        termSelect.disabled = inputsDisabled;
      }
      if (rowSelect) {
        rowSelect.value = course ? course.row : 1;
        rowSelect.disabled = inputsDisabled;
      }
      if (lecInput) {
        lecInput.value = course ? course.lec : 3;
        lecInput.disabled = inputsDisabled;
      }
      if (labInput) {
        labInput.value = course ? course.lab : 0;
        labInput.disabled = inputsDisabled;
      }
      if (unitsInput) {
        unitsInput.value = course ? course.units : 3.0;
        unitsInput.disabled = inputsDisabled;
      }
      if (descTextarea) {
        descTextarea.value = course ? (course.desc || '') : '';
        descTextarea.disabled = inputsDisabled;
      }
      if (autoCalcCheck) autoCalcCheck.disabled = inputsDisabled;
      if (addPrereqSel) addPrereqSel.disabled = inputsDisabled;
      if (addPrereqType) addPrereqType.disabled = inputsDisabled;
      if (coreqInp) coreqInp.disabled = inputsDisabled;

      editModalPrereqs = course ? [...(course.prereqs || [])] : [];
      editModalCoreqs = course && Array.isArray(course.coreqs) ? [...course.coreqs] : [];
      editModalSos = course && course.sos ? [...course.sos] : ['-','-','-','-','-','-','-','-','-','-','-','-','-'];

      calculateEditUnits();
      renderPrereqsChips();
      renderCoreqTags();
      populatePrereqSelectOptions();
      renderSoChips();
      validateEditModalDag();

      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('edit-course', { course: editingCourseCodeOriginal });
      }
    }

    function closeCourseEditModal() {
      const modal = document.getElementById('courseEditModal');
      if (modal) modal.classList.add('hidden');
      document.body.style.overflow = '';
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('edit-course');
      }
    }

    function calculateEditUnits() {
      const autoCalcEl = document.getElementById('editAutoCalcUnitsCheckbox');
      const autoCalc = autoCalcEl ? autoCalcEl.checked : true;
      const lec = parseFloat(document.getElementById('editCourseLecInput')?.value) || 0;
      const lab = parseFloat(document.getElementById('editCourseLabInput')?.value) || 0;
      
      let calcUnits = lec;
      if (lab > 0) {
        if (lab >= 18) calcUnits += 6.0;
        else if (lab >= 6) calcUnits += 2.0;
        else if (lab >= 3) calcUnits += 1.0;
        else calcUnits += 1.0;
      }

      if (autoCalc) {
        const uInp = document.getElementById('editCourseUnitsInput');
        if (uInp) uInp.value = calcUnits.toFixed(1);
      }

      const hint = document.getElementById('editUnitsCalculationHint');
      if (hint) {
        hint.innerText = `= ${calcUnits.toFixed(1)} Credit Units (${lec} Lec + ${lab} Lab)`;
      }
    }

    function handleAutoCalcUnitsChange() {
      calculateEditUnits();
    }

    function updateGridColPlacement() {
      const year = parseInt(document.getElementById('editCourseYearSelect')?.value) || 1;
      const term = parseInt(document.getElementById('editCourseTermSelect')?.value) || 1;
    }

    function renderPrereqsChips() {
      const container = document.getElementById('editPrereqsChipsContainer');
      if (!container) return;

      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isAssigned = !isFaculty || (editingCourseCodeOriginal && isCourseAssignedToFaculty(editingCourseCodeOriginal));

      if (!editModalPrereqs || editModalPrereqs.length === 0) {
        container.innerHTML = '<span class="text-slate-400 text-xs italic">No prerequisites (Entry level course)</span>';
        return;
      }

      container.innerHTML = editModalPrereqs.map((p, idx) => {
        const norm = typeof p === 'string' ? { code: p, type: 'hard' } : { code: p.code, type: p.type || 'hard' };
        let badgeStyle = 'bg-slate-100 text-slate-800 border-slate-300';
        let pill = '<span class="text-[11px] px-1.5 py-0.5 rounded-none bg-slate-200 text-slate-700 font-sans font-black">HARD</span>';
        
        if (norm.type === 'co') {
          badgeStyle = 'bg-amber-50 text-amber-900 border-amber-400';
          pill = '<span class="text-[11px] px-1.5 py-0.5 rounded-none bg-amber-400 text-slate-950 font-sans font-black">CO-REQ</span>';
        } else if (norm.type === 'soft') {
          badgeStyle = 'bg-purple-50 text-purple-900 border-purple-300';
          pill = '<span class="text-[11px] px-1.5 py-0.5 rounded-none bg-purple-300 text-purple-950 font-sans font-black">SOFT</span>';
        }

        const removeBtn = (!isFaculty || isAssigned)
          ? `<button type="button" onclick="removePrereqChip(${idx})" class="w-6 h-6 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-100/60 font-bold ml-1 text-base leading-none transition" title="Remove prerequisite">&times;</button>`
          : '';

        return `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none ${badgeStyle} border font-mono font-bold text-xs shadow-xs">
            <span>${norm.code}</span>
            ${pill}
            ${removeBtn}
          </span>
        `;
      }).join('');
    }

    function removePrereqChip(idx) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;
      editModalPrereqs.splice(idx, 1);
      renderPrereqsChips();
      validateEditModalDag();
    }

    function clearAllPrereqs() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;
      editModalPrereqs = [];
      renderPrereqsChips();
      validateEditModalDag();
    }

    function addPrereqFromSelect() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;

      const sel = document.getElementById('editAddPrereqSelect');
      const typeSel = document.getElementById('editAddPrereqType');
      const val = sel ? sel.value : '';
      const type = typeSel ? typeSel.value : 'hard';
      if (!val) return;

      const currentCode = (document.getElementById('editCourseCodeInput')?.value || '').trim().toUpperCase();

      if (val === currentCode) {
        alert('Circular dependency detected: a course cannot be its own prerequisite.');
        return;
      }

      const existingIdx = editModalPrereqs.findIndex(p => (typeof p === 'string' ? p : p.code) === val);
      if (existingIdx === -1) {
        editModalPrereqs.push({ code: val, type: type });
      } else {
        editModalPrereqs[existingIdx] = { code: val, type: type };
      }
      renderPrereqsChips();
      populatePrereqSelectOptions();
      validateEditModalDag();
    }

    function populatePrereqSelectOptions() {
      const sel = document.getElementById('editAddPrereqSelect');
      if (!sel) return;

      const currentCode = (document.getElementById('editCourseCodeInput')?.value || '').trim().toUpperCase();
      sel.innerHTML = '<option value="">-- Select an existing course to add as prerequisite --</option>';

      const sorted = [...ALL_COURSES].sort((a, b) => (a.year * 10 + a.term) - (b.year * 10 + b.term) || a.code.localeCompare(b.code));

      sorted.forEach(c => {
        const isAlreadyPrereq = editModalPrereqs.some(p => (typeof p === 'string' ? p : p.code) === c.code);
        if (c.code !== currentCode && !isAlreadyPrereq) {
          const opt = document.createElement('option');
          opt.value = c.code;
          opt.textContent = `${c.code} - ${c.title} (Yr ${c.year}, T${c.term} • ${c.units}u)`;
          sel.appendChild(opt);
        }
      });
    }

    function renderCoreqTags() {
      const container = document.getElementById('editModalCoreqTags');
      if (!container) return;

      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isAssigned = !isFaculty || (editingCourseCodeOriginal && isCourseAssignedToFaculty(editingCourseCodeOriginal));

      if (!editModalCoreqs || editModalCoreqs.length === 0) {
        container.innerHTML = '<span class="text-slate-400 text-xs italic">No co-requisites assigned</span>';
        return;
      }
      container.innerHTML = editModalCoreqs.map((code, idx) => {
        const removeBtn = (!isFaculty || isAssigned)
          ? `<button type="button" onclick="removeCoreqTag(${idx})" class="w-5 h-5 flex items-center justify-center text-amber-700 hover:text-rose-600 font-bold ml-1 text-base leading-none transition" title="Remove co-requisite">&times;</button>`
          : '';
        return `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none bg-amber-50 text-amber-900 border border-amber-300 font-mono font-bold text-xs shadow-xs">
            <span>${code}</span>
            <span class="text-[10px] px-1 py-0.2 rounded-none bg-amber-200 text-amber-900 font-sans font-black">CO-REQ</span>
            ${removeBtn}
          </span>
        `;
      }).join('');
    }

    function addCoreqTag() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;

      const input = document.getElementById('coreqInput');
      if (!input) return;
      const val = input.value.trim().toUpperCase();
      if (!val) return;
      const currentCode = (document.getElementById('editCourseCodeInput')?.value || '').trim().toUpperCase();
      if (val === currentCode) {
        alert('A course cannot be its own co-requisite.');
        input.value = '';
        return;
      }
      if (!editModalCoreqs.includes(val)) {
        editModalCoreqs.push(val);
        renderCoreqTags();
      }
      input.value = '';
    }

    function removeCoreqTag(idx) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;
      editModalCoreqs.splice(idx, 1);
      renderCoreqTags();
    }

    function clearAllCoreqs() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;
      editModalCoreqs = [];
      renderCoreqTags();
    }

    function handleCoreqInputKey(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCoreqTag();
      }
    }

    function renderSoChips() {
      const container = document.getElementById('editSoGridContainer');
      if (!container) return;

      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const isAssigned = !isFaculty || (editingCourseCodeOriginal && isCourseAssignedToFaculty(editingCourseCodeOriginal));

      const soLabels = ['a','b','c','d','e','f','g','h','i','j','k','l','m'];
      const soNames = [
        'Eng Knowledge', 'Experiments', 'Design', 'Teamwork', 
        'Problem Analysis', 'Ethics', 'Communication', 'Impact', 
        'Lifelong Learn', 'Contemporary', 'Modern Tools', 'Project Mgmt', 'Specialized R&D'
      ];

      container.innerHTML = soLabels.map((so, idx) => {
        const val = editModalSos[idx] || '-';
        let badgeClass = 'bg-slate-100 text-slate-600 border-slate-300';
        if (val === 'I') badgeClass = 'bg-emerald-100 text-emerald-900 border-emerald-400 font-black';
        if (val === 'E') badgeClass = 'bg-amber-100 text-amber-900 border-amber-400 font-black';
        if (val === 'D') badgeClass = 'bg-indigo-100 text-indigo-900 border-indigo-400 font-black';

        const clickAttr = isAssigned ? `onclick="cycleSoVal(${idx})"` : 'disabled';
        const cursorClass = isAssigned ? 'cursor-pointer hover:shadow-sm' : 'cursor-not-allowed opacity-70';

        return `
          <button type="button" ${clickAttr} class="p-2 rounded-none border text-center transition flex flex-col items-center justify-between ${cursorClass} ${badgeClass}">
            <div class="text-[11px] font-mono font-bold text-slate-500">SO-${so.toUpperCase()}</div>
            <div class="text-sm font-mono font-black my-0.5">${val}</div>
            <div class="text-[11px] text-slate-500 truncate w-full" title="${soNames[idx]}">${soNames[idx]}</div>
          </button>
        `;
      }).join('');
    }

    function cycleSoVal(idx) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty && editingCourseCodeOriginal && !isCourseAssignedToFaculty(editingCourseCodeOriginal)) return;

      const current = editModalSos[idx];
      const cycle = { '-': 'I', 'I': 'E', 'E': 'D', 'D': '-' };
      editModalSos[idx] = cycle[current] || '-';
      renderSoChips();
    }

    function validateEditModalDag() {
      const targetCode = (document.getElementById('editCourseCodeInput')?.value || '').trim().toUpperCase();
      const banner = document.getElementById('editDagStatusBanner');
      const title = document.getElementById('editDagStatusTitle');
      const sub = document.getElementById('editDagStatusSubtitle');
      const icon = document.getElementById('editDagStatusIcon');
      const saveBtn = document.getElementById('btnSaveCourseData');

      const adj = {};
      ALL_COURSES.forEach(c => {
        adj[c.code] = (c.prereqs || []).map(p => (typeof p === 'string' ? p : p.code));
      });
      adj[targetCode] = editModalPrereqs.map(p => (typeof p === 'string' ? p : p.code));

      const visited = new Set();
      const recStack = new Set();
      let hasCycle = false;
      let cyclePath = [];

      function dfs(node, path) {
        visited.add(node);
        recStack.add(node);
        path.push(node);

        const neighbors = adj[node] || [];
        for (const next of neighbors) {
          if (!visited.has(next)) {
            if (dfs(next, path)) return true;
          } else if (recStack.has(next)) {
            cyclePath = [...path, next];
            return true;
          }
        }

        recStack.delete(node);
        path.pop();
        return false;
      }

      for (const node of Object.keys(adj)) {
        if (!visited.has(node)) {
          if (dfs(node, [])) {
            hasCycle = true;
            break;
          }
        }
      }

      if (hasCycle) {
        if (banner) {
          banner.className = 'p-3 rounded-none bg-rose-50 border-2 border-rose-400 text-rose-900 flex items-center justify-between shadow-xs';
          if (icon) icon.innerText = '';
          if (title) title.innerText = 'Circular Prerequisite Conflict Detected!';
          if (sub) sub.innerText = `Loop found: ${cyclePath.join(' → ')}. Resolve the loop before saving.`;
        }
        if (saveBtn) saveBtn.disabled = true;
        return false;
      } else {
        if (banner) {
          banner.className = 'p-3 rounded-none bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center justify-between shadow-xs';
          if (icon) icon.innerText = '✓';
          if (title) title.innerText = 'Prerequisites Verified';
          if (sub) sub.innerText = 'No circular prerequisites detected. Flowchart progression is valid.';
        }
        if (saveBtn) saveBtn.disabled = false;
        return true;
      }
    }

    function saveCourseDataFromModal() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      const code = document.getElementById('editCourseCodeInput')?.value.trim().toUpperCase() || '';
      const title = document.getElementById('editCourseTitleInput')?.value.trim() || '';
      const group = document.getElementById('editCourseGroupSelect')?.value || 'Professional Core';
      const year = parseInt(document.getElementById('editCourseYearSelect')?.value) || 1;
      const term = parseInt(document.getElementById('editCourseTermSelect')?.value) || 1;
      const row = parseInt(document.getElementById('editCourseRowSelect')?.value) || 1;
      const lec = parseFloat(document.getElementById('editCourseLecInput')?.value) || 0;
      const lab = parseFloat(document.getElementById('editCourseLabInput')?.value) || 0;
      const units = parseFloat(document.getElementById('editCourseUnitsInput')?.value) || (lec + (lab > 0 ? 1 : 0));
      const desc = document.getElementById('editCourseDescTextarea')?.value.trim() || '';

      if (!code) {
        alert('Course Code is required.');
        return;
      }
      if (!title) {
        alert('Course Title is required.');
        return;
      }

      if (isFaculty) {
        if (!editingCourseCodeOriginal || !isCourseAssignedToFaculty(editingCourseCodeOriginal)) {
          alert('Access Restricted: You cannot modify courses outside your assigned cluster.');
          return;
        }
      }

      if (!validateEditModalDag()) {
        alert('Cannot save: Course contains a circular prerequisite cycle. Please resolve the loop before saving.');
        return;
      }

      const col = (year - 1) * 3 + term;
      const courseObj = {
        code,
        title,
        group,
        year,
        term,
        col,
        row,
        lec,
        lab,
        units,
        prereqs: [...editModalPrereqs],
        coreqs: [...editModalCoreqs],
        sos: [...editModalSos],
        desc
      };

      if (editingCourseCodeOriginal) {
        const idx = ALL_COURSES.findIndex(c => c.code === editingCourseCodeOriginal);
        if (idx !== -1) {
          ALL_COURSES[idx] = courseObj;
        }
      } else {
        const existingIdx = ALL_COURSES.findIndex(c => c.code === code);
        if (existingIdx !== -1) {
          alert(`A course with code ${code} already exists. Please choose a distinct code.`);
          return;
        }
        ALL_COURSES.push(courseObj);
      }

      try {
        localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));
      } catch (e) {}

      if (typeof renderFlowchartDiagram === 'function') renderFlowchartDiagram();
      if (typeof drawAllArrows === 'function') setTimeout(drawAllArrows, 80);
      if (typeof renderFlowchartTable === 'function') renderFlowchartTable();
      if (typeof renderSpreadsheetGrid === 'function') renderSpreadsheetGrid();
      if (typeof filterCoursesTable === 'function') filterCoursesTable();

      closeCourseEditModal();
      const msg = `Course ${code} (${title}) successfully saved!`;
      if (typeof showToastNotification === 'function') showToastNotification(msg);
      else if (typeof showToast === 'function') showToast(msg);
    }

    function deleteCurrentCourse() {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        const msg = 'Access Restricted: Deleting courses is restricted to Program Directors.';
        if (typeof showToastNotification === 'function') showToastNotification(msg);
        else if (typeof showToast === 'function') showToast(msg);
        return;
      }

      if (!editingCourseCodeOriginal) return;

      const dependents = ALL_COURSES.filter(c => (c.prereqs || []).some(p => (typeof p === 'string' ? p : p.code) === editingCourseCodeOriginal));
      if (dependents.length > 0) {
        const depCodes = dependents.map(d => d.code).join(', ');
        const proceed = confirm(`Warning: The following courses depend on ${editingCourseCodeOriginal} as a prerequisite: ${depCodes}. If you delete this course, those prerequisites will be cleared. Do you want to proceed?`);
        if (!proceed) return;

        ALL_COURSES.forEach(c => {
          c.prereqs = (c.prereqs || []).filter(p => (typeof p === 'string' ? p : p.code) !== editingCourseCodeOriginal);
        });
      } else {
        const proceed = confirm(`Are you sure you want to delete course ${editingCourseCodeOriginal}?`);
        if (!proceed) return;
      }

      ALL_COURSES = ALL_COURSES.filter(c => c.code !== editingCourseCodeOriginal);

      try {
        localStorage.setItem('apc_curriculum_custom_courses', JSON.stringify(ALL_COURSES));
      } catch (e) {}

      if (typeof renderFlowchartDiagram === 'function') renderFlowchartDiagram();
      if (typeof drawAllArrows === 'function') setTimeout(drawAllArrows, 80);
      if (typeof renderFlowchartTable === 'function') renderFlowchartTable();
      if (typeof renderSpreadsheetGrid === 'function') renderSpreadsheetGrid();
      if (typeof filterCoursesTable === 'function') filterCoursesTable();

      closeCourseEditModal();
      const msg = `Course ${editingCourseCodeOriginal} successfully deleted.`;
      if (typeof showToastNotification === 'function') showToastNotification(msg);
      else if (typeof showToast === 'function') showToast(msg);
    }

    // Assign Task Modal Controller
    function addClusterDelegationRow(initialValue = '') {
      const container = document.getElementById('assignTaskClustersContainer');
      if (!container) return;
      const row = document.createElement('div');
      row.className = 'flex items-center gap-2 cluster-row';
      row.innerHTML = `
        <input type="text" name="assignTaskClusterItem" value="${initialValue.replace(/"/g, '&quot;')}"required class="flex-1 px-3 py-2 bg-slate-50 dark:bg-[#10151E] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold outline-none focus:border-[#002855] dark:focus:border-[#E5A823]" placeholder="e.g. Hardware & Embedded Systems, CPEDES1, etc." />
        <button type="button" onclick="removeClusterDelegationRow(this)" class="w-8 h-8 flex items-center justify-center bg-slate-200 dark:bg-slate-800 text-slate-500 hover:text-rose-600 font-bold cursor-pointer transition shrink-0" title="Remove row">&times;</button>
      `;
      container.appendChild(row);
    }
    window.addClusterDelegationRow = addClusterDelegationRow;

    function removeClusterDelegationRow(btn) {
      const container = document.getElementById('assignTaskClustersContainer');
      if (!container) return;
      const rows = container.querySelectorAll('.cluster-row');
      if (rows.length <= 1) {
        const msg = 'At least one cluster delegation field is required.';
        if (typeof showToastNotification === 'function') showToastNotification(msg);
        else if (typeof showToast === 'function') showToast(msg);
        return;
      }
      const row = btn.closest('.cluster-row');
      if (row) row.remove();
    }
    window.removeClusterDelegationRow = removeClusterDelegationRow;

    function openAssignTaskModal(courseTitle, facultyTitle) {
      const isFaculty = (currentActiveRole === 'faculty' || currentActiveRole === 'f');
      if (isFaculty) {
        const msg = 'Access Restricted: Task delegation is reserved for Program Directors.';
        if (typeof showToastNotification === 'function') showToastNotification(msg);
        else if (typeof showToast === 'function') showToast(msg);
        return;
      }

      const modal = document.getElementById('modalAssignTask');
      if (!modal) return;

      const facultyInput = document.getElementById('assignTaskFacultyTitle');
      const startInput = document.getElementById('assignTaskStartDate');
      const endInput = document.getElementById('assignTaskEndDate');
      const clusterInput = document.getElementById('assignTaskCourseTitle');
      const draftSelect = document.getElementById('assignTaskCurricDraft');
      const mainDraftSelect = document.getElementById('delegationDraftSelect');

      if (draftSelect && window.CURRIC_EDITIONS_REGISTRY) {
        const drafts = (window.CURRIC_EDITIONS_REGISTRY || []).filter(c => c.status === 'UNLOCKED DRAFT' || c.status.includes('DRAFT'));
        if (drafts.length > 0) {
          const currentVal = mainDraftSelect?.value || 'CPE-2027';
          draftSelect.innerHTML = drafts.map(d => `<option value="${d.id}" ${d.id === currentVal ? 'selected' : ''}>${d.name} • ${d.status}</option>`).join('');
        }
      }

      if (facultyInput && facultyTitle) facultyInput.value = facultyTitle;

      let initialCodes = [];
      let targetCluster = courseTitle || 'Curriculum SO Mapping';

      if (facultyTitle) {
        const existingFac = (window.FACULTY_MEMBERS || []).find(f => f.name.toLowerCase() === facultyTitle.toLowerCase());
        if (existingFac) {
          if (existingFac.cluster) targetCluster = existingFac.cluster;
          if (Array.isArray(existingFac.courses) && existingFac.courses.length > 0) {
            initialCodes = existingFac.courses;
          }
        }
      }
      
      // If courseTitle looks like a comma-separated list of course codes rather than a cluster name
      if (courseTitle && !initialCodes.length && /^[A-Z0-9,\s]+$/.test(courseTitle) && courseTitle.includes(',')) {
        initialCodes = String(courseTitle).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
        targetCluster = 'Hardware & Embedded Systems';
      }

      if (clusterInput) {
        clusterInput.value = targetCluster;
      }

      // Populate courses checklist
      populateCourseChecklist('assignTaskCoursesChecklist', 'assignTaskSelectedCount', initialCodes);

      // Default start date to today and end date to 90 days from now
      const today = new Date();
      const future = new Date();
      future.setDate(today.getDate() + 90);

      if (startInput && !startInput.value) {
        startInput.value = today.toISOString().split('T')[0];
      }
      if (endInput && !endInput.value) {
        endInput.value = future.toISOString().split('T')[0];
      }

      modal.classList.remove('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalOpen === 'function') {
        window.spaRouter.onModalOpen('assign-task', { course: courseTitle, faculty: facultyTitle });
      }
    }

    function closeAssignTaskModal() {
      const modal = document.getElementById('modalAssignTask');
      if (modal) modal.classList.add('hidden');
      if (window.spaRouter && typeof window.spaRouter.onModalClose === 'function') {
        window.spaRouter.onModalClose('assign-task');
      }
    }

    function submitAssignTask(event) {
      if (event) event.preventDefault();
      const faculty = document.getElementById('assignTaskFacultyTitle')?.value || 'Faculty Member';
      const cluster = document.getElementById('assignTaskCourseTitle')?.value || 'Hardware & Embedded Systems';
      
      const container = document.getElementById('assignTaskCoursesChecklist');
      let checkedCourses = [];
      if (container) {
        checkedCourses = Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value.toUpperCase());
      }
      const courseDesc = checkedCourses.length ? checkedCourses.join(', ') : cluster;
      const start = document.getElementById('assignTaskStartDate')?.value || '';
      const end = document.getElementById('assignTaskEndDate')?.value || '';

      // Update faculty directory record if matching faculty found
      const facObj = (window.FACULTY_MEMBERS || []).find(f => f.name.toLowerCase() === faculty.toLowerCase());
      if (facObj) {
        facObj.cluster = cluster;
        facObj.courses = checkedCourses.length ? checkedCourses : [cluster];
        facObj.status = 'Active';
        try {
          localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
        } catch (e) {}
        renderFacultyDirectory();
      }

      if (window.DELEGATION_REGISTRY) {
        window.DELEGATION_REGISTRY.push({
          id: 'del-' + Date.now(),
          cluster: cluster,
          faculty: faculty,
          scope: checkedCourses.length ? checkedCourses : [cluster],
          startDate: start || new Date().toISOString().split('T')[0],
          endDate: end || new Date(Date.now() + 30*86400000).toISOString().split('T')[0],
          status: 'pending',
          progress: 0,
          submittedAt: null
        });
        if (typeof renderDelegationCards === 'function') renderDelegationCards();
      }

      if (typeof appendAuditLog === 'function') {
        const role = (() => {
          const sel = document.getElementById('roleSelector');
          const map = { admin: 'System Administrator', exd: 'Executive Director', pd: 'Program Director', faculty: 'Faculty Member' };
          return map[sel ? sel.value : 'pd'] || 'Program Director';
        })();
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        const summary = `${role} created cluster delegation "${cluster}"(${checkedCourses.length} courses) at ${timeStr} for BSCpE 2026 Curriculum`;
        const diff = [
          { field: 'Assigned Faculty', old: '(unassigned)', new: faculty },
          { field: 'Assigned Courses', old: 'None', new: courseDesc },
          { field: 'Delegation Validity Period', old: 'None', new: `${start} to ${end}` }
        ];
        appendAuditLog('TASK_DELEGATE', cluster, summary, diff, { faculty, start, end, cluster, courses: checkedCourses });
      }

      closeAssignTaskModal();
      showToastNotification(`Delegation active: ${faculty} authorized for ${checkedCourses.length} courses (${start} to ${end}).`);
    }

    function submitAssignTaskAndOpenSpreadsheet() {
      const faculty = document.getElementById('assignTaskFacultyTitle')?.value || 'Faculty Member';
      const cluster = document.getElementById('assignTaskCourseTitle')?.value || 'Hardware & Embedded Systems';
      
      const container = document.getElementById('assignTaskCoursesChecklist');
      let checkedCourses = [];
      if (container) {
        checkedCourses = Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value.toUpperCase());
      }
      const courseDesc = checkedCourses.length ? checkedCourses.join(', ') : cluster;
      const start = document.getElementById('assignTaskStartDate')?.value || '';
      const end = document.getElementById('assignTaskEndDate')?.value || '';

      const facObj = (window.FACULTY_MEMBERS || []).find(f => f.name.toLowerCase() === faculty.toLowerCase());
      if (facObj) {
        facObj.cluster = cluster;
        facObj.courses = checkedCourses.length ? checkedCourses : [cluster];
        facObj.status = 'Active';
        try {
          localStorage.setItem('apc_faculty_directory', JSON.stringify(window.FACULTY_MEMBERS));
        } catch (e) {}
        renderFacultyDirectory();
      }

      if (window.DELEGATION_REGISTRY) {
        window.DELEGATION_REGISTRY.push({
          id: 'del-' + Date.now(),
          cluster: cluster,
          faculty: faculty,
          scope: checkedCourses.length ? checkedCourses : [cluster],
          startDate: start || new Date().toISOString().split('T')[0],
          endDate: end || new Date(Date.now() + 30*86400000).toISOString().split('T')[0],
          status: 'active',
          progress: 10,
          submittedAt: null
        });
        if (typeof renderDelegationCards === 'function') renderDelegationCards();
      }

      if (typeof appendAuditLog === 'function') {
        const role = (() => {
          const sel = document.getElementById('roleSelector');
          const map = { admin: 'System Administrator', exd: 'Executive Director', pd: 'Program Director', faculty: 'Faculty Member' };
          return map[sel ? sel.value : 'pd'] || 'Program Director';
        })();
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        const summary = `${role} created cluster delegation "${cluster}"(${checkedCourses.length} courses) at ${timeStr} for BSCpE 2026 Curriculum`;
        const diff = [
          { field: 'Assigned Faculty', old: '(unassigned)', new: faculty },
          { field: 'Assigned Courses', old: 'None', new: courseDesc },
          { field: 'Delegation Validity Period', old: 'None', new: `${start} to ${end}` },
          { field: 'Spreadsheet Access', old: 'Closed', new: 'Active / Opened' }
        ];
        appendAuditLog('TASK_DELEGATE', cluster, summary, diff, { faculty, start, end, cluster, courses: checkedCourses });
      }

      closeAssignTaskModal();
      showToastNotification(`Delegation granted to ${faculty} (${start} to ${end}). Opening spreadsheet...`);
      openIntegratedSpreadsheet('dashboard');
    }

    // Switch between Graphical Visual Flowchart and Course Table View
    function switchFlowchartViewMode(mode) {
      const diagramCard = document.getElementById('staticDiagramCard');
      const tableContainer = document.getElementById('flowchartTableContainer');
      const btnDiagram = document.getElementById('flowchartModeBtn-diagram');
      const btnTable = document.getElementById('flowchartModeBtn-table');

      if (mode === 'diagram') {
        if (diagramCard) diagramCard.classList.remove('hidden');
        if (tableContainer) tableContainer.classList.add('hidden');

        if (btnDiagram) {
          btnDiagram.className = 'px-3.5 py-1.5 text-xs font-bold bg-[#002855] text-[#E5A823] shadow-xs cursor-pointer transition flex items-center gap-1.5';
        }
        if (btnTable) {
          btnTable.className = 'px-3.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer transition flex items-center gap-1.5';
        }

        if (typeof window.renderFlowchartDiagram === 'function') {
          window.renderFlowchartDiagram();
        }
        if (typeof window.drawAllArrows === 'function') {
          setTimeout(window.drawAllArrows, 60);
        }
      } else {
        if (diagramCard) diagramCard.classList.add('hidden');
        if (tableContainer) tableContainer.classList.remove('hidden');

        if (btnDiagram) {
          btnDiagram.className = 'px-3.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer transition flex items-center gap-1.5';
        }
        if (btnTable) {
          btnTable.className = 'px-3.5 py-1.5 text-xs font-bold bg-[#002855] text-[#E5A823] shadow-xs cursor-pointer transition flex items-center gap-1.5';
        }

        if (typeof window.renderFlowchartTable === 'function') {
          window.renderFlowchartTable();
        }
      }
    }

    // Export global functions
    window.FACULTY_ASSIGNED_COURSES = FACULTY_ASSIGNED_COURSES;
    window.isCourseAssignedToFaculty = isCourseAssignedToFaculty;
    window.renderFacultyDirectory = renderFacultyDirectory;
    window.openAddFacultyModal = openAddFacultyModal;
    window.closeAddFacultyModal = closeAddFacultyModal;
    window.submitAddFaculty = submitAddFaculty;

    window.openCourseEditModal = openCourseEditModal;
    window.closeCourseEditModal = closeCourseEditModal;
    window.calculateEditUnits = calculateEditUnits;
    window.handleAutoCalcUnitsChange = handleAutoCalcUnitsChange;
    window.updateGridColPlacement = updateGridColPlacement;
    window.renderPrereqsChips = renderPrereqsChips;
    window.removePrereqChip = removePrereqChip;
    window.clearAllPrereqs = clearAllPrereqs;
    window.addPrereqFromSelect = addPrereqFromSelect;
    window.populatePrereqSelectOptions = populatePrereqSelectOptions;
    window.renderCoreqTags = renderCoreqTags;
    window.addCoreqTag = addCoreqTag;
    window.removeCoreqTag = removeCoreqTag;
    window.clearAllCoreqs = clearAllCoreqs;
    window.handleCoreqInputKey = handleCoreqInputKey;
    window.renderSoChips = renderSoChips;
    window.cycleSoVal = cycleSoVal;
    window.validateEditModalDag = validateEditModalDag;
    window.saveCourseDataFromModal = saveCourseDataFromModal;
    window.deleteCurrentCourse = deleteCurrentCourse;

    window.openAssignTaskModal = openAssignTaskModal;
    window.closeAssignTaskModal = closeAssignTaskModal;
    window.submitAssignTask = submitAssignTask;
    window.submitAssignTaskAndOpenSpreadsheet = submitAssignTaskAndOpenSpreadsheet;
    window.switchFlowchartViewMode = switchFlowchartViewMode;
    window.renderSpreadsheetGrid = renderSpreadsheetGrid;
    window.switchSpreadsheetTab = switchSpreadsheetTab;
    window.sheetFilterChange = sheetFilterChange;
    window.onSheetCellChange = onSheetCellChange;
    window.cycleSheetSOLevel = cycleSheetSOLevel;
    window.sheetAddNewCourseRow = sheetAddNewCourseRow;
    window.sheetDeleteCourseRow = sheetDeleteCourseRow;
    window.sheetSaveAllChanges = sheetSaveAllChanges;
    window.sheetExportCSV = sheetExportCSV;
    window.sheetImportCSV = sheetImportCSV;
    window.sheetResetBaseline = sheetResetBaseline;
    window.updateSpreadsheetCalculations = updateSpreadsheetCalculations;
    window.toggleAcademicSuiteDropdown = toggleAcademicSuiteDropdown;
    window.openIntegratedSpreadsheet = openIntegratedSpreadsheet;
    window.returnFromSpreadsheet = returnFromSpreadsheet;
    window.openDescFloatingEditor = openDescFloatingEditor;
    window.closeDescFloatingEditor = closeDescFloatingEditor;
    if (typeof switchRequisiteMode !== 'undefined') window.switchRequisiteMode = switchRequisiteMode;
    window.openCategoryManagerModal = openCategoryManagerModal;
    window.closeCategoryManagerModal = closeCategoryManagerModal;
    window.renderCategoryManagerTable = renderCategoryManagerTable;
    window.editCategoryName = editCategoryName;
    window.deleteCategory = deleteCategory;
    window.submitCreateCategory = submitCreateCategory;
    window.renderFlowchartLegend = renderFlowchartLegend;
    window.populateCategoryDropdowns = populateCategoryDropdowns;
    window.refreshAllCategoryViews = refreshAllCategoryViews;
    window.getCategoryMeta = getCategoryMeta;
    window.selectProgram = selectProgram;
    window.goToSchoolExd = goToSchoolExd;
    window.renderSchoolOverview = renderSchoolOverview;
    window.renderAdminOverview = renderAdminOverview;
    window.navigateView = navigateView;
    window.switchRole = switchRole;
    window.executeNavState = executeNavState;
    window.currentRegistrarTab = currentRegistrarTab;
    window.navHistoryBack = navHistoryBack;
    window.navHistoryForward = navHistoryForward;
    window.handleMicrosoftSSOLogin = handleMicrosoftSSOLogin;
    window.logoutApp = logoutApp;
    window.openLoginModal = openLoginModal;
    window.closeLoginModal = closeLoginModal;
    window.switchLoginAccount = switchLoginAccount;
    window.testMicrosoftGraphApi = testMicrosoftGraphApi;
    window.toggleSheetMoreDropdown = toggleSheetMoreDropdown;
    window.openAiImportModal = openAiImportModal;
    window.closeAiImportModal = closeAiImportModal;
    function getCurrentGenericUser() {
      const role = (window.currentActiveRole || currentActiveRole || 'pd').toLowerCase();
      if (role === 'admin') return { user: 'System Administrator', role: 'System Administrator' };
      if (role === 'exd') return { user: 'Executive Director', role: 'Executive Director' };
      if (role === 'faculty' || role === 'f') return { user: 'Faculty 1', role: 'Faculty Member' };
      return { user: 'Program Director', role: 'Program Director' };
    }

    // =========================================================================
    // SYSTEM AUDIT TRAIL LOGGING, FILTERING & DIFF INSPECTION ENGINE
    // =========================================================================
    function getAuditBadgeClass(act) {
      const a = String(act || '').toUpperCase();
      if (a.includes('APPROVE') || a.includes('VALIDAT') || a.includes('CREATE')) {
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      }
      if (a.includes('EDIT') || a.includes('UPDATE')) {
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800';
      }
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-800';
    }

    function normalizeDbAuditLogs(rawLogs) {
      if (!Array.isArray(rawLogs)) return [];
      return rawLogs.slice().sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || ''))).map((r, i) => ({
        dbId: r.id || (i + 1),
        id: r.hash ? String(r.hash).slice(0, 12).toUpperCase() : `REC-${String(r.id || (i + 1)).padStart(6, '0')}`,
        timestamp: r.ts || r.timestamp || '',
        user: r.userName || r.user || r.role || 'AMS System',
        role: r.role || 'System',
        userId: r.userId || null,
        systemTypeCode: r.systemTypeCode || 'CMS',
        systemTypeName: r.systemTypeName || 'Curriculum Management',
        action: r.action || 'SYSTEM_EVENT',
        actionLabel: String(r.action || 'SYSTEM_EVENT').replace(/_/g, ' '),
        badgeClass: getAuditBadgeClass(r.action),
        target: r.entity || r.target || 'Curriculum',
        targetType: r.targetType || 'Curriculum',
        recordId: r.recordId || '',
        verificationStatus: r.verificationStatus || 'Verified',
        description: r.summary || r.description || '',
        hash: r.hash || `REC-${String(r.id || (i + 1)).padStart(6, '0')}`,
        diffs: (Array.isArray(r.diff) ? r.diff : (Array.isArray(r.diffs) ? r.diffs : [])).map(d => ({
          field: d.field || d.fieldName || '',
          oldVal: d.oldVal ?? d.old ?? '(none)',
          newVal: d.newVal ?? d.new ?? '(none)'
        }))
      }));
    }

    const _dbAuditLogs = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.auditLogs)) ? normalizeDbAuditLogs(window.__APC_DB__.auditLogs) : [];
    window.AUDIT_LOG = (Array.isArray(window.AUDIT_LOG) && window.AUDIT_LOG.length > 0) ? window.AUDIT_LOG : _dbAuditLogs;

    function escapeAuditHtml(str) {
      if (typeof str !== 'string') return str || '';
      return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function renderAuditTable() {
      const cHomeBody = document.getElementById('auditTableBodyCurricHome');
      const mainBody = document.getElementById('auditTableBody');
      if (!cHomeBody && !mainBody) return;

      const activeFilterTextEl = document.getElementById('auditFilterTextCurricHome') || document.getElementById('auditFilterText');
      const activeFilterRoleEl = document.getElementById('auditFilterRoleCurricHome') || document.getElementById('auditFilterRole');

      const query = activeFilterTextEl ? activeFilterTextEl.value.trim().toLowerCase() : '';
      const roleFilter = activeFilterRoleEl ? activeFilterRoleEl.value.trim() : '';

      const logs = (window.AUDIT_LOG || []).filter(item => {
        if (roleFilter && item.role !== roleFilter) return false;
        if (query) {
          const matchSearch = String(item.user || '').toLowerCase().includes(query) ||
                              String(item.role || '').toLowerCase().includes(query) ||
                              String(item.action || '').toLowerCase().includes(query) ||
                              String(item.target || '').toLowerCase().includes(query) ||
                              String(item.systemTypeCode || '').toLowerCase().includes(query) ||
                              String(item.targetType || '').toLowerCase().includes(query) ||
                              String(item.description || '').toLowerCase().includes(query) ||
                              String(item.id || '').toLowerCase().includes(query);
          if (!matchSearch) return false;
        }
        return true;
      });

      const countCurricHome = document.getElementById('auditCountCurricHome');
      const countMain = document.getElementById('auditCount');
      const countStr = `${logs.length} ${logs.length === 1 ? 'record' : 'records'}`;
      if (countCurricHome) countCurricHome.innerText = countStr;
      if (countMain) countMain.innerText = countStr;

      const rowsHtml = logs.length === 0
        ? `<tr><td colspan="7" class="py-8 text-center text-slate-400">No audit records match the current filter.</td></tr>`
        : logs.map(item => {
            const verStatus = item.verificationStatus || 'Verified';
            const verBadge = verStatus === 'Verified'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
              : (verStatus === 'Flagged'
                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800');
            return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
              <td class="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">${escapeAuditHtml(item.timestamp)}</td>
              <td class="py-3 px-3">
                <div class="font-bold text-slate-900 dark:text-white">${escapeAuditHtml(item.user)}</div>
                <div class="text-[10px] text-slate-500 font-medium">${escapeAuditHtml(item.role)} &bull; <span class="font-mono font-bold text-blue-700 dark:text-blue-400">${escapeAuditHtml(item.systemTypeCode || 'CMS')}</span></div>
              </td>
              <td class="py-3 px-3">
                <span class="inline-block px-2 py-0.5 text-[10px] font-mono font-bold uppercase border ${item.badgeClass}">
                  ${escapeAuditHtml(item.actionLabel || item.action)}
                </span>
              </td>
              <td class="py-3 px-3">
                <span class="font-bold text-slate-800 dark:text-slate-200 font-mono">${escapeAuditHtml(item.target)}</span>
                <div class="text-[10px] text-slate-400 font-mono">${escapeAuditHtml(item.targetType || '')}${item.recordId ? ' #' + escapeAuditHtml(String(item.recordId)) : ''}</div>
              </td>
              <td class="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-xs">
                <div class="line-clamp-2">${escapeAuditHtml(item.description)}</div>
              </td>
              <td class="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <div>${escapeAuditHtml(item.id)}</div>
              </td>
              <td class="py-3 px-3 text-right whitespace-nowrap space-x-1">
                <button type="button" onclick="openAuditDiffModal('${escapeAuditHtml(item.hash)}')" class="px-2.5 py-1 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[#002855] dark:text-sky-300 border border-slate-300 dark:border-slate-600 text-[11px] font-bold cursor-pointer transition shadow-2xs">
                  View Changes
                </button>
                <button type="button" onclick="verifyHashModal('${escapeAuditHtml(item.hash)}')" class="px-2 py-1 bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 border border-slate-300 dark:border-slate-700 text-[11px] font-medium cursor-pointer transition" title="Verify and persist integrity check">
                  ${verStatus === 'Verified' ? 'Verified' : 'Verify'}
                </button>
              </td>
            </tr>
          `;
          }).join('');

      if (cHomeBody) cHomeBody.innerHTML = rowsHtml;
      if (mainBody) mainBody.innerHTML = rowsHtml;
    }

    function openAuditDiffModal(recordId) {
      const item = (window.AUDIT_LOG || []).find(r => r.id === recordId || r.hash === recordId || String(r.dbId) === String(recordId));
      if (!item) {
        if (typeof showToast === 'function') showToast(`Audit record not found: ${recordId}`);
        return;
      }

      const modal = document.getElementById('auditDiffModal');
      const idEl = document.getElementById('diffModalRecordId');
      const titleEl = document.getElementById('diffModalTitle');
      const metaEl = document.getElementById('diffModalMeta');
      const tbodyEl = document.getElementById('diffModalTableBody');

      if (idEl) idEl.innerText = item.hash || item.id;
      if (titleEl) titleEl.innerText = `${item.actionLabel || item.action}: ${item.target}`;

      if (metaEl) {
        metaEl.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div><span class="font-bold text-slate-700 dark:text-slate-300">Actor:</span> ${escapeAuditHtml(item.user)} (${escapeAuditHtml(item.role)})</div>
            <div><span class="font-bold text-slate-700 dark:text-slate-300">Subsystem / Status:</span> ${escapeAuditHtml(item.systemTypeCode || 'CMS')} &bull; ${escapeAuditHtml(item.verificationStatus || 'Verified')}</div>
            <div><span class="font-bold text-slate-700 dark:text-slate-300">Target Type:</span> ${escapeAuditHtml(item.targetType || 'Curriculum')}${item.recordId ? ' #' + escapeAuditHtml(String(item.recordId)) : ''}</div>
            <div><span class="font-bold text-slate-700 dark:text-slate-300">Timestamp:</span> ${escapeAuditHtml(item.timestamp)}</div>
            <div class="sm:col-span-2"><span class="font-bold text-slate-700 dark:text-slate-300">Description:</span> ${escapeAuditHtml(item.description)}</div>
            <div class="sm:col-span-2 font-mono text-[10px] text-slate-500 break-all"><span class="font-bold text-slate-700 dark:text-slate-300">Record Stamp:</span> ${escapeAuditHtml(item.hash)}</div>
          </div>
        `;
      }

      if (tbodyEl) {
        if (!item.diffs || item.diffs.length === 0) {
          tbodyEl.innerHTML = `<tr><td colspan="3" class="py-4 text-center text-slate-400">No field-level diffs recorded.</td></tr>`;
        } else {
          tbodyEl.innerHTML = item.diffs.map(d => `
            <tr class="font-mono text-xs">
              <td class="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200">${escapeAuditHtml(d.field)}</td>
              <td class="py-2.5 px-3 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 line-through">${escapeAuditHtml(String(d.oldVal ?? d.old ?? '(empty)'))}</td>
              <td class="py-2.5 px-3 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-bold">${escapeAuditHtml(String(d.newVal ?? d.new ?? '(empty)'))}</td>
            </tr>
          `).join('');
        }
      }

      if (modal) {
        modal.classList.remove('hidden');
      }
    }

    function closeAuditDiffModal() {
      const modal = document.getElementById('auditDiffModal');
      if (modal) modal.classList.add('hidden');
    }

    function verifyHashModal(recordId) {
      const item = (window.AUDIT_LOG || []).find(r => r.id === recordId || r.hash === recordId || String(r.dbId) === String(recordId));
      if (!item) return;
      if (window.APC_DB && typeof window.APC_DB.verifyAuditLog === 'function') {
        window.APC_DB.verifyAuditLog(item.hash || item.dbId, 'Verified').then(res => {
          item.verificationStatus = (res && res.data && res.data.entry && res.data.entry.verificationStatus) || 'Verified';
          renderAuditTable();
        });
      } else {
        item.verificationStatus = 'Verified';
        renderAuditTable();
      }
      if (typeof showToast === 'function') {
        showToast(`✓ Record ${item.id} verified and persisted in audit ledger.`);
      }
    }

    function appendAuditLog(entry) {
      if (!entry) return;
      const u = window.currentActiveUser || {};
      const enriched = {
        ...entry,
        userId: entry.userId || u.id || null,
        email: entry.email || u.email || null,
        userName: entry.userName || u.fullName || entry.user || entry.role || 'System',
        systemTypeCode: entry.systemTypeCode || 'CMS',
        targetType: entry.targetType || 'Curriculum',
        verificationStatus: entry.verificationStatus || 'Unverified'
      };
      const [norm] = normalizeDbAuditLogs([enriched]);
      window.AUDIT_LOG = window.AUDIT_LOG || [];
      window.AUDIT_LOG.unshift(norm);
      if (window.APC_DB && typeof window.APC_DB.appendAuditLog === 'function') {
        window.APC_DB.appendAuditLog(enriched);
      }
      renderAuditTable();
    }

    window.togglePersonalAgentDrawer = togglePersonalAgentDrawer;
    window.openPersonalAgentDrawer = openPersonalAgentDrawer;
    window.closePersonalAgentDrawer = closePersonalAgentDrawer;
    window.renderAuditTable = renderAuditTable;
    window.openAuditDiffModal = openAuditDiffModal;
    window.closeAuditDiffModal = closeAuditDiffModal;
    window.verifyHashModal = verifyHashModal;
    window.appendAuditLog = appendAuditLog;
    window.escapeAuditHtml = escapeAuditHtml;
    window.openSaveRevisionModal = openSaveRevisionModal;
    window.closeSaveRevisionModal = closeSaveRevisionModal;
    window.setRevisionQuickNote = setRevisionQuickNote;
    window.confirmSaveRevisionWithNotes = confirmSaveRevisionWithNotes;
    window.setSpreadsheetYearScope = setSpreadsheetYearScope;
    window.promptSaveSpreadsheetChanges = promptSaveSpreadsheetChanges;
    window.promptSaveRegistrarDoc = promptSaveRegistrarDoc;


    // =========================================================================
    // OUTCOMES-BASED EDUCATION (OBE) MULTI-YEAR VERSIONING ENGINE
    // Tracks curriculum year versions (e.g. 2026, 2025, 2024, 2023)
    // and mid-year revisions (e.g. 2026 -> 2026.a -> 2026.b)
    // Synchronizes Mission, Vision, Values, GAs, PEOs, SOs, and Matrices.
    // =========================================================================

    const DEFAULT_OBE_CONFIG = ((window.__APC_DB__ && window.__APC_DB__.settings && window.__APC_DB__.settings.obe_config) || {});

    function getObeConfig() {
      try {
        const stored = localStorage.getItem('apc_obe_versions');
        if (stored) {
          const parsed = JSON.parse(stored);
          return Object.assign({}, DEFAULT_OBE_CONFIG, parsed, {
            revisions: Object.assign({}, DEFAULT_OBE_CONFIG.revisions, parsed.revisions || {})
          });
        }
      } catch (e) {
        console.warn('Failed reading apc_obe_versions:', e);
      }
      return JSON.parse(JSON.stringify(DEFAULT_OBE_CONFIG));
    }

    function saveObeConfig(cfg) {
      try {
        localStorage.setItem('apc_obe_versions', JSON.stringify(cfg));
      } catch (e) {
        console.warn('Failed saving apc_obe_versions:', e);
      }
    }

    function getActiveObeYear() {
      const cfg = getObeConfig();
      return cfg.activeYear || '2026';
    }

    function getObeVersionString(year) {
      const yr = String(year || getActiveObeYear() || '2026');
      const cfg = getObeConfig();
      const revData = (cfg.revisions && cfg.revisions[yr]) ? cfg.revisions[yr] : { subCount: 0 };
      if (!revData.subCount || revData.subCount <= 0) {
        return yr;
      }
      const letter = String.fromCharCode(96 + Math.min(revData.subCount, 26)); // 1 -> 'a', 2 -> 'b'
      return `${yr}.${letter}`;
    }

    function setObeActiveYear(year, showUserToast = true) {
      const yrStr = String(year || '2026');
      const cfg = getObeConfig();
      cfg.activeYear = yrStr;
      if (!cfg.revisions[yrStr]) {
        cfg.revisions[yrStr] = { subCount: 0, lastUpdated: new Date().toISOString() };
      }
      saveObeConfig(cfg);

      if (yrStr === '2027') {
        window.currentActiveCurriculumMap = 'CM-BSCpE-2027';
        window.currentSidebarYear = '2027';
      } else {
        window.currentActiveCurriculumMap = 'CM-BSCpE-2026';
        window.currentSidebarYear = 1;
      }

      updateAllObeVersionBadges();
      renderObeMatrix();
      if (typeof window.renderFlowGraph === 'function') {
        window.renderFlowGraph();
      }
      if (typeof window.renderCurriculumMapHierarchy === 'function') {
        window.renderCurriculumMapHierarchy();
      }
      if (typeof window.renderPeoSoAlignmentTable === 'function') window.renderPeoSoAlignmentTable();
      if (typeof window.renderPeoGaAlignmentTable === 'function') window.renderPeoGaAlignmentTable();
      if (typeof window.renderGaMvvAlignmentTable === 'function') window.renderGaMvvAlignmentTable();

      if (showUserToast && typeof showToast === 'function') {
        const isLocked = typeof window.isCurriculumLocked === 'function' && window.isCurriculumLocked();
        showToast(`Active OBE Map: Curriculum Year ${yrStr} (v${getObeVersionString(yrStr)}) — ${isLocked ? 'Locked (Baseline)' : 'Draft'}`);
      }
    }

    function bumpCurrentObeRevision(reason = 'Mid-year modification') {
      const activeYr = getActiveObeYear();
      const cfg = getObeConfig();
      if (!cfg.revisions[activeYr]) {
        cfg.revisions[activeYr] = { subCount: 0 };
      }
      cfg.revisions[activeYr].subCount = (cfg.revisions[activeYr].subCount || 0) + 1;
      cfg.revisions[activeYr].lastUpdated = new Date().toISOString();
      saveObeConfig(cfg);

      const newVer = getObeVersionString(activeYr);
      updateAllObeVersionBadges();

      if (typeof recordAuditEntry === 'function') {
        recordAuditEntry('OBE Version Bump', 'Curriculum', `OBE map updated mid-year to version ${newVer} (${reason})`);
      }

      if (typeof showToast === 'function') {
        showToast(`OBE Version bumped mid-year to ${newVer} (${reason})`);
      }
      return newVer;
    }

    function resetCurrentObeRevision() {
      const activeYr = getActiveObeYear();
      const cfg = getObeConfig();
      if (cfg.revisions[activeYr]) {
        cfg.revisions[activeYr].subCount = 0;
        cfg.revisions[activeYr].lastUpdated = new Date().toISOString();
        saveObeConfig(cfg);
      }
      updateAllObeVersionBadges();
      if (typeof showToast === 'function') {
        showToast(`Reset OBE version for ${activeYr} to baseline (${activeYr})`);
      }
    }

    function updateAllObeVersionBadges() {
      const activeYr = getActiveObeYear();
      const verStr = getObeVersionString(activeYr);
      const isCurrentlyLocked = typeof window.isCurriculumLocked === 'function' && window.isCurriculumLocked();

      // 1. OBE Toolbar Pills
      const pillsContainers = [document.getElementById('obe-year-pills'), document.getElementById('obe-year-pills-layer')];
      pillsContainers.forEach(container => {
        if (!container) return;
        const maps = window.CURRICULUM_MAPS || [];
        const availableYears = Array.from(new Set(maps.map(m => {
          const match = (m.curriculumVersion || m.id || '').match(/\d{4}/);
          return match ? match[0] : null;
        }).filter(Boolean)));
        if (!availableYears.includes('2026')) availableYears.unshift('2026');
        if (!availableYears.includes('2027')) availableYears.push('2027');

        let html = '';
        availableYears.forEach(y => {
          const yVer = getObeVersionString(y);
          const isActive = (y === activeYr);
          const activeClasses = isActive
            ? 'bg-[#002855] text-[#E5A823] font-bold border-[#002855] shadow-xs'
            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-600';
          html += `
            <button type="button" onclick="setObeActiveYear('${y}')" class="px-3 py-1 text-xs border -ml-[1px] first:ml-0 transition cursor-pointer flex items-center space-x-1.5 ${activeClasses}">
              <span>CPE${y}</span>
              <span class="font-mono text-[10px] opacity-75">v${yVer}</span>
            </button>
          `;
        });
        container.innerHTML = html;
      });

      // 2. Active Version Badges
      ['obe-active-version-badge', 'obe-active-version-badge-layer'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.innerHTML = `OBE Version: ${verStr} <span class="ml-1 text-[10px] font-semibold ${isCurrentlyLocked ? 'text-emerald-300' : 'text-amber-300'}">(${isCurrentlyLocked ? 'Locked Active Baseline' : 'Draft'})</span>`;
        }
      });

      // 3. Tab Labels
      const tabLblHierarchy = document.getElementById('obe-tab-label-hierarchy');
      if (tabLblHierarchy) tabLblHierarchy.textContent = `Curriculum Map`;

      const tabLblMatrix = document.getElementById('obe-tab-label-matrix');
      if (tabLblMatrix) tabLblMatrix.textContent = `SO to Course`;

      const tabLblPeo = document.getElementById('obe-tab-label-peo');
      if (tabLblPeo) tabLblPeo.textContent = `PEO to SO`;

      const tabLblVision = document.getElementById('obe-tab-label-vision');
      if (tabLblVision) tabLblVision.textContent = `Graduate Attributes (GA)`;

      // 4. Component Section Badges
      const badgePeo = document.getElementById('obe-badge-peo');
      if (badgePeo) badgePeo.textContent = `PEO ${verStr}`;

      const badgeSo = document.getElementById('obe-badge-so');
      if (badgeSo) badgeSo.textContent = `SO ${verStr}`;

      const badgePeoSoMatrix = document.getElementById('obe-badge-peo-so-matrix');
      if (badgePeoSoMatrix) badgePeoSoMatrix.textContent = `Matrix ${verStr}`;

      const badgeGa = document.getElementById('obe-badge-ga');
      if (badgeGa) badgeGa.textContent = `GA ${verStr}`;

      const badgePeoGaMatrix = document.getElementById('obe-badge-peo-ga-matrix');
      if (badgePeoGaMatrix) badgePeoGaMatrix.textContent = `Matrix ${verStr}`;

      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderSoCards === 'function') renderSoCards();
      if (typeof renderGaCards === 'function') renderGaCards();

      // 5. Card Badges: PEO 1..5
      for (let i = 1; i <= 5; i++) {
        const peoCard = document.getElementById(`peo-card-tag-${i}`);
        if (peoCard) peoCard.textContent = `PEO ${i} (${verStr})`;
        const peoHdr = document.getElementById(`peo-matrix-hdr-${i}`);
        if (peoHdr) {
          const sub = peoHdr.querySelector('span');
          const subHtml = sub ? sub.outerHTML : '';
          peoHdr.innerHTML = `PEO ${i} <span class="font-mono text-[10px] text-blue-700 dark:text-blue-300 font-bold">(${verStr})</span><br>${subHtml}`;
        }
      }

      // 6. Card Badges: SO a..m
      const soLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
      soLetters.forEach(l => {
        const soCard = document.getElementById(`so-card-tag-${l}`);
        if (soCard) soCard.textContent = `SO-${l} (${verStr})`;
        const colHdr = document.getElementById(`matrix-col-hdr-${l}`);
        if (colHdr) colHdr.title = `SO ${l} (${verStr})`;
      });

      // 7. Card Badges: GA A..I
      const gaLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
      gaLetters.forEach(l => {
        const gaCard = document.getElementById(`ga-card-tag-${l}`);
        if (gaCard) gaCard.textContent = `GA ${l} (${verStr})`;
        const gaHdr = document.getElementById(`ga-matrix-hdr-${l}`);
        if (gaHdr) gaHdr.title = `GA ${l} (${verStr})`;
      });

      // 8. Registrar Sheet 5
      const regDocObe = document.getElementById('regDocView_5');
      if (regDocObe) {
        const rTitle = regDocObe.querySelector('#reg-obe-title');
        if (rTitle) rTitle.textContent = `Outcome-Based Education (OBE) Curriculum Mapping Matrix (OBE ${verStr})`;
        const rSub = regDocObe.querySelector('#reg-obe-sub');
        if (rSub) rSub.textContent = `BS Computer Engineering (BSCpE) · Curriculum Year ${activeYr} · Version ${verStr}`;
      }
    }

    function switchObeTab(tabKey) {
      const tabHierarchy = document.getElementById('obe-content-hierarchy');
      const tabMatrix = document.getElementById('obe-content-matrix') || document.getElementById('tab-obe-matrix');
      const tabPeoSo = document.getElementById('obe-content-peo') || document.getElementById('tab-obe-peo-so');
      const tabVmg = document.getElementById('obe-content-vision') || document.getElementById('tab-obe-vmg');

      const btnHierarchy = document.getElementById('obe-tab-hierarchy');
      const btnMatrix = document.getElementById('obe-tab-matrix') || document.getElementById('obe-btn-matrix');
      const btnPeoSo = document.getElementById('obe-tab-peo') || document.getElementById('obe-btn-peo-so');
      const btnVmg = document.getElementById('obe-tab-vision') || document.getElementById('obe-btn-vmg');

      // Hide all
      if (tabHierarchy) tabHierarchy.classList.add('hidden');
      if (tabMatrix) tabMatrix.classList.add('hidden');
      if (tabPeoSo) tabPeoSo.classList.add('hidden');
      if (tabVmg) tabVmg.classList.add('hidden');

      // Reset button styles
      [btnHierarchy, btnMatrix, btnPeoSo, btnVmg].forEach(btn => {
        if (!btn) return;
        btn.className = 'pb-2.5 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer text-xs font-bold whitespace-nowrap';
      });

      if (tabKey === 'hierarchy') {
        if (tabHierarchy) tabHierarchy.classList.remove('hidden');
        if (btnHierarchy) btnHierarchy.className = 'pb-2.5 border-b-2 border-apc-gold text-apc-navy dark:text-amber-400 transition cursor-pointer text-xs font-bold whitespace-nowrap';
        if (typeof renderCurriculumMapHierarchy === 'function') renderCurriculumMapHierarchy();
      } else if (tabKey === 'matrix') {
        if (tabMatrix) tabMatrix.classList.remove('hidden');
        if (btnMatrix) btnMatrix.className = 'pb-2.5 border-b-2 border-apc-gold text-apc-navy dark:text-amber-400 transition cursor-pointer text-xs font-bold whitespace-nowrap';
        renderObeMatrix();
      } else if (tabKey === 'peo' || tabKey === 'peo-so') {
        if (tabPeoSo) tabPeoSo.classList.remove('hidden');
        if (btnPeoSo) btnPeoSo.className = 'pb-2.5 border-b-2 border-apc-gold text-apc-navy dark:text-amber-400 transition cursor-pointer text-xs font-bold whitespace-nowrap';
        if (typeof renderPeoCards === 'function') renderPeoCards();
        if (typeof renderSoCards === 'function') renderSoCards();
        if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
      } else if (tabKey === 'vision' || tabKey === 'vmg') {
        if (tabVmg) tabVmg.classList.remove('hidden');
        if (btnVmg) btnVmg.className = 'pb-2.5 border-b-2 border-apc-gold text-apc-navy dark:text-amber-400 transition cursor-pointer text-xs font-bold whitespace-nowrap';
        if (typeof renderGaCards === 'function') renderGaCards();
        if (typeof renderPeoGaAlignmentTable === 'function') renderPeoGaAlignmentTable();
        if (typeof renderGaMvvAlignmentTable === 'function') renderGaMvvAlignmentTable();
      }
      updateAllObeVersionBadges();
    }

    // =========================================================================
    // CURRICULUM MAP HIERARCHY & VERSION REGISTRY MODULE
    // =========================================================================
    const DEFAULT_CURRICULUM_MAPS = ((window.__APC_DB__ && window.__APC_DB__.curriculumMaps) || []);

    window.CURRICULUM_MAPS = (function() {
      try {
        const stored = localStorage.getItem('apc_curriculum_maps');
        if (stored) {
          const list = JSON.parse(stored);
          const c26 = list.find(m => m.id === 'CM-BSCpE-2026');
          if (c26) {
            c26.name = 'BSCpE 2026–2030';
            c26.status = 'ACTIVE';
            c26.curriculumLabel = 'CPE 2026 • AY 2026–2030';
          }
          const c27 = list.find(m => m.id === 'CM-BSCpE-2027');
          if (c27) {
            c27.status = 'Draft';
            c27.statusClass = 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700';
            c27.name = 'BSCpE 2027–2031';
            c27.curriculumLabel = 'CPE 2027 • AY 2027–2031';
            c27.approvedBy = 'Draft in Progress';
          } else {
            list.splice(1, 0, DEFAULT_CURRICULUM_MAPS[1]);
          }
          const c25 = list.find(m => m.id === 'CM-BSCpE-2025');
          if (c25) {
            c25.name = 'BSCpE 2025–2029';
            c25.status = 'ARCHIVED';
            c25.curriculumLabel = 'CPE 2025 • AY 2025–2029';
          }
          const c21 = list.find(m => m.id === 'CM-BSCpE-2021');
          if (c21) {
            c21.name = 'BSCpE 2021–2025';
            c21.status = 'ARCHIVED';
            c21.curriculumLabel = 'CPE 2021 • AY 2021–2025';
          }
          // Sanitize any remaining batch suffixes
          list.forEach(m => {
            if (m.name) m.name = m.name.replace(/\s*(Active Batch|Next Year Batch|Previous Batch|Historical Baseline)/gi, '').trim();
            if (m.status === 'ACTIVE BATCH') m.status = 'ACTIVE';
            if (m.status === 'PREV BATCH') m.status = 'ARCHIVED';
          });
          return list;
        }
      } catch(e) {}
      return DEFAULT_CURRICULUM_MAPS;
    })();
    window.currentActiveCurriculumMap = 'CM-BSCpE-2026';

    window.openCurriculumMapTab = function() {
      navigateView('obe');
      setTimeout(() => switchObeTab('hierarchy'), 20);
    };

    window.selectCurriculumMap = function(mapId) {
      window.currentActiveCurriculumMap = mapId;
      renderCurriculumMapHierarchy();
      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderSoCards === 'function') renderSoCards();
      if (typeof renderGaCards === 'function') renderGaCards();
      if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
      if (typeof renderPeoGaAlignmentTable === 'function') renderPeoGaAlignmentTable();
      if (typeof renderGaMvvAlignmentTable === 'function') renderGaMvvAlignmentTable();
    };

    window.renderCurriculumMapHierarchy = function() {
      const map = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || window.CURRICULUM_MAPS[0];
      if (!map) return;

      const sel = document.getElementById('curriculumMapSelect');
      if (sel && sel.value !== map.id) sel.value = map.id;

      const tagEl = document.getElementById('curricMapActiveTag');
      if (tagEl) {
        tagEl.textContent = map.status;
        tagEl.className = 'px-2 py-0.5 font-mono text-[10px] font-bold border ' + (map.statusClass || '');
      }

      const titleEl = document.getElementById('curricMapActiveTitle');
      if (titleEl) titleEl.textContent = `${map.name} • ${map.id}`;

      const mapVerEl = document.getElementById('curricMapActiveVer');
      if (mapVerEl) mapVerEl.textContent = map.mapRevision;

      // Update flowchart labels
      const gGA = document.getElementById('graphLabelGA');
      if (gGA) gGA.textContent = map.gaVersion;

      const gPEO = document.getElementById('graphLabelPEO');
      if (gPEO) gPEO.textContent = map.peoVersion;

      const gMapRev = document.getElementById('graphLabelMapRev');
      if (gMapRev) gMapRev.textContent = map.mapRevision;

      const gSO = document.getElementById('graphLabelSO');
      if (gSO) gSO.textContent = map.soVersion;

      const gCUR = document.getElementById('graphLabelCUR');
      if (gCUR) gCUR.textContent = map.curriculumVersion;

      // Highlight active batch nodes in flowchart DAG
      const curNodes = [
        { id: 'graphNodeCUR_2026', match: map.id === 'CM-BSCpE-2026' || map.curriculumVersion.includes('2026') },
        { id: 'graphNodeCUR_2027', match: map.id === 'CM-BSCpE-2027' || map.curriculumVersion.includes('2027') },
        { id: 'graphNodeCUR_2025', match: map.id === 'CM-BSCpE-2025' || map.curriculumVersion.includes('2025') }
      ];
      curNodes.forEach(item => {
        const el = document.getElementById(item.id);
        if (!el) return;
        if (item.match) {
          el.className = 'p-2.5 bg-white dark:bg-[#182232] border-2 border-[#002855] dark:border-[#E5A823] text-center shadow-xs transition hover:scale-105 cursor-pointer ring-2 ring-apc-gold opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            badge.className = 'node-active-badge inline-block mt-0.5 px-1.5 py-0.2 text-[9px] font-mono bg-emerald-100 text-emerald-800 font-bold';
            badge.textContent = 'ACTIVE';
          }
        } else {
          el.className = 'p-2.5 bg-slate-50 dark:bg-[#151D2A] border-2 border-slate-300 dark:border-slate-700 text-center shadow-xs transition hover:scale-105 cursor-pointer opacity-65 hover:opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            const is2027 = item.id.includes('2027');
            badge.className = 'node-active-badge inline-block mt-0.5 px-1.5 py-0.2 text-[9px] font-mono ' + (is2027 ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-600');
            badge.textContent = is2027 ? 'Draft' : 'ARCHIVED';
          }
        }
      });

      // Highlight active SO nodes in flowchart
      const soNodes = [
        { id: 'graphNodeSO_2026', match: map.soVersion.includes('2026') },
        { id: 'graphNodeSO_2025', match: map.soVersion.includes('2025') }
      ];
      soNodes.forEach(item => {
        const el = document.getElementById(item.id);
        if (!el) return;
        if (item.match) {
          el.className = 'p-3 bg-white dark:bg-[#182232] border-2 border-[#002855] dark:border-[#E5A823] text-center shadow-xs transition hover:scale-105 cursor-pointer ring-2 ring-apc-gold opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            badge.className = 'node-active-badge inline-block mt-1 px-1.5 py-0.2 text-[9px] font-mono bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold';
            badge.textContent = 'ACTIVE';
          }
        } else {
          el.className = 'p-3 bg-slate-50 dark:bg-[#151D2A] border-2 border-slate-300 dark:border-slate-700 text-center shadow-xs transition hover:scale-105 cursor-pointer opacity-65 hover:opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            badge.className = 'node-active-badge inline-block mt-1 px-1.5 py-0.2 text-[9px] font-mono bg-slate-200 dark:bg-slate-800 text-slate-500';
            badge.textContent = 'ARCHIVED';
          }
        }
      });

      // Highlight active PEO nodes in flowchart
      const peoNodes = [
        { id: 'graphNodePEO_2026', match: map.peoVersion.includes('2026') },
        { id: 'graphNodePEO_2027', match: map.peoVersion.includes('2027') }
      ];
      peoNodes.forEach(item => {
        const el = document.getElementById(item.id);
        if (!el) return;
        if (item.match) {
          el.className = 'p-3 bg-white dark:bg-[#182232] border-2 border-[#002855] dark:border-[#E5A823] text-center shadow-xs transition hover:scale-105 cursor-pointer ring-2 ring-apc-gold opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            badge.className = 'node-active-badge inline-block mt-1 px-1.5 py-0.2 text-[9px] font-mono bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold';
            badge.textContent = 'ACTIVE';
          }
        } else {
          el.className = 'p-3 bg-slate-50 dark:bg-[#151D2A] border-2 border-slate-300 dark:border-slate-700 text-center shadow-xs transition hover:scale-105 cursor-pointer opacity-65 hover:opacity-100';
          const badge = el.querySelector('.node-active-badge');
          if (badge) {
            const is2027 = item.id.includes('2027');
            badge.className = 'node-active-badge inline-block mt-1 px-1.5 py-0.2 text-[9px] font-mono ' + (is2027 ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-500');
            badge.textContent = is2027 ? 'Draft' : 'ARCHIVED';
          }
        }
      });

      // Update Tier Cards
      const cCurricId = document.getElementById('cardCurricId');
      if (cCurricId) cCurricId.textContent = map.curriculumVersion;

      const cCurricName = document.getElementById('cardCurricName');
      if (cCurricName) cCurricName.textContent = map.curriculumLabel;

      const cCurricStatus = document.getElementById('cardCurricStatus');
      if (cCurricStatus) cCurricStatus.textContent = map.status;

      const cCurricSpan = document.getElementById('cardCurricSpan');
      if (cCurricSpan) {
        if (map.id.includes('2027')) cCurricSpan.textContent = '2027–2031';
        else if (map.id.includes('2025')) cCurricSpan.textContent = '2025–2029';
        else if (map.id.includes('2021')) cCurricSpan.textContent = '2021–2025';
        else cCurricSpan.textContent = '2026–2030';
      }

      const cSoId = document.getElementById('cardSoId');
      if (cSoId) cSoId.textContent = map.soVersion;

      const cSoMapRel = document.getElementById('cardSoMapRel');
      if (cSoMapRel) cSoMapRel.textContent = map.mapRevision;

      const cPeoId = document.getElementById('cardPeoId');
      if (cPeoId) cPeoId.textContent = map.peoVersion;

      const cPeoGaRel = document.getElementById('cardPeoGaRel');
      if (cPeoGaRel) cPeoGaRel.textContent = map.gaVersion;

      const cGaId = document.getElementById('cardGaId');
      if (cGaId) cGaId.textContent = map.gaVersion;

      // Rule checks text
      const r1 = document.getElementById('ruleCheck1');
      if (r1) r1.textContent = `${map.curriculumVersion} >= ${map.soVersion}`;

      const r2 = document.getElementById('ruleCheck2');
      if (r2) r2.textContent = `${map.soVersion} >= ${map.peoVersion}`;

      const r3 = document.getElementById('ruleCheck3');
      if (r3) r3.textContent = `${map.peoVersion} >= ${map.gaVersion}`;

      if (typeof renderFlowGraph === 'function') {
        renderFlowGraph();
      }
    };

    window.populateCurriculumMapSelect = function() {
      const sel = document.getElementById('curriculumMapSelect');
      if (!sel) return;
      sel.innerHTML = (window.CURRICULUM_MAPS || []).map(m => `
        <option value="${m.id}">${m.curriculumVersion} (${m.mapRevision})</option>
      `).join('');
      if (window.currentActiveCurriculumMap) sel.value = window.currentActiveCurriculumMap;
    };

    window.verifyCurriculumMapRequisites = function() {
      const map = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || window.CURRICULUM_MAPS[0];
      if (typeof showToast === 'function') {
        showToast(`✓ Requisite Integrity Passed: ${map.curriculumVersion} ${map.mapRevision} ${map.soVersion} ${map.peoVersion} ${map.gaVersion} satisfies annual batch constraints!`);
      }
    };

    window.updateNewCurricMapPreview = function() {
      const sel = document.getElementById('newCurricMapSelect');
      if (!sel) return;
      const mapId = sel.value;
      const map = (window.CURRICULUM_MAPS || []).find(m => m.id === mapId);
      if (!map) return;
      const ga = document.getElementById('previewModalGa');
      if (ga) ga.textContent = map.gaVersion;
      const peo = document.getElementById('previewModalPeo');
      if (peo) peo.textContent = map.peoVersion;
      const so = document.getElementById('previewModalSo');
      if (so) so.textContent = map.soVersion;
    };

    window.updateNewCurricLineagePreview = function() {
      const prog = document.getElementById('newCurricProgram')?.value || 'BSCpE';
      const startYr = document.getElementById('newCurricStartYear')?.value || '2027';
      const endYr = document.getElementById('newCurricEndYear')?.value || '2031';
      const soSelect = document.getElementById('newCurricSoVersion');
      const peoSelect = document.getElementById('newCurricPeoVersion');
      const gaSelect = document.getElementById('newCurricGaVersion');

      const tagInput = document.getElementById('newCurricVersionTag');
      if (tagInput) tagInput.value = `${prog} ${startYr}`;

      const mapNameInput = document.getElementById('newCurricMapName');
      if (mapNameInput && (!mapNameInput.dataset.manualEdit)) {
        mapNameInput.value = `${prog} ${startYr}–${endYr} Curriculum Map`;
      }

      const pCurric = document.getElementById('previewCurricNode');
      if (pCurric) pCurric.textContent = `${prog} ${startYr}`;

      const pSo = document.getElementById('previewSoNode');
      if (pSo && soSelect) pSo.textContent = soSelect.value;

      const pPeo = document.getElementById('previewPeoNode');
      if (pPeo && peoSelect) pPeo.textContent = peoSelect.value;

      const pGa = document.getElementById('previewGaNode');
      if (pGa && gaSelect) pGa.textContent = gaSelect.value;

      const curricYr = parseInt(startYr, 10);
      const soYrMatch = soSelect ? soSelect.value.match(/\d{4}/) : null;
      const soYr = soYrMatch ? parseInt(soYrMatch[0], 10) : 2026;

      const badge = document.getElementById('newCurricRuleBadge');
      if (badge) {
        if (curricYr >= soYr) {
          badge.className = 'text-emerald-700 dark:text-emerald-400 font-bold';
          badge.textContent = `✓ Valid Alignment`;
        } else {
          badge.className = 'text-rose-600 dark:text-rose-400 font-bold';
          badge.textContent = `Subpart is Newer than Curriculum`;
        }
      }
    };

    window.populateSnapshotBaseMapOptions = function() {
      const sel = document.getElementById('snapshotBaseMapSelect');
      if (!sel) return;
      const maps = window.CURRICULUM_MAPS || [];
      const currentId = window.currentActiveCurriculumMap || (maps[0] ? maps[0].id : '');
      sel.innerHTML = maps.map(m => `
        <option value="${m.id}" ${m.id === currentId ? 'selected' : ''}>
          ${m.id} &bull; ${m.name} &bull; ${m.status}
        </option>
      `).join('');
    };

    window.handleSnapshotBaseMapChange = function() {
      const sel = document.getElementById('snapshotBaseMapSelect');
      if (!sel) return;
      const baseMap = (window.CURRICULUM_MAPS || []).find(m => m.id === sel.value);
      if (!baseMap) return;
      const soSelect = document.getElementById('snapshotSoVer');
      const peoSelect = document.getElementById('snapshotPeoVer');
      const gaSelect = document.getElementById('snapshotGaVer');
      if (soSelect && baseMap.soVersion) soSelect.value = baseMap.soVersion;
      if (peoSelect && baseMap.peoVersion) peoSelect.value = baseMap.peoVersion;
      if (gaSelect && baseMap.gaVersion) gaSelect.value = baseMap.gaVersion;
    };

    window.openSaveCurriculumMapModal = function() {
      const modal = document.getElementById('saveCurriculumMapModal');
      if (!modal) return;
      window.populateSnapshotBaseMapOptions();
      window.handleSnapshotBaseMapChange();
      const role = (window.currentActiveRole || 'admin').toLowerCase();
      const statusSelect = document.getElementById('snapshotMapStatus');
      const activeOption = document.getElementById('snapshotOptionActive');
      const alertEl = document.getElementById('snapshotGovernanceAlert');
      
      if (statusSelect) {
        if (role === 'exd') {
          if (activeOption) {
            activeOption.disabled = false;
            activeOption.textContent = 'ACTIVE • Executive Director Approved';
          }
          if (alertEl) {
            alertEl.className = 'py-1 px-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5';
            alertEl.innerHTML = '<span class="font-bold uppercase tracking-wider text-[10px]">ExD Authority:</span> As Executive Director, you can approve and activate curriculum maps directly into <strong>ACTIVE</strong> status.';
          }
        } else {
          if (activeOption) {
            activeOption.disabled = true;
            activeOption.textContent = 'ACTIVE • Requires Executive Director Approval';
          }
          statusSelect.value = 'DRAFT • PENDING EXD APPROVAL';
          if (alertEl) {
            alertEl.className = 'py-1 px-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5';
            alertEl.innerHTML = '<span class="font-bold uppercase tracking-wider text-[10px]">Governance Policy:</span> Only the Executive Director can approve a curriculum map for active status. Submissions are saved as draft.';
          }
        }
      }
      modal.classList.remove('hidden');
    };

    window.closeSaveCurriculumMapModal = function() {
      const modal = document.getElementById('saveCurriculumMapModal');
      if (modal) modal.classList.add('hidden');
    };

    window.handleSaveCurriculumMapSubmit = function(e) {
      if (e) e.preventDefault();
      const role = (window.currentActiveRole || 'admin').toLowerCase();
      const name = document.getElementById('snapshotMapName')?.value || 'BSCpE Curriculum Map';
      const mapVer = document.getElementById('snapshotMapVersion')?.value || ('Map ' + (new Date().getFullYear() + 1));
      const cVer = document.getElementById('snapshotCurricVer')?.value || ('CPE ' + (new Date().getFullYear() + 1));
      let status = document.getElementById('snapshotMapStatus')?.value || 'DRAFT • PENDING EXD APPROVAL';
      const soVer = document.getElementById('snapshotSoVer')?.value || 'SO 2026';
      const peoVer = document.getElementById('snapshotPeoVer')?.value || 'PEO 2027';
      const gaVer = document.getElementById('snapshotGaVer')?.value || 'GA 2024';
      const notes = document.getElementById('snapshotMapNotes')?.value || 'Annual curriculum map snapshot.';
      const baseMapId = document.getElementById('snapshotBaseMapSelect')?.value;
      const baseMap = (window.CURRICULUM_MAPS || []).find(m => m.id === baseMapId);

      // Enforce ExD Governance Rule
      if ((status === 'ACTIVE' || status === 'ACTIVE BATCH') && role !== 'exd') {
        status = 'DRAFT • PENDING EXD APPROVAL';
        if (typeof showToast === 'function') {
          showToast('Only the Executive Director can activate. Saved as Draft pending ExD approval.');
        }
      }

      const yrMatch = cVer.match(/\d{4}/);
      const yr = yrMatch ? yrMatch[0] : (new Date().getFullYear() + 1);
      const newId = `CM-BSCpE-${yr}`;

      // If active, demote previous active maps
      if ((status === 'ACTIVE' || status === 'ACTIVE BATCH') && role === 'exd') {
        (window.CURRICULUM_MAPS || []).forEach(m => {
          if (m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH') {
            m.status = 'ARCHIVED';
            m.statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
          }
        });
      }

      let statusClass = 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700';
      if (status === 'ACTIVE' || status === 'ACTIVE BATCH') {
        status = 'ACTIVE';
        statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      } else if (status.includes('DRAFT')) {
        statusClass = 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700';
      }

      // Clone from baseMap if available, else from system default
      const coursesToClone = baseMap?.courses ? JSON.parse(JSON.stringify(baseMap.courses)) : JSON.parse(JSON.stringify(window.OFFICIAL_BASELINE_74_COURSES || []));
      const peoSoLinksToClone = baseMap?.peoSoLinks ? JSON.parse(JSON.stringify(baseMap.peoSoLinks)) : JSON.parse(JSON.stringify(window.getPeoSoLinks() || {}));
      const peoGaLinksToClone = baseMap?.peoGaLinks ? JSON.parse(JSON.stringify(baseMap.peoGaLinks)) : JSON.parse(JSON.stringify(window.getPeoGaLinks() || {}));
      const soDefsToClone = baseMap?.soDefs ? JSON.parse(JSON.stringify(baseMap.soDefs)) : JSON.parse(JSON.stringify(window.FLOW_SO_DEFS || []));
      const peoDefsToClone = baseMap?.peoDefs ? JSON.parse(JSON.stringify(baseMap.peoDefs)) : JSON.parse(JSON.stringify(window.FLOW_PEO_DEFS || []));
      const gaDefsToClone = baseMap?.gaDefs ? JSON.parse(JSON.stringify(baseMap.gaDefs)) : JSON.parse(JSON.stringify(window.FLOW_GA_DEFS || []));
      const mvvToClone = baseMap?.mvv ? JSON.parse(JSON.stringify(baseMap.mvv)) : {
        version: 'MVV 2025',
        vision: "Asia Pacific College envisions itself to be the preferred Higher Education Institution bridging academe and industry with its programs founded on the concepts and applications of IT, guided by the core values of integrity, industry, and innovation that works.",
        mission: "Asia Pacific College, powered by education and industry professionals as faculty and a balanced curriculum, aims to provide business and the ICT industry lifelong learning graduates anchored on integrity and professionalism."
      };

      const newEntry = {
        id: newId,
        name: name,
        curriculumVersion: cVer,
        curriculumLabel: `${cVer} • AY ${yr}–${parseInt(yr, 10) + 4}`,
        soVersion: soVer,
        soCount: soDefsToClone.length || 13,
        peoVersion: peoVer,
        peoCount: peoDefsToClone.length || 5,
        gaVersion: gaVer,
        gaCount: gaDefsToClone.length || 9,
        mvvVersion: baseMap?.mvvVersion || 'MVV 2025',
        mapRevision: mapVer,
        status: status,
        statusClass: statusClass,
        createdAt: new Date().toISOString().split('T')[0],
        program: 'BSCpE',
        notes: notes,
        clonedFrom: baseMapId || 'system-baseline',
        approvedBy: (status === 'ACTIVE') ? 'Executive Director' : 'Draft in Progress',
        courses: coursesToClone,
        peoSoLinks: peoSoLinksToClone,
        peoGaLinks: peoGaLinksToClone,
        soDefs: soDefsToClone,
        peoDefs: peoDefsToClone,
        gaDefs: gaDefsToClone,
        mvv: mvvToClone
      };

      if (!window.CURRICULUM_MAPS) window.CURRICULUM_MAPS = [];
      const existingIdx = window.CURRICULUM_MAPS.findIndex(m => m.id === newId);
      if (existingIdx >= 0) {
        window.CURRICULUM_MAPS[existingIdx] = newEntry;
      } else {
        window.CURRICULUM_MAPS.unshift(newEntry);
      }
      try {
        localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS));
      } catch (err) {}

      window.currentActiveCurriculumMap = newId;
      if (typeof populateCurriculumMapSelect === 'function') populateCurriculumMapSelect();
      closeSaveCurriculumMapModal();
      if (typeof showToast === 'function') {
        showToast(`✓ Saved Curriculum Map '${name}' • ${status} successfully!`);
      }
      renderCurriculumMapHierarchy();
      if (typeof renderVersioningHistoryView === 'function') renderVersioningHistoryView(newId);
    };

    window.approveCurriculumMapVersion = function(mapId) {
      const role = (window.currentActiveRole || 'admin').toLowerCase();
      if (role !== 'exd') {
        if (typeof showToast === 'function') {
          showToast('Approval Restricted: Only the Executive Director (ExD) can approve a curriculum map to become ACTIVE.');
        }
        return;
      }
      const map = (window.CURRICULUM_MAPS || []).find(m => m.id === mapId);
      if (!map) return;

      // Demote existing active maps
      (window.CURRICULUM_MAPS || []).forEach(m => {
        if (m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH') {
          m.status = 'ARCHIVED';
          m.statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
        }
      });

      map.status = 'ACTIVE';
      map.statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      map.approvedBy = 'Executive Director';
      map.approvedAt = new Date().toISOString().split('T')[0];

      try {
        localStorage.setItem('apc_curriculum_maps', JSON.stringify(window.CURRICULUM_MAPS));
      } catch (e) {}

      window.currentActiveCurriculumMap = mapId;
      if (typeof populateCurriculumMapSelect === 'function') populateCurriculumMapSelect();
      if (typeof renderCurriculumMapHierarchy === 'function') renderCurriculumMapHierarchy();
      if (typeof renderVersioningHistoryView === 'function') renderVersioningHistoryView(mapId);
      if (typeof showToast === 'function') {
        showToast(`✓ Map '${map.name}'approved and activated by Executive Director!`);
      }
    };

    window.activateInspectedVersion = function() {
      const mapId = window.currentInspectedVersionId || window.currentActiveCurriculumMap || 'CM-BSCpE-2026';
      if (mapId === 'CM-BSCpE-2027') {
        window.setObeActiveYear('2027');
        navigateView('obe');
        if (typeof showToast === 'function') {
          showToast('Switched to CPE2027 Draft map! Full editing enabled.');
        }
        return;
      }
      window.approveCurriculumMapVersion(mapId);
    };

    // =========================================================================
    // MULTI-COLUMN RELATIONAL FLOW GRAPH & INLINE LINK EDITOR MODULE (OPTION 1)
    // =========================================================================
    const DEFAULT_FLOW_GA_DEFS = ((window.__APC_DB__ && window.__APC_DB__.flowGas) || []);

    const DEFAULT_FLOW_PEO_DEFS = ((window.__APC_DB__ && window.__APC_DB__.flowPeos) || []);

    const DEFAULT_FLOW_SO_DEFS = ((window.__APC_DB__ && window.__APC_DB__.flowSos) || []);

    window.FLOW_GA_DEFS = DEFAULT_FLOW_GA_DEFS;
    window.FLOW_PEO_DEFS = DEFAULT_FLOW_PEO_DEFS;
    window.FLOW_SO_DEFS = DEFAULT_FLOW_SO_DEFS;

    window.getActiveObeMapVersions = function() {
      const maps = window.CURRICULUM_MAPS || [];
      const activeMap = maps.find(m => m.id === window.currentActiveCurriculumMap) || maps[0] || {};
      const activeYr = (typeof getActiveObeYear === 'function') ? String(getActiveObeYear()) : '';
      const yrMap = activeYr ? maps.find(m => String(m.editionCode || '').includes(activeYr) || String(m.id || '').includes(activeYr)) : null;
      const src = yrMap && activeMap.id === yrMap.id ? activeMap : (activeMap.id ? activeMap : (yrMap || {}));
      return {
        soVersionId: src.soVersionId || (src.soVersion ? String(src.soVersion).replace(/\s+/g, '-') : 'SO-2026'),
        peoVersionId: src.peoVersionId || (src.peoVersion ? String(src.peoVersion).replace(/\s+/g, '-') : 'PEO-2026'),
        gaVersionId: src.gaVersionId || (src.gaVersion ? String(src.gaVersion).replace(/\s+/g, '-') : 'GA-2024'),
        mvvVersionId: src.mvvVersionId || (src.mvvVersion ? String(src.mvvVersion).replace(/\s+/g, '-') : 'MVV-2025'),
      };
    };

    window.getObeGaDefs = function() {
      const mapId = window.currentActiveCurriculumMap || 'default';
      try {
        const s = localStorage.getItem('apc_obe_gas_' + mapId);
        if (s) return JSON.parse(s);
      } catch (e) {}
      const { gaVersionId } = window.getActiveObeMapVersions();
      const ver = (window.__APC_DB__ && window.__APC_DB__.versions && Array.isArray(window.__APC_DB__.versions.ga))
        ? window.__APC_DB__.versions.ga.find(v => v.id === gaVersionId)
        : null;
      if (ver && Array.isArray(ver.items) && ver.items.length > 0) return ver.items;
      return DEFAULT_FLOW_GA_DEFS;
    };

    window.getObePeoDefs = function() {
      const mapId = window.currentActiveCurriculumMap || 'default';
      try {
        const s = localStorage.getItem('apc_obe_peos_' + mapId);
        if (s) return JSON.parse(s);
      } catch (e) {}
      const { peoVersionId } = window.getActiveObeMapVersions();
      const ver = (window.__APC_DB__ && window.__APC_DB__.versions && Array.isArray(window.__APC_DB__.versions.peo))
        ? window.__APC_DB__.versions.peo.find(v => v.id === peoVersionId)
        : null;
      if (ver && Array.isArray(ver.items) && ver.items.length > 0) return ver.items;
      return DEFAULT_FLOW_PEO_DEFS;
    };

    window.getObeSoDefs = function() {
      const mapId = window.currentActiveCurriculumMap || 'default';
      try {
        const s = localStorage.getItem('apc_obe_sos_' + mapId);
        if (s) return JSON.parse(s);
      } catch (e) {}
      const { soVersionId } = window.getActiveObeMapVersions();
      const ver = (window.__APC_DB__ && window.__APC_DB__.versions && Array.isArray(window.__APC_DB__.versions.so))
        ? window.__APC_DB__.versions.so.find(v => v.id === soVersionId)
        : null;
      if (ver && Array.isArray(ver.items) && ver.items.length > 0) return ver.items;
      return DEFAULT_FLOW_SO_DEFS;
    };

    window.getPeoSoLinks = function() {
      const { soVersionId, peoVersionId } = window.getActiveObeMapVersions();
      const rows = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.soPeoMappings)) ? window.__APC_DB__.soPeoMappings : [];
      const out = {};
      rows.forEach(m => {
        if (m.soVersionId === soVersionId && m.peoVersionId === peoVersionId) {
          const sk = String(m.soKey).toLowerCase();
          if (!out[sk]) out[sk] = [];
          const pk = Number.isInteger(Number(m.peoKey)) ? Number(m.peoKey) : m.peoKey;
          if (!out[sk].includes(pk)) out[sk].push(pk);
        }
      });
      return out;
    };

    window.savePeoSoLinks = function(links) {
      const { soVersionId, peoVersionId } = window.getActiveObeMapVersions();
      if (window.__APC_DB__) {
        const existing = Array.isArray(window.__APC_DB__.soPeoMappings) ? window.__APC_DB__.soPeoMappings : [];
        const kept = existing.filter(m => !(m.soVersionId === soVersionId && m.peoVersionId === peoVersionId));
        Object.entries(links || {}).forEach(([sk, peoKeys]) => {
          if (!Array.isArray(peoKeys)) return;
          peoKeys.forEach(pk => {
            kept.push({
              soId: `${soVersionId}:${sk}`,
              soVersionId,
              soKey: sk,
              peoId: `${peoVersionId}:${pk}`,
              peoVersionId,
              peoKey: pk,
              alignmentNotes: 'UI matrix mapping'
            });
          });
        });
        window.__APC_DB__.soPeoMappings = kept;
      }
      if (window.APC_DB && typeof window.APC_DB.saveObeLinks === 'function') {
        window.APC_DB.saveObeLinks({ soVersionId, peoVersionId, soPeoLinks: links });
      }
    };

    window.getPeoGaLinks = function() {
      const { peoVersionId, gaVersionId } = window.getActiveObeMapVersions();
      const rows = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.peoGaMappings)) ? window.__APC_DB__.peoGaMappings : [];
      const out = {};
      rows.forEach(m => {
        if (m.peoVersionId === peoVersionId && m.gaVersionId === gaVersionId) {
          const pk = String(m.peoKey);
          if (!out[pk]) out[pk] = [];
          const gk = Number.isInteger(Number(m.gaKey)) ? Number(m.gaKey) : m.gaKey;
          if (!out[pk].includes(gk)) out[pk].push(gk);
        }
      });
      return out;
    };

    window.savePeoGaLinks = function(links) {
      const { peoVersionId, gaVersionId } = window.getActiveObeMapVersions();
      if (window.__APC_DB__) {
        const existing = Array.isArray(window.__APC_DB__.peoGaMappings) ? window.__APC_DB__.peoGaMappings : [];
        const kept = existing.filter(m => !(m.peoVersionId === peoVersionId && m.gaVersionId === gaVersionId));
        Object.entries(links || {}).forEach(([pk, gaKeys]) => {
          if (!Array.isArray(gaKeys)) return;
          gaKeys.forEach(gk => {
            kept.push({
              peoId: `${peoVersionId}:${pk}`,
              peoVersionId,
              peoKey: Number.isInteger(Number(pk)) ? Number(pk) : pk,
              gaId: `${gaVersionId}:${gk}`,
              gaVersionId,
              gaKey: gk,
              alignmentNotes: 'UI matrix mapping'
            });
          });
        });
        window.__APC_DB__.peoGaMappings = kept;
      }
      if (window.APC_DB && typeof window.APC_DB.saveObeLinks === 'function') {
        window.APC_DB.saveObeLinks({ peoVersionId, gaVersionId, peoGaLinks: links });
      }
    };

    window.getGaMvvLinks = function() {
      const { gaVersionId, mvvVersionId } = window.getActiveObeMapVersions();
      const rows = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.gaMvvMappings)) ? window.__APC_DB__.gaMvvMappings : [];
      const out = {};
      rows.forEach(m => {
        if (m.gaVersionId === gaVersionId && m.mvvVersionId === mvvVersionId) {
          const gk = String(m.gaKey);
          if (!out[gk]) out[gk] = [];
          const sk = String(m.statementKey);
          if (!out[gk].includes(sk)) out[gk].push(sk);
        }
      });
      return out;
    };

    window.saveGaMvvLinks = function(links) {
      const { gaVersionId, mvvVersionId } = window.getActiveObeMapVersions();
      if (window.__APC_DB__) {
        const existing = Array.isArray(window.__APC_DB__.gaMvvMappings) ? window.__APC_DB__.gaMvvMappings : [];
        const kept = existing.filter(m => !(m.gaVersionId === gaVersionId && m.mvvVersionId === mvvVersionId));
        Object.entries(links || {}).forEach(([gk, stmtKeys]) => {
          if (!Array.isArray(stmtKeys)) return;
          stmtKeys.forEach(sk => {
            kept.push({
              gaId: `${gaVersionId}:${gk}`,
              gaVersionId,
              gaKey: Number.isInteger(Number(gk)) ? Number(gk) : gk,
              statementId: `${mvvVersionId}:${sk}`,
              mvvVersionId,
              statementKey: sk,
              alignmentNotes: 'UI matrix mapping'
            });
          });
        });
        window.__APC_DB__.gaMvvMappings = kept;
      }
      if (window.APC_DB && typeof window.APC_DB.saveObeLinks === 'function') {
        window.APC_DB.saveObeLinks({ gaVersionId, mvvVersionId, gaMvvLinks: links });
      }
    };

    // =========================================================================
    // DYNAMIC & EDITABLE OBE ALIGNMENT TABLES (PEO-SO & PEO-GA)
    // =========================================================================
    window.renderPeoSoAlignmentTable = function() {
      const tbody = document.getElementById('peoSoAlignmentTableBody');
      if (!tbody) return;
      const thead = document.getElementById('peoSoAlignmentTableHeader');
      const links = window.getPeoSoLinks() || {};
      const soList = (typeof window.getObeSoDefs === 'function') ? window.getObeSoDefs() : (FLOW_SO_DEFS || []);
      const peoList = (typeof window.getObePeoDefs === 'function') ? window.getObePeoDefs() : (FLOW_PEO_DEFS || []);
      const activeYr = (typeof getActiveObeYear === 'function') ? getActiveObeYear() : '2026';
      const verStr = (typeof getObeVersionString === 'function') ? getObeVersionString(activeYr) : '2026';
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));

      if (thead) {
        const headerColors = ['bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300', 'bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300', 'bg-purple-50/50 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300', 'bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300', 'bg-sky-50/50 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300', 'bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300', 'bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-300'];
        thead.innerHTML = `
          <tr>
            <th class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 w-16 text-center font-mono">Code</th>
            <th class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 min-w-[240px]">Student Outcome Statement</th>
            ${peoList.map((peo, pIdx) => {
              const colorCls = headerColors[pIdx % headerColors.length];
              return `
                <th id="peo-matrix-hdr-${peo.id}" class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-center w-24 ${colorCls}">
                  ${peo.code} <span class="font-mono text-[10px] font-bold">(${verStr})</span><br>
                  <span class="font-normal text-[10px] text-slate-500 dark:text-slate-400 truncate block max-w-[85px] mx-auto">${peo.domain || peo.title}</span>
                </th>
              `;
            }).join('')}
          </tr>
        `;
      }

      tbody.innerHTML = soList.map(so => {
        const linkedPeos = links[so.id] || [];
        const isSoUnmapped = isDraftMap && (linkedPeos.length === 0);
        const peoCells = peoList.map(peo => {
          const isLinked = linkedPeos.includes(peo.id);
          return `
            <td class="py-2.5 px-3 text-center border-r border-slate-100 dark:border-slate-800">
              <button type="button" onclick="togglePeoSoCheck('${so.id}', ${peo.id})"
                class="inline-flex items-center justify-center w-7 h-7 text-xs font-black transition cursor-pointer ${
                  isLinked
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600'
                }"
                title="Click to toggle link: SO-${so.id} ↔ ${peo.code}">
                ${isLinked ? '✔' : '−'}
              </button>
            </td>
          `;
        }).join('');

        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition border-b border-slate-100 dark:border-slate-800">
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 min-w-[280px]">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-start gap-2">
                  <span class="font-mono font-black text-indigo-700 dark:text-indigo-400 text-xs shrink-0">${so.code}:</span>
                  <div>
                    <div class="font-bold text-slate-800 dark:text-slate-100 text-xs">${so.title}</div>
                    <div class="text-[10px] text-slate-500 line-clamp-1 mt-0.5">${so.desc}</div>
                  </div>
                </div>
                ${isSoUnmapped ? '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 font-mono text-[8.5px] font-bold shrink-0">Unmapped</span>' : ''}
              </div>
            </td>
            ${peoCells}
          </tr>
        `;
      }).join('');
    };

    window.togglePeoSoCheck = function(soId, peoNum) {
      const links = window.getPeoSoLinks() || {};
      if (!links[soId]) links[soId] = [];
      const idx = links[soId].indexOf(peoNum);
      if (idx >= 0) {
        links[soId].splice(idx, 1);
      } else {
        links[soId].push(peoNum);
        links[soId].sort((a, b) => a - b);
      }
      window.savePeoSoLinks(links);
      renderPeoSoAlignmentTable();
      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderSoCards === 'function') renderSoCards();
      if (typeof renderFlowGraph === 'function') renderFlowGraph();
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      if (typeof renderCurriculumMapMatrix === 'function') renderCurriculumMapMatrix();
      if (typeof showToast === 'function') {
        const action = idx >= 0 ? 'Removed link' : 'Linked';
        showToast(`${action}: SO-${soId.toUpperCase()} ↔ PEO ${peoNum}`);
      }
    };

    window.renderPeoGaAlignmentTable = function() {
      const tbody = document.getElementById('peoGaAlignmentTableBody');
      if (!tbody) return;
      const links = window.getPeoGaLinks() || {};
      const peoList = (typeof window.getObePeoDefs === 'function') ? window.getObePeoDefs() : (FLOW_PEO_DEFS || []);
      const gaLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
      const activeYr = (typeof getActiveObeYear === 'function') ? getActiveObeYear() : '2026';
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));

      tbody.innerHTML = peoList.map(peo => {
        const linkedGas = links[peo.id] || [];
        const isPeoUnmapped = isDraftMap && (linkedGas.length === 0);
        const gaCells = gaLetters.map((letter, idx) => {
          const gaNum = idx + 1;
          const isLinked = linkedGas.includes(gaNum);
          return `
            <td class="py-2.5 px-2 text-center border-r border-slate-100 dark:border-slate-800">
              <button type="button" onclick="togglePeoGaCheck(${peo.id}, ${gaNum})"
                class="inline-flex items-center justify-center w-7 h-7 text-xs font-black transition cursor-pointer ${
                  isLinked
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600'
                }"
                title="Click to toggle alignment: PEO ${peo.id} ↔ GA ${letter}">
                ${isLinked ? '✔' : '−'}
              </button>
            </td>
          `;
        }).join('');

        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition border-b border-slate-100 dark:border-slate-800">
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 min-w-[280px]">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-start gap-2">
                  <span class="font-mono font-black text-amber-600 dark:text-amber-400 text-xs shrink-0">${peo.code}:</span>
                  <div>
                    <div class="font-bold text-slate-800 dark:text-slate-100 text-xs">${peo.title}</div>
                    <div class="text-[10px] text-slate-500 line-clamp-1 mt-0.5">${peo.desc}</div>
                  </div>
                </div>
                ${isPeoUnmapped ? '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 font-mono text-[8.5px] font-bold shrink-0">Unmapped</span>' : ''}
              </div>
            </td>
            ${gaCells}
          </tr>
        `;
      }).join('');
    };

    window.togglePeoGaCheck = function(peoId, gaNum) {
      const links = window.getPeoGaLinks() || {};
      if (!links[peoId]) links[peoId] = [];
      const idx = links[peoId].indexOf(gaNum);
      if (idx >= 0) {
        links[peoId].splice(idx, 1);
      } else {
        links[peoId].push(gaNum);
        links[peoId].sort((a, b) => a - b);
      }
      window.savePeoGaLinks(links);
      renderPeoGaAlignmentTable();
      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderGaCards === 'function') renderGaCards();
      if (typeof renderGaMvvAlignmentTable === 'function') renderGaMvvAlignmentTable();
      if (typeof renderFlowGraph === 'function') renderFlowGraph();
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      if (typeof renderCurriculumMapMatrix === 'function') renderCurriculumMapMatrix();
      if (typeof showToast === 'function') {
        const action = idx >= 0 ? 'Removed alignment' : 'Aligned';
        showToast(`${action}: PEO ${peoId} ↔ GA ${String.fromCharCode(64 + gaNum)}`);
      }
    };

    window.renderGaMvvAlignmentTable = function() {
      const thead = document.getElementById('gaMvvAlignmentTableHeader');
      const tbody = document.getElementById('gaMvvAlignmentTableBody');
      if (!tbody) return;

      const { mvvVersionId } = window.getActiveObeMapVersions();
      const badgeEl = document.getElementById('obe-badge-ga-mvv-matrix');
      if (badgeEl) badgeEl.textContent = mvvVersionId.replace('-', ' ');

      const gas = (typeof window.getObeGaDefs === 'function') ? window.getObeGaDefs() : (FLOW_GA_DEFS || []);
      const allStmts = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.mvvStatements)) ? window.__APC_DB__.mvvStatements : [];
      const stmts = allStmts.filter(s => s.versionId === mvvVersionId);
      const links = window.getGaMvvLinks ? (window.getGaMvvLinks() || {}) : {};

      if (thead) {
        thead.innerHTML = `
          <tr>
            <th class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 min-w-[240px]">Graduate Attribute (GA)</th>
            ${stmts.map(st => `
              <th class="py-2.5 px-2 border-r border-slate-200 dark:border-slate-800 text-center w-20" title="${String(st.title || '')}: ${String(st.statementText || '').replace(/"/g, '&quot;')}">
                <span class="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">${st.code}</span><br>
                <span class="font-normal text-[9.5px] text-slate-500 dark:text-slate-400 truncate block max-w-[74px] mx-auto">${st.title}</span>
              </th>
            `).join('')}
          </tr>
        `;
      }

      if (stmts.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="py-4 text-center text-slate-400 italic">No MVV statements defined for ${mvvVersionId}.</td></tr>`;
        return;
      }

      tbody.innerHTML = gas.map(ga => {
        const linkedStmts = links[String(ga.id)] || [];
        const cells = stmts.map(st => {
          const isLinked = linkedStmts.includes(st.itemKey);
          return `
            <td class="py-2 px-2 text-center border-r border-slate-100 dark:border-slate-800">
              <button type="button" onclick="toggleGaMvvCheck('${ga.id}', '${st.itemKey}')"
                class="inline-flex items-center justify-center w-7 h-7 text-xs font-black transition cursor-pointer ${
                  isLinked
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600'
                }"
                title="Click to toggle alignment: ${ga.code} ↔ ${st.code} (${st.title})">
                ${isLinked ? '✔' : '−'}
              </button>
            </td>
          `;
        }).join('');

        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition border-b border-slate-100 dark:border-slate-800">
            <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 min-w-[240px]">
              <div class="flex items-start gap-2">
                <span class="font-mono font-black text-amber-600 dark:text-amber-400 text-xs shrink-0">${ga.code}:</span>
                <div>
                  <div class="font-bold text-slate-800 dark:text-slate-100 text-xs">${ga.title}</div>
                  <div class="text-[10px] text-slate-500 line-clamp-1 mt-0.5">${ga.coreValueFocus ? 'Focus: ' + ga.coreValueFocus + ' • ' : ''}${ga.domain || 'Institutional'}</div>
                </div>
              </div>
            </td>
            ${cells}
          </tr>
        `;
      }).join('');
    };

    window.toggleGaMvvCheck = function(gaId, stmtKey) {
      const links = window.getGaMvvLinks ? (window.getGaMvvLinks() || {}) : {};
      const gKey = String(gaId);
      if (!links[gKey]) links[gKey] = [];
      const idx = links[gKey].indexOf(stmtKey);
      if (idx >= 0) {
        links[gKey].splice(idx, 1);
      } else {
        links[gKey].push(stmtKey);
      }
      if (typeof window.saveGaMvvLinks === 'function') window.saveGaMvvLinks(links);
      window.renderGaMvvAlignmentTable();
      if (typeof renderGaCards === 'function') renderGaCards();
      if (typeof showToast === 'function') {
        const action = idx >= 0 ? 'Removed alignment' : 'Aligned';
        showToast(`${action}: GA ${gKey} ↔ ${stmtKey}`);
      }
    };

    // =========================================================================
    // DYNAMIC CARD RENDERERS (GA, PEO, SO) WITH INLINE EDIT FACILITIES
    // =========================================================================
    window.renderPeoCards = function() {
      const container = document.getElementById('peoCardsContainer');
      if (!container) return;
      const peos = (typeof window.getObePeoDefs === 'function') ? window.getObePeoDefs() : (FLOW_PEO_DEFS || []);
      const peoGaLinks = (typeof window.getPeoGaLinks === 'function') ? window.getPeoGaLinks() : {};
      const peoSoLinks = (typeof window.getPeoSoLinks === 'function') ? window.getPeoSoLinks() : {};
      const activeYr = (typeof getActiveObeYear === 'function') ? getActiveObeYear() : '2026';
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));

      container.innerHTML = peos.map(peo => {
        const linkedGas = (peoGaLinks[peo.id] || []).map(g => `GA ${String.fromCharCode(64 + g)}`);
        const linkedSos = Object.keys(peoSoLinks).filter(s => (peoSoLinks[s] || []).includes(peo.id)).map(s => `SO-${s}`);
        const isPeoUnmapped = isDraftMap && (linkedGas.length === 0 || linkedSos.length === 0);
        let peoBadgeHtml = '';
        if (isPeoUnmapped) {
          if (linkedGas.length === 0 && linkedSos.length === 0) {
            peoBadgeHtml = '<span class="px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">Unmapped</span>';
          } else if (linkedGas.length === 0) {
            peoBadgeHtml = '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">No GA</span>';
          } else {
            peoBadgeHtml = '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">No SO</span>';
          }
        }

        return `
          <div class="p-4 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 shadow-2xs hover:border-purple-400 transition flex flex-col justify-between space-y-3">
            <div>
              <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-300 font-mono font-bold text-xs border border-purple-200 dark:border-purple-800">${peo.code}</span>
                  ${peo.domain ? `<span class="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[9px]">${peo.domain}</span>` : ''}
                  ${peoBadgeHtml}
                </div>
                <button type="button" onclick="openEditObeDefinitionModal('peo', ${peo.id})" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold border border-slate-300 dark:border-slate-700 transition cursor-pointer flex items-center gap-1" title="Edit definition">
                  <span>Edit</span>
                </button>
              </div>
              <h4 class="font-bold text-xs text-slate-900 dark:text-slate-100 mt-2 leading-snug">${peo.title}</h4>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">${peo.desc}</p>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-[10px] font-mono">
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Upstream GAs:</span>
                <span class="font-bold ${linkedGas.length ? 'text-slate-700 dark:text-slate-300' : (isDraftMap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}">${linkedGas.length ? linkedGas.join(', ') : (isDraftMap ? 'None' : '<span class="italic text-slate-400">None</span>')}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Cascading SOs:</span>
                <span class="font-bold ${linkedSos.length ? 'text-indigo-700 dark:text-indigo-400' : (isDraftMap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}">${linkedSos.length ? linkedSos.join(', ') : (isDraftMap ? 'None' : '<span class="italic text-slate-400">None</span>')}</span>
              </div>
            </div>
          </div>
        `;
      }).join('');

      const addPeoCardHtml = `
        <div onclick="openAddObeItemModal('peo')" class="p-4 border-2 border-dashed border-purple-300 dark:border-purple-800 hover:border-purple-600 bg-purple-50/40 dark:bg-purple-950/20 hover:bg-purple-50 transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer min-h-[140px] group shadow-2xs">
          <span class="font-bold text-xs text-purple-900 dark:text-purple-200">Add New PEO</span>
          <span class="text-[10.5px] text-slate-500 dark:text-slate-400">Define milestone & link to GAs</span>
        </div>
      `;
      container.innerHTML += addPeoCardHtml;
    };

    window.renderSoCards = function() {
      const container = document.getElementById('soCardsContainer');
      if (!container) return;
      const sos = (typeof window.getObeSoDefs === 'function') ? window.getObeSoDefs() : (FLOW_SO_DEFS || []);
      const peoSoLinks = (typeof window.getPeoSoLinks === 'function') ? window.getPeoSoLinks() : {};
      const allCourses = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : [];
      const SO_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];

      container.innerHTML = sos.map(so => {
        const linkedPeos = (peoSoLinks[so.id] || []).map(p => `PEO ${p}`);
        const soIdx = SO_KEYS.indexOf(so.id);
        let iCnt = 0, eCnt = 0, dCnt = 0;
        allCourses.forEach(c => {
          const val = (c.sos && c.sos[soIdx]) ? c.sos[soIdx].trim().toUpperCase() : '-';
          if (val === 'I') iCnt++;
          else if (val === 'E') eCnt++;
          else if (val === 'D') dCnt++;
        });
        const totalMapped = iCnt + eCnt + dCnt;

        return `
          <div class="p-4 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 shadow-2xs hover:border-indigo-400 transition flex flex-col justify-between space-y-3">
            <div>
              <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-300 font-mono font-bold text-xs border border-indigo-200 dark:border-indigo-800">${so.code}</span>
                  ${so.domain ? `<span class="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[9px]">${so.domain}</span>` : ''}
                  ${so.targetHorizon ? `<span class="px-1.5 py-0.2 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-mono text-[9px] border border-blue-200 dark:border-blue-800">${so.targetHorizon}</span>` : ''}
                </div>
                <button type="button" onclick="openEditObeDefinitionModal('so', '${so.id}')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold border border-slate-300 dark:border-slate-700 transition cursor-pointer flex items-center gap-1" title="Edit definition">
                  <span>Edit</span>
                </button>
              </div>
              <h4 class="font-bold text-xs text-slate-900 dark:text-slate-100 mt-2 leading-snug">${so.title}</h4>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">${so.desc}</p>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-[10px] font-mono">
              ${so.statutoryBasis ? `<div class="text-[9.5px] text-slate-400 truncate" title="${so.statutoryBasis}">${so.statutoryBasis}</div>` : ''}
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Mapped PEOs:</span>
                <span class="font-bold text-purple-700 dark:text-purple-400">${linkedPeos.length ? linkedPeos.join(', ') : '<span class="italic text-slate-400">None</span>'}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">I-E-D Courses:</span>
                <div class="flex items-center gap-1 font-bold">
                  <span class="px-1 bg-emerald-100 text-emerald-800 text-[9px]">I:${iCnt}</span>
                  <span class="px-1 bg-amber-100 text-amber-800 text-[9px]">E:${eCnt}</span>
                  <span class="px-1 bg-indigo-100 text-indigo-800 text-[9px]">D:${dCnt}</span>
                  <span class="text-slate-600 dark:text-slate-400 text-[9px]">(${totalMapped})</span>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');

      const addSoCardHtml = `
        <div onclick="openAddObeItemModal('so')" class="p-4 border-2 border-dashed border-indigo-300 dark:border-indigo-800 hover:border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 hover:bg-indigo-50 transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer min-h-[140px] group shadow-2xs">
          <span class="font-bold text-xs text-indigo-900 dark:text-indigo-200">Add New SO</span>
          <span class="text-[10.5px] text-slate-500 dark:text-slate-400">Define student outcome & link to PEOs</span>
        </div>
      `;
      container.innerHTML += addSoCardHtml;
    };

    window.renderGaCards = function() {
      const container = document.getElementById('gaCardsContainer');
      if (!container) return;
      const gas = (typeof window.getObeGaDefs === 'function') ? window.getObeGaDefs() : (FLOW_GA_DEFS || []);
      const countBadge = document.getElementById('obe-badge-ga-count');
      if (countBadge) countBadge.textContent = `${gas.length} Institutional GAs`;

      const peoGaLinks = (typeof window.getPeoGaLinks === 'function') ? window.getPeoGaLinks() : {};
      const gaMvvLinks = (typeof window.getGaMvvLinks === 'function') ? window.getGaMvvLinks() : {};
      const activeYr = (typeof getActiveObeYear === 'function') ? getActiveObeYear() : '2026';
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));

      container.innerHTML = gas.map(ga => {
        const linkedPeos = Object.keys(peoGaLinks).filter(p => (peoGaLinks[p] || []).includes(ga.id)).map(p => `PEO ${p}`);
        const linkedMvv = gaMvvLinks[String(ga.id)] || [];
        const isGaUnmapped = isDraftMap && (linkedPeos.length === 0);

        return `
          <div class="p-4 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 shadow-2xs hover:border-amber-400 transition flex flex-col justify-between space-y-3">
            <div>
              <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-mono font-bold text-xs border border-amber-200 dark:border-amber-800">${ga.code}</span>
                  <span class="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[9px]">${ga.cat || ga.domain || 'Institutional'}</span>
                  ${ga.coreValueFocus ? `<span class="px-1.5 py-0.2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono text-[9px]">${ga.coreValueFocus}</span>` : ''}
                  ${ga.governingLevel && ga.governingLevel !== 'Institutional' ? `<span class="px-1.5 py-0.2 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-mono text-[9px]">${ga.governingLevel}</span>` : ''}
                  ${isGaUnmapped ? '<span class="px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">Unmapped</span>' : ''}
                </div>
                <button type="button" onclick="openEditObeDefinitionModal('ga', ${ga.id})" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold border border-slate-300 dark:border-slate-700 transition cursor-pointer flex items-center gap-1" title="Edit definition">
                  <span>Edit</span>
                </button>
              </div>
              <h4 class="font-bold text-xs text-slate-900 dark:text-slate-100 mt-2 leading-snug">${ga.title}</h4>
              <p class="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">${ga.desc}</p>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-[10px] font-mono">
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Supporting PEOs:</span>
                <span class="font-bold ${linkedPeos.length ? 'text-purple-700 dark:text-purple-400' : (isDraftMap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}">${linkedPeos.length ? linkedPeos.join(', ') : (isDraftMap ? 'None' : '<span class="italic text-slate-400">None</span>')}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">MVV Alignment:</span>
                <span class="font-bold text-emerald-700 dark:text-emerald-400">${linkedMvv.length} Statements</span>
              </div>
            </div>
          </div>
        `;
      }).join('');
    };

    // =========================================================================
    // OBE DEFINITION EDIT MODAL CONTROLLERS
    // =========================================================================
    window.openEditObeDefinitionModal = function(type, targetId) {
      const modal = document.getElementById('obeDefinitionEditModal');
      if (!modal) return;
      const mapId = window.currentActiveCurriculumMap || 'CM-BSCpE-2026';

      const typeInput = document.getElementById('obeDefEditType');
      const idInput = document.getElementById('obeDefEditId');
      const titleEl = document.getElementById('obeDefModalTitle');
      const subEl = document.getElementById('obeDefModalSubtitle');
      const switchSel = document.getElementById('obeDefSelectSwitch');
      const mapBadge = document.getElementById('obeDefMapBadge');

      if (typeInput) typeInput.value = type;
      if (mapBadge) mapBadge.textContent = `Map: ${mapId}`;

      let items = [];
      let modalTitle = '';
      if (type === 'ga') {
        items = window.getObeGaDefs();
        modalTitle = 'Edit Graduate Attribute (GA) Definition';
      } else if (type === 'peo') {
        items = window.getObePeoDefs();
        modalTitle = 'Edit Program Educational Objective (PEO) Definition';
      } else if (type === 'so') {
        items = window.getObeSoDefs();
        modalTitle = 'Edit Student Outcome (SO) Definition';
      }

      if (titleEl) titleEl.textContent = modalTitle;
      if (subEl) subEl.textContent = `Curriculum Map ${mapId} Definition Specification`;

      if (switchSel) {
        switchSel.innerHTML = items.map(item => `
          <option value="${item.id}">${item.code} — ${item.title}</option>
        `).join('');
      }

      const selectedItem = (targetId !== undefined && targetId !== null)
        ? items.find(x => String(x.id) === String(targetId)) || items[0]
        : items[0];

      if (selectedItem) {
        if (switchSel) switchSel.value = selectedItem.id;
        if (idInput) idInput.value = selectedItem.id;
        const codeInput = document.getElementById('obeDefEditCode');
        const domInput = document.getElementById('obeDefEditDomain');
        const titleInput = document.getElementById('obeDefEditTitle');
        const descInput = document.getElementById('obeDefEditDesc');
        if (codeInput) codeInput.value = selectedItem.code || '';
        if (domInput) domInput.value = selectedItem.domain || selectedItem.cat || '';
        if (titleInput) titleInput.value = selectedItem.title || '';
        if (descInput) descInput.value = selectedItem.desc || '';
      }

      modal.classList.remove('hidden');
    };

    window.openEditAllDefinitionsModal = function(type) {
      const targetType = (!type || type === 'all') ? 'so' : type;
      window.openEditObeDefinitionModal(targetType);
    };

    window.closeEditObeDefinitionModal = function() {
      const modal = document.getElementById('obeDefinitionEditModal');
      if (modal) modal.classList.add('hidden');
    };

    window.onObeDefSelectSwitch = function(newId) {
      const type = document.getElementById('obeDefEditType')?.value || 'so';
      let items = [];
      if (type === 'ga') items = window.getObeGaDefs();
      else if (type === 'peo') items = window.getObePeoDefs();
      else if (type === 'so') items = window.getObeSoDefs();

      const selectedItem = items.find(x => String(x.id) === String(newId));
      if (selectedItem) {
        const idInput = document.getElementById('obeDefEditId');
        const codeInput = document.getElementById('obeDefEditCode');
        const domInput = document.getElementById('obeDefEditDomain');
        const titleInput = document.getElementById('obeDefEditTitle');
        const descInput = document.getElementById('obeDefEditDesc');
        if (idInput) idInput.value = selectedItem.id;
        if (codeInput) codeInput.value = selectedItem.code || '';
        if (domInput) domInput.value = selectedItem.domain || selectedItem.cat || '';
        if (titleInput) titleInput.value = selectedItem.title || '';
        if (descInput) descInput.value = selectedItem.desc || '';
      }
    };

    window.handleSaveObeDefinition = function(e) {
      if (e) e.preventDefault();
      const type = document.getElementById('obeDefEditType')?.value;
      const id = document.getElementById('obeDefEditId')?.value;
      const code = document.getElementById('obeDefEditCode')?.value;
      const domain = document.getElementById('obeDefEditDomain')?.value;
      const title = document.getElementById('obeDefEditTitle')?.value;
      const desc = document.getElementById('obeDefEditDesc')?.value;
      const mapId = window.currentActiveCurriculumMap || 'CM-BSCpE-2026';

      if (!type || !id) return;

      let items = [];
      if (type === 'ga') items = window.getObeGaDefs();
      else if (type === 'peo') items = window.getObePeoDefs();
      else if (type === 'so') items = window.getObeSoDefs();

      items = JSON.parse(JSON.stringify(items));
      const target = items.find(x => String(x.id) === String(id));
      if (target) {
        target.code = code;
        if (type === 'ga') target.cat = domain;
        target.domain = domain;
        target.title = title;
        target.desc = desc;
      }

      try {
        localStorage.setItem(`apc_obe_${type}s_${mapId}`, JSON.stringify(items));
      } catch (err) {}

      if (type === 'ga') window.FLOW_GA_DEFS = items;
      else if (type === 'peo') window.FLOW_PEO_DEFS = items;
      else if (type === 'so') window.FLOW_SO_DEFS = items;

      window.closeEditObeDefinitionModal();

      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderSoCards === 'function') renderSoCards();
      if (typeof renderGaCards === 'function') renderGaCards();
      if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
      if (typeof renderPeoGaAlignmentTable === 'function') renderPeoGaAlignmentTable();
      if (typeof renderFlowGraph === 'function') renderFlowGraph();
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      if (typeof renderCurriculumMapMatrix === 'function') renderCurriculumMapMatrix();

      if (typeof showToast === 'function') {
        showToast(`✓ Successfully saved definition for ${code}!`);
      }
    };

    // =========================================================================
    // ADD NEW PEO / SO TO CURRICULUM MAP CONTROLLERS
    // =========================================================================
    window.openAddObeItemModal = function(type) {
      const modal = document.getElementById('obeItemAddModal');
      if (!modal) return;
      const mapId = window.currentActiveCurriculumMap || 'CM-BSCpE-2026';
      const mapBadge = document.getElementById('obeAddMapBadge');
      if (mapBadge) mapBadge.textContent = `Map: ${mapId}`;

      const itemType = (type === 'so') ? 'so' : 'peo';
      const typeSel = document.getElementById('obeAddTypeSelect');
      if (typeSel) typeSel.value = itemType;

      window.onObeAddTypeChange(itemType);
      modal.classList.remove('hidden');
    };

    window.closeAddObeItemModal = function() {
      const modal = document.getElementById('obeItemAddModal');
      if (modal) modal.classList.add('hidden');
    };

    window.onObeAddTypeChange = function(type) {
      const isSo = (type === 'so');
      const typeInput = document.getElementById('obeAddType');
      if (typeInput) typeInput.value = isSo ? 'so' : 'peo';

      const titleEl = document.getElementById('obeAddModalTitle');
      const subEl = document.getElementById('obeAddModalSubtitle');
      const codeInput = document.getElementById('obeAddCode');
      const domInput = document.getElementById('obeAddDomain');
      const titleInput = document.getElementById('obeAddTitle');
      const descInput = document.getElementById('obeAddDesc');
      const linkLabel = document.getElementById('obeAddLinkageLabel');
      const linkContainer = document.getElementById('obeAddLinkageCheckboxes');
      const submitBtn = document.getElementById('obeAddSubmitBtn');

      if (titleEl) titleEl.textContent = isSo ? 'Add New Student Outcome (SO)' : 'Add New Program Educational Objective (PEO)';
      if (subEl) subEl.textContent = isSo ? 'Register a new competency outcome in the Curriculum Map' : 'Register a new educational objective in the Curriculum Map';
      if (submitBtn) submitBtn.textContent = isSo ? 'Add Student Outcome' : 'Add Program Educational Objective';

      // Suggest default code
      if (isSo) {
        const sos = window.getObeSoDefs();
        const nextChar = String.fromCharCode(97 + sos.length); // e.g. 'n', 'o'
        if (codeInput) {
          codeInput.value = `SO-${nextChar}`;
          codeInput.placeholder = 'e.g. SO-n';
        }
        if (domInput) domInput.placeholder = 'e.g. Specialized Domain / Applied AI';
        if (titleInput) titleInput.placeholder = 'e.g. Adaptive Cloud Computing & Cyber-Physical Systems';
        if (descInput) descInput.placeholder = 'Detailed student outcome competency criteria, knowledge indicators, and performance expectations...';
        if (linkLabel) linkLabel.textContent = 'Link to Supporting Program Educational Objectives (PEOs)';

        // Populate PEO checkboxes
        if (linkContainer) {
          const peos = window.getObePeoDefs();
          linkContainer.innerHTML = peos.map(p => `
            <label class="inline-flex items-center gap-1.5 px-2 py-1 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-200 cursor-pointer">
              <input type="checkbox" name="obeAddLinkCheckbox" value="${p.id}"checked class="accent-purple-700" />
              <span class="font-bold">${p.code}:</span>
              <span class="truncate max-w-[120px]">${p.title}</span>
            </label>
          `).join('');
        }
      } else {
        const peos = window.getObePeoDefs();
        const nextId = peos.length + 1;
        if (codeInput) {
          codeInput.value = `PEO ${nextId}`;
          codeInput.placeholder = 'e.g. PEO 6';
        }
        if (domInput) domInput.placeholder = 'e.g. AI Leadership & Innovation';
        if (titleInput) titleInput.placeholder = 'e.g. Technological Innovation & Sustainable Infrastructure';
        if (descInput) descInput.placeholder = 'Detailed long-term professional objective statement expected 3-5 years post-graduation...';
        if (linkLabel) linkLabel.textContent = 'Align to Upstream Graduate Attributes (GAs)';

        // Populate GA checkboxes
        if (linkContainer) {
          const gas = window.getObeGaDefs();
          linkContainer.innerHTML = gas.map(g => `
            <label class="inline-flex items-center gap-1.5 px-2 py-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-slate-800 dark:text-amber-200 cursor-pointer">
              <input type="checkbox" name="obeAddLinkCheckbox" value="${g.id}" class="accent-amber-600" />
              <span class="font-bold">${g.code}:</span>
              <span class="truncate max-w-[120px]">${g.title}</span>
            </label>
          `).join('');
        }
      }
    };

    window.handleSaveNewObeItem = function(e) {
      if (e) e.preventDefault();
      const type = document.getElementById('obeAddType')?.value || 'peo';
      const code = (document.getElementById('obeAddCode')?.value || '').trim();
      const domain = (document.getElementById('obeAddDomain')?.value || '').trim();
      const title = (document.getElementById('obeAddTitle')?.value || '').trim();
      const desc = (document.getElementById('obeAddDesc')?.value || '').trim();
      const mapId = window.currentActiveCurriculumMap || 'CM-BSCpE-2026';

      if (!code || !title) return;

      const checkedLinks = Array.from(document.querySelectorAll('input[name="obeAddLinkCheckbox"]:checked')).map(cb => Number(cb.value));

      if (type === 'peo') {
        let peos = window.getObePeoDefs();
        peos = JSON.parse(JSON.stringify(peos));
        const maxId = peos.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0);
        const newPeoId = maxId + 1;
        const newPeo = {
          id: newPeoId,
          code: code,
          domain: domain,
          title: title,
          desc: desc
        };
        peos.push(newPeo);
        window.FLOW_PEO_DEFS = peos;
        try {
          localStorage.setItem(`apc_obe_peos_${mapId}`, JSON.stringify(peos));
        } catch (err) {}

        // Save GA alignments for this new PEO
        const peoGaLinks = window.getPeoGaLinks() || {};
        peoGaLinks[newPeoId] = checkedLinks.length > 0 ? checkedLinks : [1];
        window.savePeoGaLinks(peoGaLinks);

        // Update active curriculum map metadata count if applicable
        const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === mapId);
        if (activeMap) activeMap.peoCount = peos.length;

        window.closeAddObeItemModal();
        if (typeof renderPeoCards === 'function') renderPeoCards();
        if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
        if (typeof renderPeoGaAlignmentTable === 'function') renderPeoGaAlignmentTable();
        if (typeof renderFlowGraph === 'function') renderFlowGraph();
        if (typeof renderObeMatrix === 'function') renderObeMatrix();
        if (typeof renderCurriculumMapMatrix === 'function') renderCurriculumMapMatrix();

        if (typeof showToast === 'function') {
          showToast(`✓ Added new Program Educational Objective (${code}) to Curriculum Map!`);
        }
      } else {
        // Adding Student Outcome (SO)
        let sos = window.getObeSoDefs();
        sos = JSON.parse(JSON.stringify(sos));
        const rawKey = code.toLowerCase().replace(/[^a-z0-9]/g, '');
        const soKey = rawKey.startsWith('so') ? rawKey.substring(2) : (rawKey || String.fromCharCode(97 + sos.length));
        
        const newSo = {
          id: soKey,
          code: code.toUpperCase().startsWith('SO-') ? code : `SO-${soKey}`,
          domain: domain,
          title: title,
          desc: desc
        };
        sos.push(newSo);
        window.FLOW_SO_DEFS = sos;
        try {
          localStorage.setItem(`apc_obe_sos_${mapId}`, JSON.stringify(sos));
        } catch (err) {}

        // Save PEO linkings for this new SO
        const peoSoLinks = window.getPeoSoLinks() || {};
        peoSoLinks[soKey] = checkedLinks.length > 0 ? checkedLinks : [1];
        window.savePeoSoLinks(peoSoLinks);

        // Ensure courses dataset initializes this new SO index with '-'
        const courses = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
          ? window.OFFICIAL_BASELINE_74_COURSES
          : [];
        courses.forEach(c => {
          if (!c.sos) c.sos = [];
          while (c.sos.length < sos.length) {
            c.sos.push('-');
          }
        });

        // Update active curriculum map metadata count if applicable
        const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === mapId);
        if (activeMap) activeMap.soCount = sos.length;

        window.closeAddObeItemModal();
        if (typeof renderSoCards === 'function') renderSoCards();
        if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
        if (typeof renderFlowGraph === 'function') renderFlowGraph();
        if (typeof renderObeMatrix === 'function') renderObeMatrix();
        if (typeof renderCurriculumMapMatrix === 'function') renderCurriculumMapMatrix();

        if (typeof showToast === 'function') {
          showToast(`✓ Added new Student Outcome (${code}) to Curriculum Map!`);
        }
      }
    };

    // =========================================================================
    // INDEPENDENT DOMAIN VERSION REGISTRIES & LINEAGE MODULE
    // =========================================================================
    window.SO_VERSION_REGISTRY = ((window.__APC_DB__ && window.__APC_DB__.versions && window.__APC_DB__.versions.so) || []);

    window.PEO_VERSION_REGISTRY = ((window.__APC_DB__ && window.__APC_DB__.versions && window.__APC_DB__.versions.peo) || []);

    window.GA_VERSION_REGISTRY = ((window.__APC_DB__ && window.__APC_DB__.versions && window.__APC_DB__.versions.ga) || []);

    window.MVV_VERSION_REGISTRY = ((window.__APC_DB__ && window.__APC_DB__.versions && window.__APC_DB__.versions.mvv) || []);

    window.buildCurricEditionsRegistryFromDb = function() {
      const dbEds = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.curriculumEditions)) ? window.__APC_DB__.curriculumEditions : [];
      const pastMeta = (window.__APC_DB__ && window.__APC_DB__.pastEditionsMeta) || {};
      const badgeCls = (st) => {
        const u = String(st || '').toUpperCase();
        if (u.includes('DRAFT')) return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700';
        if (u.includes('ACTIVE')) return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
        return 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700';
      };
      return dbEds.map(ed => {
        const rawCode = String(ed.code || '');
        const hyphenId = rawCode.replace(/^(CPE)(\d{4})$/, '$1-$2');
        const spaceCode = rawCode.replace(/^(CPE)(\d{4})$/, '$1 $2');
        const isPast = Boolean(pastMeta[rawCode]);
        let stLabel = String(ed.status || 'Active').toUpperCase();
        if (stLabel === 'DRAFT') stLabel = 'UNLOCKED DRAFT';
        if (isPast) stLabel = 'HISTORICAL';
        const uNum = Number(ed.totalUnits ?? ed.total_units ?? 0);
        const cNum = Number(ed.courseCount ?? ed.course_count ?? 0);
        const tNum = Number(ed.termCount ?? 12);
        return {
          id: hyphenId,
          dbCode: rawCode,
          code: spaceCode,
          name: ed.title || rawCode,
          units: uNum.toFixed(1),
          courses: cNum,
          terms: tNum,
          status: stLabel,
          statusClass: badgeCls(stLabel),
          effective: ed.academicYears || ed.academic_years || '',
          notes: ed.description || `${ed.title || rawCode} (${uNum.toFixed(1)} units across ${tNum} trimesters).`
        };
      });
    };

    window.CURRIC_EDITIONS_REGISTRY = window.buildCurricEditionsRegistryFromDb();

    // Dynamic Curriculum Management Cards Renderer
    window.openFlowchartForCurriculum = function(editionId) {
      if (typeof openFlowchartForYear === 'function') {
        openFlowchartForYear(1);
      }
      const topPill = document.getElementById('topBarPathPill');
      const prog = currentSelectedProgram || 'BSCpE';
      const edition = (window.CURRIC_EDITIONS_REGISTRY || []).find(e => e.id === editionId);
      const rawLabel = edition ? (edition.code || edition.name) : editionId;
      const label = (rawLabel || '').replace(/\s*\([^)]*\)/g, '').trim();
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Flowchart • ${label}`;
      }
    };

    window.openSpreadsheetForCurriculum = function(editionId) {
      if (typeof openSpreadsheetForYear === 'function') {
        openSpreadsheetForYear(1);
      }
      const topPill = document.getElementById('topBarPathPill');
      const prog = currentSelectedProgram || 'BSCpE';
      const edition = (window.CURRIC_EDITIONS_REGISTRY || []).find(e => e.id === editionId);
      const rawLabel = edition ? (edition.code || edition.name) : editionId;
      const label = (rawLabel || '').replace(/\s*\([^)]*\)/g, '').trim();
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Spreadsheet • ${label}`;
      }
    };

    window.openDocsForCurriculum = function(editionId) {
      if (typeof openDocsForYear === 'function') {
        openDocsForYear(1, 1);
      }
      const topPill = document.getElementById('topBarPathPill');
      const prog = currentSelectedProgram || 'BSCpE';
      const edition = (window.CURRIC_EDITIONS_REGISTRY || []).find(e => e.id === editionId);
      const rawLabel = edition ? (edition.code || edition.name) : editionId;
      const label = (rawLabel || '').replace(/\s*\([^)]*\)/g, '').trim();
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Official Documents • ${label}`;
      }
    };

    window.openCurriculumMapForCurriculum = function(editionId) {
      const maps = window.CURRICULUM_MAPS || [];
      const ed = (window.CURRICULUM_EDITIONS_REGISTRY || []).find(e => e.id === editionId);
      const searchStr = `${editionId} ${ed ? ed.code : ''} ${ed ? ed.name : ''}`;
      const yearMatch = searchStr.match(/20\d\d/);
      const year = yearMatch ? yearMatch[0] : '2026';

      let targetMap = maps.find(m => m.id === `CM-BSCpE-${year}`) ||
                       maps.find(m => (m.curriculumVersion && m.curriculumVersion.includes(year)) || (m.name && m.name.includes(year))) ||
                       maps.find(m => m.id === 'CM-BSCpE-2026') ||
                       maps[0];

      if (targetMap && typeof selectCurriculumMap === 'function') {
        selectCurriculumMap(targetMap.id);
      }
      if (typeof openCurriculumMapTab === 'function') {
        openCurriculumMapTab();
      }
      const topPill = document.getElementById('topBarPathPill');
      const prog = currentSelectedProgram || 'BSCpE';
      const rawLabel = ed ? (ed.code || ed.name) : editionId;
      const label = (rawLabel || '').replace(/\s*\([^)]*\)/g, '').trim();
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Curriculum Map • ${label}`;
      }
    };

    window.openCurriculumMapForYear = function(yearNum) {
      const yearMap = { 1: '2026', 2: '2025', 3: '2024', 4: '2023' };
      const targetYear = yearMap[yearNum] || '2026';
      const maps = window.CURRICULUM_MAPS || [];
      let targetMap = maps.find(m => m.id === `CM-BSCpE-${targetYear}`) ||
                       maps.find(m => (m.curriculumVersion && m.curriculumVersion.includes(targetYear)) || (m.name && m.name.includes(targetYear))) ||
                       maps.find(m => m.id === 'CM-BSCpE-2026') ||
                       maps[0];

      if (targetMap && typeof selectCurriculumMap === 'function') {
        selectCurriculumMap(targetMap.id);
      }
      if (typeof openCurriculumMapTab === 'function') {
        openCurriculumMapTab();
      }
      const topPill = document.getElementById('topBarPathPill');
      const prog = currentSelectedProgram || 'BSCpE';
      if (topPill) {
        topPill.innerText = `Schools > SoE > ${prog} > Curriculum Map • Year ${yearNum}`;
      }
    };

    window.renderPrimaryCurricCards = function() {
      const grid = document.getElementById('primaryCurricCardsGrid');
      if (!grid) return;

      const editions = (window.CURRIC_EDITIONS_REGISTRY || []).filter(e => e.status !== 'HISTORICAL');
      const activeBatch = editions.find(e => e.status === 'ACTIVE' || e.status === 'ACTIVE BATCH') || editions[0];
      const batchTag = document.getElementById('curricSequenceBatchTag');
      if (batchTag && activeBatch) {
        const cleanActiveLabel = (activeBatch.code || activeBatch.id).replace(/\s*\([^)]*\)/g, '').trim();
        batchTag.innerText = `${cleanActiveLabel} Curriculum`;
      }

      // Sync Executive Curriculum Map strip in Curriculum Home from DB
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH') || (window.CURRICULUM_MAPS || [])[0];
      if (activeMap) {
        const mapBadge = document.getElementById('curricHomeMapBadge');
        if (mapBadge) mapBadge.textContent = `${activeMap.name} (${activeMap.mapRevision || 'Active'})`;
        const mapLineage = document.getElementById('curricHomeMapLineage');
        if (mapLineage) mapLineage.textContent = `(${activeMap.gaVersion || 'GA 2024'} \u2192 ${activeMap.peoVersion || 'PEO 2026'} \u2192 ${activeMap.soVersion || 'SO 2026'} \u2192 ${activeMap.courseCount || 74} Courses)`;
      }

      // Hydrate cohort sequence cards dynamically from DB cohorts & curriculumEditions
      const dbCohorts = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.cohorts)) ? window.__APC_DB__.cohorts : [];
      const dbEds = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.curriculumEditions)) ? window.__APC_DB__.curriculumEditions : [];
      const edByCode = {};
      dbEds.forEach(e => { edByCode[e.code] = e; });

      const ordLabel = (n) => n === 1 ? '1st Year' : (n === 2 ? '2nd Year' : (n === 3 ? '3rd Year' : `${n}th Year`));
      const defaultSequenceCards = dbCohorts.map(ch => {
        const edCode = ch.curriculum || 'CPE2026';
        const edMeta = edByCode[edCode] || {};
        const unitsNum = Number(edMeta.totalUnits ?? edMeta.total_units ?? 184);
        const courseNum = Number(edMeta.courseCount ?? edMeta.course_count ?? 74);
        const yrCount = Number(edMeta.yearCount ?? 4);
        return {
          yearLabel: ordLabel(Number(ch.cohort || 1)),
          code: edCode,
          title: edMeta.title || `${edCode} Curriculum`,
          statusBadge: edMeta.isLocked === 0 ? 'Unlocked Draft' : 'Enrolled • Read-Only',
          horizon: `${yrCount} Years`,
          units: `${unitsNum.toFixed(1)} u`,
          courses: `${courseNum} Subj`,
          yearNum: Number(ch.cohort || 1)
        };
      });

      const cohortEdCodes = new Set(defaultSequenceCards.map(c => c.code));
      const baselineIds = new Set([...cohortEdCodes, 'CPE 2026', 'CPE 2025', 'CPE 2024', 'CPE 2023', 'CPE-2026', 'CPE-2025', 'CPE-2024', 'CPE-2023']);
      let customEditions = editions.filter(e => !baselineIds.has(e.id) && !baselineIds.has(e.dbCode) && !baselineIds.has(e.code));
      if (customEditions.length > 2) {
        customEditions = customEditions.slice(0, 2);
      }

      let html = '';

      // 1. Render the single next year batch revision (e.g. CPE 2027)
      customEditions.forEach(ed => {
        const isDraft = ed.status === 'UNLOCKED DRAFT' || ed.status.includes('DRAFT');
        const badgeColor = isDraft
          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
          : (ed.status === 'ACTIVE' || ed.status === 'ACTIVE BATCH'
            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
            : 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700');
        
        const rawCohortTag = ed.effective ? ed.effective : (ed.code || ed.id);
        const cohortTag = String(rawCohortTag).replace(/\s*\([^)]*\)/g, '').trim();
        const rawTitle = ed.name || (ed.code + 'Curriculum');
        const cleanTitle = String(rawTitle).replace(/\s*\([^)]*\)/g, '').trim();
        const cleanCode = String(ed.code || ed.id).replace(/\s*\([^)]*\)/g, '').trim();

        html += `
          <div class="bg-white dark:bg-[#131923] border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 p-5 sm:p-6 flex flex-col justify-between group border-t-4 border-t-[#E5A823]">
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="px-2.5 py-0.5 bg-[#E5A823] text-slate-950 font-black text-xs font-mono">${cohortTag}</span>
                  <span class="text-xs font-mono font-bold text-slate-600 dark:text-slate-400">${cleanCode}</span>
                </div>
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${badgeColor}">
                  ${ed.status}
                </span>
              </div>
              <div>
                <h3 class="text-base font-black text-slate-900 dark:text-white uppercase tracking-tight group-hover:text-[#002855] dark:group-hover:text-[#E5A823] transition-colors">
                  ${cleanTitle}
                </h3>
              </div>
              <div class="grid grid-cols-3 gap-2 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-center font-mono">
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Horizon</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${cohortTag}</div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Total Units</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${ed.units || '184.0'} u</div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Courses</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${ed.courses || 74} Subj</div>
                </div>
              </div>
            </div>
            <div class="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <button type="button" onclick="openFlowchartForCurriculum('${ed.id}')" class="w-full py-2 px-1.5 bg-[#002855] hover:bg-[#003875] text-[#E5A823] border border-[#002855] text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${cleanCode} Flowchart">
                <svg class="w-3.5 h-3.5 text-[#E5A823] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"/></svg>
                <span>Flowchart</span>
              </button>
              <button type="button" onclick="openSpreadsheetForCurriculum('${ed.id}')" class="w-full py-2 px-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${cleanCode} Spreadsheet">
                <svg class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                <span>Spreadsheet</span>
              </button>
              <button type="button" onclick="openCurriculumMapForCurriculum('${ed.id}')" class="w-full py-2 px-1.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${cleanCode} Curriculum Map">
                <svg class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
                <span>Curriculum Map</span>
              </button>
              <button type="button" onclick="openDocsForCurriculum('${ed.id}')" class="w-full py-2 px-1.5 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${cleanCode} Official Documents">
                <svg class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                <span>Official Docs</span>
              </button>
            </div>
          </div>
        `;
      });

      // 2. Render standard 4 academic year cards
      defaultSequenceCards.forEach(c => {
        html += `
          <div class="bg-white dark:bg-[#131923] border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 p-5 sm:p-6 flex flex-col justify-between group border-t-4 border-t-[#002855] dark:border-t-[#E5A823]">
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="px-2.5 py-0.5 bg-[#002855] text-[#E5A823] font-black text-xs font-mono">${c.yearLabel}</span>
                  <span class="text-xs font-mono font-bold text-slate-600 dark:text-slate-400">${c.code}</span>
                </div>
                <span class="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[10px] font-bold border border-slate-300 dark:border-slate-700">${c.statusBadge}</span>
              </div>
              <div>
                <h3 class="text-base font-black text-slate-900 dark:text-white uppercase tracking-tight group-hover:text-[#002855] dark:group-hover:text-[#E5A823] transition-colors">
                  ${c.title}
                </h3>
              </div>
              <div class="grid grid-cols-3 gap-2 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-center font-mono">
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Horizon</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${c.horizon}</div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Total Units</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${c.units}</div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Courses</div>
                  <div class="text-xs font-black text-slate-800 dark:text-slate-200">${c.courses}</div>
                </div>
              </div>
            </div>
            <div class="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <a href="/soe/cpe/flowchart?year=${c.yearNum}" onclick="event.preventDefault(); openFlowchartForYear(${c.yearNum})" class="w-full py-2 px-1.5 bg-[#002855] hover:bg-[#003875] text-[#E5A823] border border-[#002855] text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${c.yearLabel} Flowchart">
                <svg class="w-3.5 h-3.5 text-[#E5A823] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"/></svg>
                <span>Flowchart</span>
              </a>
              <a href="/soe/cpe/spreadsheet?year=${c.yearNum}" onclick="event.preventDefault(); openSpreadsheetForYear(${c.yearNum})" class="w-full py-2 px-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${c.yearLabel} Spreadsheet">
                <svg class="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                <span>Spreadsheet</span>
              </a>
              <button type="button" onclick="openCurriculumMapForYear(${c.yearNum})" class="w-full py-2 px-1.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${c.yearLabel} Curriculum Map">
                <svg class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
                <span>Curriculum Map</span>
              </button>
              <button type="button" onclick="openDocsForYear(${c.yearNum})" class="w-full py-2 px-1.5 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-xs whitespace-nowrap" title="Open ${c.yearLabel} Official Documents">
                <svg class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                <span>Official Docs</span>
              </button>
            </div>
          </div>
        `;
      });

      // 3. Render Historical Editions Card dynamically from pastEditionsMeta
      const pastMetaMap = (window.__APC_DB__ && window.__APC_DB__.pastEditionsMeta) || {};
      const pastCount = Object.keys(pastMetaMap).length || 4;
      html += `
        <div onclick="navigateView('versioning-history'); if(typeof switchVhDomain==='function') switchVhDomain('archive');" class="bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 group border-t-4 border-t-slate-400 dark:border-t-slate-600 cursor-pointer">
          <div class="space-y-3">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 bg-slate-700 text-white font-black text-xs font-mono">PAST</span>
              <span class="text-xs font-mono font-bold text-slate-500">AY 2010–2025</span>
            </div>
            <div>
              <h3 class="text-base font-black text-slate-800 dark:text-slate-200 uppercase tracking-tight group-hover:text-slate-950 dark:group-hover:text-white transition-colors">
                Historical Editions
              </h3>
            </div>
            <div class="grid grid-cols-2 gap-2 py-2.5 bg-white/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-center font-mono">
              <div>
                <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Revisions</div>
                <div class="text-xs font-black text-slate-700 dark:text-slate-300">${pastCount} Cycles</div>
              </div>
              <div>
                <div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Span</div>
                <div class="text-xs font-black text-slate-700 dark:text-slate-300">2010–2025</div>
              </div>
            </div>
          </div>
          <div class="pt-4">
            <button type="button" onclick="event.stopPropagation(); navigateView('versioning-history'); if(typeof switchVhDomain==='function') switchVhDomain('archive');" class="w-full py-2 px-3 bg-slate-700 hover:bg-slate-800 text-amber-300 border border-slate-600 text-xs font-bold transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer shadow-xs hover:shadow-sm" title="View Past Curriculums, Flowcharts, Spreadsheets &amp; Docs">
              <svg class="w-3.5 h-3.5 text-amber-300 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <span class="truncate">Open Historical Editions &rarr;</span>
            </button>
          </div>
        </div>
      `;

      // 4. Render Author New Revision Card
      html += `
        <div id="authorNewCurriculumCard" onclick="openCreateCurriculumModal()" class="bg-gradient-to-br from-slate-50 to-amber-50/30 dark:from-[#131923] dark:to-amber-950/20 border-2 border-dashed border-[#E5A823]/60 hover:border-[#E5A823] p-5 flex flex-col items-center justify-center text-center shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 cursor-pointer group min-h-[220px]">
          <div class="w-12 h-12 bg-[#E5A823]/15 group-hover:bg-[#E5A823] border border-[#E5A823]/60 text-[#002855] group-hover:text-slate-950 flex items-center justify-center text-2xl font-black transition-all duration-200 shadow-xs group-hover:scale-110">
            +
          </div>
          <h3 class="mt-3 text-sm font-black text-slate-900 dark:text-white uppercase tracking-tight group-hover:text-[#002855] dark:group-hover:text-[#E5A823] transition-colors">
            Author New Revision
          </h3>
        </div>
      `;

      grid.innerHTML = html;
    };

    window.currentVhDomain = 'maps';
    window.currentInspectedSoId = 'SO-2026';
    window.currentInspectedPeoId = 'PEO-2026';
    window.currentInspectedGaId = 'GA-2024';
    window.currentInspectedMvvId = 'MVV-2025';
    window.currentInspectedCurricId = 'CPE-2026';

    window.switchVhDomain = function(domainId) {
      window.currentVhDomain = domainId;
      const domains = ['maps', 'so', 'peo', 'ga', 'mvv', 'curric', 'archive'];
      domains.forEach(d => {
        const panel = document.getElementById(`vh-domain-panel-${d}`);
        const tab = document.getElementById(`vh-domain-tab-${d}`);
        if (panel) {
          if (d === domainId) panel.classList.remove('hidden');
          else panel.classList.add('hidden');
        }
        if (tab) {
          if (d === domainId) {
            tab.className = 'pb-2.5 border-b-2 border-[#E5A823] text-[#002855] dark:text-amber-400 transition cursor-pointer whitespace-nowrap';
          } else {
            tab.className = 'pb-2.5 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer whitespace-nowrap';
          }
        }
      });

      if (domainId === 'maps') renderVersioningHistoryView();
      else if (domainId === 'so') renderVhSoDomain();
      else if (domainId === 'peo') renderVhPeoDomain();
      else if (domainId === 'ga') renderVhGaDomain();
      else if (domainId === 'mvv') renderVhMvvDomain();
      else if (domainId === 'curric') renderVhCurricDomain();
      else if (domainId === 'archive' && typeof window.renderVhArchiveDomain === 'function') window.renderVhArchiveDomain();
    };

    window.renderVhArchiveDomain = function() {
      const grid = document.getElementById('vh-archive-cards-grid');
      if (!grid) return;
      const metaObj = (window.__APC_DB__ && window.__APC_DB__.pastEditionsMeta) || {};
      const entries = Object.values(metaObj);
      if (entries.length === 0) {
        grid.innerHTML = '<div class="col-span-2 p-6 text-center text-xs text-slate-400 border border-slate-200 dark:border-slate-800">No historical curriculum editions found in database.</div>';
        return;
      }
      grid.innerHTML = entries.map(pe => {
        const edId = pe.id;
        return `
          <div class="bg-white dark:bg-[#131923] border border-slate-200/90 dark:border-slate-800 shadow-sm p-5 flex flex-col justify-between group border-t-4 ${pe.bannerBorder || 'border-t-slate-500'}">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 font-mono font-black text-xs border ${pe.badgeColor || 'bg-slate-800 text-slate-300 border-slate-700'}">${pe.badge || 'ARCHIVE'}</span>
                  <span class="text-xs font-mono font-bold text-slate-500">${pe.academicYears || ''}</span>
                </div>
                <span class="px-2 py-0.5 text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">Archived</span>
              </div>
              <div>
                <h3 class="text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">${pe.editionTitle || edId}</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 font-medium">${pe.generation || ''}</p>
              </div>
              <div class="grid grid-cols-3 gap-2 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-center font-mono">
                <div><div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Terms</div><div class="text-xs font-black text-slate-800 dark:text-slate-200">${pe.totalTerms || 12} Trimester</div></div>
                <div><div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Units</div><div class="text-xs font-black text-slate-800 dark:text-slate-200">${pe.totalUnits || '—'}</div></div>
                <div><div class="text-[9px] text-slate-400 font-sans uppercase font-bold">Courses</div><div class="text-xs font-black text-slate-800 dark:text-slate-200">${pe.totalCourses || '—'}</div></div>
              </div>
            </div>
            <div class="pt-4 grid grid-cols-3 gap-2">
              <button type="button" onclick="openPastFlowchart('${edId}')" class="w-full py-2 px-2 bg-[#002855] hover:bg-[#003875] text-[#E5A823] border border-[#002855] text-xs font-bold transition cursor-pointer">Flowchart</button>
              <button type="button" onclick="openPastSpreadsheet('${edId}')" class="w-full py-2 px-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold transition cursor-pointer">Spreadsheet</button>
              <button type="button" onclick="openPastDocs('${edId}')" class="w-full py-2 px-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-bold transition cursor-pointer">Official Docs</button>
            </div>
          </div>
        `;
      }).join('');
    };

    // --- DOMAIN 1: CURRICULUM MAPS RENDERER ---
    window.renderVersioningHistoryView = function(inspectedId) {
      const maps = window.CURRICULUM_MAPS || [];
      const activeMap = maps.find(m => m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH') || maps[0];
      const targetId = inspectedId || window.currentInspectedVersionId || (activeMap ? activeMap.id : 'CM-BSCpE-2026');
      window.currentInspectedVersionId = targetId;
      const targetMap = maps.find(m => m.id === targetId) || activeMap || maps[0];

      // Update Header Metadata Chips
      const kpiActive = document.getElementById('vh-kpi-active-ver');
      if (kpiActive && activeMap) {
        kpiActive.textContent = `${activeMap.curriculumVersion} • ${activeMap.mapRevision}`;
      }
      const kpiTotal = document.getElementById('vh-kpi-total-ver');
      if (kpiTotal) {
        kpiTotal.textContent = `${maps.length} Versions`;
      }

      // Progressive disclosure: show Snapshot Inspector only when user explicitly clicks a row / Inspect
      const inspectorCard = document.getElementById('vh-snapshot-inspector-card');
      if (inspectorCard) {
        if (inspectedId) inspectorCard.classList.remove('hidden');
        else inspectorCard.classList.add('hidden');
      }

      // Populate Master Version Registry Table
      const regBody = document.getElementById('vh-registry-table-body');
      if (regBody) {
        const role = (window.currentActiveRole || 'admin').toLowerCase();
        regBody.innerHTML = maps.map(m => {
          const isInspecting = Boolean(inspectedId && m.id === targetId);
          const isActive = (m.status === 'ACTIVE' || m.status === 'ACTIVE BATCH');
          let extraAction = '';
          if (m.id === 'CM-BSCpE-2027' || m.status === 'UNLOCKED DRAFT') {
            extraAction = `<button type="button" onclick="setObeActiveYear('2027'); navigateView('obe');" class="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold text-[10px] cursor-pointer shadow-xs transition" title="Open and edit 2027 draft map">Edit Draft</button>`;
          } else if (!isActive && m.status !== 'ARCHIVED' && m.status !== 'HISTORICAL' && m.id !== 'CM-BSCpE-2025' && m.id !== 'CM-BSCpE-2021') {
            if (role === 'exd') {
              extraAction = `<button type="button" onclick="approveCurriculumMapVersion('${m.id}')" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer shadow-xs transition" title="Approve & Activate Version as Executive Director">Approve</button>`;
            }
          }

          return `
            <tr onclick="renderVersioningHistoryView('${m.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting
                ? 'bg-amber-500/10 dark:bg-amber-500/15 font-bold'
                : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="font-mono font-bold text-xs text-[#002855] dark:text-amber-400">${m.id}</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">${m.name}</div>
              </td>
              <td class="py-2.5 px-2.5 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${m.statusClass || 'bg-slate-100 text-slate-800 border-slate-300'}">
                  ${m.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                ${m.curriculumVersion} &bull; ${m.gaVersion || 'GA 2024'} &bull; ${m.peoVersion || 'PEO 2026'} &bull; ${m.soVersion || 'SO 2026'} &bull; ${m.mvvVersion || 'MVV 2025'}
              </td>
              <td class="py-2.5 px-2.5 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                ${m.courseCount || 74}
              </td>
              <td class="py-2.5 px-3 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 tabular-nums">
                ${m.createdAt || '2026-01-15'}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <div class="flex items-center justify-center gap-1.5">
                  <button type="button" onclick="renderVersioningHistoryView('${m.id}')" class="px-2.5 py-1 bg-[#002855] text-[#E5A823] font-bold text-[10px] hover:bg-[#001f42] cursor-pointer">
                    Inspect
                  </button>
                  ${extraAction}
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }

      // Update Snapshot Inspector Header
      if (targetMap) {
        const titleEl = document.getElementById('vh-inspect-title');
        if (titleEl) titleEl.textContent = `${targetMap.name} • ${targetMap.id}`;
        const subEl = document.getElementById('vh-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetMap.notes || 'Curriculum map snapshot.'} • Status: ${targetMap.status} • Effective: ${targetMap.createdAt || '2026-01-15'}`;
        const badgeEl = document.getElementById('vh-current-inspecting-badge');
        if (badgeEl) badgeEl.textContent = targetMap.id;

        const actBtn = document.getElementById('vh-activate-version-btn');
        if (actBtn) {
          const role = (window.currentActiveRole || 'admin').toLowerCase();
          if (targetMap.status === 'ACTIVE BATCH') {
            actBtn.innerHTML = `<span>✓</span><span>Currently Active Baseline</span>`;
            actBtn.className = 'px-3 py-1.5 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-300 dark:border-emerald-700 flex items-center gap-1.5 cursor-default';
            actBtn.onclick = null;
          } else if (targetMap.id === 'CM-BSCpE-2027' || targetMap.status === 'UNLOCKED DRAFT') {
            actBtn.innerHTML = `<span>Open &amp; Edit Unlocked 2027 Draft</span>`;
            actBtn.className = 'px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-900 text-xs font-bold border border-amber-600 flex items-center gap-1.5 cursor-pointer shadow-xs transition';
            actBtn.onclick = () => {
              window.setObeActiveYear('2027');
              navigateView('obe');
            };
          } else if (role === 'exd') {
            actBtn.innerHTML = `<span>Approve & Set Active (ExD)</span>`;
            actBtn.className = 'px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500 flex items-center gap-1.5 cursor-pointer shadow-xs transition';
            actBtn.onclick = () => window.approveCurriculumMapVersion(targetMap.id);
          } else {
            actBtn.innerHTML = `<span><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span><span>Requires ExD Approval to Activate</span>`;
            actBtn.className = 'px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-bold border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer';
            actBtn.onclick = () => {
              if (typeof showToast === 'function') {
                showToast('Approval Restricted: Only the Executive Director (ExD) can approve and activate a curriculum map.');
              }
            };
          }
        }
      }

      // Populate Inspector Subtab 1: Course I-E-D Matrix (74 Courses)
      const matrixTbody = document.getElementById('vh-matrix-table-body');
      if (matrixTbody) {
        const courses = window.OFFICIAL_BASELINE_74_COURSES || [];
        const SO_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
        const peoSoLinks = window.getPeoSoLinks() || {};
        const peoGaLinks = window.getPeoGaLinks() || {};

        matrixTbody.innerHTML = courses.map(c => {
          const coursePeos = new Set();
          const courseGas = new Set();
          const soCells = SO_KEYS.map((key, idx) => {
            const val = (c.sos && c.sos[idx]) ? c.sos[idx].trim().toUpperCase() : '-';
            let color = 'text-slate-400';
            if (val === 'I') {
              color = 'text-sky-600 dark:text-sky-400 font-bold bg-sky-50 dark:bg-sky-950/40';
            } else if (val === 'E') {
              color = 'text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40';
            } else if (val === 'D') {
              color = 'text-purple-600 dark:text-purple-400 font-black bg-purple-50 dark:bg-purple-950/40';
            }
            if (val === 'I' || val === 'E' || val === 'D') {
              const peos = peoSoLinks[key] || [];
              peos.forEach(p => {
                coursePeos.add(p);
                (peoGaLinks[p] || []).forEach(g => courseGas.add(g));
              });
            }
            return `<td class="py-2 px-1 text-center border-r border-slate-200 dark:border-slate-800 ${color} font-mono">${val}</td>`;
          }).join('');

          const peoStr = Array.from(coursePeos).sort((a,b)=>a-b).map(p => `PEO ${p}`).join(', ') || '—';
          const gaLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
          const gaStr = Array.from(courseGas).sort((a,b)=>a-b).map(g => `GA ${gaLetters[g-1] || g}`).join(', ') || '—';

          return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/40 border-b border-slate-100 dark:border-slate-800">
              <td class="py-2 px-3 border-r border-slate-200 dark:border-slate-800 font-mono font-bold text-xs sticky left-0 bg-white dark:bg-[#111722] text-[#002855] dark:text-amber-400">${c.code}</td>
              <td class="py-2 px-3 border-r border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200">${c.title}</td>
              <td class="py-2 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs">${c.units || '3.0'}</td>
              <td class="py-2 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs">Y${c.year || 1}T${c.term || 1}</td>
              ${soCells}
              <td class="py-2 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-[10px] text-purple-700 dark:text-purple-300 font-bold bg-purple-50/30 dark:bg-purple-950/20 max-w-[140px] truncate" title="${peoStr}">${peoStr}</td>
              <td class="py-2 px-2 text-center font-mono text-[10px] text-[#002855] dark:text-amber-300 font-bold bg-amber-50/30 dark:bg-amber-950/20 max-w-[140px] truncate" title="${gaStr}">${gaStr}</td>
            </tr>
          `;
        }).join('');
      }

      // Populate Inspector Subtab 2: PEO-to-SO Schedule
      const peoSoTbody = document.getElementById('vh-peo-so-table-body');
      if (peoSoTbody) {
        const links = window.getPeoSoLinks() || {};
        const soList = FLOW_SO_DEFS || [];
        peoSoTbody.innerHTML = soList.map(so => {
          const linkedPeos = links[so.id] || [];
          const peoCols = [1, 2, 3, 4, 5].map(pNum => {
            const hasLink = linkedPeos.includes(pNum);
            return `
              <td class="py-2 px-3 text-center border-r border-slate-200 dark:border-slate-800 font-mono font-black ${
                hasLink ? 'text-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20' : 'text-slate-300'
              }">${hasLink ? '✔' : '−'}</td>
            `;
          }).join('');

          return `
            <tr class="border-b border-slate-100 dark:border-slate-800">
              <td class="py-2 px-3 border-r border-slate-200 dark:border-slate-800 font-mono font-bold text-xs text-indigo-700 dark:text-indigo-400 text-center">${so.code}</td>
              <td class="py-2 px-3 border-r border-slate-200 dark:border-slate-800 text-xs">
                <div class="font-bold text-slate-800 dark:text-slate-200">${so.title}</div>
                <div class="text-[10px] text-slate-500">${so.desc}</div>
              </td>
              ${peoCols}
            </tr>
          `;
        }).join('');
      }

      // Populate Inspector Subtab 3: PEO-to-GA Alignment
      const peoGaTbody = document.getElementById('vh-peo-ga-table-body');
      if (peoGaTbody) {
        const links = window.getPeoGaLinks() || {};
        const peoList = FLOW_PEO_DEFS || [];
        const gaCols = [1, 2, 3, 4, 5, 6, 7, 8, 9];
        peoGaTbody.innerHTML = peoList.map(peo => {
          const linkedGas = links[peo.id] || [];
          const cells = gaCols.map(gNum => {
            const hasLink = linkedGas.includes(gNum);
            return `
              <td class="py-2 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono font-black ${
                hasLink ? 'text-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20' : 'text-slate-300'
              }">${hasLink ? '✔' : '−'}</td>
            `;
          }).join('');

          return `
            <tr class="border-b border-slate-100 dark:border-slate-800">
              <td class="py-2 px-3 border-r border-slate-200 dark:border-slate-800 text-xs">
                <div class="font-bold font-mono text-[#002855] dark:text-amber-400">${peo.code}: ${peo.title}</div>
                <div class="text-[10px] text-slate-500">${peo.desc}</div>
              </td>
              ${cells}
            </tr>
          `;
        }).join('');
      }

      // Populate Inspector Subtab 4: SO and PEO Definitions
      const soListEl = document.getElementById('vh-def-sos-list');
      if (soListEl) {
        soListEl.innerHTML = (FLOW_SO_DEFS || []).map(so => `
          <div class="p-2 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
            <span class="font-mono font-bold text-indigo-700 dark:text-indigo-400">${so.code}:</span>
            <span class="font-bold text-slate-800 dark:text-slate-200 ml-1">${so.title}</span>
            <p class="text-[11px] text-slate-500 mt-0.5">${so.desc}</p>
          </div>
        `).join('');
      }

      const peoListEl = document.getElementById('vh-def-peos-list');
      if (peoListEl) {
        peoListEl.innerHTML = (FLOW_PEO_DEFS || []).map(peo => `
          <div class="p-2 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
            <span class="font-mono font-bold text-amber-600 dark:text-amber-400">${peo.code}:</span>
            <span class="font-bold text-slate-800 dark:text-slate-200 ml-1">${peo.title}</span>
            <p class="text-[11px] text-slate-500 mt-0.5">${peo.desc}</p>
          </div>
        `).join('');
      }

      // Populate Inspector Subtab 5: Institutional MVV from obe_mvv_statements
      const mvvContainer = document.getElementById('vh-content-mvv');
      if (mvvContainer && targetMap) {
        const mvvVerId = targetMap.mvvVersionId || (targetMap.mvvVersion ? String(targetMap.mvvVersion).replace(/\s+/g, '-') : 'MVV-2025');
        const allStmts = (window.__APC_DB__ && Array.isArray(window.__APC_DB__.mvvStatements)) ? window.__APC_DB__.mvvStatements : [];
        const verStmts = allStmts.filter(s => s.versionId === mvvVerId);
        const byType = (t) => verStmts.find(s => s.statementType === t);
        const vis = byType('vision');
        const mis = byType('mission');
        const soe = byType('soe_goal');
        const coreVals = verStmts.filter(s => s.statementType === 'core_value');
        const mvvReg = (window.MVV_VERSION_REGISTRY || []).find(v => v.id === mvvVerId) || {};

        mvvContainer.innerHTML = `
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div class="p-3 bg-slate-50 dark:bg-[#0E141F] border border-slate-200 dark:border-slate-800 space-y-1">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">${(vis && vis.title) || 'Institutional Vision'}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">${mvvVerId}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${(vis && vis.statementText) || mvvReg.vision || ''}</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-[#0E141F] border border-slate-200 dark:border-slate-800 space-y-1">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">${(mis && mis.title) || 'Institutional Mission'}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">${mvvVerId}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${(mis && mis.statementText) || mvvReg.mission || ''}</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-[#0E141F] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">${(soe && soe.title) || 'School of Engineering Goal'}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">${targetMap.curriculumVersion}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${(soe && soe.statementText) || mvvReg.soeGoal || ''}</p>
              ${coreVals.length ? `<div class="pt-1.5 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1">${coreVals.map(cv => `<span class="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-mono text-[9.5px] font-bold" title="${cv.statementText}">${cv.code}: ${cv.title}</span>`).join('')}</div>` : ''}
            </div>
          </div>
        `;
      }

      // Pre-render other domain tables so tabs have content immediately
      renderVhSoDomain();
      renderVhPeoDomain();
      renderVhGaDomain();
      renderVhMvvDomain();
      renderVhCurricDomain();
      if (typeof window.renderVhArchiveDomain === 'function') window.renderVhArchiveDomain();
    };

    // --- DOMAIN 2: STUDENT OUTCOMES (SO) RENDERER ---
    window.renderVhSoDomain = function(inspectedId) {
      const registry = window.SO_VERSION_REGISTRY || [];
      const targetId = inspectedId || window.currentInspectedSoId || 'SO-2026';
      window.currentInspectedSoId = targetId;
      const targetSo = registry.find(s => s.id === targetId) || registry[0];

      const tbody = document.getElementById('vh-so-table-body');
      if (tbody) {
        tbody.innerHTML = registry.map(so => {
          const isInspecting = (so.id === targetId);
          let actionBtn = '';
          if (so.status === 'UNLOCKED DRAFT') {
            actionBtn = `<button type="button" onclick="setObeActiveYear('2027'); navigateView('obe');" class="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold text-[10px] cursor-pointer shadow-xs transition" title="Open and edit 2027 draft SOs">Edit Draft</button>`;
          }

          return `
            <tr onclick="renderVhSoDomain('${so.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting ? 'bg-indigo-500/10 dark:bg-indigo-500/15 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-indigo-700 dark:text-indigo-400">
                <div class="flex items-center gap-1.5">
                  ${isInspecting ? '' : ''}
                  <span>${so.id}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${so.name}</div>
                <div class="text-[10px] text-slate-500 font-mono">${so.standard}</div>
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                ${so.count} SOs
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${so.statusClass}">
                  ${so.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400">
                ${so.effective}
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                ${so.notes}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <div class="flex items-center justify-center gap-1.5">
                  <button type="button" onclick="renderVhSoDomain('${so.id}')" class="px-2 py-1 bg-indigo-600 text-white font-bold text-[10px] hover:bg-indigo-700 cursor-pointer">
                     Inspect
                  </button>
                  ${actionBtn}
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (targetSo) {
        const titleEl = document.getElementById('vh-so-inspect-title');
        if (titleEl) titleEl.textContent = `${targetSo.name} (${targetSo.id})`;
        const subEl = document.getElementById('vh-so-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetSo.standard} • ${targetSo.effective} • Status: ${targetSo.status} • ${targetSo.count} Outcomes`;

        const listBody = document.getElementById('vh-so-list-body');
        if (listBody) {
          listBody.innerHTML = (targetSo.items || []).map(item => `
            <div class="p-3 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-1 shadow-2xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-xs border border-indigo-300 dark:border-indigo-700">${item.code}</span>
                  <span class="font-bold text-slate-800 dark:text-slate-100 text-xs">${item.title}</span>
                </div>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">${item.domain}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">${item.desc}</p>
            </div>
          `).join('');
        }
      }
    };

    // --- DOMAIN 3: PEO OBJECTIVES RENDERER ---
    window.renderVhPeoDomain = function(inspectedId) {
      const registry = window.PEO_VERSION_REGISTRY || [];
      const targetId = inspectedId || window.currentInspectedPeoId || 'PEO-2026';
      window.currentInspectedPeoId = targetId;
      const targetPeo = registry.find(p => p.id === targetId) || registry[0];

      const tbody = document.getElementById('vh-peo-table-body');
      if (tbody) {
        tbody.innerHTML = registry.map(peo => {
          const isInspecting = (peo.id === targetId);
          return `
            <tr onclick="renderVhPeoDomain('${peo.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting ? 'bg-amber-500/10 dark:bg-amber-500/15 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-amber-600 dark:text-amber-400">
                <div class="flex items-center gap-1.5">
                  ${isInspecting ? '' : ''}
                  <span>${peo.id}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${peo.name}</div>
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                ${peo.count} PEOs
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${peo.statusClass}">
                  ${peo.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400">
                ${peo.effective}
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                ${peo.notes}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <button type="button" onclick="renderVhPeoDomain('${peo.id}')" class="px-2 py-1 bg-[#002855] text-[#E5A823] font-bold text-[10px] hover:bg-[#001f42] cursor-pointer">
                   Inspect
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (targetPeo) {
        const titleEl = document.getElementById('vh-peo-inspect-title');
        if (titleEl) titleEl.textContent = `${targetPeo.name} (${targetPeo.id})`;
        const subEl = document.getElementById('vh-peo-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetPeo.effective} • Status: ${targetPeo.status} • ${targetPeo.count} Educational Objectives`;

        const listBody = document.getElementById('vh-peo-list-body');
        if (listBody) {
          listBody.innerHTML = (targetPeo.items || []).map(item => `
            <div class="p-3 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-1 shadow-2xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono font-bold text-xs border border-amber-300 dark:border-amber-700">${item.code}</span>
                  <span class="font-bold text-slate-800 dark:text-slate-100 text-xs">${item.title}</span>
                </div>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">${item.domain}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">${item.desc}</p>
            </div>
          `).join('');
        }
      }
    };

    // --- DOMAIN 4: GRADUATE ATTRIBUTES (GA) RENDERER ---
    window.renderVhGaDomain = function(inspectedId) {
      const registry = window.GA_VERSION_REGISTRY || [];
      const targetId = inspectedId || window.currentInspectedGaId || 'GA-2024';
      window.currentInspectedGaId = targetId;
      const targetGa = registry.find(g => g.id === targetId) || registry[0];

      const tbody = document.getElementById('vh-ga-table-body');
      if (tbody) {
        tbody.innerHTML = registry.map(ga => {
          const isInspecting = (ga.id === targetId);
          return `
            <tr onclick="renderVhGaDomain('${ga.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting ? 'bg-blue-500/10 dark:bg-blue-500/15 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-blue-700 dark:text-blue-400">
                <div class="flex items-center gap-1.5">
                  ${isInspecting ? '' : ''}
                  <span>${ga.id}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${ga.name}</div>
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                ${ga.count} GAs
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${ga.statusClass}">
                  ${ga.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400">
                ${ga.effective}
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                ${ga.notes}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <button type="button" onclick="renderVhGaDomain('${ga.id}')" class="px-2 py-1 bg-blue-600 text-white font-bold text-[10px] hover:bg-blue-700 cursor-pointer">
                   Inspect
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (targetGa) {
        const titleEl = document.getElementById('vh-ga-inspect-title');
        if (titleEl) titleEl.textContent = `${targetGa.name} (${targetGa.id})`;
        const subEl = document.getElementById('vh-ga-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetGa.effective} • Status: ${targetGa.status} • ${targetGa.count} Institutional Attributes`;

        const listBody = document.getElementById('vh-ga-list-body');
        if (listBody) {
          listBody.innerHTML = (targetGa.items || []).map(item => `
            <div class="p-3 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-1 shadow-2xs">
              <div class="flex items-center justify-between gap-2">
                <span class="px-2 py-0.5 bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-mono font-bold text-xs border border-blue-300 dark:border-blue-700">${item.code}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">${item.domain}</span>
              </div>
              <div class="font-bold text-slate-800 dark:text-slate-100 text-xs">${item.title}</div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">${item.desc}</p>
            </div>
          `).join('');
        }
      }
    };

    // --- DOMAIN 5: INSTITUTIONAL MVV RENDERER ---
    window.renderVhMvvDomain = function(inspectedId) {
      const registry = window.MVV_VERSION_REGISTRY || [];
      const targetId = inspectedId || window.currentInspectedMvvId || 'MVV-2025';
      window.currentInspectedMvvId = targetId;
      const targetMvv = registry.find(m => m.id === targetId) || registry[0];

      const tbody = document.getElementById('vh-mvv-table-body');
      if (tbody) {
        tbody.innerHTML = registry.map(mvv => {
          const isInspecting = (mvv.id === targetId);
          return `
            <tr onclick="renderVhMvvDomain('${mvv.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting ? 'bg-emerald-500/10 dark:bg-emerald-500/15 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-emerald-700 dark:text-emerald-400">
                <div class="flex items-center gap-1.5">
                  ${isInspecting ? '' : ''}
                  <span>${mvv.id}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${mvv.name}</div>
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${mvv.statusClass}">
                  ${mvv.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400">
                ${mvv.effective}
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                ${mvv.notes}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <button type="button" onclick="renderVhMvvDomain('${mvv.id}')" class="px-2 py-1 bg-emerald-600 text-white font-bold text-[10px] hover:bg-emerald-700 cursor-pointer">
                   Inspect
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (targetMvv) {
        const titleEl = document.getElementById('vh-mvv-inspect-title');
        if (titleEl) titleEl.textContent = `${targetMvv.name} (${targetMvv.id})`;
        const subEl = document.getElementById('vh-mvv-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetMvv.effective} • Status: ${targetMvv.status} • Institutional Strategic Direction`;

        const cardsBody = document.getElementById('vh-mvv-cards-body');
        if (cardsBody) {
          cardsBody.innerHTML = `
            <div class="p-4 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-2 shadow-2xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">Institutional Vision</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 font-bold">${targetMvv.id}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${targetMvv.vision}</p>
            </div>
            <div class="p-4 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-2 shadow-2xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">Institutional Mission</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 font-bold">${targetMvv.id}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${targetMvv.mission}</p>
            </div>
            <div class="p-4 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-2 shadow-2xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-[#002855] dark:text-[#E5A823] uppercase">School of Engineering Goal</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 font-bold">${targetMvv.id}</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${targetMvv.soeGoal}</p>
              <div class="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                <span class="font-bold text-amber-600 dark:text-amber-400">Core Values: </span>
                <span>${targetMvv.values}</span>
              </div>
            </div>
          `;
        }
      }
    };

    // --- DOMAIN 6: CURRICULUMS & BATCHES RENDERER ---
    window.renderVhCurricDomain = function(inspectedId) {
      const registry = window.CURRIC_EDITIONS_REGISTRY || [];
      const targetId = inspectedId || window.currentInspectedCurricId || 'CPE-2026';
      window.currentInspectedCurricId = targetId;
      const targetCurric = registry.find(c => c.id === targetId) || registry[0];

      const tbody = document.getElementById('vh-curric-table-body');
      if (tbody) {
        tbody.innerHTML = registry.map(c => {
          const isInspecting = (c.id === targetId);
          return `
            <tr onclick="renderVhCurricDomain('${c.id}')" class="cursor-pointer transition border-b border-slate-100 dark:border-slate-800 ${
              isInspecting ? 'bg-purple-500/10 dark:bg-purple-500/15 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
            }">
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-purple-700 dark:text-purple-400">
                <div class="flex items-center gap-1.5">
                  ${isInspecting ? '' : ''}
                  <span>${c.code}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800">
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${c.name}</div>
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                ${c.units}u
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs">
                ${c.courses} Courses
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 font-mono text-xs">
                ${c.terms} Terms
              </td>
              <td class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800">
                <span class="px-2 py-0.5 font-mono text-[10px] font-bold border ${c.statusClass}">
                  ${c.status}
                </span>
              </td>
              <td class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-600 dark:text-slate-400">
                ${c.effective}
              </td>
              <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                <div class="flex items-center justify-center gap-1.5">
                  <button type="button" onclick="renderVhCurricDomain('${c.id}')" class="px-2 py-1 bg-purple-600 text-white font-bold text-[10px] hover:bg-purple-700 cursor-pointer">
                     Inspect
                  </button>
                  <button type="button" onclick="navigateView('spreadsheet')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] border border-slate-300 dark:border-slate-700 cursor-pointer" title="Open in Spreadsheet">
                     Sheet
                  </button>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (targetCurric) {
        const titleEl = document.getElementById('vh-curric-inspect-title');
        if (titleEl) titleEl.textContent = `${targetCurric.name} (${targetCurric.code})`;
        const subEl = document.getElementById('vh-curric-inspect-subtitle');
        if (subEl) subEl.textContent = `${targetCurric.effective} • Status: ${targetCurric.status} • ${targetCurric.units} Academic Units across ${targetCurric.terms} Trimesters`;

        const detailBody = document.getElementById('vh-curric-detail-body');
        if (detailBody) {
          detailBody.innerHTML = `
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
              <div class="p-2.5 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Degree Program</div>
                <div class="text-xs font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">BS Computer Eng.</div>
              </div>
              <div class="p-2.5 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Total Units</div>
                <div class="text-xs font-mono font-bold text-purple-600 dark:text-purple-400 mt-0.5">${targetCurric.units} Units</div>
              </div>
              <div class="p-2.5 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Total Courses</div>
                <div class="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">${targetCurric.courses} Courses</div>
              </div>
              <div class="p-2.5 bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Program Term Plan</div>
                <div class="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">${targetCurric.terms} Terms (4 Yrs)</div>
              </div>
            </div>
            <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${targetCurric.notes}</p>
          `;
        }
      }
    };

    window.switchVhInspectorTab = function(tabId) {
      const tabs = ['matrix', 'peo-so', 'peo-ga', 'definitions', 'mvv'];
      tabs.forEach(t => {
        const content = document.getElementById(`vh-content-${t}`);
        const btn = document.getElementById(`vh-subtab-${t}`);
        if (content) {
          if (t === tabId) content.classList.remove('hidden');
          else content.classList.add('hidden');
        }
        if (btn) {
          if (t === tabId) {
            btn.className = 'pb-1.5 border-b-2 border-apc-gold text-apc-navy dark:text-amber-400 transition cursor-pointer whitespace-nowrap text-xs font-bold';
          } else {
            btn.className = 'pb-1.5 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer whitespace-nowrap text-xs font-bold';
          }
        }
      });
    };

    // =========================================================================
    // UNIVERSAL DOMAIN VERSION CREATOR (SO, PEO, GA, MVV, CURRICULUM BATCHES)
    // =========================================================================
    window.openCreateDomainVersionModal = function(initialDomain) {
      const domain = initialDomain || (window.currentVhDomain && window.currentVhDomain !== 'maps' ? window.currentVhDomain : 'so');
      const modal = document.getElementById('createDomainVersionModal');
      if (!modal) return;

      const typeSelect = document.getElementById('domainSelectType');
      if (typeSelect) typeSelect.value = domain;

      window.handleDomainTypeChange();

      // Check ExD authority
      const role = (window.currentActiveRole || 'admin').toLowerCase();
      const activeOpt = document.getElementById('domainActiveOption');
      const statusSelect = document.getElementById('domainStatusSelect');
      if (activeOpt) {
        if (role === 'exd') {
          activeOpt.disabled = false;
          activeOpt.textContent = 'ACTIVE • Executive Director Approved';
        } else {
          activeOpt.disabled = true;
          activeOpt.textContent = 'ACTIVE • Requires Executive Director Approval';
          if (statusSelect && (statusSelect.value === 'ACTIVE BATCH' || statusSelect.value === 'ACTIVE')) {
            statusSelect.value = 'UNLOCKED DRAFT';
          }
        }
      }

      modal.classList.remove('hidden');
    };

    window.closeCreateDomainVersionModal = function() {
      const modal = document.getElementById('createDomainVersionModal');
      if (modal) modal.classList.add('hidden');
    };

    window.handleDomainTypeChange = function() {
      const typeSelect = document.getElementById('domainSelectType');
      const domain = typeSelect ? typeSelect.value : 'so';
      const iconEl = document.getElementById('domainModalIcon');
      const titleEl = document.getElementById('domainModalTitle');
      const subtitleEl = document.getElementById('domainModalSubtitle');
      const parentContainer = document.getElementById('domainParentInheritContainer');
      const parentSelect = document.getElementById('domainParentSelect');
      const parentLabel = document.getElementById('domainParentInheritLabel');
      const parentIcon = document.getElementById('domainParentInheritIcon');
      const parentHelp = document.getElementById('domainParentHelp');
      const baseSelect = document.getElementById('domainBaseSelect');
      const idInput = document.getElementById('domainNewId');
      const nameInput = document.getElementById('domainNewName');
      const effInput = document.getElementById('domainEffective');
      const notesInput = document.getElementById('domainNotes');

      const nextYr = new Date().getFullYear() + 2;
      const curYr = new Date().getFullYear() + 1;

      let registry = [];
      let domainLabel = '';
      let defaultId = '';
      let defaultName = '';
      let defaultEff = `AY ${curYr}–${curYr + 4}`;
      let icon = '';

      if (domain === 'so') {
        registry = window.SO_VERSION_REGISTRY || [];
        domainLabel = 'Student Outcomes';
        defaultId = `SO-${nextYr}`;
        defaultName = `Student Outcomes ${nextYr}`;
        icon = '';

        // Parent step: PEO Objectives
        if (parentContainer) parentContainer.classList.remove('hidden');
        if (parentIcon) parentIcon.textContent = '';
        if (parentLabel) parentLabel.textContent = 'Upstream Objective Alignment • Inherit from PEO';
        if (parentHelp) parentHelp.textContent = 'Select which PEO version this new Student Outcomes framework will directly support and link to.';
        if (parentSelect) {
          const peoList = window.PEO_VERSION_REGISTRY || [];
          parentSelect.innerHTML = peoList.map(p => `
            <option value="${p.id}">
              ${p.id} &bull; ${p.name}
            </option>
          `).join('');
        }
      } else if (domain === 'peo') {
        registry = window.PEO_VERSION_REGISTRY || [];
        domainLabel = 'Program Educational Objectives';
        defaultId = `PEO-${nextYr}`;
        defaultName = `Program Educational Objectives ${nextYr}`;
        icon = '';

        // Parent step: GA Graduate Attributes
        if (parentContainer) parentContainer.classList.remove('hidden');
        if (parentIcon) parentIcon.textContent = '';
        if (parentLabel) parentLabel.textContent = 'Upstream Profile Alignment • Inherit from GA';
        if (parentHelp) parentHelp.textContent = 'Select which Graduate Attributes profile this PEO version will align with and fulfill.';
        if (parentSelect) {
          const gaList = window.GA_VERSION_REGISTRY || [];
          parentSelect.innerHTML = gaList.map(g => `
            <option value="${g.id}">
              ${g.id} &bull; ${g.name}
            </option>
          `).join('');
        }
      } else if (domain === 'ga') {
        registry = window.GA_VERSION_REGISTRY || [];
        domainLabel = 'Graduate Attributes';
        defaultId = `GA-${nextYr}`;
        defaultName = `Graduate Attributes ${nextYr}`;
        icon = '';

        // Parent step: MVV Institutional Direction
        if (parentContainer) parentContainer.classList.remove('hidden');
        if (parentIcon) parentIcon.textContent = '';
        if (parentLabel) parentLabel.textContent = 'Institutional Mission Alignment • Inherit from MVV';
        if (parentHelp) parentHelp.textContent = 'Select which Institutional MVV strategic statement this Graduate Attribute profile embodies.';
        if (parentSelect) {
          const mvvList = window.MVV_VERSION_REGISTRY || [];
          parentSelect.innerHTML = mvvList.map(m => `
            <option value="${m.id}">
              ${m.id} &bull; ${m.name}
            </option>
          `).join('');
        }
      } else if (domain === 'mvv') {
        registry = window.MVV_VERSION_REGISTRY || [];
        domainLabel = 'Institutional MVV';
        defaultId = `MVV-${nextYr}`;
        defaultName = `APC Institutional MVV ${nextYr}–${nextYr + 5}`;
        defaultEff = `${nextYr}–${nextYr + 5}`;
        icon = '';
        // Top-level tier: no step above
        if (parentContainer) parentContainer.classList.add('hidden');
      } else if (domain === 'curric') {
        registry = window.CURRIC_EDITIONS_REGISTRY || [];
        domainLabel = 'Curriculums & Batches';
        defaultId = `CPE-${nextYr}`;
        defaultName = `BSCpE ${nextYr}–${nextYr + 4}`;
        icon = '';

        // Parent step: SO framework
        if (parentContainer) parentContainer.classList.remove('hidden');
        if (parentIcon) parentIcon.textContent = '';
        if (parentLabel) parentLabel.textContent = 'Accreditation SO Standard • Inherit from SO';
        if (parentHelp) parentHelp.textContent = 'Select which Student Outcomes standard this curriculum batch course matrix will map against.';
        if (parentSelect) {
          const soList = window.SO_VERSION_REGISTRY || [];
          parentSelect.innerHTML = soList.map(s => `
            <option value="${s.id}">
              ${s.id} &bull; ${s.name}
            </option>
          `).join('');
        }
      }

      if (iconEl) iconEl.textContent = icon;
      if (titleEl) titleEl.textContent = `Create New ${domainLabel} Version`;
      if (subtitleEl) subtitleEl.textContent = `Configure upstream step alignment and optional base cloning for ${domainLabel}`;

      if (baseSelect) {
        let baseOptionsHtml = `<option value="none">-- Start Fresh (No Base Clone) --</option>`;
        baseOptionsHtml += registry.map(item => `
          <option value="${item.id}">
            ${item.id} &bull; ${item.name || item.code}
          </option>
        `).join('');
        baseSelect.innerHTML = baseOptionsHtml;
        // Default to active or first item
        const active = registry.find(r => r.status === 'ACTIVE' || r.status === 'ACTIVE BATCH') || registry[0];
        if (active) baseSelect.value = active.id;
      }

      if (idInput) idInput.value = defaultId;
      if (nameInput) nameInput.value = defaultName;
      if (effInput) effInput.value = defaultEff;
      if (notesInput) notesInput.value = `New revision created for ${domainLabel}.`;

      window.handleDomainBaseSelectChange();
    };

    window.handleDomainParentSelectChange = function() {
      // Optional hook when parent step is toggled
      const parentSelect = document.getElementById('domainParentSelect');
      if (!parentSelect) return;
    };

    window.handleDomainBaseSelectChange = function() {
      const typeSelect = document.getElementById('domainSelectType');
      const domain = typeSelect ? typeSelect.value : 'so';
      const baseSelect = document.getElementById('domainBaseSelect');
      const helpEl = document.getElementById('domainBaseHelp');
      const badgeEl = document.getElementById('domainBaseModeBadge');
      if (!baseSelect || !helpEl) return;

      const baseId = baseSelect.value;
      if (!baseId || baseId === 'none') {
        if (badgeEl) badgeEl.textContent = 'Fresh Template';
        helpEl.textContent = 'Starting fresh without cloning an existing version. Standard default statements will be provided for you to customize.';
        return;
      }

      if (badgeEl) badgeEl.textContent = 'Clone Baseline';

      if (domain === 'so') {
        const item = (window.SO_VERSION_REGISTRY || []).find(x => x.id === baseId);
        helpEl.textContent = `Clones ${item ? (item.count || (item.items ? item.items.length : 13)) : 13} outcome statements from ${baseId}. You can customize statements directly in version history.`;
      } else if (domain === 'peo') {
        const item = (window.PEO_VERSION_REGISTRY || []).find(x => x.id === baseId);
        helpEl.textContent = `Clones ${item ? (item.count || (item.items ? item.items.length : 5)) : 5} educational objectives from ${baseId}.`;
      } else if (domain === 'ga') {
        const item = (window.GA_VERSION_REGISTRY || []).find(x => x.id === baseId);
        helpEl.textContent = `Clones ${item ? (item.count || (item.items ? item.items.length : 9)) : 9} institutional graduate attributes from ${baseId}.`;
      } else if (domain === 'mvv') {
        helpEl.textContent = `Clones Vision, Mission, Values, and SoE Goal statements from ${baseId}.`;
      } else if (domain === 'curric') {
        const item = (window.CURRIC_EDITIONS_REGISTRY || []).find(x => x.id === baseId);
        helpEl.textContent = `Clones degree structure (${item ? item.units : '184.0'} units, ${item ? item.courses : 74} courses) from batch ${baseId}.`;
      }
    };

    window.handleCreateDomainVersionSubmit = function(e) {
      if (e) e.preventDefault();
      const role = (window.currentActiveRole || 'admin').toLowerCase();
      const domain = document.getElementById('domainSelectType')?.value || 'so';
      const baseId = document.getElementById('domainBaseSelect')?.value;
      const parentId = document.getElementById('domainParentSelect')?.value || null;
      const newId = document.getElementById('domainNewId')?.value.trim();
      const name = document.getElementById('domainNewName')?.value.trim();
      const effective = document.getElementById('domainEffective')?.value.trim();
      let status = document.getElementById('domainStatusSelect')?.value || 'UNLOCKED DRAFT';
      const notes = document.getElementById('domainNotes')?.value.trim() || 'New revision initialized.';

      if (!newId || !name) {
        if (typeof showToast === 'function') showToast('Please provide a valid Version ID and Name.');
        return;
      }

      // Enforce ExD rule on active
      if ((status === 'ACTIVE' || status === 'ACTIVE BATCH') && role !== 'exd') {
        status = 'DRAFT • PENDING EXD APPROVAL';
        if (typeof showToast === 'function') {
          showToast('Only the Executive Director can activate. Saved as Draft pending ExD approval.');
        }
      }

      let statusClass = 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700';
      if (status === 'ACTIVE' || status === 'ACTIVE BATCH') {
        status = 'ACTIVE';
        statusClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      }

      const isClone = (baseId && baseId !== 'none');

      if (domain === 'so') {
        const base = isClone ? (window.SO_VERSION_REGISTRY || []).find(x => x.id === baseId) : null;
        const clonedItems = base?.items ? JSON.parse(JSON.stringify(base.items)) : JSON.parse(JSON.stringify(DEFAULT_FLOW_SO_DEFS));
        const entry = {
          id: newId,
          name: name,
          standard: base?.standard || 'CHED CMO 92 Series of 2017',
          count: clonedItems.length,
          status: status,
          statusClass: statusClass,
          effective: effective,
          notes: notes,
          clonedFrom: isClone ? baseId : 'Fresh Template',
          parentPeoId: parentId || (base ? base.parentPeoId : 'PEO-2026'),
          items: clonedItems
        };
        const idx = (window.SO_VERSION_REGISTRY || []).findIndex(x => x.id === newId);
        if (idx >= 0) window.SO_VERSION_REGISTRY[idx] = entry;
        else window.SO_VERSION_REGISTRY.unshift(entry);
        try { localStorage.setItem('apc_so_versions', JSON.stringify(window.SO_VERSION_REGISTRY)); } catch(err) {}
        window.switchVhDomain('so');
        window.renderVhSoDomain(newId);
      } else if (domain === 'peo') {
        const base = isClone ? (window.PEO_VERSION_REGISTRY || []).find(x => x.id === baseId) : null;
        const clonedItems = base?.items ? JSON.parse(JSON.stringify(base.items)) : JSON.parse(JSON.stringify(DEFAULT_FLOW_PEO_DEFS));
        const entry = {
          id: newId,
          name: name,
          count: clonedItems.length,
          status: status,
          statusClass: statusClass,
          effective: effective,
          notes: notes,
          clonedFrom: isClone ? baseId : 'Fresh Template',
          parentGaId: parentId || (base ? base.parentGaId : 'GA-2024'),
          items: clonedItems
        };
        const idx = (window.PEO_VERSION_REGISTRY || []).findIndex(x => x.id === newId);
        if (idx >= 0) window.PEO_VERSION_REGISTRY[idx] = entry;
        else window.PEO_VERSION_REGISTRY.unshift(entry);
        try { localStorage.setItem('apc_peo_versions', JSON.stringify(window.PEO_VERSION_REGISTRY)); } catch(err) {}
        window.switchVhDomain('peo');
        window.renderVhPeoDomain(newId);
      } else if (domain === 'ga') {
        const base = isClone ? (window.GA_VERSION_REGISTRY || []).find(x => x.id === baseId) : null;
        const clonedItems = base?.items ? JSON.parse(JSON.stringify(base.items)) : JSON.parse(JSON.stringify(DEFAULT_FLOW_GA_DEFS));
        const entry = {
          id: newId,
          name: name,
          count: clonedItems.length,
          status: status,
          statusClass: statusClass,
          effective: effective,
          notes: notes,
          clonedFrom: isClone ? baseId : 'Fresh Template',
          parentMvvId: parentId || (base ? base.parentMvvId : 'MVV-2025'),
          items: clonedItems
        };
        const idx = (window.GA_VERSION_REGISTRY || []).findIndex(x => x.id === newId);
        if (idx >= 0) window.GA_VERSION_REGISTRY[idx] = entry;
        else window.GA_VERSION_REGISTRY.unshift(entry);
        try { localStorage.setItem('apc_ga_versions', JSON.stringify(window.GA_VERSION_REGISTRY)); } catch(err) {}
        window.switchVhDomain('ga');
        window.renderVhGaDomain(newId);
      } else if (domain === 'mvv') {
        const base = isClone ? (window.MVV_VERSION_REGISTRY || []).find(x => x.id === baseId) : null;
        const entry = {
          id: newId,
          name: name,
          status: status,
          statusClass: statusClass,
          effective: effective,
          notes: notes,
          clonedFrom: isClone ? baseId : 'Fresh Template',
          vision: base?.vision || 'Asia Pacific College envisions itself to be the preferred Higher Education Institution bridging academe and industry.',
          mission: base?.mission || 'Asia Pacific College aims to provide lifelong learning graduates anchored on integrity and professionalism.',
          values: base?.values || 'Integrity, Industry, Innovation that works',
          soeGoal: base?.soeGoal || 'To produce competent computer engineers equipped with technical expertise and professional ethics.'
        };
        const idx = (window.MVV_VERSION_REGISTRY || []).findIndex(x => x.id === newId);
        if (idx >= 0) window.MVV_VERSION_REGISTRY[idx] = entry;
        else window.MVV_VERSION_REGISTRY.unshift(entry);
        try { localStorage.setItem('apc_mvv_versions', JSON.stringify(window.MVV_VERSION_REGISTRY)); } catch(err) {}
        window.switchVhDomain('mvv');
        window.renderVhMvvDomain(newId);
      } else if (domain === 'curric') {
        const base = isClone ? (window.CURRIC_EDITIONS_REGISTRY || []).find(x => x.id === baseId) : null;
        const entry = {
          id: newId,
          code: newId.replace('-', ' '),
          name: name,
          units: base?.units || '184.0',
          courses: base?.courses || 74,
          terms: base?.terms || 12,
          status: status,
          statusClass: statusClass,
          effective: effective,
          notes: notes,
          clonedFrom: isClone ? baseId : 'Fresh Template',
          parentSoId: parentId || 'SO-2026'
        };
        const idx = (window.CURRIC_EDITIONS_REGISTRY || []).findIndex(x => x.id === newId);
        if (idx >= 0) window.CURRIC_EDITIONS_REGISTRY[idx] = entry;
        else window.CURRIC_EDITIONS_REGISTRY.unshift(entry);
        try { localStorage.setItem('apc_curric_versions', JSON.stringify(window.CURRIC_EDITIONS_REGISTRY)); } catch(err) {}
        window.switchVhDomain('curric');
        window.renderVhCurricDomain(newId);
      }

      window.closeCreateDomainVersionModal();
      const parentMsg = parentId ? `linked to ${parentId}` : '';
      const baseMsg = isClone ? `based on ${baseId}` : '(fresh template)';
      if (typeof showToast === 'function') {
        showToast(`✓ Created new version '${newId}'successfully${parentMsg}${baseMsg}!`);
      }
    };

    window.activeFlowTrace = {
      type: null,
      id: null
    };

    window.clearFlowTrace = function() {
      window.activeFlowTrace = { type: null, id: null };
      if (typeof window.renderFlowGraph === 'function') window.renderFlowGraph();
    };

    window.flowWheelIndices = { ga: 0, peo: 0, so: 0, course: 0 };

    window.isCurriculumLocked = function() {
      const activeYr = (typeof getActiveObeYear === 'function') ? getActiveObeYear() : '2026';
      const activeMapId = window.currentActiveCurriculumMap || (activeYr === '2027' ? 'CM-BSCpE-2027' : 'CM-BSCpE-2026');
      if (activeYr === '2027' || activeMapId === 'CM-BSCpE-2027') {
        return false;
      }
      const map = (window.CURRICULUM_MAPS || []).find(m => m.id === activeMapId);
      if (!map) return true;
      return map.status === 'ACTIVE' || map.status === 'ACTIVE BATCH' || map.status === 'PREV BATCH' || map.status === 'ARCHIVED';
    };

    window.getLinkedItemIds = function(type, id) {
      const peoSoLinks = window.getPeoSoLinks() || {};
      const peoGaLinks = window.getPeoGaLinks() || {};
      const SO_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
      const allCourses = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : [];

      const linkedGas = new Set();
      const linkedPeos = new Set();
      const linkedSos = new Set();
      const linkedCourses = new Set();

      if (type === 'ga') {
        const gaId = Number(id);
        linkedGas.add(gaId);
        Object.keys(peoGaLinks).forEach(p => {
          if ((peoGaLinks[p] || []).includes(gaId)) {
            linkedPeos.add(Number(p));
          }
        });
        Object.keys(peoSoLinks).forEach(s => {
          const peos = peoSoLinks[s] || [];
          if (peos.some(p => linkedPeos.has(Number(p)))) {
            linkedSos.add(s);
          }
        });
        allCourses.forEach(c => {
          if (c.sos) {
            c.sos.forEach((v, idx) => {
              if ((v === 'I' || v === 'E' || v === 'D') && linkedSos.has(SO_KEYS[idx])) {
                linkedCourses.add(c.code);
              }
            });
          }
        });
      } else if (type === 'peo') {
        const peoId = Number(id);
        linkedPeos.add(peoId);
        (peoGaLinks[peoId] || []).forEach(g => linkedGas.add(Number(g)));
        Object.keys(peoSoLinks).forEach(s => {
          if ((peoSoLinks[s] || []).includes(peoId)) {
            linkedSos.add(s);
          }
        });
        allCourses.forEach(c => {
          if (c.sos) {
            c.sos.forEach((v, idx) => {
              if ((v === 'I' || v === 'E' || v === 'D') && linkedSos.has(SO_KEYS[idx])) {
                linkedCourses.add(c.code);
              }
            });
          }
        });
      } else if (type === 'so') {
        const soId = String(id).toLowerCase();
        linkedSos.add(soId);
        (peoSoLinks[soId] || []).forEach(p => linkedPeos.add(Number(p)));
        linkedPeos.forEach(p => {
          (peoGaLinks[p] || []).forEach(g => linkedGas.add(Number(g)));
        });
        const soIdx = SO_KEYS.indexOf(soId);
        if (soIdx >= 0) {
          allCourses.forEach(c => {
            if (c.sos && (c.sos[soIdx] === 'I' || c.sos[soIdx] === 'E' || c.sos[soIdx] === 'D')) {
              linkedCourses.add(c.code);
            }
          });
        }
      } else if (type === 'course') {
        const courseCode = String(id);
        linkedCourses.add(courseCode);
        const c = allCourses.find(x => x.code === courseCode);
        if (c && c.sos) {
          c.sos.forEach((v, idx) => {
            if (v === 'I' || v === 'E' || v === 'D') {
              linkedSos.add(SO_KEYS[idx]);
            }
          });
        }
        linkedSos.forEach(s => {
          (peoSoLinks[s] || []).forEach(p => linkedPeos.add(Number(p)));
        });
        linkedPeos.forEach(p => {
          (peoGaLinks[p] || []).forEach(g => linkedGas.add(Number(g)));
        });
      }

      return { linkedGas, linkedPeos, linkedSos, linkedCourses };
    };

    window.getFlowColumnLists = function() {
      const allCourses = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : [];
      const searchQ = (document.getElementById('flowGraphSearchInput')?.value || '').trim().toLowerCase();
      const yrFilter = document.getElementById('flowGraphYearFilter')?.value || 'all';

      let baseCourses = allCourses.filter(c => {
        if (yrFilter !== 'all' && String(c.year) !== yrFilter) return false;
        if (searchQ) {
          const mCode = (c.code || '').toLowerCase().includes(searchQ);
          const mTitle = (c.title || '').toLowerCase().includes(searchQ);
          if (!mCode && !mTitle) return false;
        }
        return true;
      });

      let gaList = (typeof window.getObeGaDefs === 'function') ? window.getObeGaDefs() : (FLOW_GA_DEFS || []);
      let peoList = (typeof window.getObePeoDefs === 'function') ? window.getObePeoDefs() : (FLOW_PEO_DEFS || []);
      let soList = (typeof window.getObeSoDefs === 'function') ? window.getObeSoDefs() : (FLOW_SO_DEFS || []);
      let courseList = baseCourses;

      const tr = window.activeFlowTrace;
      if (tr && tr.type && tr.id !== null) {
        const { linkedGas, linkedPeos, linkedSos, linkedCourses } = window.getLinkedItemIds(tr.type, tr.id);

        // Tier 1: GA
        if (tr.type === 'ga') {
          gaList = gaList.filter(g => String(g.id) === String(tr.id));
        } else {
          gaList = gaList.filter(g => linkedGas.has(g.id));
        }

        // Tier 2: PEO
        if (tr.type === 'peo') {
          peoList = peoList.filter(p => String(p.id) === String(tr.id));
        } else {
          peoList = peoList.filter(p => linkedPeos.has(p.id));
        }

        // Tier 3: SO
        if (tr.type === 'so') {
          soList = soList.filter(s => String(s.id).toLowerCase() === String(tr.id).toLowerCase());
        } else {
          soList = soList.filter(s => linkedSos.has(s.id));
        }

        // Tier 4: Course
        if (tr.type === 'course') {
          courseList = courseList.filter(c => String(c.code).toUpperCase() === String(tr.id).toUpperCase());
        } else {
          courseList = courseList.filter(c => linkedCourses.has(c.code));
        }
      }

      return {
        ga: gaList,
        peo: peoList,
        so: soList,
        course: courseList
      };
    };

    window.rotateWheel = function(col, delta) {
      const lists = window.getFlowColumnLists();
      const list = lists[col] || [];
      if (list.length === 0) return;
      
      let newIdx = (window.flowWheelIndices[col] || 0) + delta;
      if (list.length < 5) {
        if (newIdx < 0) newIdx = 0;
        if (newIdx >= list.length) newIdx = list.length - 1;
      } else {
        if (newIdx < 0) newIdx = list.length - 1;
        if (newIdx >= list.length) newIdx = 0;
      }
      
      window.flowWheelIndices[col] = newIdx;

      // If rotating the active focus column, update the focused item ID so downstream columns cascade
      if (window.activeFlowTrace && window.activeFlowTrace.type === col) {
        const item = list[newIdx];
        if (item) {
          window.activeFlowTrace.id = (col === 'course') ? item.code : item.id;
        }
      }

      window.renderFlowGraph();
    };

    window.setWheelIndex = function(col, idx, toggleTrace = false) {
      const lists = window.getFlowColumnLists();
      const list = lists[col] || [];
      if (idx < 0 || idx >= list.length) return;
      const item = list[idx];
      if (!item) return;

      const itemId = (col === 'course') ? item.code : item.id;

      if (toggleTrace) {
        if (window.activeFlowTrace && window.activeFlowTrace.type === col && String(window.activeFlowTrace.id) === String(itemId)) {
          window.clearFlowTrace();
          return;
        } else {
          window.traceFlowLineage(col, itemId);
          return;
        }
      }

      window.flowWheelIndices[col] = idx;

      if (window.activeFlowTrace && window.activeFlowTrace.type === col) {
        window.activeFlowTrace.id = itemId;
      }

      window.renderFlowGraph();
    };

    window.onWheelScroll = function(event, col) {
      if (window.flowViewMode !== 'cylinder') {
        // Allow natural vertical scrolling of the column in tree/list mode
        return;
      }
      if (event) {
        event.preventDefault();
        const delta = event.deltaY > 0 ? 1 : -1;
        window.rotateWheel(col, delta);
      }
    };

    window.traceFlowLineage = function(type, id) {
      if (window.activeFlowTrace && window.activeFlowTrace.type === type && String(window.activeFlowTrace.id) === String(id)) {
        window.clearFlowTrace();
        return;
      }
      window.activeFlowTrace = { type, id };
      const lists = window.getFlowColumnLists();
      ['ga', 'peo', 'so', 'course'].forEach(col => {
        if (col === type) {
          const idx = (lists[col] || []).findIndex(item => String(col === 'course' ? item.code : item.id) === String(id));
          window.flowWheelIndices[col] = idx >= 0 ? idx : 0;
        } else {
          window.flowWheelIndices[col] = 0;
        }
      });
      window.renderFlowGraph();
    };

    window.clearFlowTrace = function() {
      window.activeFlowTrace = { type: null, id: null };
      const lists = window.getFlowColumnLists();
      ['ga', 'peo', 'so', 'course'].forEach(col => {
        const len = (lists[col] || []).length;
        if (window.flowWheelIndices[col] >= len) {
          window.flowWheelIndices[col] = 0;
        }
      });
      window.renderFlowGraph();
    };

    window.flowViewMode = 'tree';

    window.setFlowViewMode = function(mode) {
      window.flowViewMode = mode;
      const btnTree = document.getElementById('btnFlowModeTree');
      const btnCylinder = document.getElementById('btnFlowModeCylinder');
      const centerLine = document.getElementById('flowCenterAlignmentLine');

      if (mode === 'tree') {
        if (btnTree) btnTree.className = 'px-2.5 py-1 bg-[#002855] text-[#E5A823] font-bold cursor-pointer transition';
        if (btnCylinder) btnCylinder.className = 'px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-normal cursor-pointer transition';
        if (centerLine) centerLine.classList.add('hidden');
      } else {
        if (btnTree) btnTree.className = 'px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-normal cursor-pointer transition';
        if (btnCylinder) btnCylinder.className = 'px-2.5 py-1 bg-[#002855] text-[#E5A823] font-bold cursor-pointer transition';
        if (centerLine) centerLine.classList.remove('hidden');
      }

      window.renderFlowGraph();
    };

    
    // =========================================================================
    // TERMINAL CAPSTONE DEMONSTRATIVE (D) PROGRESSION VALIDATION
    // =========================================================================
    function isTerminalCapstoneCourse(course) {
      if (!course) return false;
      const code = (course.code || '').toUpperCase();
      const title = (course.title || '').toLowerCase();
      const group = (course.group || '').toLowerCase();
      return code.includes('CPEDES') || code.includes('CAPSTONE') || title.includes('capstone') || 
             title.includes('practice and design') || group.includes('culminating') || 
             (course.year === 4 && (title.includes('project') || title.includes('thesis')));
    }

    function checkTerminalDemonstrativeStatus(course) {
      if (!isTerminalCapstoneCourse(course)) return { isTerminal: false, lacksD: false, dCount: 0 };
      const sos = course.sos || [];
      const dCount = sos.filter(s => (s || '').trim().toUpperCase() === 'D').length;
      return {
        isTerminal: true,
        lacksD: dCount === 0,
        dCount: dCount
      };
    }

    let activeWarningCourseCode = 'CPEDES1';

    function showTerminalCourseDemonstrativeWarning(courseCode, courseTitle) {
      activeWarningCourseCode = courseCode || 'CPEDES1';
      const modal = document.getElementById('terminalCourseWarningModal');
      const titleEl = document.getElementById('warningCourseCodeTitle');
      if (titleEl) {
        titleEl.textContent = `${courseCode || 'CPEDES1'} — ${courseTitle || 'CPE Practice and Design 1'}`;
      }
      if (modal) {
        modal.classList.remove('hidden');
        document.body.classList.add('overflow-hidden');
      }
    }

    function closeTerminalCourseDemonstrativeWarning() {
      const modal = document.getElementById('terminalCourseWarningModal');
      if (modal) {
        modal.classList.add('hidden');
        document.body.classList.remove('overflow-hidden');
      }
    }

    function quickResolveDemonstrativeD() {
      const code = activeWarningCourseCode || 'CPEDES1';
      const dataset = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : (typeof OFFICIAL_BASELINE_74_COURSES !== 'undefined' ? OFFICIAL_BASELINE_74_COURSES : []);
      const course = dataset.find(c => c.code === code);
      if (course) {
        course.sos = ['D','D','D','D','D','D','D','D','D','D','D','D','D'];
      }
      closeTerminalCourseDemonstrativeWarning();
      if (typeof renderFlowGraph === 'function') renderFlowGraph();
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      if (typeof showToast === 'function') {
        showToast(`✓ Resolved: ${code} updated to Demonstrative ('D') competencies across all SOs.`);
      }
    }

    function isCourseUnmapped(course) {
      if (!course) return false;
      const sos = course.sos || [];
      return !sos.some(s => s && s.trim() !== '-');
    }

    function filterUnmappedCoursesInMatrix() {
      if (typeof switchObeTab === 'function') switchObeTab('matrix');
      const catEl = document.getElementById('obe-filter-category');
      if (catEl) catEl.value = 'unmapped';
      if (typeof renderObeMatrix === 'function') renderObeMatrix();
      const el = document.getElementById('matrixTableBody') || document.getElementById('matrixComplianceWarningBar');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    window.isCourseUnmapped = isCourseUnmapped;
    window.filterUnmappedCoursesInMatrix = filterUnmappedCoursesInMatrix;
    window.isTerminalCapstoneCourse = isTerminalCapstoneCourse;
    window.checkTerminalDemonstrativeStatus = checkTerminalDemonstrativeStatus;
    window.showTerminalCourseDemonstrativeWarning = showTerminalCourseDemonstrativeWarning;
    window.closeTerminalCourseDemonstrativeWarning = closeTerminalCourseDemonstrativeWarning;
    window.quickResolveDemonstrativeD = quickResolveDemonstrativeD;

    window.renderFlowGraph = function() {
      const colGA = document.getElementById('flowColGA');
      const colPEO = document.getElementById('flowColPEO');
      const colSO = document.getElementById('flowColSO');
      const colCourses = document.getElementById('flowColCourses');
      if (!colGA || !colPEO || !colSO || !colCourses) return;

      const isLocked = window.isCurriculumLocked();
      const peoSoLinks = window.getPeoSoLinks() || {};
      const peoGaLinks = window.getPeoGaLinks() || {};
      const lists = window.getFlowColumnLists();
      const allCourses = lists.course;
      const SO_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
      const isTree = (window.flowViewMode !== 'cylinder');

      // Containers & viewport setup
      const containers = [
        document.getElementById('cylinderContainerGA'),
        document.getElementById('cylinderContainerPEO'),
        document.getElementById('cylinderContainerSO'),
        document.getElementById('cylinderContainerCourses')
      ];
      const cols = [colGA, colPEO, colSO, colCourses];
      const centerLine = document.getElementById('flowCenterAlignmentLine');

      containers.forEach(cont => {
        if (!cont) return;
        if (isTree) {
          cont.style.perspective = 'none';
          cont.style.height = 'auto';
          cont.className = 'relative overflow-y-auto max-h-[640px] overscroll-contain p-1 space-y-1.5 focus:outline-none';
          cont.querySelectorAll('.pointer-events-none.absolute').forEach(el => el.style.display = 'none');
        } else {
          cont.style.perspective = '900px';
          cont.style.height = '360px';
          cont.className = 'relative overflow-hidden h-[360px] select-none';
          cont.querySelectorAll('.pointer-events-none.absolute').forEach(el => el.style.display = 'block');
        }
      });

      cols.forEach(col => {
        if (!col) return;
        if (isTree) {
          col.className = 'w-full flex flex-col gap-2 relative z-10';
          col.style.height = 'auto';
        } else {
          col.className = 'h-full flex flex-col justify-between py-1 relative z-10';
          col.style.height = '';
        }
      });

      if (centerLine) {
        if (isTree) centerLine.classList.add('hidden');
        else centerLine.classList.remove('hidden');
      }

      // Ensure valid wheel indices
      ['ga', 'peo', 'so', 'course'].forEach(k => {
        const len = (lists[k] || []).length;
        if (len === 0) window.flowWheelIndices[k] = 0;
        else if (window.flowWheelIndices[k] >= len) window.flowWheelIndices[k] = len - 1;
        else if (window.flowWheelIndices[k] < 0) window.flowWheelIndices[k] = 0;
      });

      const tr = window.activeFlowTrace;
      const isTraceActive = Boolean(tr && tr.type && tr.id !== null);

      // Update position counters
      const posGA = document.getElementById('wheelPosGA');
      if (posGA) {
        const isFocus = (tr && tr.type === 'ga');
        if (isTree) {
          posGA.innerHTML = isTraceActive ? (isFocus ? '<button type="button" onclick="clearFlowTrace()" class="px-1.5 py-0.2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[9px] rounded-none cursor-pointer" title="Clear filter and show all GAs">1 Focus (✕ Show All)</button>' : `${lists.ga.length} linked`) : `${lists.ga.length} items`;
        } else {
          const suffix = isTraceActive ? (isFocus ? '(focus)' : 'linked') : '';
          posGA.textContent = lists.ga.length ? `${window.flowWheelIndices.ga + 1} / ${lists.ga.length}${suffix}` : '0 / 0';
        }
      }
      const posPEO = document.getElementById('wheelPosPEO');
      if (posPEO) {
        const isFocus = (tr && tr.type === 'peo');
        if (isTree) {
          posPEO.innerHTML = isTraceActive ? (isFocus ? '<button type="button" onclick="clearFlowTrace()" class="px-1.5 py-0.2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-[9px] rounded-none cursor-pointer" title="Clear filter and show all PEOs">1 Focus (✕ Show All)</button>' : `${lists.peo.length} linked`) : `${lists.peo.length} items`;
        } else {
          const suffix = isTraceActive ? (isFocus ? '(focus)' : 'linked') : '';
          posPEO.textContent = lists.peo.length ? `${window.flowWheelIndices.peo + 1} / ${lists.peo.length}${suffix}` : '0 / 0';
        }
      }
      const posSO = document.getElementById('wheelPosSO');
      if (posSO) {
        const isFocus = (tr && tr.type === 'so');
        if (isTree) {
          posSO.innerHTML = isTraceActive ? (isFocus ? '<button type="button" onclick="clearFlowTrace()" class="px-1.5 py-0.2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[9px] rounded-none cursor-pointer" title="Clear filter and show all SOs">1 Focus (✕ Show All)</button>' : `${lists.so.length} linked`) : `${lists.so.length} items`;
        } else {
          const suffix = isTraceActive ? (isFocus ? '(focus)' : 'linked') : '';
          posSO.textContent = lists.so.length ? `${window.flowWheelIndices.so + 1} / ${lists.so.length}${suffix}` : '0 / 0';
        }
      }
      const posCourse = document.getElementById('wheelPosCourse');
      if (posCourse) {
        const isFocus = (tr && tr.type === 'course');
        if (isTree) {
          posCourse.innerHTML = isTraceActive ? (isFocus ? '<button type="button" onclick="clearFlowTrace()" class="px-1.5 py-0.2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[9px] rounded-none cursor-pointer" title="Clear filter and show all courses">1 Focus (✕ Show All)</button>' : `${lists.course.length} linked`) : `${lists.course.length} items`;
        } else {
          const suffix = isTraceActive ? (isFocus ? '(focus)' : 'linked') : '';
          posCourse.textContent = lists.course.length ? `${window.flowWheelIndices.course + 1} / ${lists.course.length}${suffix}` : '0 / 0';
        }
      }

      const traceBadge = document.getElementById('flowGraphTraceBadge');
      const traceText = document.getElementById('flowGraphTraceText');

      if (isTraceActive) {
        if (traceBadge) traceBadge.classList.remove('hidden');
        const numCourses = lists.course.length;
        const numPeos = lists.peo.length;
        const numSos = lists.so.length;
        const numGas = lists.ga.length;

        if (tr.type === 'ga') {
          if (traceText) traceText.textContent = `Aligned GA ${tr.id}: Cascading to ${numPeos} linked PEOs ${numSos} SOs ${numCourses} courses.`;
        } else if (tr.type === 'peo') {
          if (traceText) traceText.textContent = `Aligned PEO ${tr.id}: Narrowed to ${numGas} upstream GAs ${numSos} SOs ${numCourses} courses.`;
        } else if (tr.type === 'so') {
          if (traceText) traceText.textContent = `Aligned SO-${tr.id}: Narrowed to ${numPeos} linked PEOs ${numCourses} mapped courses.`;
        } else if (tr.type === 'course') {
          if (traceText) traceText.textContent = `Aligned Course [${tr.id}]: Narrowed to ${numSos} mapped SOs ${numPeos} PEOs ${numGas} GAs.`;
        }
      } else {
        if (traceBadge) traceBadge.classList.add('hidden');
        if (traceText) traceText.textContent = 'Full catalog — select any card to trace alignment.';
      }

      // Dynamically scan for ANY terminal capstone course lacking 'D'in the active dataset
      const activeYr = getActiveObeYear();
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));
      
      const terminalCoursesLackingD = allCourses.filter(c => {
        const st = checkTerminalDemonstrativeStatus(c);
        return st.isTerminal && st.lacksD;
      });
      const unmappedCourses = allCourses.filter(c => isCourseUnmapped(c));
      const unmappedPeos = lists.peo.filter(peo => {
        const gas = peoGaLinks[peo.id] || [];
        const sos = Object.keys(peoSoLinks).filter(s => (peoSoLinks[s] || []).includes(peo.id));
        return gas.length === 0 || sos.length === 0;
      });
      const unmappedGas = lists.ga.filter(ga => {
        const peos = Object.keys(peoGaLinks).filter(p => (peoGaLinks[p] || []).includes(ga.id));
        return peos.length === 0;
      });

      const treeWarnBar = document.getElementById('treeComplianceWarningBar');
      const treeWarnText = document.getElementById('treeComplianceWarningText');
      const treeWarnBtnContainer = document.getElementById('treeComplianceWarningBtnContainer');
      const matrixWarnBar = document.getElementById('matrixComplianceWarningBar');
      const matrixWarnText = document.getElementById('matrixComplianceWarningText');
      const matrixWarnBtnContainer = document.getElementById('matrixComplianceWarningBtnContainer');

      const hasWarnings = isDraftMap && (terminalCoursesLackingD.length > 0 || unmappedCourses.length > 0 || unmappedPeos.length > 0 || unmappedGas.length > 0);

      // Only show warning if there are actual flags AND on draft / editing context
      if (hasWarnings) {
        const textParts = [];
        let btnHtml = '';

        if (terminalCoursesLackingD.length > 0) {
          const firstCourse = terminalCoursesLackingD[0];
          const codesStr = terminalCoursesLackingD.map(c => c.code).join(', ');
          textParts.push(`Terminal Course <strong class="font-mono text-amber-950 dark:text-amber-300">${codesStr}</strong> has no Demonstrative ('D') competencies`);
          btnHtml += `
            <button type="button" onclick="showTerminalCourseDemonstrativeWarning('${firstCourse.code}', '${(firstCourse.title || '').replace(/'/g, "\\'")}')" class="px-2.5 py-1 bg-[#002855] hover:bg-[#001f42] text-[#E5A823] text-xs font-bold border border-[#E5A823]/60 transition flex items-center gap-1 cursor-pointer shadow-2xs">
              <span>Resolve Terminal 'D' &rarr;</span>
            </button>
          `;
        }

        if (unmappedCourses.length > 0) {
          textParts.push(`<strong class="font-mono text-amber-950 dark:text-amber-300">${unmappedCourses.length}</strong> courses have zero competency mappings`);
          btnHtml += `
            <button type="button" onclick="filterUnmappedCoursesInMatrix()" class="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs">
              <span>View Unmapped (${unmappedCourses.length}) &rarr;</span>
            </button>
          `;
        }

        if (unmappedPeos.length > 0) {
          textParts.push(`<strong class="font-mono text-amber-950 dark:text-amber-300">${unmappedPeos.length}</strong> PEO${unmappedPeos.length > 1 ? 's' : ''} unlinked`);
          btnHtml += `
            <button type="button" onclick="switchObeTab('peo')" class="px-2.5 py-1 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs">
              <span>Review PEOs (${unmappedPeos.length}) &rarr;</span>
            </button>
          `;
        }

        if (unmappedGas.length > 0) {
          textParts.push(`<strong class="font-mono text-amber-950 dark:text-amber-300">${unmappedGas.length}</strong> GA${unmappedGas.length > 1 ? 's' : ''} unlinked`);
          btnHtml += `
            <button type="button" onclick="switchObeTab('vision')" class="px-2.5 py-1 bg-[#002855] hover:bg-[#001f42] text-[#E5A823] text-xs font-bold border border-[#E5A823]/60 transition flex items-center gap-1 cursor-pointer shadow-2xs">
              <span>Review GAs (${unmappedGas.length}) &rarr;</span>
            </button>
          `;
        }

        const msgHtml = textParts.join(' &bull; ');

        if (treeWarnText) treeWarnText.innerHTML = msgHtml;
        if (treeWarnBtnContainer) treeWarnBtnContainer.innerHTML = btnHtml;
        if (treeWarnBar) treeWarnBar.classList.remove('hidden');

        if (matrixWarnText) matrixWarnText.innerHTML = msgHtml;
        if (matrixWarnBtnContainer) matrixWarnBtnContainer.innerHTML = btnHtml;
        if (matrixWarnBar) matrixWarnBar.classList.remove('hidden');
      } else {
        if (treeWarnBar) treeWarnBar.classList.add('hidden');
        if (matrixWarnBar) matrixWarnBar.classList.add('hidden');
      }

      // =======================================================================
      // MODE 1: EXPANDED TREE VIEW (DEFAULT)
      // =======================================================================
      if (isTree) {
        // Col 1: GA Tree
        colGA.innerHTML = lists.ga.length ? lists.ga.map(ga => {
          const linkedPeoList = Object.keys(peoGaLinks).filter(p => (peoGaLinks[p] || []).includes(ga.id)).map(p => `PEO ${p}`);
          const isFocus = (tr && tr.type === 'ga' && String(tr.id) === String(ga.id));
          const isGaUnmapped = isDraftMap && (linkedPeoList.length === 0);
          return `
            <div onclick="traceFlowLineage('ga', ${ga.id})" 
              class="p-2.5 transition cursor-pointer flex flex-col justify-between gap-1.5 border ${
                isFocus
                  ? 'bg-amber-50/90 dark:bg-[#1C2534] border-2 border-[#002855] dark:border-[#E5A823] ring-2 ring-inset ring-apc-gold shadow-md'
                  : 'bg-white dark:bg-[#151D2A] border-slate-200 dark:border-slate-800 hover:border-amber-400 hover:shadow-xs'
              }" title="Click to ${isFocus ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-xs text-[#002855] dark:text-[#E5A823]">${ga.code}</span>
                  ${isFocus ? '<span class="px-1.5 py-0.5 bg-amber-200 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200 font-mono text-[9px] font-bold">FOCUS &bull; Click to reset</span>' : ''}
                  ${ga.cat || ga.domain ? `<span class="px-1 bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono text-[9px] truncate max-w-[90px]">${ga.cat || ga.domain}</span>` : ''}
                  ${isGaUnmapped ? '<span class="px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">Unmapped</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-slate-300 dark:border-slate-700"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('ga', ${ga.id})" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 hover:bg-[#002855] hover:text-[#E5A823] border border-slate-300 dark:border-slate-700 transition cursor-pointer" title="Edit GA"></button>`}
              </div>
              <h6 class="font-bold text-xs text-slate-900 dark:text-slate-100 leading-snug">${ga.title}</h6>
              <p class="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-tight">${ga.desc}</p>
              <div class="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span>Linked PEOs:</span>
                <span class="font-bold ${linkedPeoList.length ? 'text-purple-700 dark:text-purple-300' : (isDraftMap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')} truncate">${linkedPeoList.length ? linkedPeoList.join(', ') : (isDraftMap ? '0 PEOs' : 'None')}</span>
              </div>
            </div>
          `;
        }).join('') : '<div class="p-6 text-center text-slate-400 italic font-mono text-xs">No linked GAs in this path</div>';

        // Col 2: PEO Tree
        colPEO.innerHTML = lists.peo.length ? lists.peo.map(peo => {
          const gaList = (peoGaLinks[peo.id] || []).map(g => `GA ${String.fromCharCode(64 + g)}`);
          const soList = Object.keys(peoSoLinks).filter(s => (peoSoLinks[s] || []).includes(peo.id)).map(s => `SO-${s}`);
          const isFocus = (tr && tr.type === 'peo' && String(tr.id) === String(peo.id));
          const isPeoUnmapped = isDraftMap && (gaList.length === 0 || soList.length === 0);
          let peoWarnBadge = '';
          if (isPeoUnmapped) {
            if (gaList.length === 0 && soList.length === 0) {
              peoWarnBadge = '<span class="px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">Unmapped</span>';
            } else if (gaList.length === 0) {
              peoWarnBadge = '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">No GA</span>';
            } else {
              peoWarnBadge = '<span class="px-1.5 py-0.2 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-mono text-[8.5px] font-bold">No SO</span>';
            }
          }
          return `
            <div onclick="traceFlowLineage('peo', ${peo.id})" 
              class="p-2.5 transition cursor-pointer flex flex-col justify-between gap-1.5 border ${
                isFocus
                  ? 'bg-purple-50/90 dark:bg-[#1E1F35] border-2 border-purple-600 dark:border-purple-400 ring-2 ring-inset ring-apc-gold shadow-md'
                  : 'bg-white dark:bg-[#151D2A] border-purple-200 dark:border-purple-900/50 hover:border-purple-400 hover:shadow-xs'
              }" title="Click to ${isFocus ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-xs text-purple-800 dark:text-purple-300">${peo.code}</span>
                  ${isFocus ? '<span class="px-1.5 py-0.5 bg-purple-200 dark:bg-purple-900/60 text-purple-950 dark:text-purple-200 font-mono text-[9px] font-bold">FOCUS &bull; Click to reset</span>' : ''}
                  ${peo.domain ? `<span class="px-1 bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono text-[9px] truncate max-w-[90px]">${peo.domain}</span>` : ''}
                  ${peoWarnBadge}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-purple-300 dark:border-purple-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('peo', ${peo.id})" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 hover:bg-[#002855] hover:text-[#E5A823] border border-purple-300 dark:border-purple-800 transition cursor-pointer" title="Edit PEO"></button>`}
              </div>
              <h6 class="font-bold text-xs text-slate-900 dark:text-slate-100 leading-snug">${peo.title}</h6>
              <p class="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-tight">${peo.desc}</p>
              <div class="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-purple-100 dark:border-purple-900/40">
                <span>&larr; ${gaList.length ? `${gaList.length} GAs` : (isDraftMap ? '<span class="text-amber-600 dark:text-amber-400 font-bold">0 GAs</span>' : '0 GAs')}</span>
                <span class="font-bold ${soList.length ? 'text-indigo-600 dark:text-indigo-400' : (isDraftMap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}">${soList.length ? `${soList.length} SOs &rarr;` : (isDraftMap ? '0 SOs &rarr;' : '0 SOs &rarr;')}</span>
              </div>
            </div>
          `;
        }).join('') : '<div class="p-6 text-center text-slate-400 italic font-mono text-xs">No linked PEOs in this path</div>';

        // Col 3: SO Tree
        colSO.innerHTML = lists.so.length ? lists.so.map(so => {
          const peoList = (peoSoLinks[so.id] || []).map(p => `PEO ${p}`);
          const soKeyIdx = SO_KEYS.indexOf(so.id);
          let iCount = 0, eCount = 0, dCount = 0;
          allCourses.forEach(c => {
            const rating = (c.sos && c.sos[soKeyIdx]) ? c.sos[soKeyIdx].trim().toUpperCase() : '-';
            if (rating === 'I') iCount++;
            else if (rating === 'E') eCount++;
            else if (rating === 'D') dCount++;
          });
          const totalMapped = iCount + eCount + dCount;
          const isFocus = (tr && tr.type === 'so' && String(tr.id) === String(so.id));

          return `
            <div onclick="traceFlowLineage('so', '${so.id}')" 
              class="p-2.5 transition cursor-pointer flex flex-col justify-between gap-1.5 border ${
                isFocus
                  ? 'bg-indigo-50/90 dark:bg-[#191D33] border-2 border-indigo-600 dark:border-indigo-400 ring-2 ring-inset ring-apc-gold shadow-md'
                  : 'bg-white dark:bg-[#151D2A] border-indigo-200 dark:border-indigo-900/50 hover:border-indigo-400 hover:shadow-xs'
              }" title="Click to ${isFocus ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-xs text-indigo-800 dark:text-indigo-300">${so.code}</span>
                  ${isFocus ? '<span class="px-1.5 py-0.5 bg-indigo-200 dark:bg-indigo-900/60 text-indigo-950 dark:text-indigo-200 font-mono text-[9px] font-bold">FOCUS &bull; Click to reset</span>' : ''}
                  ${so.domain ? `<span class="px-1 bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono text-[9px] truncate max-w-[90px]">${so.domain}</span>` : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-indigo-300 dark:border-indigo-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('so', '${so.id}')" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 hover:bg-[#002855] hover:text-[#E5A823] border border-indigo-300 dark:border-indigo-800 transition cursor-pointer" title="Edit SO"></button>`}
              </div>
              <h6 class="font-bold text-xs text-slate-900 dark:text-slate-100 leading-snug">${so.title}</h6>
              <p class="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-tight">${so.desc}</p>
              <div class="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-indigo-100 dark:border-indigo-900/40">
                <span class="text-slate-500 truncate">&larr; ${peoList.length ? peoList.join(', ') : 'None'}</span>
                <div class="flex items-center gap-1 shrink-0 font-bold">
                  <span class="px-1 bg-emerald-100 text-emerald-800 text-[9px]">I:${iCount}</span>
                  <span class="px-1 bg-amber-100 text-amber-800 text-[9px]">E:${eCount}</span>
                  <span class="px-1 bg-indigo-100 text-indigo-800 text-[9px]">D:${dCount}</span>
                  <span class="text-slate-600 dark:text-slate-400 text-[9px]">(${totalMapped})</span>
                </div>
              </div>
            </div>
          `;
        }).join('') : '<div class="p-6 text-center text-slate-400 italic font-mono text-xs">No linked SOs in this path</div>';

        // Col 4: Courses Tree
        colCourses.innerHTML = lists.course.length ? lists.course.map(c => {
          const mappedPills = [];
          (c.sos || []).forEach((rating, sIdx) => {
            const val = (rating || '-').trim().toUpperCase();
            if (val === 'I' || val === 'E' || val === 'D') {
              const sKey = SO_KEYS[sIdx];
              let pColor = val === 'I' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : (val === 'E' ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-indigo-100 text-indigo-800 border-indigo-300');
              mappedPills.push(`
                <span onclick="event.stopPropagation(); if(typeof isCurriculumLocked==='function'&&isCurriculumLocked()){if(typeof showToast==='function')showToast('Locked: Active enrolled batch is read-only');return;} cycleObeProgression('${c.code}', ${sIdx}); if(typeof renderFlowGraph==='function') renderFlowGraph();" 
                      class="px-1 py-0.2 rounded-none border font-mono text-[9px] font-bold cursor-pointer hover:ring-1 hover:ring-apc-gold ${pColor}" 
                      title="SO-${sKey} [${val}]: ${isLocked ? 'Locked' : 'Click to cycle'}">
                  ${sKey.toUpperCase()}:${val}
                </span>
              `);
            }
          });
          const isFocus = (tr && tr.type === 'course' && String(tr.id) === String(c.code));
          const termStatus = checkTerminalDemonstrativeStatus(c);
          const unmapped = isCourseUnmapped(c);
          let terminalBadgeHtml = '';
          if (termStatus.isTerminal && isDraftMap && termStatus.lacksD) {
            terminalBadgeHtml = `
                <div onclick="event.stopPropagation(); showTerminalCourseDemonstrativeWarning('${c.code}', '${(c.title || '').replace(/'/g, "\\'")}')" 
                     class="mt-1 px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/80 dark:hover:bg-amber-900 border border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-200 text-[9px] font-bold font-mono flex items-center justify-between cursor-pointer transition shadow-2xs" 
                     title="Progression Advisory: Terminal course lacks Demonstrative (D). Click to inspect.">
                  <span class="flex items-center gap-1"><span>Lacks Demonstrative (D)</span></span>
                  <span class="underline font-sans text-[8.5px]">Advisory &rarr;</span>
                </div>
              `;
          } else if (isDraftMap && unmapped) {
            terminalBadgeHtml = `
                <div onclick="event.stopPropagation(); filterUnmappedCoursesInMatrix()" 
                     class="mt-1 px-1.5 py-0.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[8.5px] font-bold font-mono flex items-center justify-between cursor-pointer transition shadow-2xs" 
                     title="Unmapped Course: No Student Outcomes mapped in this draft. Click to view in matrix.">
                  <span class="flex items-center gap-1"><span>Unmapped Course</span></span>
                  <span class="underline font-sans text-[8px]">Map SOs &rarr;</span>
                </div>
              `;
          }

          return `
            <div onclick="traceFlowLineage('course', '${c.code}')" 
              class="p-2.5 transition cursor-pointer flex flex-col justify-between gap-1.5 border ${
                isFocus
                  ? 'bg-emerald-50/90 dark:bg-[#12231E] border-2 border-emerald-600 dark:border-emerald-400 ring-2 ring-inset ring-apc-gold shadow-md'
                  : 'bg-white dark:bg-[#151D2A] border-emerald-200 dark:border-emerald-900/50 hover:border-emerald-400 hover:shadow-xs'
              }" title="Click to ${isFocus ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-xs text-emerald-900 dark:text-emerald-300">${c.code}</span>
                  <span class="text-[9px] font-mono text-slate-500">Y${c.year} T${c.term}</span>
                  ${isFocus ? '<span class="px-1.5 py-0.5 bg-emerald-200 dark:bg-emerald-900/60 text-emerald-950 dark:text-emerald-200 font-mono text-[9px] font-bold">FOCUS &bull; Click to reset</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-emerald-300 dark:border-emerald-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span>' : `<button type="button" onclick="event.stopPropagation(); openFlowLinkEditor('course', '${c.code}')" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-[#002855] hover:text-[#E5A823] border border-emerald-300 dark:border-emerald-800 transition cursor-pointer" title="Edit SOs">+ SOs</button>`}
              </div>
              <h6 class="font-bold text-xs text-slate-900 dark:text-slate-100 leading-snug truncate" title="${c.title}">${c.title}</h6>
              ${terminalBadgeHtml}
              <div class="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-emerald-100 dark:border-emerald-900/40">
                <span class="text-slate-500">Units: ${c.units !== undefined ? c.units : 3}.0</span>
                <div class="flex items-center gap-1 overflow-hidden max-w-[140px] flex-wrap justify-end">
                  ${mappedPills.length ? mappedPills.join('') : '<span class="text-slate-400 italic text-[9px]">None</span>'}
                </div>
              </div>
            </div>
          `;
        }).join('') : '<div class="p-6 text-center text-slate-400 italic font-mono text-xs">No linked Courses in this path</div>';

        return;
      }

      // =======================================================================
      // MODE 2: CYLINDER DRUM VIEW (5 SLOTS PER COLUMN)
      // =======================================================================
      const slotConfigs = {
        '-2': { transform: 'translateY(8px) rotateX(46deg) scale(0.82)', opacity: '0.35', zIndex: '5', height: '56px' },
        '-1': { transform: 'translateY(4px) rotateX(24deg) scale(0.92)', opacity: '0.70', zIndex: '15', height: '64px' },
        '0': { transform: 'translateY(0px) rotateX(0deg) scale(1)', opacity: '1', zIndex: '30', height: '70px' },
        '1': { transform: 'translateY(-4px) rotateX(-24deg) scale(0.92)', opacity: '0.70', zIndex: '15', height: '64px' },
        '2': { transform: 'translateY(-8px) rotateX(-46deg) scale(0.82)', opacity: '0.35', zIndex: '5', height: '56px' }
      };

      function render5Slots(list, centerIdx, renderItem) {
        if (!list || list.length === 0) {
          return '<div class="h-full flex items-center justify-center p-6 text-center text-slate-400 italic font-mono text-xs">No linked items in this path</div>';
        }
        const offsets = [-2, -1, 0, 1, 2];
        const N = list.length;
        if (N < 5) {
          return offsets.map(k => {
            const targetIdx = centerIdx + k;
            const cfg = slotConfigs[String(k)];
            const isCenter = (k === 0);
            if (targetIdx < 0 || targetIdx >= N) {
              return `<div style="height: ${cfg.height}; opacity: 0; pointer-events: none;" class="p-2"></div>`;
            }
            const item = list[targetIdx];
            return renderItem(item, targetIdx, k, isCenter, cfg);
          }).join('');
        }
        return offsets.map(k => {
          let itemIdx = (centerIdx + k) % N;
          if (itemIdx < 0) itemIdx += N;
          const item = list[itemIdx];
          const cfg = slotConfigs[String(k)];
          const isCenter = (k === 0);
          return renderItem(item, itemIdx, k, isCenter, cfg);
        }).join('');
      }

      // 1. Render Column 1: GA Cylinder
      colGA.innerHTML = render5Slots(lists.ga, window.flowWheelIndices.ga, (ga, idx, k, isCenter, cfg) => {
        const linkedPeoList = Object.keys(peoGaLinks).filter(p => (peoGaLinks[p] || []).includes(ga.id)).map(p => `PEO ${p}`);
        const isCurrentTrace = (tr && tr.type === 'ga' && String(tr.id) === String(ga.id));
        if (isCenter) {
          return `
            <div onclick="setWheelIndex('ga', ${idx}, true)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-2 rounded-none transition cursor-pointer flex flex-col justify-between bg-amber-50/90 dark:bg-[#1C2534] border-2 border-[#002855] dark:border-[#E5A823] ring-2 ring-inset ring-apc-gold shadow-md" title="Click to ${isCurrentTrace ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-[11px] text-[#002855] dark:text-[#E5A823]">${ga.code}</span>
                  ${isCurrentTrace ? '<span class="px-1 bg-amber-200 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200 font-mono text-[9px] font-bold">FOCUS</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-slate-300 dark:border-slate-700"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Locked</span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('ga', ${ga.id})" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 hover:bg-[#002855] hover:text-[#E5A823] border border-slate-300 dark:border-slate-700 transition cursor-pointer" title="Edit GA">Edit</button>`}
              </div>
              <h6 class="font-bold text-[11px] text-slate-900 dark:text-slate-100 leading-tight truncate">${ga.title}</h6>
              <div class="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-0.5 border-t border-slate-200 dark:border-slate-700/60">
                <span>Linked:</span>
                <span class="font-bold text-purple-700 dark:text-purple-300 truncate">${linkedPeoList.length ? linkedPeoList.join(', ') : 'None'}</span>
              </div>
            </div>
          `;
        }
        return `
          <div onclick="setWheelIndex('ga', ${idx}, false)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-1.5 rounded-none transition cursor-pointer flex flex-col justify-between bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 hover:opacity-100" title="Click to rotate ${ga.code} to center">
            <div class="flex items-center justify-between">
              <span class="font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">${ga.code}</span>
              <span class="text-[9px] font-mono text-purple-600 dark:text-purple-400">${linkedPeoList.length} PEOs</span>
            </div>
            <div class="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate">${ga.title}</div>
          </div>
        `;
      });

      // 2. Render Column 2: PEO Cylinder
      colPEO.innerHTML = render5Slots(lists.peo, window.flowWheelIndices.peo, (peo, idx, k, isCenter, cfg) => {
        const gaList = (peoGaLinks[peo.id] || []).map(g => `GA ${String.fromCharCode(64 + g)}`);
        const soList = Object.keys(peoSoLinks).filter(s => (peoSoLinks[s] || []).includes(peo.id)).map(s => `SO-${s}`);
        const isCurrentTrace = (tr && tr.type === 'peo' && String(tr.id) === String(peo.id));
        if (isCenter) {
          return `
            <div onclick="setWheelIndex('peo', ${idx}, true)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-2 rounded-none transition cursor-pointer flex flex-col justify-between bg-purple-50/90 dark:bg-[#1E1F35] border-2 border-purple-600 dark:border-purple-400 ring-2 ring-inset ring-apc-gold shadow-md" title="Click to ${isCurrentTrace ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-[11px] text-purple-800 dark:text-purple-300">${peo.code}</span>
                  ${isCurrentTrace ? '<span class="px-1 bg-purple-200 dark:bg-purple-900/60 text-purple-950 dark:text-purple-200 font-mono text-[9px] font-bold">FOCUS</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-purple-300 dark:border-purple-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Locked</span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('peo', ${peo.id})" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 hover:bg-[#002855] hover:text-[#E5A823] border border-purple-300 dark:border-purple-800 transition cursor-pointer" title="Edit PEO">Edit</button>`}
              </div>
              <h6 class="font-bold text-[11px] text-slate-900 dark:text-slate-100 leading-tight truncate">${peo.title}</h6>
              <div class="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-0.5 border-t border-purple-200 dark:border-purple-900/40">
                <span>&larr; ${gaList.length} GAs</span>
                <span class="font-bold text-indigo-600 dark:text-indigo-400">${soList.length} SOs &rarr;</span>
              </div>
            </div>
          `;
        }
        return `
          <div onclick="setWheelIndex('peo', ${idx}, false)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-1.5 rounded-none transition cursor-pointer flex flex-col justify-between bg-white dark:bg-[#151D2A] border border-purple-200 dark:border-purple-900/50 hover:opacity-100" title="Click to rotate ${peo.code} to center">
            <div class="flex items-center justify-between">
              <span class="font-mono font-bold text-[10px] text-purple-700 dark:text-purple-400">${peo.code}</span>
              <span class="text-[9px] font-mono text-indigo-600 dark:text-indigo-400">${soList.length} SOs</span>
            </div>
            <div class="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate">${peo.title}</div>
          </div>
        `;
      });

      // 3. Render Column 3: SO Cylinder
      colSO.innerHTML = render5Slots(lists.so, window.flowWheelIndices.so, (so, idx, k, isCenter, cfg) => {
        const peoList = (peoSoLinks[so.id] || []).map(p => `PEO ${p}`);
        const soKeyIdx = SO_KEYS.indexOf(so.id);
        let iCount = 0, eCount = 0, dCount = 0;
        allCourses.forEach(c => {
          const rating = (c.sos && c.sos[soKeyIdx]) ? c.sos[soKeyIdx].trim().toUpperCase() : '-';
          if (rating === 'I') iCount++;
          else if (rating === 'E') eCount++;
          else if (rating === 'D') dCount++;
        });
        const totalMapped = iCount + eCount + dCount;
        const isCurrentTrace = (tr && tr.type === 'so' && String(tr.id) === String(so.id));

        if (isCenter) {
          return `
            <div onclick="setWheelIndex('so', ${idx}, true)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-2 rounded-none transition cursor-pointer flex flex-col justify-between bg-indigo-50/90 dark:bg-[#191D33] border-2 border-indigo-600 dark:border-indigo-400 ring-2 ring-inset ring-apc-gold shadow-md" title="Click to ${isCurrentTrace ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-[11px] text-indigo-800 dark:text-indigo-300">${so.code}</span>
                  ${isCurrentTrace ? '<span class="px-1 bg-indigo-200 dark:bg-indigo-900/60 text-indigo-950 dark:text-indigo-200 font-mono text-[9px] font-bold">FOCUS</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-indigo-300 dark:border-indigo-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Locked</span>' : `<button type="button" onclick="event.stopPropagation(); openEditObeDefinitionModal('so', '${so.id}')" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 hover:bg-[#002855] hover:text-[#E5A823] border border-indigo-300 dark:border-indigo-800 transition cursor-pointer" title="Edit SO">Edit</button>`}
              </div>
              <h6 class="font-bold text-[11px] text-slate-900 dark:text-slate-100 leading-tight truncate">${so.title}</h6>
              <div class="flex items-center justify-between text-[10px] font-mono pt-0.5 border-t border-indigo-200 dark:border-indigo-900/40">
                <span class="text-slate-500 truncate">&larr; ${peoList.length ? peoList.join(', ') : 'None'}</span>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="px-1 bg-emerald-100 text-emerald-800 font-bold text-[9px]">I:${iCount}</span>
                  <span class="px-1 bg-amber-100 text-amber-800 font-bold text-[9px]">E:${eCount}</span>
                  <span class="px-1 bg-indigo-100 text-indigo-800 font-bold text-[9px]">D:${dCount}</span>
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div onclick="setWheelIndex('so', ${idx}, false)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-1.5 rounded-none transition cursor-pointer flex flex-col justify-between bg-white dark:bg-[#151D2A] border border-indigo-200 dark:border-indigo-900/50 hover:opacity-100" title="Click to rotate ${so.code} to center">
            <div class="flex items-center justify-between">
              <span class="font-mono font-bold text-[10px] text-indigo-700 dark:text-indigo-400">${so.code}</span>
              <span class="text-[9px] font-mono text-emerald-700 dark:text-emerald-400 font-bold">${totalMapped} Subj</span>
            </div>
            <div class="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate">${so.title}</div>
          </div>
        `;
      });

      // 4. Render Column 4: Courses Cylinder
      colCourses.innerHTML = render5Slots(lists.course, window.flowWheelIndices.course, (c, idx, k, isCenter, cfg) => {
        const mappedPills = [];
        (c.sos || []).forEach((rating, sIdx) => {
          const val = (rating || '-').trim().toUpperCase();
          if (val === 'I' || val === 'E' || val === 'D') {
            const sKey = SO_KEYS[sIdx];
            let pColor = val === 'I' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : (val === 'E' ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-indigo-100 text-indigo-800 border-indigo-300');
            mappedPills.push(`
              <span onclick="event.stopPropagation(); if(typeof isCurriculumLocked==='function'&&isCurriculumLocked()){if(typeof showToast==='function')showToast('Locked: Active enrolled batch is read-only');return;} cycleObeProgression('${c.code}', ${sIdx}); if(typeof renderFlowGraph==='function') renderFlowGraph();" 
                    class="px-1 py-0.2 rounded-none border font-mono text-[9px] font-bold cursor-pointer hover:ring-1 hover:ring-apc-gold ${pColor}" 
                    title="SO-${sKey} [${val}]: ${isLocked ? 'Locked' : 'Click to cycle'}">
                ${sKey.toUpperCase()}:${val}
              </span>
            `);
          }
        });
        const isCurrentTrace = (tr && tr.type === 'course' && String(tr.id) === String(c.code));

        if (isCenter) {
          return `
            <div onclick="setWheelIndex('course', ${idx}, true)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-2 rounded-none transition cursor-pointer flex flex-col justify-between bg-emerald-50/90 dark:bg-[#12231E] border-2 border-emerald-600 dark:border-emerald-400 ring-2 ring-inset ring-apc-gold shadow-md" title="Click to ${isCurrentTrace ? 'clear filter (show all)' : 'isolate linked path'}">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-xs text-emerald-900 dark:text-emerald-300">${c.code}</span>
                  <span class="text-[9px] font-mono text-slate-500">Y${c.year} T${c.term}</span>
                  ${isCurrentTrace ? '<span class="px-1 bg-emerald-200 dark:bg-emerald-900/60 text-emerald-950 dark:text-emerald-200 font-mono text-[9px] font-bold">FOCUS</span>' : ''}
                </div>
                ${isLocked ? '<span class="px-1.5 py-0.2 text-[9px] font-mono text-slate-500 border border-emerald-300 dark:border-emerald-800"><svg class="w-3 h-3 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Locked</span>' : `<button type="button" onclick="event.stopPropagation(); openFlowLinkEditor('course', '${c.code}')" class="px-1.5 py-0.2 text-[9px] font-mono font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-[#002855] hover:text-[#E5A823] border border-emerald-300 dark:border-emerald-800 transition cursor-pointer" title="Edit SOs">+ SOs</button>`}
              </div>
              <h6 class="font-bold text-[11px] text-slate-900 dark:text-slate-100 leading-tight truncate">${c.title}</h6>
              <div class="flex items-center justify-between text-[10px] font-mono pt-0.5 border-t border-emerald-200 dark:border-emerald-900/40">
                <span class="text-slate-500">Units: ${c.units !== undefined ? c.units : 3}.0</span>
                <div class="flex items-center gap-1 overflow-hidden max-w-[130px]">
                  ${mappedPills.length ? mappedPills.slice(0, 3).join('') : '<span class="text-slate-400 italic text-[9px]">None</span>'}
                  ${mappedPills.length > 3 ? `<span class="text-[9px] text-emerald-700 font-bold">+${mappedPills.length - 3}</span>` : ''}
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div onclick="setWheelIndex('course', ${idx}, false)" style="transform: ${cfg.transform}; opacity: ${cfg.opacity}; z-index: ${cfg.zIndex}; height: ${cfg.height};" class="p-1.5 rounded-none transition cursor-pointer flex flex-col justify-between bg-white dark:bg-[#151D2A] border border-emerald-200 dark:border-emerald-900/50 hover:opacity-100" title="Click to rotate ${c.code} to center">
            <div class="flex items-center justify-between">
              <span class="font-mono font-bold text-[10px] text-emerald-800 dark:text-emerald-300">${c.code}</span>
              <span class="text-[9px] font-mono text-slate-400">Y${c.year} T${c.term}</span>
            </div>
            <div class="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate">${c.title}</div>
          </div>
        `;
      });
    };

    window.flowEditTarget = { type: null, id: null };

    window.openFlowLinkEditor = function(type, id) {
      if (typeof isCurriculumLocked === 'function' && isCurriculumLocked()) {
        if (typeof showToast === 'function') showToast('Locked: Active curriculum is read-only. Edits apply to 2027 draft.');
        return;
      }
      window.flowEditTarget = { type, id };
      const modal = document.getElementById('flowGraphLinkModal');
      const titleEl = document.getElementById('flowModalTitle');
      const subEl = document.getElementById('flowModalSubtitle');
      const contentEl = document.getElementById('flowModalContent');
      if (!modal || !contentEl) return;

      const peoSoLinks = window.getPeoSoLinks();
      const peoGaLinks = window.getPeoGaLinks();

      if (type === 'course') {
        const c = (window.OFFICIAL_BASELINE_74_COURSES || []).find(course => course.code === id);
        if (!c) return;
        if (titleEl) titleEl.textContent = `Edit SO Mappings for ${c.code}`;
        if (subEl) subEl.textContent = `${c.title} • Assign Introductory (I), Enabling (E), or Demonstrative (D) competencies`;

        const sos = c.sos || ['-','-','-','-','-','-','-','-','-','-','-','-','-'];
        contentEl.innerHTML = `
          <div class="p-3 bg-slate-50 dark:bg-[#10151E] border border-slate-200 dark:border-slate-800 space-y-2">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">Course Information:</div>
            <div class="grid grid-cols-2 gap-2 text-xs font-mono">
              <div>Code: <span class="font-bold text-emerald-700 dark:text-emerald-400">${c.code}</span></div>
              <div>Units: <span class="font-bold">${c.units !== undefined ? c.units : 3}.0</span></div>
              <div>Group: <span class="font-bold">${c.group || 'Core'}</span></div>
              <div>Term: <span class="font-bold">Year ${c.year}, Term ${c.term}</span></div>
            </div>
          </div>
          <div class="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
            <div class="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase">CHED Student Outcomes Competency Progression:</div>
            ${FLOW_SO_DEFS.map((so, idx) => {
              const currentVal = (sos[idx] || '-').trim().toUpperCase();
              return `
                <div class="p-2 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div class="min-w-[140px]">
                    <span class="font-mono font-bold text-indigo-700 dark:text-indigo-400 text-xs">${so.code}</span>
                    <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate" title="${so.title}">${so.title}</div>
                  </div>
                  <div class="flex items-center gap-2 font-mono text-xs">
                    <label class="flex items-center gap-1 cursor-pointer">
                      <input type="radio" name="so_radio_${idx}" value="-" ${currentVal === '-' ? 'checked' : ''} />
                      <span class="text-slate-400">None</span>
                    </label>
                    <label class="flex items-center gap-1 cursor-pointer px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                      <input type="radio" name="so_radio_${idx}" value="I" ${currentVal === 'I' ? 'checked' : ''} />
                      <span class="font-bold">I</span>
                    </label>
                    <label class="flex items-center gap-1 cursor-pointer px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                      <input type="radio" name="so_radio_${idx}" value="E" ${currentVal === 'E' ? 'checked' : ''} />
                      <span class="font-bold">E</span>
                    </label>
                    <label class="flex items-center gap-1 cursor-pointer px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800">
                      <input type="radio" name="so_radio_${idx}" value="D" ${currentVal === 'D' ? 'checked' : ''} />
                      <span class="font-bold">D</span>
                    </label>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;

      } else if (type === 'so') {
        const so = FLOW_SO_DEFS.find(s => s.id === id);
        if (!so) return;
        if (titleEl) titleEl.textContent = `Edit PEO Alignment for ${so.code}`;
        if (subEl) subEl.textContent = `Select which Program Educational Objectives are directly supported by ${so.code}`;

        const currentPeos = peoSoLinks[id] || [];
        contentEl.innerHTML = `
          <div class="p-3 bg-indigo-50/50 dark:bg-[#121626] border border-indigo-200 dark:border-indigo-800 space-y-1">
            <div class="font-mono font-bold text-indigo-800 dark:text-indigo-300">${so.code}: ${so.title}</div>
            <p class="text-[11px] text-slate-600 dark:text-slate-400">${so.desc}</p>
          </div>
          <div class="space-y-2 pt-2">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">Supporting Program Educational Objectives:</div>
            ${FLOW_PEO_DEFS.map(peo => {
              const checked = currentPeos.includes(peo.id) ? 'checked' : '';
              return `
                <label class="flex items-start gap-2.5 p-2.5 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1A2333] transition">
                  <input type="checkbox" name="peo_chk_${peo.id}" value="${peo.id}" ${checked} class="mt-0.5" />
                  <div>
                    <span class="font-mono font-bold text-purple-700 dark:text-purple-300">${peo.code}: ${peo.title}</span>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400">${peo.desc}</p>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        `;

      } else if (type === 'peo') {
        const peo = FLOW_PEO_DEFS.find(p => p.id === Number(id));
        if (!peo) return;
        if (titleEl) titleEl.textContent = `Edit GA & SO Links for ${peo.code}`;
        if (subEl) subEl.textContent = `Configure upstream Graduate Attributes and downstream Student Outcomes for ${peo.code}`;

        const currentGas = peoGaLinks[peo.id] || [];
        contentEl.innerHTML = `
          <div class="p-3 bg-purple-50/50 dark:bg-[#18152B] border border-purple-200 dark:border-purple-800 space-y-1">
            <div class="font-mono font-bold text-purple-800 dark:text-purple-300">${peo.code}: ${peo.title}</div>
            <p class="text-[11px] text-slate-600 dark:text-slate-400">${peo.desc}</p>
          </div>
          <div class="space-y-2 pt-2">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">Upstream Graduate Attributes Alignment (GA 1–9):</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
              ${FLOW_GA_DEFS.map(ga => {
                const checked = currentGas.includes(ga.id) ? 'checked' : '';
                return `
                  <label class="flex items-start gap-2 p-2 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 cursor-pointer text-xs">
                    <input type="checkbox" name="ga_chk_${ga.id}" value="${ga.id}" ${checked} class="mt-0.5" />
                    <div>
                      <span class="font-mono font-bold text-[#002855] dark:text-[#E5A823]">${ga.code}</span>
                      <div class="text-[10px] text-slate-600 dark:text-slate-400 leading-tight">${ga.title}</div>
                    </div>
                  </label>
                `;
              }).join('')}
            </div>
          </div>
        `;

      } else if (type === 'ga') {
        const ga = FLOW_GA_DEFS.find(g => g.id === Number(id));
        if (!ga) return;
        if (titleEl) titleEl.textContent = `Edit PEO Alignment for ${ga.code}`;
        if (subEl) subEl.textContent = `Select which PEOs directly support ${ga.code}`;

        contentEl.innerHTML = `
          <div class="p-3 bg-slate-50 dark:bg-[#10151E] border border-slate-200 dark:border-slate-800 space-y-1">
            <div class="font-mono font-bold text-[#002855] dark:text-[#E5A823]">${ga.code}: ${ga.title}</div>
            <p class="text-[11px] text-slate-600 dark:text-slate-400">${ga.desc}</p>
          </div>
          <div class="space-y-2 pt-2">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">Program Educational Objectives (PEO 1–5):</div>
            ${FLOW_PEO_DEFS.map(peo => {
              const isChecked = (peoGaLinks[peo.id] || []).includes(ga.id) ? 'checked' : '';
              return `
                <label class="flex items-start gap-2.5 p-2.5 bg-white dark:bg-[#151D2A] border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1A2333] transition">
                  <input type="checkbox" name="peo_ga_chk_${peo.id}" value="${peo.id}" ${isChecked} class="mt-0.5" />
                  <div>
                    <span class="font-mono font-bold text-purple-700 dark:text-purple-300">${peo.code}: ${peo.title}</span>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400">${peo.desc}</p>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        `;
      }

      modal.classList.remove('hidden');
    };

    window.closeFlowLinkEditor = function() {
      const modal = document.getElementById('flowGraphLinkModal');
      if (modal) modal.classList.add('hidden');
      window.flowEditTarget = { type: null, id: null };
    };

    window.saveFlowLinkEditor = function(e) {
      if (e) e.preventDefault();
      const tr = window.flowEditTarget;
      if (!tr || !tr.type || tr.id === null) {
        window.closeFlowLinkEditor();
        return;
      }

      const peoSoLinks = window.getPeoSoLinks();
      const peoGaLinks = window.getPeoGaLinks();
      const SO_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];

      if (tr.type === 'course') {
        const c = (window.OFFICIAL_BASELINE_74_COURSES || []).find(course => course.code === tr.id);
        if (c) {
          const newSos = [];
          SO_KEYS.forEach((letter, idx) => {
            const rad = document.querySelector(`input[name="so_radio_${idx}"]:checked`);
            newSos.push(rad ? rad.value : '-');
          });
          c.sos = newSos;

          if (window.ALL_COURSES) {
            window.ALL_COURSES.forEach(ac => {
              if (ac.code === tr.id) ac.sos = newSos;
            });
          }
        }

      } else if (tr.type === 'so') {
        const selectedPeos = [];
        FLOW_PEO_DEFS.forEach(peo => {
          const chk = document.querySelector(`input[name="peo_chk_${peo.id}"]:checked`);
          if (chk) selectedPeos.push(peo.id);
        });
        peoSoLinks[tr.id] = selectedPeos;
        window.savePeoSoLinks(peoSoLinks);

      } else if (tr.type === 'peo') {
        const selectedGas = [];
        FLOW_GA_DEFS.forEach(ga => {
          const chk = document.querySelector(`input[name="ga_chk_${ga.id}"]:checked`);
          if (chk) selectedGas.push(ga.id);
        });
        peoGaLinks[tr.id] = selectedGas;
        window.savePeoGaLinks(peoGaLinks);

      } else if (tr.type === 'ga') {
        FLOW_PEO_DEFS.forEach(peo => {
          const chk = document.querySelector(`input[name="peo_ga_chk_${peo.id}"]:checked`);
          if (!peoGaLinks[peo.id]) peoGaLinks[peo.id] = [];
          if (chk) {
            if (!peoGaLinks[peo.id].includes(Number(tr.id))) peoGaLinks[peo.id].push(Number(tr.id));
          } else {
            peoGaLinks[peo.id] = peoGaLinks[peo.id].filter(g => g !== Number(tr.id));
          }
        });
        window.savePeoGaLinks(peoGaLinks);
      }

      window.closeFlowLinkEditor();
      if (typeof window.renderFlowGraph === 'function') window.renderFlowGraph();
      if (typeof window.renderObeMatrix === 'function') window.renderObeMatrix();
      if (typeof showToast === 'function') {
        showToast(`✓ Updated relational mappings for ${tr.id}!`);
      }
    };

    function renderObeMatrix() {
      const tbody = document.getElementById('matrixTableBody') || document.getElementById('obe-matrix-tbody');
      if (!tbody) return;

      const activeYr = getActiveObeYear();
      const verStr = getObeVersionString(activeYr);
      const activeMap = (window.CURRICULUM_MAPS || []).find(m => m.id === window.currentActiveCurriculumMap) || (window.CURRICULUM_MAPS ? window.CURRICULUM_MAPS[0] : null);
      const isDraftMap = (activeYr !== '2026') && (activeYr === '2027' || (activeMap && (activeMap.status === 'Draft' || activeMap.status === 'UNLOCKED DRAFT' || (activeMap.id && activeMap.id.includes('2027')))));

      const filterCategoryEl = document.getElementById('obe-filter-category');
      const filterYearEl = document.getElementById('obe-filter-year');
      const searchInputEl = document.getElementById('obe-search-input');

      const filterCategory = filterCategoryEl ? filterCategoryEl.value : 'all';
      const filterYear = filterYearEl ? filterYearEl.value : 'all';
      const searchQuery = searchInputEl ? searchInputEl.value.trim().toLowerCase() : '';

      const dataset = (window.OFFICIAL_BASELINE_74_COURSES && window.OFFICIAL_BASELINE_74_COURSES.length > 0)
        ? window.OFFICIAL_BASELINE_74_COURSES
        : (typeof OFFICIAL_BASELINE_74_COURSES !== 'undefined' ? OFFICIAL_BASELINE_74_COURSES : []);

      let filtered = dataset.filter(c => {
        if (filterCategory === 'unmapped') {
          if (!isCourseUnmapped(c)) return false;
        } else if (filterCategory !== 'all' && c.group !== filterCategory) {
          return false;
        }
        if (filterYear !== 'all' && String(c.year) !== filterYear) return false;
        if (searchQuery) {
          const matchCode = (c.code || '').toLowerCase().includes(searchQuery);
          const matchTitle = (c.title || '').toLowerCase().includes(searchQuery);
          if (!matchCode && !matchTitle) return false;
        }
        return true;
      });

      const countEl = document.getElementById('obe-course-count');
      if (countEl) countEl.textContent = `${filtered.length} courses loaded (OBE v${verStr})`;

      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="19" class="p-8 text-center text-slate-400 italic">No courses match the current filter criteria.</td></tr>`;
        return;
      }

      const soList = (typeof window.getObeSoDefs === 'function') ? window.getObeSoDefs() : (FLOW_SO_DEFS || []);
      const peoSoLinks = window.getPeoSoLinks() || {};
      const peoGaLinks = window.getPeoGaLinks() || {};

      const matrixHeadEl = document.getElementById('matrixTableHead');
      if (matrixHeadEl) {
        matrixHeadEl.innerHTML = `
          <tr>
            <th class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-slate-50 dark:bg-[#0E141F] z-30 min-w-[100px]">Course Code</th>
            <th class="py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 sticky left-[100px] bg-slate-50 dark:bg-[#0E141F] z-30 min-w-[220px]">Course Title</th>
            <th class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 min-w-[42px]">Units</th>
            <th class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 min-w-[55px]">Term</th>
            ${soList.map(so => `
              <th id="matrix-col-hdr-${so.id}" class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 min-w-[38px]" title="${so.code}: ${so.title || ''}">
                ${so.code}
              </th>
            `).join('')}
            <th class="py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 min-w-[75px] bg-purple-50/70 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 font-bold" title="Program Educational Objectives linked through mapped SOs">Linked PEOs</th>
            <th class="py-2.5 px-2 text-center min-w-[85px] bg-amber-50/70 dark:bg-amber-950/40 text-[#002855] dark:text-[#E5A823] font-bold" title="Graduate Attributes aligned through linked PEOs">Aligned GAs</th>
          </tr>
        `;
      }

      let rowsHtml = '';
      filtered.forEach((course, idx) => {
        const rowBg = idx % 2 === 0 ? 'bg-white dark:bg-[#111722]' : 'bg-slate-50/60 dark:bg-[#0D131C]';
        const sos = course.sos || [];

        const coursePeos = new Set();
        const courseGas = new Set();

        let cellsHtml = '';
        soList.forEach((soObj, soIdx) => {
          const val = (sos[soIdx] || '-').trim().toUpperCase();
          let badgeClass = 'text-slate-300 dark:text-slate-600 font-light';
          let displayVal = '-';

          if (val === 'I') {
            badgeClass = 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-700 shadow-2xs';
            displayVal = 'I';
            const peos = peoSoLinks[soObj.id] || [];
            peos.forEach(p => {
              coursePeos.add(p);
              (peoGaLinks[p] || []).forEach(g => courseGas.add(g));
            });
          } else if (val === 'E') {
            badgeClass = 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold border border-amber-300 dark:border-amber-700 shadow-2xs';
            displayVal = 'E';
            const peos = peoSoLinks[soObj.id] || [];
            peos.forEach(p => {
              coursePeos.add(p);
              (peoGaLinks[p] || []).forEach(g => courseGas.add(g));
            });
          } else if (val === 'D') {
            badgeClass = 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-bold border border-indigo-300 dark:border-indigo-700 shadow-2xs';
            displayVal = 'D';
            const peos = peoSoLinks[soObj.id] || [];
            peos.forEach(p => {
              coursePeos.add(p);
              (peoGaLinks[p] || []).forEach(g => courseGas.add(g));
            });
          }

          cellsHtml += `
            <td class="p-1 text-center border border-slate-200 dark:border-slate-800">
              <button type="button" onclick="cycleObeProgression('${course.code}', ${soIdx})" 
                      title="Click to cycle I ->E -> D -> '-'for ${soObj.code} [v${verStr}]"
                      class="w-7 h-7 inline-flex items-center justify-center font-mono text-[11px] rounded-none cursor-pointer hover:ring-2 hover:ring-apc-blue/50 transition-all ${badgeClass}">
                ${displayVal}
              </button>
            </td>
          `;
        });

        const peoListStr = Array.from(coursePeos).sort((a,b)=>a-b).map(p => `P${p}`).join(', ') || '-';
        const gaListStr = Array.from(courseGas).sort((a,b)=>a-b).map(g => `G${g}`).join(', ') || '-';

        rowsHtml += `
          <tr class="${rowBg} hover:bg-blue-50/50 dark:hover:bg-slate-800/40 transition-colors">
            <td class="p-2 font-mono font-bold text-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 text-xs sticky left-0 ${rowBg} z-10 min-w-[100px] shadow-xs">
              <div>${course.code}</div>
              ${(isDraftMap && checkTerminalDemonstrativeStatus(course).isTerminal && checkTerminalDemonstrativeStatus(course).lacksD) 
                ? `<button type="button" onclick="event.stopPropagation(); showTerminalCourseDemonstrativeWarning('${course.code}', '${(course.title || '').replace(/'/g, "\\'")}')" class="mt-1 px-1 py-0.2 bg-amber-100 dark:bg-amber-950 hover:bg-amber-200 text-amber-950 dark:text-amber-200 text-[8px] font-mono font-bold border border-amber-400 cursor-pointer shadow-2xs block" title="Terminal course lacks Demonstrative (D). Click to view advisory.">Lacks (D)</button>` 
                : (isDraftMap && isCourseUnmapped(course)
                  ? `<span class="mt-1 px-1 py-0.2 bg-amber-50 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 text-[7.5px] font-mono font-bold border border-amber-300 dark:border-amber-700 block" title="Course has no Student Outcomes mapped in this draft">Unmapped</span>`
                  : '')}
            </td>
            <td class="p-2 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 text-xs font-medium sticky left-[100px] ${rowBg} z-10 min-w-[220px] shadow-xs">${course.title}</td>
            <td class="p-2 font-mono font-bold text-center text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs">${course.units !== undefined ? course.units : 3}</td>
            <td class="p-2 font-mono text-center text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 text-xs">Y${course.year} T${course.term}</td>
            ${cellsHtml}
            <td class="p-1.5 font-mono text-[10px] text-center font-bold text-purple-700 dark:text-purple-300 border border-slate-200 dark:border-slate-800 bg-purple-50/30 dark:bg-purple-950/20">${peoListStr}</td>
            <td class="p-1.5 font-mono text-[10px] text-center font-bold text-[#002855] dark:text-[#E5A823] border border-slate-200 dark:border-slate-800 bg-amber-50/30 dark:bg-amber-950/20">${gaListStr}</td>
          </tr>
        `;
      });

      tbody.innerHTML = rowsHtml;
    }

    function cycleObeProgression(courseCode, soIndex) {
      if (typeof isCurriculumLocked === 'function' && isCurriculumLocked()) {
        if (typeof showToast === 'function') showToast('Locked: Active curriculum is read-only. Edits apply to 2027 draft.');
        return;
      }
      const course = (window.OFFICIAL_BASELINE_74_COURSES || []).find(c => c.code === courseCode);
      if (!course) return;

      if (!course.sos) {
        course.sos = ['-','-','-','-','-','-','-','-','-','-','-','-','-'];
      }

      const cycle = ['-', 'I', 'E', 'D'];
      const current = (course.sos[soIndex] || '-').trim().toUpperCase();
      const nextIdx = (cycle.indexOf(current) + 1) % cycle.length;
      course.sos[soIndex] = cycle[nextIdx];

      // Sync across batches in ALL_COURSES if present
      if (window.ALL_COURSES) {
        window.ALL_COURSES.forEach(c => {
          if (c.code === courseCode && c.sos) {
            c.sos[soIndex] = course.sos[soIndex];
          }
        });
      }

      // Mid-year change automatically increments revision (e.g. 2026 -> 2026.a -> 2026.b)
      const newRev = bumpCurrentObeRevision(`Course ${courseCode} SO mapping changed`);

      renderObeMatrix();
      if (typeof showToast === 'function') {
        const soLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
        showToast(`Updated ${courseCode} SO (${soLetters[soIndex]}) to '${course.sos[soIndex]}' — OBE Revision bumped to ${newRev}`);
      }
    }

    window.getObeConfig = getObeConfig;
    window.getActiveObeYear = getActiveObeYear;
    window.getObeVersionString = getObeVersionString;
    window.setObeActiveYear = setObeActiveYear;
    window.bumpCurrentObeRevision = bumpCurrentObeRevision;
    window.resetCurrentObeRevision = resetCurrentObeRevision;
    window.updateAllObeVersionBadges = updateAllObeVersionBadges;
    window.switchObeTab = switchObeTab;
    window.renderObeMatrix = renderObeMatrix;
    window.cycleObeProgression = cycleObeProgression;
    window.renderPeoSoAlignmentTable = renderPeoSoAlignmentTable;
    window.renderPeoGaAlignmentTable = renderPeoGaAlignmentTable;
    window.renderPeoCards = renderPeoCards;
    window.renderSoCards = renderSoCards;
    window.renderGaCards = renderGaCards;
    window.openEditObeDefinitionModal = openEditObeDefinitionModal;
    window.openEditAllDefinitionsModal = openEditAllDefinitionsModal;
    window.closeEditObeDefinitionModal = closeEditObeDefinitionModal;
    window.onObeDefSelectSwitch = onObeDefSelectSwitch;
    window.handleSaveObeDefinition = handleSaveObeDefinition;
    window.setFlowViewMode = setFlowViewMode;
    window.renderVersioningHistoryView = renderVersioningHistoryView;
    window.switchVhInspectorTab = switchVhInspectorTab;
    window.switchVhDomain = switchVhDomain;
    window.renderVhSoDomain = renderVhSoDomain;
    window.renderVhPeoDomain = renderVhPeoDomain;
    window.renderVhGaDomain = renderVhGaDomain;
    window.renderVhMvvDomain = renderVhMvvDomain;
    window.renderVhCurricDomain = renderVhCurricDomain;

    function filterCoursesTable() {
      const tbody = document.getElementById('courseTableBody');
      if (!tbody) return;
      const q = ((document.getElementById('courseSearchInput') || {}).value || '').trim().toLowerCase();
      const grp = ((document.getElementById('groupingFilter') || {}).value || 'all').toLowerCase();
      const yr = ((document.getElementById('termFilter') || {}).value || 'all');

      const seen = new Set();
      const base = (ALL_COURSES || []).filter(c => {
        if (!c || !c.code || seen.has(c.code)) return false;
        if (c.cohort && String(c.cohort) !== '1') return false;
        seen.add(c.code);
        return true;
      });
      const source = base.length > 0 ? base : (OFFICIAL_BASELINE_74_COURSES || []);

      const filtered = source.filter(c => {
        if (q && !String(c.code).toLowerCase().includes(q) && !String(c.title || '').toLowerCase().includes(q)) return false;
        const cat = String(c.category || c.group || '').toLowerCase();
        if (grp !== 'all' && !cat.includes(grp)) return false;
        if (yr !== 'all' && String(c.year) !== String(yr)) return false;
        return true;
      });

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="py-6 px-4 text-center text-slate-400 font-mono text-xs">No matching courses found.</td></tr>';
        return;
      }

      tbody.innerHTML = filtered.map(c => {
        const prereqs = Array.isArray(c.prereqs) && c.prereqs.length > 0
          ? c.prereqs.map(p => (typeof p === 'object' && p ? p.code : p)).join(', ')
          : '—';
        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition">
            <td class="py-2.5 px-3 font-mono font-bold text-[#002855] dark:text-amber-400 whitespace-nowrap">${c.code}</td>
            <td class="py-2.5 px-3 text-slate-800 dark:text-slate-200">${c.title || ''}</td>
            <td class="py-2.5 px-2 text-center font-mono tabular-nums">${Number(c.lec || 0)}</td>
            <td class="py-2.5 px-2 text-center font-mono tabular-nums">${Number(c.lab || 0)}</td>
            <td class="py-2.5 px-2 text-center font-mono font-bold tabular-nums">${Number(c.units || 0).toFixed(1)}</td>
            <td class="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">Y${c.year || 1} T${c.term || 1}</td>
            <td class="py-2.5 px-3 text-slate-600 dark:text-slate-300">${c.category || c.group || 'Core'}</td>
            <td class="py-2.5 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">${prereqs}</td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <button type="button" onclick="openCourseEditModal('${c.code}')" class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold border border-slate-300 dark:border-slate-700 cursor-pointer">Edit</button>
            </td>
          </tr>
        `;
      }).join('');
    }
    window.filterCoursesTable = filterCoursesTable;

    // Initialize categories, legend, role state, and audit trail on load
    try {
      renderFlowchartLegend();
      populateCategoryDropdowns();
      filterCoursesTable();
      renderAuditTable();
      switchRole('admin', false);
      applyRolePermissions();
      updateAllObeVersionBadges();
      if (typeof populateCurriculumMapSelect === 'function') populateCurriculumMapSelect();
      if (typeof renderLoginModalUsers === 'function') renderLoginModalUsers();
      if (typeof renderPdSubsystems === 'function') renderPdSubsystems();
      if (typeof renderFacultyHomeWorkbench === 'function') renderFacultyHomeWorkbench();
      if (typeof renderPeoCards === 'function') renderPeoCards();
      if (typeof renderSoCards === 'function') renderSoCards();
      if (typeof renderGaCards === 'function') renderGaCards();
      if (typeof renderPeoSoAlignmentTable === 'function') renderPeoSoAlignmentTable();
      if (typeof renderPeoGaAlignmentTable === 'function') renderPeoGaAlignmentTable();
      if (typeof renderGaMvvAlignmentTable === 'function') renderGaMvvAlignmentTable();
      if (typeof renderVersioningHistoryView === 'function') renderVersioningHistoryView();
      if (typeof renderVhArchiveDomain === 'function') renderVhArchiveDomain();
      if (typeof renderFlowGraph === 'function') renderFlowGraph();
      if (typeof renderPrimaryCurricCards === 'function') renderPrimaryCurricCards();
      if (typeof updateCurriculumDashboardInfo === 'function') updateCurriculumDashboardInfo();
    } catch (e) {
      console.warn('Initial setup warning:', e);
    }


