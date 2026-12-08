import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { PROGRAM_SLUGS, PROGRAM_TO_SCHOOL, PROGRAM_TO_SLUG, VIEW_SLUGS } from '@/router/slugs';
import { useModalStore, useNavigationStore, useThemeStore } from '@/store';
import { cn } from '@/lib';

interface CrumbSegment {
  label: string;
  tooltip: string;
  to: string;
}

interface QuickJumpItem {
  category: string;
  title: string;
  subtitle: string;
  searchKey: string;
  action: () => void;
}

const VIEW_LABELS: Record<string, string> = {
  flowchart: 'Flowchart',
  spreadsheet: 'Integrated Spreadsheet',
  'curriculum-home': 'Curriculum Home',
  'create-curriculum': 'Create Curriculum',
  'create-curriculum-map': 'Curriculum Map',
  'versioning-history': 'Versions Archive',
  'past-curriculums': 'Historical Curriculums',
  'past-flowchart': 'Historical Flowchart',
  dashboard: 'Dashboard',
  obe: 'OBE Matrix Map',
  catalog: 'Catalog Directory',
  syllabus: 'Syllabus Management',
  course: 'Course Management',
  registrar: 'Official Documents',
  compliance: 'CHED Compliance',
  delegation: 'Delegations',
  audit: 'Audit Trail',
  homePdProgramView: 'PD Workbench',
};

const SCHOOL_NAMES: Record<string, string> = {
  soe: 'ENGINEERING',
  socit: 'COMPUTING & IT',
  soma: 'MULTIMEDIA ARTS',
  som: 'MANAGEMENT',
  soa: 'ARCHITECTURE',
};

export function TopBarNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ programSlug?: string; viewSlug?: string }>();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin, isExdOrUp, isStudent } = usePermissions();

  const activeSchoolId = useNavigationStore((s) => s.activeSchoolId);
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const { theme, toggleTheme } = useThemeStore();
  const openModal = useModalStore((s) => s.openModal);

  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setDropdownOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Build interactive breadcrumb segments from current route
  const breadcrumbs = useMemo<CrumbSegment[]>(() => {
    const segs: CrumbSegment[] = [
      { label: 'Schools', tooltip: 'Institutional Overview (All Schools)', to: '/' },
    ];

    if (location.pathname === '/cmo-manager') {
      segs.push({
        label: 'CHED CMO Manager',
        tooltip: 'Institutional CHED Standards Manager',
        to: '/cmo-manager',
      });
      return segs;
    }

    if (location.pathname === '/audit') {
      segs.push({
        label: 'Audit Trail',
        tooltip: 'Institutional Audit Trail',
        to: '/audit',
      });
      return segs;
    }

    const schoolParam = searchParams.get('school');
    const progCode = params.programSlug
      ? PROGRAM_SLUGS[params.programSlug.toLowerCase()] ?? params.programSlug.toUpperCase()
      : null;

    const resolvedSchoolId = progCode
      ? PROGRAM_TO_SCHOOL[progCode] ?? activeSchoolId
      : schoolParam ?? null;

    if (resolvedSchoolId) {
      const dbSchool = bootstrap?.schools?.find(
        (s) => s.id.toLowerCase() === resolvedSchoolId.toLowerCase(),
      );
      const schoolLabel = (
        dbSchool?.name ||
        SCHOOL_NAMES[resolvedSchoolId.toLowerCase()] ||
        resolvedSchoolId
      ).toUpperCase();
      segs.push({
        label: schoolLabel,
        tooltip: `${schoolLabel} (EXD Homepage)`,
        to: `/?school=${encodeURIComponent(resolvedSchoolId)}`,
      });
    }

    if (progCode) {
      const progSlug = PROGRAM_TO_SLUG[progCode] ?? progCode.toLowerCase();
      segs.push({
        label: progCode,
        tooltip: `${progCode} • Program Director Workbench`,
        to: `/${progSlug}/workbench`,
      });

      if (params.viewSlug) {
        const canonicalView = VIEW_SLUGS[params.viewSlug.toLowerCase()] ?? params.viewSlug;
        if (canonicalView !== 'homePdProgramView') {
          segs.push({
            label: VIEW_LABELS[canonicalView] ?? params.viewSlug,
            tooltip: VIEW_LABELS[canonicalView] ?? params.viewSlug,
            to: `/${progSlug}/${params.viewSlug}`,
          });
        }
      }

      const sheet = searchParams.get('sheet');
      if (sheet) {
        segs.push({
          label: `Sheet ${sheet}`,
          tooltip: `Registrar Official Document: Sheet ${sheet}`,
          to: `${location.pathname}${location.search}`,
        });
      }
    }

    return segs;
  }, [
    location.pathname,
    location.search,
    params.programSlug,
    params.viewSlug,
    searchParams,
    activeSchoolId,
    bootstrap?.schools,
  ]);

  // Build Universal Quick Jump Catalog (matching js/top_bar_nav.js)
  const catalog = useMemo<QuickJumpItem[]>(() => {
    const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';
    const items: QuickJumpItem[] = [];

    if (isAdmin) {
      items.push({
        category: 'Schools',
        title: 'Institutional Schools Overview',
        subtitle: 'Governance • Academic Schools Management',
        searchKey: 'institutional schools overview admin home',
        action: () => navigate('/'),
      });
    }

    if (isExdOrUp) {
      items.push({
        category: 'Schools',
        title: 'School of Engineering (SoE)',
        subtitle: 'Executive Directorate • School of Engineering',
        searchKey: 'school of engineering soe exd',
        action: () => navigate('/?school=soe'),
      });
    }

    items.push(
      {
        category: 'Programs',
        title: `BS Computer Engineering (${activeProgramCode})`,
        subtitle: 'Program Director Workbench • Active Curriculum',
        searchKey: `program workbench ${activeProgramCode} bscpe cpe`,
        action: () => navigate(`/${progSlug}/workbench`),
      },
      {
        category: 'Views',
        title: 'Curriculum Prerequisite Flowchart',
        subtitle: 'Course Sequence Matrix • Swimlane Routing',
        searchKey: 'flowchart dag prerequisite graph',
        action: () => navigate(`/${progSlug}/flowchart`),
      },
      {
        category: 'Views',
        title: 'Master Integrated Spreadsheet',
        subtitle: 'Course-by-Course Trimester Curriculum Matrix',
        searchKey: 'spreadsheet master excel matrix',
        action: () => navigate(`/${progSlug}/spreadsheet`),
      },
      {
        category: 'Views',
        title: 'Syllabus Management System (SMS)',
        subtitle: 'Course Syllabi, ILOs, CDIO Standards, Rubrics',
        searchKey: 'syllabus sms ilo cdio',
        action: () => navigate(`/${progSlug}/syllabus`),
      },
      {
        category: 'Views',
        title: 'Course Management System (CMS)',
        subtitle: 'Directory of Courses, Prerequisites, Corequisites',
        searchKey: 'course cms directory',
        action: () => navigate(`/${progSlug}/course`),
      },
      {
        category: 'Views',
        title: 'Course Catalog Directory',
        subtitle: 'Searchable Academic Catalog & Course Descriptions',
        searchKey: 'catalog directory courses',
        action: () => navigate(`/${progSlug}/catalog`),
      },
      {
        category: 'Views',
        title: 'OBE Curriculum Matrix Map',
        subtitle: 'Program Educational Objectives (PEO) & Student Outcomes',
        searchKey: 'obe matrix peo so ga mvv abet',
        action: () => navigate(`/${progSlug}/obe`),
      },
      {
        category: 'Registrar',
        title: 'Official Flowchart Diagram (Sheet 1)',
        subtitle: 'Standard CHED/ABET Approved Flowchart Output',
        searchKey: 'registrar sheet 1 official flowchart',
        action: () => navigate(`/${progSlug}/documents?sheet=1`),
      },
      {
        category: 'Registrar',
        title: 'Curriculum Prospectus (Sheet 2)',
        subtitle: 'Official 4-Year Trimester Curriculum Prospectus',
        searchKey: 'registrar sheet 2 prospectus',
        action: () => navigate(`/${progSlug}/documents?sheet=2`),
      },
      {
        category: 'Registrar',
        title: 'Course Catalog Reference (Sheet 3)',
        subtitle: 'Registrar Course Listings & Credit Units',
        searchKey: 'registrar sheet 3 catalog',
        action: () => navigate(`/${progSlug}/documents?sheet=3`),
      },
      {
        category: 'Registrar',
        title: 'Program of Study (Sheet 4)',
        subtitle: 'Student Academic Progress Plan & Prerequisites',
        searchKey: 'registrar sheet 4 program of study',
        action: () => navigate(`/${progSlug}/documents?sheet=4`),
      },
      {
        category: 'Registrar',
        title: 'OBE Curriculum Map Matrix (Sheet 5)',
        subtitle: 'ABET Criterion 3 & CHED CMO Compliance Map',
        searchKey: 'registrar sheet 5 curriculum map',
        action: () => navigate(`/${progSlug}/documents?sheet=5`),
      },
      {
        category: 'Governance',
        title: 'CHED CMO Compliance Validator',
        subtitle: 'Institutional Standards & Accreditation Verification',
        searchKey: 'ched cmo compliance accreditation',
        action: () => navigate(`/${progSlug}/compliance`),
      },
    );

    if (!isStudent) {
      items.push(
        {
          category: 'Governance',
          title: 'Cluster Governance & Delegation',
          subtitle: 'Role-Based Delegation & Course Cluster Heads',
          searchKey: 'delegation cluster faculty governance',
          action: () => navigate(`/${progSlug}/delegations`),
        },
        {
          category: 'Governance',
          title: 'Institutional Audit Trail',
          subtitle: 'Chronological Audit Log of Curriculum Changes',
          searchKey: 'audit trail logs history',
          action: () => navigate(`/${progSlug}/audit`),
        },
      );
    }

    items.push({
      category: 'AI Copilot',
      title: 'Curriculum AI Copilot Console',
      subtitle: 'Prerequisite & ABET Assistance',
      searchKey: 'ai copilot agent assistant',
      action: () => openModal('personalAiAgent'),
    });

    // Append all courses from bootstrap
    (bootstrap?.courses2026 ?? []).forEach((c) => {
      items.push({
        category: 'Courses',
        title: `${c.code} — ${c.title}`,
        subtitle: `Y${c.year} T${c.term} • ${c.units} Units • ${c.category || 'Core'}`,
        searchKey: `${c.code} ${c.title} y${c.year} t${c.term}`.toLowerCase(),
        action: () => navigate(`/${progSlug}/flowchart?focus=${encodeURIComponent(c.code)}`),
      });
    });

    return items;
  }, [activeProgramCode, bootstrap?.courses2026, isAdmin, isExdOrUp, isStudent, navigate, openModal]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.filter((i) => i.category !== 'Courses').slice(0, 10);
    return catalog
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.searchKey.includes(q),
      )
      .slice(0, 15);
  }, [catalog, query]);

  const groupedItems = useMemo(() => {
    const map = new Map<string, Array<{ item: QuickJumpItem; flatIdx: number }>>();
    filteredItems.forEach((item, flatIdx) => {
      const list = map.get(item.category) ?? [];
      list.push({ item, flatIdx });
      map.set(item.category, list);
    });
    return Array.from(map.entries());
  }, [filteredItems]);

  const selectItem = (item: QuickJumpItem) => {
    item.action();
    setDropdownOpen(false);
    setQuery('');
    setActiveIndex(-1);
    inputRef.current?.blur();
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && e.key === 'ArrowDown') {
      setDropdownOpen(true);
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length) setActiveIndex((i) => (i + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length)
        setActiveIndex((i) => (i - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredItems[activeIndex >= 0 ? activeIndex : 0];
      if (chosen) selectItem(chosen);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 shadow-2xs dark:border-slate-800 dark:bg-[#111722] no-print">
      {/* Left: History Back/Forward + Interactive Gold Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2 pl-10 md:pl-0">
        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-[#002855] hover:text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Navigate Back"
            aria-label="Navigate Back"
          >
            &lsaquo;
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-[#002855] hover:text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Navigate Forward"
            aria-label="Navigate Forward"
          >
            &rsaquo;
          </button>
        </div>

        <nav
          id="topBarPathPill"
          aria-label="Breadcrumb"
          className="flex items-center overflow-x-auto whitespace-nowrap"
        >
          {breadcrumbs.map((seg, idx) => {
            const isTerminal = idx === breadcrumbs.length - 1;
            if (isTerminal) {
              return (
                <span
                  key={`${seg.label}-${idx}`}
                  title={`Current View: ${seg.tooltip}`}
                  className="top-bar-crumb-active inline-flex shrink-0 select-none items-center gap-1.5 border border-amber-500/30 bg-[#E5A823] px-2.5 py-0.5 text-xs font-black text-slate-950 shadow-xs"
                >
                  {seg.label}
                </span>
              );
            }
            return (
              <span key={`${seg.label}-${idx}`} className="inline-flex items-center">
                <button
                  type="button"
                  title={`Navigate to: ${seg.tooltip}`}
                  onClick={() => navigate(seg.to)}
                  className="top-bar-crumb-btn inline-flex shrink-0 cursor-pointer select-none items-center gap-1 px-2 py-0.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 hover:text-[#002855] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-[#E5A823]"
                >
                  {seg.label}
                </button>
                <svg
                  aria-hidden="true"
                  className="mx-0.5 h-3.5 w-3.5 shrink-0 select-none text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </span>
            );
          })}
        </nav>
      </div>

      {/* Right: Universal Quick Jump Search + Tool Triggers */}
      <div className="flex shrink-0 items-center gap-2">
        <div ref={containerRef} className="relative hidden w-64 lg:block">
          <input
            ref={inputRef}
            id="topNavSearchInput"
            type="text"
            value={query}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(-1);
              setDropdownOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Quick jump... (Ctrl+K)"
            className="w-full border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#002855] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#E5A823]"
          />

          {dropdownOpen && (
            <div
              id="topNavQuickNavDropdown"
              className="absolute right-0 top-full z-50 mt-1 max-h-96 w-96 overflow-y-auto border-2 border-[#002855] bg-white shadow-2xl dark:border-[#E5A823] dark:bg-[#111722]"
            >
              {filteredItems.length === 0 ? (
                <div className="p-4 text-center font-mono text-xs text-slate-500">
                  No matching schools, programs, views, or courses found.
                </div>
              ) : (
                groupedItems.map(([category, group]) => (
                  <div key={category}>
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                      <span>{category}</span>
                      <span className="text-[9px] font-normal text-slate-400">Jump Destination</span>
                    </div>
                    {group.map(({ item, flatIdx }) => (
                      <button
                        key={`${category}-${flatIdx}`}
                        type="button"
                        onClick={() => selectItem(item)}
                        className={cn(
                          'group flex w-full cursor-pointer items-center justify-between border-l-2 border-transparent px-3 py-2 text-left transition hover:border-[#E5A823] hover:bg-amber-50 dark:hover:bg-slate-800',
                          flatIdx === activeIndex &&
                            'border-l-4 border-[#E5A823] bg-amber-100/90 dark:bg-slate-800',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900 group-hover:text-amber-700 dark:text-white dark:group-hover:text-[#E5A823]">
                            {item.title}
                          </div>
                          <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {item.subtitle}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 font-mono text-[9px] text-slate-400 group-hover:text-amber-600">
                          Select
                        </span>
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => openModal('chedReference')}
          className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-[#002855] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-[#E5A823]"
        >
          CHED Ref
        </button>

        <button
          type="button"
          onClick={() => openModal('personalAiAgent')}
          className="cursor-pointer border border-[#002855] bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-[#E5A823] transition hover:bg-[#003875]"
        >
          AI Copilot
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="theme-toggle-btn cursor-pointer border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 dark:border-[#E5A823]/70 dark:bg-[#131B28] dark:text-[#E5A823]"
        >
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </div>
    </header>
  );
}
