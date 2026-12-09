import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { getProgramCohorts, cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import {
  buildFallbackUser,
  useAuthStore,
  useModalStore,
  useNavigationStore,
  useToastStore,
} from '@/store';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

const OFFICIAL_DOC_SHEETS = [
  { sheet: 1, label: 'Official Flowchart' },
  { sheet: 2, label: 'Prospectus' },
  { sheet: 3, label: 'Course Catalog' },
  { sheet: 4, label: 'Program of Study' },
  { sheet: 5, label: 'Curriculum Map' },
  { sheet: 6, label: 'Comparative Summary' },
  { sheet: 7, label: 'Summary of Units' },
] as const;

const FALLBACK_SCHOOLS: SchoolRecord[] = [
  {
    id: 'soe',
    name: 'Engineering',
    bannerTitle: 'School of',
    fullName: 'School of Engineering',
    color: '#FF6B00',
    programs: [{ code: 'BSCpE', name: 'Computer Engineering', schoolId: 'soe' }],
  },
];

function ChevronIcon({ open, className }: { open: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        'shrink-0 transition-transform duration-150',
        open && 'rotate-90',
        className,
      )}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
    </svg>
  );
}

export function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: bootstrap } = useBootstrapQuery();
  const { isExdOrUp, isStudent } = usePermissions();

  const user = useAuthStore((s) => s.user) ?? buildFallbackUser('admin');
  const canAccessSchool = useAuthStore((s) => s.canAccessSchool);
  const canAccessProgram = useAuthStore((s) => s.canAccessProgram);
  const logout = useAuthStore((s) => s.logout);

  const sidebarOpenMobile = useNavigationStore((s) => s.sidebarOpenMobile);
  const setSidebarOpenMobile = useNavigationStore((s) => s.setSidebarOpenMobile);
  const setActiveSchool = useNavigationStore((s) => s.setActiveSchool);
  const setActiveProgram = useNavigationStore((s) => s.setActiveProgram);
  const setActiveYearFilter = useNavigationStore((s) => s.setActiveYearFilter);

  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customSeal, setCustomSeal] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('sidebar_apc_seal');
    } catch {
      return null;
    }
  });

  // Accordion open-state map (keyed by logical folder ID)
  const [openNodes, setOpenNodes] = useState<Record<string, boolean>>({
    schoolsRoot: true,
    'school:soe': true,
    'prog:BSCpE': true,
    'curric:BSCpE': true,
  });

  const toggleNode = (key: string) => {
    setOpenNodes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const expandNode = (key: string) => {
    setOpenNodes((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const scopedSchools = useMemo(() => {
    const raw = bootstrap?.schools?.length ? bootstrap.schools : FALLBACK_SCHOOLS;
    return raw.filter((s) => !s.archived && canAccessSchool(s.id));
  }, [bootstrap?.schools, canAccessSchool]);

  const handleSealUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;
      setCustomSeal(dataUrl);
      try {
        window.localStorage.setItem('sidebar_apc_seal', dataUrl);
      } catch {
        // ignore quota errors
      }
      pushToast('Institutional seal updated.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const closeMobile = () => setSidebarOpenMobile(false);

  const goToRoute = (path: string, schoolId?: string, progCode?: string, year?: number | null) => {
    if (schoolId) setActiveSchool(schoolId);
    if (progCode) setActiveProgram(progCode);
    if (year !== undefined) setActiveYearFilter(year);
    navigate(path);
    closeMobile();
  };

  const handleSignOut = async () => {
    await logout();
    pushToast('Signed out of APC RAMS Curriculum Suite.', 'info');
    navigate('/login', { replace: true });
  };

  const isPathActive = (target: string) =>
    location.pathname.toLowerCase() === target.toLowerCase();

  return (
    <>
      {/* Mobile Sidebar Backdrop Overlay */}
      {sidebarOpenMobile && (
        <div
          id="mobileSidebarBackdrop"
          onClick={closeMobile}
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs transition-opacity md:hidden"
        />
      )}

      {/* Mobile Sidebar Hamburger Toggle */}
      <button
        type="button"
        onClick={() => setSidebarOpenMobile(!sidebarOpenMobile)}
        className="fixed left-3 top-3 z-40 flex cursor-pointer items-center justify-center border border-[#E5A823] bg-[#002855] p-2 text-[#E5A823] shadow-lg md:hidden no-print"
        title="Toggle Navigation Menu"
        aria-label="Toggle Navigation Menu"
      >
        <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* LEFT NAVIGATION SIDEBAR (Direct Clean Institutional Navigation) */}
      <aside
        id="sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-80 shrink-0 flex-col justify-between border-r border-[#1E2227] bg-[#282D33] text-slate-300 transition-transform duration-300 md:relative md:translate-x-0 no-print',
          sidebarOpenMobile ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Scrollable Nav Items Container */}
        <div className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {/* APC Official Header */}
          <div className="mb-2 flex items-center space-x-3 border-b border-slate-700/60 bg-[#131822]/70 px-2 py-2 pb-2.5">
            <div
              className="group relative cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              title="Click to upload institutional seal"
            >
              <img
                id="sidebarApcSeal"
                src={customSeal || '/assets/apc_seal.png'}
                className="h-9 w-9 border border-[#E5A823] bg-white object-contain p-0.5"
                alt="APC Seal"
              />
              <input
                ref={fileInputRef}
                type="file"
                id="sidebarSealInput"
                accept="image/*"
                className="hidden"
                onChange={handleSealUpload}
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-[9px] text-white opacity-0 transition group-hover:opacity-100" />
            </div>
            <div className="leading-tight">
              <div className="text-xs font-black uppercase tracking-wider text-white">
                Asia Pacific College
              </div>
              <div className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-[#E5A823]">
                ACADEMIC MANAGEMENT SYSTEM
              </div>
            </div>
          </div>

          {/* FILE EXPLORER TREE NAVIGATION */}
          <div className="mt-1 select-none space-y-1 font-sans text-xs text-slate-200">
            {/* ROOT LEVEL: Academic Schools (Golden Banner) */}
            <div id="node-schools-root">
              <button
                type="button"
                onClick={() => {
                  if (isExdOrUp) {
                    expandNode('schoolsRoot');
                    goToRoute('/');
                  } else {
                    toggleNode('schoolsRoot');
                  }
                }}
                className="group flex w-full cursor-pointer items-center justify-between border-l-4 border-[#E5A823] bg-[#3B321E] px-2.5 py-2 text-left font-bold text-amber-300 transition hover:bg-[#4D4127]"
              >
                <span className="flex items-center space-x-2 truncate">
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleNode('schoolsRoot');
                    }}
                    className="inline-flex"
                  >
                    <ChevronIcon open={Boolean(openNodes.schoolsRoot)} className="h-3 w-3 text-amber-400" />
                  </span>
                  <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-400" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                  </svg>
                  <span className="text-xs font-black uppercase tracking-wide text-amber-200">
                    Academic Schools
                  </span>
                </span>
                <span
                  id="schoolsCountBadge"
                  className="border border-amber-400/40 bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300"
                >
                  {scopedSchools.length} {scopedSchools.length === 1 ? 'School' : 'Schools'}
                </span>
              </button>

              {/* Schools Container */}
              {openNodes.schoolsRoot && (
                <div
                  id="schoolsFolderCont"
                  className="ml-2 mt-1 space-y-0.5 border-l border-slate-700/60 pl-1.5"
                >
                  {scopedSchools.map((school) => {
                    const schoolKey = `school:${school.id}`;
                    const schoolOpen = Boolean(openNodes[schoolKey]);
                    const schoolColor = school.color || '#FF6B00';
                    const schoolTitle = (
                      school.fullName ||
                      `${school.bannerTitle ? `${school.bannerTitle} ` : ''}${school.name}`
                    ).toUpperCase();

                    const programs: ProgramRecord[] = (school.programs ?? [])
                      .map((p) =>
                        typeof p === 'string'
                          ? { code: p, name: p, schoolId: school.id }
                          : { ...p, schoolId: p.schoolId ?? school.id },
                      )
                      .filter((p) => !p.archived && canAccessProgram(p.code));

                    return (
                      <div key={school.id} id={`node-school-${school.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isExdOrUp) {
                              expandNode(schoolKey);
                              goToRoute(`/?school=${encodeURIComponent(school.id)}`, school.id);
                            } else {
                              toggleNode(schoolKey);
                            }
                          }}
                          className="group flex w-full cursor-pointer items-center justify-between border-l-2 px-2 py-1.5 text-left text-slate-300 transition hover:bg-slate-800/60 hover:text-white"
                          style={{ borderLeftColor: schoolColor }}
                        >
                          <span className="flex items-center space-x-2 truncate">
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleNode(schoolKey);
                              }}
                              className="inline-flex rounded p-0.5 hover:bg-slate-700"
                            >
                              <ChevronIcon
                                open={schoolOpen}
                                className="h-2.5 w-2.5 text-slate-400 group-hover:text-white"
                              />
                            </span>
                            <svg
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: schoolColor }}
                              viewBox="0 0 20 20"
                              fill="currentColor"
                            >
                              <path
                                fillRule="evenodd"
                                d="M2 6a2 2 0 012-2h4l2 2h6a2 2 0 012 2v1H8a3 3 0 00-3 3v6H4a2 2 0 01-2-2V6zm5 7a1 1 0 011-1h8a1 1 0 011 1v4a1 1 0 01-1 1H8a1 1 0 01-1-1v-4z"
                                clipRule="evenodd"
                              />
                            </svg>
                            <span className="truncate text-xs font-bold text-slate-100">
                              {schoolTitle}
                            </span>
                          </span>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: schoolColor }}
                          />
                        </button>

                        {schoolOpen && (
                          <div className="ml-3 mt-0.5 space-y-0.5 border-l border-slate-700/60 pl-2.5">
                            {programs.map((prog) => {
                              const progSlug =
                                PROGRAM_TO_SLUG[prog.code] ?? prog.code.toLowerCase();
                              const progKey = `prog:${prog.code}`;
                              const progOpen = Boolean(openNodes[progKey]);
                              const curricKey = `curric:${prog.code}`;
                              const curricOpen = Boolean(openNodes[curricKey]);
                              const progColor = prog.color || schoolColor;

                              const cohorts = getProgramCohorts(
                                bootstrap?.cohorts ?? [],
                                bootstrap?.curriculumEditions ?? [],
                                prog.code,
                              );

                              const yearFolders =
                                cohorts.length > 0
                                  ? cohorts.map((c) => ({
                                      id: c.id,
                                      yearParam: c.cohort,
                                      code: c.curriculum,
                                      label: c.label || `${c.curriculum} Curriculum`,
                                      isDraft: String(c.curriculum).includes('2027'),
                                    }))
                                  : [
                                      {
                                        id: `${prog.code}-2026`,
                                        yearParam: 1,
                                        code: `${prog.code}-2026`,
                                        label: `${prog.code} 2026 Curriculum`,
                                        isDraft: false,
                                      },
                                    ];

                              return (
                                <div key={prog.code} id={`node-prog-${progSlug}`}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      expandNode(progKey);
                                      goToRoute(`/${progSlug}/workbench`, school.id, prog.code);
                                    }}
                                    className="group flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left text-slate-300 transition hover:bg-slate-800/40 hover:text-white"
                                  >
                                    <span className="flex items-center space-x-2 truncate">
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleNode(progKey);
                                        }}
                                        className="inline-flex"
                                      >
                                        <ChevronIcon
                                          open={progOpen}
                                          className="h-2.5 w-2.5 text-slate-500 group-hover:text-slate-300"
                                        />
                                      </span>
                                      <svg
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5 shrink-0"
                                        style={{ color: progColor }}
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                      >
                                        <path
                                          fillRule="evenodd"
                                          d="M4 2a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V7.414A2 2 0 0017.414 6L14 2.586A2 2 0 0012.586 2H4zm8 1.5V7h3.5L12 3.5z"
                                          clipRule="evenodd"
                                        />
                                      </svg>
                                      <span className="truncate text-xs font-semibold text-slate-200 group-hover:text-white">
                                        {prog.name}
                                      </span>
                                    </span>
                                    <span className="border border-amber-400/30 bg-amber-400/10 px-1 py-0.5 font-mono text-[9px] text-amber-400">
                                      {prog.code}
                                    </span>
                                  </button>

                                  {progOpen && (
                                    <div className="ml-3 mt-0.5 space-y-0.5 border-l border-slate-700/60 pl-2.5">
                                      {/* 1. Curriculum Management */}
                                      <div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            expandNode(curricKey);
                                            goToRoute(
                                              `/${progSlug}/curriculum-home`,
                                              school.id,
                                              prog.code,
                                            );
                                          }}
                                          className="group flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left text-slate-300 transition hover:bg-slate-800/40 hover:text-white"
                                        >
                                          <span className="flex items-center space-x-2 truncate">
                                            <span
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                toggleNode(curricKey);
                                              }}
                                              className="inline-flex"
                                            >
                                              <ChevronIcon
                                                open={curricOpen}
                                                className="h-2.5 w-2.5 text-slate-500 group-hover:text-slate-300"
                                              />
                                            </span>
                                            <svg
                                              aria-hidden="true"
                                              className="h-3.5 w-3.5 shrink-0 text-sky-400"
                                              viewBox="0 0 24 24"
                                              fill="none"
                                              stroke="currentColor"
                                              strokeWidth="2"
                                              strokeLinecap="round"
                                              strokeLinejoin="round"
                                            >
                                              <polygon points="12 2 2 7 12 12 22 7 12 2" />
                                              <polyline points="2 17 12 22 22 17" />
                                              <polyline points="2 12 12 17 22 12" />
                                            </svg>
                                            <span className="truncate text-[11px] font-semibold text-slate-200 group-hover:text-white">
                                              Curriculum Management
                                            </span>
                                          </span>
                                        </button>

                                        {curricOpen && (
                                          <div className="ml-3 mt-0.5 space-y-0.5 border-l border-slate-700/60 pl-2.5">
                                            <SidebarLeafButton
                                              active={isPathActive(`/${progSlug}/curriculum-home`)}
                                              label="Management Homepage"
                                              iconClass="text-sky-400"
                                              iconPath="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z"
                                              onClick={() =>
                                                goToRoute(
                                                  `/${progSlug}/curriculum-home`,
                                                  school.id,
                                                  prog.code,
                                                )
                                              }
                                            />

                                            <SidebarLeafButton
                                              active={isPathActive(
                                                `/${progSlug}/versioning-history`,
                                              )}
                                              label="Versions Archive"
                                              iconClass="text-amber-400"
                                              iconPath="M4 3a2 2 0 100 4h12a2 2 0 100-4H4zM3 8h14v7a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"
                                              onClick={() =>
                                                goToRoute(
                                                  `/${progSlug}/versioning-history`,
                                                  school.id,
                                                  prog.code,
                                                )
                                              }
                                            />

                                              <SidebarLeafButton
                                                active={isPathActive(`/${progSlug}/obe`)}
                                                label="Curriculum Map"
                                                iconClass="text-emerald-400"
                                                iconPath="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
                                                onClick={() =>
                                                  goToRoute(`/${progSlug}/obe`, school.id, prog.code)
                                                }
                                              />

                                            <SidebarLeafButton
                                              active={isPathActive('/cmo-manager')}
                                              label="CMO Manager"
                                              iconClass="text-cyan-400"
                                              iconPath="M9 2a1 1 0 000 2h2a1 1 0 100-2H9zM4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5z"
                                              onClick={() =>
                                                goToRoute(
                                                  `/cmo-manager?program=${encodeURIComponent(prog.code)}`,
                                                  school.id,
                                                  prog.code,
                                                )
                                              }
                                            />

                                            {!isStudent && (
                                              <>
                                                <SidebarLeafButton
                                                  active={isPathActive(`/${progSlug}/delegations`)}
                                                  label="Delegations"
                                                  iconClass="text-purple-400"
                                                  iconPath="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v3h8v-3z"
                                                  onClick={() =>
                                                    goToRoute(
                                                      `/${progSlug}/delegations`,
                                                      school.id,
                                                      prog.code,
                                                    )
                                                  }
                                                />
                                                <SidebarLeafButton
                                                  active={isPathActive(`/${progSlug}/audit`)}
                                                  label="Audit Trail"
                                                  iconClass="text-rose-400"
                                                  iconPath="M10 1.944A11.954 11.954 0 012.166 5C2.056 5.649 2 6.319 2 7c0 5.225 3.34 9.67 8 11.317C14.66 16.67 18 12.225 18 7c0-.682-.057-1.35-.166-2.001A11.954 11.954 0 0110 1.944z"
                                                  onClick={() =>
                                                    goToRoute(
                                                      `/${progSlug}/audit`,
                                                      school.id,
                                                      prog.code,
                                                    )
                                                  }
                                                />
                                              </>
                                            )}

                                            {/* By Academic Year Section */}
                                            <div className="mt-1.5 border-t border-slate-700/60 px-2 pb-0.5 pt-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500">
                                              By Academic Year
                                            </div>

                                            {yearFolders.map((yf) => {
                                              const yfKey = `yf:${prog.code}:${yf.id}`;
                                              const yfOpen = Boolean(openNodes[yfKey]);
                                              const docsKey = `docs:${prog.code}:${yf.id}`;
                                              const docsOpen = Boolean(openNodes[docsKey]);

                                              return (
                                                <div key={yf.id}>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setActiveYearFilter(yf.yearParam);
                                                      toggleNode(yfKey);
                                                    }}
                                                    className="group flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left text-slate-300 transition hover:bg-slate-800/40 hover:text-white"
                                                  >
                                                    <span className="flex items-center space-x-2 truncate">
                                                      <ChevronIcon
                                                        open={yfOpen}
                                                        className="h-2.5 w-2.5 text-slate-500 group-hover:text-slate-300"
                                                      />
                                                      <svg
                                                        aria-hidden="true"
                                                        className={cn(
                                                          'h-3 w-3 shrink-0',
                                                          yf.isDraft
                                                            ? 'text-amber-400'
                                                            : 'text-sky-400',
                                                        )}
                                                        fill="none"
                                                        stroke="currentColor"
                                                        viewBox="0 0 24 24"
                                                      >
                                                        <path
                                                          strokeLinecap="round"
                                                          strokeLinejoin="round"
                                                          strokeWidth="2"
                                                          d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                                                        />
                                                      </svg>
                                                      <span className="truncate text-[11px] font-semibold text-slate-200">
                                                        {yf.label}
                                                      </span>
                                                    </span>
                                                  </button>

                                                  {yfOpen && (
                                                    <div className="ml-3 mt-0.5 space-y-0.5 border-l border-slate-700/60 pl-2.5">
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          goToRoute(
                                                            `/${progSlug}/dashboard?year=${yf.yearParam}`,
                                                            school.id,
                                                            prog.code,
                                                            yf.yearParam,
                                                          )
                                                        }
                                                        className="flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left text-[11px] text-slate-400 transition hover:bg-slate-800/40 hover:text-white"
                                                      >
                                                        <span className="truncate">
                                                          Curriculum Dashboard
                                                        </span>
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          goToRoute(
                                                            `/${progSlug}/obe?curriculum=${encodeURIComponent(yf.code)}`,
                                                            school.id,
                                                            prog.code,
                                                            yf.yearParam,
                                                          )
                                                        }
                                                        className="flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left text-[11px] text-slate-400 transition hover:bg-slate-800/40 hover:text-white"
                                                      >
                                                        <span className="truncate">
                                                          Curriculum Map
                                                        </span>
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          goToRoute(
                                                            `/${progSlug}/flowchart?year=${yf.yearParam}`,
                                                            school.id,
                                                            prog.code,
                                                            yf.yearParam,
                                                          )
                                                        }
                                                        className="flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left text-[11px] text-slate-400 transition hover:bg-slate-800/40 hover:text-white"
                                                      >
                                                        <span className="truncate">
                                                          Curriculum Flowchart
                                                        </span>
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          goToRoute(
                                                            `/${progSlug}/spreadsheet?year=${yf.yearParam}`,
                                                            school.id,
                                                            prog.code,
                                                            yf.yearParam,
                                                          )
                                                        }
                                                        className="flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left text-[11px] text-slate-400 transition hover:bg-slate-800/40 hover:text-white"
                                                      >
                                                        <span className="truncate">
                                                          Curriculum Spreadsheet
                                                        </span>
                                                      </button>

                                                      {/* Official Documents Accordion */}
                                                      <div>
                                                        <button
                                                          type="button"
                                                          onClick={() => toggleNode(docsKey)}
                                                          className="group flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left text-slate-400 transition hover:bg-slate-800/60 hover:text-white"
                                                        >
                                                          <span className="flex items-center space-x-1.5 truncate">
                                                            <ChevronIcon
                                                              open={docsOpen}
                                                              className="h-2.5 w-2.5 text-slate-500 group-hover:text-slate-300"
                                                            />
                                                            <svg
                                                              aria-hidden="true"
                                                              className="h-3 w-3 shrink-0 text-amber-400/80"
                                                              viewBox="0 0 20 20"
                                                              fill="currentColor"
                                                            >
                                                              <path
                                                                fillRule="evenodd"
                                                                d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
                                                                clipRule="evenodd"
                                                              />
                                                            </svg>
                                                            <span className="truncate text-[11px]">
                                                              Official Documents
                                                            </span>
                                                          </span>
                                                        </button>

                                                        {docsOpen && (
                                                          <div className="ml-2 mt-0.5 space-y-0.5 border-l border-slate-700/60 pl-2">
                                                            {OFFICIAL_DOC_SHEETS.map((doc) => (
                                                              <button
                                                                key={doc.sheet}
                                                                type="button"
                                                                onClick={() =>
                                                                  goToRoute(
                                                                    `/${progSlug}/documents?sheet=${doc.sheet}&year=${yf.yearParam}`,
                                                                    school.id,
                                                                    prog.code,
                                                                    yf.yearParam,
                                                                  )
                                                                }
                                                                className="flex w-full cursor-pointer items-center space-x-1.5 truncate px-1.5 py-0.5 text-left text-[10px] text-slate-400 hover:bg-slate-800/60 hover:text-white"
                                                              >
                                                                <span>{doc.label}</span>
                                                              </button>
                                                            ))}
                                                          </div>
                                                        )}
                                                      </div>
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>

                                      {/* 2. Syllabus Management */}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          goToRoute(`/${progSlug}/syllabus`, school.id, prog.code)
                                        }
                                        className={cn(
                                          'group flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left transition hover:bg-slate-800/40 hover:text-white',
                                          isPathActive(`/${progSlug}/syllabus`)
                                            ? 'bg-slate-800/70 text-amber-300'
                                            : 'text-slate-300',
                                        )}
                                      >
                                        <svg
                                          aria-hidden="true"
                                          className="ml-3 h-3.5 w-3.5 shrink-0 text-violet-400"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        >
                                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                          <polyline points="14 2 14 8 20 8" />
                                          <line x1="16" y1="13" x2="8" y2="13" />
                                          <line x1="16" y1="17" x2="8" y2="17" />
                                        </svg>
                                        <span className="truncate text-[11px] font-semibold">
                                          Syllabus Management
                                        </span>
                                      </button>

                                      {/* 3. Course Management */}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          goToRoute(`/${progSlug}/course`, school.id, prog.code)
                                        }
                                        className={cn(
                                          'group flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left transition hover:bg-slate-800/40 hover:text-white',
                                          isPathActive(`/${progSlug}/course`)
                                            ? 'bg-slate-800/70 text-amber-300'
                                            : 'text-slate-300',
                                        )}
                                      >
                                        <svg
                                          aria-hidden="true"
                                          className="ml-3 h-3.5 w-3.5 shrink-0 text-emerald-400"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        >
                                          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                                          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                                        </svg>
                                        <span className="truncate text-[11px] font-semibold">
                                          Course Management
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom User Profile Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800/80 bg-[#131822] p-3">
          <div
            className="flex min-w-0 cursor-pointer items-center space-x-2.5"
            onClick={() => openModal('login')}
            title="View Profile, Role Clearance & System Settings"
          >
            <div className="relative shrink-0">
              <div
                id="sidebarUserAvatar"
                className="flex h-8 w-8 select-none items-center justify-center rounded-full border-2 border-[#E5A823] bg-gradient-to-tr from-[#002855] to-blue-600 text-xs font-black text-[#E5A823] shadow-md"
              >
                {user.avatarInitials}
              </div>
              <span
                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#131822] bg-emerald-500"
                title="Session Active"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <div
                id="sidebarUserName"
                className="truncate text-xs font-bold text-white transition hover:text-amber-400"
              >
                {user.fullName}
              </div>
              <div id="sidebarUserEmail" className="truncate font-mono text-[10px] text-blue-400">
                {user.email}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center space-x-1.5">
            {/* Settings Gear Button (Role Clearance & Display Theme) */}
            <button
              type="button"
              onClick={() => openModal('login')}
              className="group flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-none border border-[#E5A823]/70 bg-[#1E2430] text-amber-400 shadow-xs transition hover:border-[#E5A823] hover:bg-[#283142] hover:text-amber-300"
              title="Settings & Display Theme Preferences"
              aria-label="Settings & Display Theme Preferences"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4 transition-transform group-hover:rotate-45"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </button>

            {/* Institutional Sign Out Button */}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="group flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-none border border-slate-700 bg-[#1E2430] text-slate-400 shadow-xs transition hover:border-red-500/80 hover:bg-red-950/40 hover:text-red-400"
              title="Sign Out / APC Institutional Login"
              aria-label="Sign Out"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function SidebarLeafButton({
  active,
  label,
  iconClass,
  iconPath,
  onClick,
}: {
  active: boolean;
  label: string;
  iconClass: string;
  iconPath: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group flex w-full cursor-pointer items-center space-x-2 px-2 py-1 text-left text-[11px] transition hover:bg-slate-800/40 hover:text-white',
        active ? 'bg-slate-800/80 text-amber-300' : 'text-slate-400',
      )}
    >
      <svg
        aria-hidden="true"
        className={cn('h-3.5 w-3.5 shrink-0', iconClass)}
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path fillRule="evenodd" d={iconPath} clipRule="evenodd" />
      </svg>
      <span
        className={cn(
          'truncate font-semibold',
          active ? 'text-amber-300' : 'text-slate-300 group-hover:text-amber-300',
        )}
      >
        {label}
      </span>
    </button>
  );
}
