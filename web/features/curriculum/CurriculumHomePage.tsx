import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { BannerPatternSvg } from '@/features/schools/BannerPatternSvg';
import {
  getBannerBoxStyle,
  getBannerTextColors,
  resolveProgramTheme,
} from '@/features/schools/bannerThemes';
import { usePermissions } from '@/hooks';
import { getProgramCohorts } from '@/lib';
import { PROGRAM_TO_SCHOOL, PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useThemeStore } from '@/store';

export function CurriculumHomePage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp, isStudent, role } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();
  const schoolId = PROGRAM_TO_SCHOOL[activeProgramCode] ?? 'soe';
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const schoolRec = (bootstrap?.schools ?? []).find(
    (s) => s.id.toLowerCase() === schoolId.toLowerCase(),
  );
  const theme = resolveProgramTheme(activeProgramCode, schoolRec ?? schoolId);
  const txtColors = getBannerTextColors(theme, isDark);

  const cohorts = useMemo(
    () =>
      getProgramCohorts(
        bootstrap?.cohorts ?? [],
        bootstrap?.curriculumEditions ?? [],
        activeProgramCode,
      ),
    [activeProgramCode, bootstrap?.cohorts, bootstrap?.curriculumEditions],
  );

  const coursesCount = bootstrap?.courses2026?.length ?? 0;
  const totalUnits = useMemo(
    () => (bootstrap?.courses2026 ?? []).reduce((s, c) => s + (Number(c.units) || 0), 0),
    [bootstrap?.courses2026],
  );

  const cards = useMemo(() => {
    if (cohorts.length > 0) {
      return cohorts.map((c, idx) => {
        const edCourses = bootstrap?.coursesByEdition?.[c.curriculum] ?? bootstrap?.courses2026 ?? [];
        const units = edCourses.reduce((s, x) => s + (Number(x.units) || 0), 0);
        const isDraft = String(c.curriculum).includes('2027');
        return {
          id: c.id,
          yearIdx: c.cohort || idx + 1,
          code: c.curriculum,
          label: c.label || `${c.curriculum} Curriculum`,
          badge: isDraft ? 'Draft • Editable' : 'Enrolled • Active',
          units: units || totalUnits,
          courseCount: edCourses.length || coursesCount,
          isDraft,
        };
      });
    }
    return [
      {
        id: 'default-2026',
        yearIdx: 1,
        code: `${activeProgramCode}2026`,
        label: `${activeProgramCode} 2026 Curriculum`,
        badge: 'Enrolled • Active',
        units: totalUnits,
        courseCount: coursesCount,
        isDraft: false,
      },
    ];
  }, [activeProgramCode, bootstrap?.courses2026, bootstrap?.coursesByEdition, cohorts, coursesCount, totalUnits]);

  const workbenchLabel = isStudent
    ? 'Student Viewer'
    : role === 'faculty'
      ? 'Faculty Workbench'
      : 'PD Workbench';

  return (
    <section id="view-curriculum-home" className="space-y-6">
      {/* Hero Banner */}
      <div
        id="curricHomeBannerBox"
        className="relative overflow-hidden rounded-none border border-slate-200 border-l-4 p-6 shadow-sm dark:border-slate-700/80 sm:p-7"
        style={{
          ...getBannerBoxStyle(theme, isDark),
          borderLeftColor: theme.accent,
        }}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <BannerPatternSvg theme={theme} variant="wide" />
        </div>
        <div className="relative z-10 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/workbench`)}
              className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#002855] shadow-xs transition hover:bg-slate-100 dark:border-amber-500/50 dark:bg-[#10151E] dark:text-amber-300 dark:hover:bg-[#182232]"
            >
              <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
              <span>{workbenchLabel}</span>
            </button>
          </div>

          <div className="max-w-3xl space-y-1.5">
            <div className="apc-banner-kicker">
              <span>{schoolId.toUpperCase()}</span>
              <span className="opacity-50">&bull;</span>
              <span>CURRICULUM MANAGEMENT</span>
              <span className="opacity-50">&bull;</span>
              <span>{cards[0]?.code || `${activeProgramCode}2026`}</span>
            </div>
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-black uppercase tracking-tight sm:text-2xl lg:text-3xl">
              <span style={{ color: txtColors.prefix }}>{activeProgramCode}</span>
              <span style={{ color: txtColors.title }}>Curriculum Management</span>
            </h2>
          </div>
        </div>
      </div>

      {/* Executive Curriculum Map & Versioning Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 border-l-4 border-l-[#002855] bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:border-l-[#E5A823] dark:bg-[#111722]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
            Curriculum Map:
          </span>
          <span className="border border-blue-300 bg-blue-50 px-2.5 py-1 font-mono text-[11px] font-bold text-blue-900 shadow-2xs dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200">
            {cards[0]?.code} &bull; {coursesCount} Courses &bull; {totalUnits.toFixed(1)}u
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/versioning-history`)}
            className="flex cursor-pointer items-center gap-1.5 border border-[#E5A823]/60 bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] shadow-xs transition hover:bg-[#001f42]"
          >
            <span>Versions Archive &rarr;</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/create-curriculum-map`)}
            className="flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span>Open Curriculum Map &rarr;</span>
          </button>
        </div>
      </div>

      {/* Section Header */}
      <div className="flex items-center justify-between pb-1 pt-2">
        <div className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">
          Curriculum Sequence by Academic Year
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          {cards.length} Active Editions
        </span>
      </div>

      {/* 2-Column Curriculum Cards Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Author New Revision Card */}
        <button
          type="button"
          disabled={!isPdOrUp}
          onClick={() => navigate(`/${progSlug}/create-curriculum`)}
          className={`group flex min-h-[220px] flex-col items-center justify-center border-2 border-dashed border-[#E5A823]/60 bg-slate-50 p-5 text-center shadow-sm transition-all duration-200 dark:bg-[#131923] ${
            isPdOrUp
              ? 'cursor-pointer hover:border-[#E5A823] hover:shadow-md'
              : 'cursor-not-allowed opacity-50'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center border border-[#E5A823]/60 bg-[#E5A823]/15 text-2xl font-black text-[#002855] shadow-xs transition-all duration-200 group-hover:scale-110 group-hover:bg-[#E5A823] group-hover:text-slate-950">
            +
          </div>
          <h3 className="mt-3 text-sm font-black uppercase tracking-tight text-slate-900 transition-colors group-hover:text-[#002855] dark:text-white dark:group-hover:text-[#E5A823]">
            Author New Revision
            {!isPdOrUp && (
              <span className="mt-0.5 block font-mono text-[10px] font-bold text-rose-500">
                (Locked: PD Only)
              </span>
            )}
          </h3>
        </button>

        {/* Edition / Cohort Cards */}
        {cards.map((card) => (
          <div
            key={card.id}
            className="group flex flex-col justify-between border border-slate-200/90 border-t-4 border-t-[#002855] bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-xl dark:border-slate-800 dark:border-t-[#E5A823] dark:bg-[#131923] sm:p-6"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="bg-[#002855] px-2.5 py-0.5 font-mono text-xs font-black text-[#E5A823]">
                    Year {card.yearIdx}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400">
                    {card.code}
                  </span>
                </div>
                <span className="border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  {card.badge}
                </span>
              </div>

              <h3 className="text-base font-black uppercase tracking-tight text-slate-900 transition-colors group-hover:text-[#002855] dark:text-white dark:group-hover:text-[#E5A823]">
                {card.label}
              </h3>

              <div className="grid grid-cols-3 gap-2 border border-slate-100 bg-slate-50 py-2.5 text-center font-mono dark:border-slate-800 dark:bg-slate-800/50">
                <div>
                  <div className="font-sans text-[9px] font-bold uppercase text-slate-400">Horizon</div>
                  <div className="text-xs font-black text-slate-800 dark:text-slate-200">4 Years</div>
                </div>
                <div>
                  <div className="font-sans text-[9px] font-bold uppercase text-slate-400">Total Units</div>
                  <div className="text-xs font-black text-slate-800 dark:text-slate-200">
                    {card.units.toFixed(1)} u
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[9px] font-bold uppercase text-slate-400">Courses</div>
                  <div className="text-xs font-black text-slate-800 dark:text-slate-200">
                    {card.courseCount} Subj
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-4 text-center sm:grid-cols-4">
              <button
                type="button"
                onClick={() => navigate(`/${progSlug}/flowchart?year=${card.yearIdx}`)}
                className="flex w-full cursor-pointer items-center justify-center whitespace-nowrap border border-[#002855] bg-[#002855] px-1.5 py-2 text-xs font-bold text-[#E5A823] shadow-xs transition hover:bg-[#003875]"
              >
                Flowchart
              </button>
              <button
                type="button"
                onClick={() => navigate(`/${progSlug}/spreadsheet?year=${card.yearIdx}`)}
                className="flex w-full cursor-pointer items-center justify-center whitespace-nowrap border border-slate-300 bg-slate-100 px-1.5 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Spreadsheet
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/${progSlug}/create-curriculum-map?curriculum=${encodeURIComponent(card.code)}`,
                  )
                }
                className="flex w-full cursor-pointer items-center justify-center whitespace-nowrap border border-blue-300 bg-blue-50 px-1.5 py-2 text-xs font-bold text-blue-800 shadow-xs transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              >
                Curriculum Map
              </button>
              <button
                type="button"
                onClick={() => navigate(`/${progSlug}/documents?sheet=1&year=${card.yearIdx}`)}
                className="flex w-full cursor-pointer items-center justify-center whitespace-nowrap border border-amber-300 bg-amber-50 px-1.5 py-2 text-xs font-bold text-amber-800 shadow-xs transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                Official Docs
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
