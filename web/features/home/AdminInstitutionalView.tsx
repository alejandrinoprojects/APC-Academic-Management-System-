import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { BannerPatternSvg } from '@/features/schools/BannerPatternSvg';
import {
  getBannerBoxStyle,
  getBannerTextColors,
  resolveSchoolTheme,
} from '@/features/schools/bannerThemes';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useAuthStore, useModalStore, useNavigationStore, useThemeStore } from '@/store';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

const FALLBACK_SCHOOLS: SchoolRecord[] = [
  {
    id: 'soe',
    name: 'Engineering',
    bannerTitle: 'SCHOOL OF',
    fullName: 'School of Engineering',
    dean: 'SOE Executive Director',
    color: '#FF6B00',
    programs: [{ code: 'BSCpE', name: 'Bachelor of Science in Computer Engineering', schoolId: 'soe' }],
  },
];

export function AdminInstitutionalView() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin } = usePermissions();
  const canAccessSchool = useAuthStore((s) => s.canAccessSchool);
  const setActiveSchool = useNavigationStore((s) => s.setActiveSchool);
  const setActiveProgram = useNavigationStore((s) => s.setActiveProgram);
  const openModal = useModalStore((s) => s.openModal);
  const themeMode = useThemeStore((s) => s.theme);

  const rawSchools = bootstrap?.schools?.length ? bootstrap.schools : FALLBACK_SCHOOLS;
  const schools = rawSchools.filter((s) => !s.archived && canAccessSchool(s.id));

  const openSchool = (schoolId: string) => {
    setActiveSchool(schoolId);
    navigate(`/?school=${encodeURIComponent(schoolId)}`);
  };

  const openProgram = (schoolId: string, progCode: string) => {
    setActiveSchool(schoolId);
    setActiveProgram(progCode);
    const slug = PROGRAM_TO_SLUG[progCode] ?? progCode.toLowerCase();
    navigate(`/${slug}/workbench`);
  };

  return (
    <div id="homeAdminInstitutionalView" className="space-y-6">
      {/* 1. ANIMATED INSTITUTIONAL HERO BANNER (APC NATIVE NAVY & GOLD) */}
      <div id="heroBannerContainer" className="apc-hero">
        <svg
          aria-hidden="true"
          className="apc-hero-svg"
          preserveAspectRatio="none"
          viewBox="0 0 1200 400"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <polygon points="0,0 450,0 320,400 0,400" className="apc-hero-facet apc-hero-facet-1" />
          <polygon points="400,0 850,0 720,400 280,400" className="apc-hero-facet apc-hero-facet-2" />
          <polygon points="800,0 1200,0 1200,400 650,400" className="apc-hero-facet apc-hero-facet-3" />
          <polygon points="250,400 600,120 750,400" className="apc-hero-facet apc-hero-facet-4" />
          <polygon points="900,0 1200,220 1200,0" className="apc-hero-facet apc-hero-facet-5" />
          <line x1="0" y1="0" x2="450" y2="400" strokeWidth="1.4" className="apc-hero-diag-base" />
          <line x1="0" y1="0" x2="450" y2="400" strokeWidth="2" className="apc-hero-diag-pulse" />
          <line x1="400" y1="0" x2="850" y2="400" strokeWidth="1.1" className="apc-hero-diag-base" />
          <line x1="400" y1="0" x2="850" y2="400" strokeWidth="1.6" className="apc-hero-diag-pulse-slow" />
          <line x1="800" y1="0" x2="1200" y2="350" strokeWidth="1.1" className="apc-hero-diag-base" />
          <line x1="800" y1="0" x2="1200" y2="350" strokeWidth="1.8" className="apc-hero-diag-pulse" />
        </svg>
        <div aria-hidden="true" className="apc-hero-dots" />
        <div aria-hidden="true" className="apc-hero-vignette" />
        <div aria-hidden="true" className="apc-hero-sheen" />

        {isAdmin && (
          <button
            type="button"
            id="btnHeroInstVersioning"
            onClick={() => openModal('institutionalVersioning')}
            className="apc-hero-history-btn"
            title="Institutional Versioning History"
            aria-label="Institutional Versioning History"
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
          </button>
        )}

        <div className="apc-hero-content">
          <div className="apc-hero-eyebrow">Asia Pacific College</div>
          <h1 className="apc-hero-headline">
            Real Projects. <span className="apc-hero-accent">Real Learning.</span>
          </h1>
          <div className="apc-hero-pillars">
            <button
              type="button"
              onClick={() => openModal('pillar', { pillarKey: 'mission' })}
              className="apc-hero-pillar"
            >
              Mission
            </button>
            <button
              type="button"
              onClick={() => openModal('pillar', { pillarKey: 'vision' })}
              className="apc-hero-pillar"
            >
              Vision
            </button>
            <button
              type="button"
              onClick={() => openModal('pillar', { pillarKey: 'values' })}
              className="apc-hero-pillar"
            >
              Core Values
            </button>
            <button
              type="button"
              onClick={() => openModal('pillar', { pillarKey: 'gas' })}
              className="apc-hero-pillar"
            >
              Graduate Attributes
            </button>
          </div>
        </div>
      </div>

      {/* 2. ACADEMIC SCHOOLS & EXECUTIVE DIRECTORS GRID */}
      <div className="space-y-4">
        <div
          id="schoolsGridContainer"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {schools.map((school) => {
            const isDark = themeMode === 'dark';
            const theme = resolveSchoolTheme(school);
            const txtColors = getBannerTextColors(theme, isDark);
            const progs: ProgramRecord[] = (school.programs ?? [])
              .map((p) =>
                typeof p === 'string'
                  ? { code: p, name: p, schoolId: school.id }
                  : { ...p, schoolId: p.schoolId ?? school.id },
              )
              .filter((p) => !p.archived);

            const director =
              school.dean ||
              school.executiveDirector ||
              `${school.id.toUpperCase()} Executive Director`;

            return (
              <div
                key={school.id}
                onClick={() => openSchool(school.id)}
                className="school-card group relative flex cursor-pointer flex-col justify-between overflow-hidden border border-slate-200 bg-white shadow-md transition hover:border-[#E5A823]/80 dark:border-slate-700/80 dark:bg-[#181D26] dark:shadow-xl"
              >
                {/* Architectural School Banner Header */}
                <div
                  className="relative flex h-32 flex-col items-center justify-center overflow-hidden px-4 py-3 text-center"
                  style={getBannerBoxStyle(theme, isDark)}
                >
                  <BannerPatternSvg theme={theme} variant="card" />
                  <div className="relative z-10 flex flex-col items-center justify-center text-center">
                    <span
                      className="text-xs font-black uppercase tracking-widest sm:text-sm"
                      style={{ color: txtColors.prefix }}
                    >
                      {school.bannerTitle || 'SCHOOL OF'}
                    </span>
                    <span
                      className="mt-0.5 text-lg font-black uppercase leading-tight tracking-wide sm:text-xl"
                      style={{ color: txtColors.title }}
                    >
                      {school.name}
                    </span>
                  </div>
                </div>

                <div className="h-0.5 w-full" style={{ backgroundColor: theme.accent }} />

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between space-y-3 p-4 pt-4 text-slate-800 dark:text-slate-200">
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Executive Director:
                      </label>
                      <div className="border border-slate-200 bg-slate-50 p-2 text-xs font-medium text-slate-900 dark:border-slate-700/70 dark:bg-[#10151E] dark:text-white">
                        {director}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Programs Offered:
                      </label>
                      <div className="space-y-2 border border-slate-200 bg-slate-50 p-2.5 font-sans text-xs text-slate-700 dark:border-slate-700/70 dark:bg-[#10151E] dark:text-slate-300">
                        {progs.length === 0 ? (
                          <span className="italic text-slate-400">No programs configured</span>
                        ) : (
                          progs.map((p) => (
                            <button
                              key={p.code}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openProgram(school.id, p.code);
                              }}
                              className="group/prog flex w-full cursor-pointer items-center justify-between text-left text-slate-900 transition hover:text-[#002855] hover:underline dark:text-slate-200 dark:hover:text-[#E5A823]"
                              title={`Go to ${p.name} (${p.code})`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <span className="font-bold text-amber-500 transition-transform group-hover/prog:translate-x-0.5 dark:text-amber-400">
                                  &bull;
                                </span>
                                <span className="truncate font-bold text-slate-900 dark:text-white">
                                  {p.name}
                                </span>
                              </span>
                              <span className="ml-2 shrink-0 font-mono text-[10px] font-bold text-slate-500">
                                {p.code}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="space-y-3 pt-2">
                    {isAdmin && (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openModal('editSchool', { school });
                          }}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center border border-slate-300 bg-slate-100 text-sm text-slate-700 shadow-xs transition hover:bg-slate-200 hover:text-[#002855] dark:border-slate-700/70 dark:bg-[#10151E] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-[#E5A823]"
                          title={`Edit ${school.fullName || school.name}`}
                          aria-label={`Edit ${school.fullName || school.name}`}
                        >
                          <svg
                            aria-hidden="true"
                            className="h-4 w-4"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>
                      </div>
                    )}
                    <div
                      className="-mx-4 -mb-4 h-1.5 w-[calc(100%+2rem)]"
                      style={{ backgroundColor: theme.accent }}
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {/* Add Academic School Provisioning Card (Admin only) */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => openModal('addSchool')}
              className="school-card group flex min-h-[340px] cursor-pointer select-none flex-col items-center justify-center border-2 border-dashed border-slate-300 bg-white/80 p-8 text-center shadow-md transition-all duration-200 hover:border-[#E5A823] hover:bg-white dark:border-slate-700 dark:bg-[#181D26]/60 dark:hover:bg-[#181D26]"
            >
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-2xl font-light text-slate-400 transition group-hover:border-[#E5A823] group-hover:bg-[#E5A823]/10 group-hover:text-[#E5A823] dark:border-slate-700 dark:bg-[#10151E]">
                +
              </div>
              <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-slate-700 group-hover:text-[#002855] dark:text-slate-200 dark:group-hover:text-white">
                Add Academic School
              </h3>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
