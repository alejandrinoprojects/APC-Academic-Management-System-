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
import { PROGRAM_TO_SCHOOL, PROGRAM_TO_SLUG } from '@/router/slugs';
import { useThemeStore } from '@/store';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

interface SubsystemQuickLink {
  label: string;
  route: string;
}

interface SubsystemCard {
  id: string;
  code: string;
  name: string;
  ctaLabel: string;
  route: string;
  badgeBg: string;
  quickLinks?: SubsystemQuickLink[];
}

export function PdProgramWorkbench({ programCode }: { programCode: string }) {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isExdOrUp } = usePermissions();
  const isDark = useThemeStore((s) => s.theme === 'dark');

  const progSlug = PROGRAM_TO_SLUG[programCode] ?? programCode.toLowerCase();

  const { schoolId, schoolObj, schoolName, program } = useMemo(() => {
    const schools = bootstrap?.schools ?? [];
    for (const s of schools) {
      const match = (s.programs ?? []).find((p) => {
        const code = typeof p === 'string' ? p : p.code;
        return code.toLowerCase() === programCode.toLowerCase();
      });
      if (match) {
        const pObj: ProgramRecord =
          typeof match === 'string' ? { code: match, name: match } : match;
        return {
          schoolId: s.id,
          schoolObj: s as SchoolRecord,
          schoolName: s.fullName || `School of ${s.name}`,
          program: pObj,
        };
      }
    }
    const fallbackSchoolId = PROGRAM_TO_SCHOOL[programCode] ?? 'soe';
    return {
      schoolId: fallbackSchoolId,
      schoolObj: undefined as SchoolRecord | undefined,
      schoolName: 'School of Engineering',
      program: {
        code: programCode,
        name:
          programCode === 'BSCpE'
            ? 'Bachelor of Science in Computer Engineering'
            : programCode,
      },
    };
  }, [bootstrap?.schools, programCode]);

  const theme = resolveProgramTheme(program, schoolObj ?? schoolId);
  const txtColors = getBannerTextColors(theme, isDark);
  const nameMatch = String(program.name || program.code).match(
    /^(Bachelor of Science in|Bachelor of Arts in|Bachelor of|Associate in)\s+(.+)$/i,
  );
  const degreePrefix = nameMatch ? nameMatch[1] : '';
  const degreeMain = nameMatch ? nameMatch[2] : program.name;

  const subsystems = useMemo<SubsystemCard[]>(() => {
    const core: SubsystemCard[] = [
      {
        id: 'cms-curriculum',
        code: 'CMS',
        name: 'CURRICULUM MANAGEMENT',
        ctaLabel: 'OPEN CURRICULUM WORKSPACE',
        route: `/${progSlug}/curriculum-home`,
        badgeBg: '#002855',
        quickLinks: [
          { label: 'Versions Archive', route: `/${progSlug}/versioning-history` },
          { label: 'Curriculum Map', route: `/${progSlug}/obe` },
          { label: 'CMO Manager', route: `/cmo-manager?program=${encodeURIComponent(program.code)}` },
          { label: 'Delegations', route: `/${progSlug}/delegations` },
          { label: 'Audit Trail', route: `/${progSlug}/audit` },
        ],
      },
      {
        id: 'sms-syllabus',
        code: 'SMS',
        name: 'SYLLABUS MANAGEMENT',
        ctaLabel: 'OPEN SYLLABUS WORKSPACE',
        route: `/${progSlug}/syllabus`,
        badgeBg: '#002855',
      },
      {
        id: 'course-mgmt',
        code: 'COURSE',
        name: 'COURSE MANAGEMENT',
        ctaLabel: 'OPEN COURSE WORKSPACE',
        route: `/${progSlug}/course`,
        badgeBg: '#002855',
      },
    ];

    const external = (bootstrap?.systemTypes ?? [])
      .filter((st) => st.launchMode === 'iframe' && st.baseUrl)
      .map((st) => ({
        id: String(st.id ?? st.code),
        code: String(st.code ?? 'SUB'),
        name: String(st.name ?? st.code ?? 'EXTERNAL SUBSYSTEM').toUpperCase(),
        ctaLabel: `OPEN ${String(st.code ?? 'SUBSYSTEM').toUpperCase()} WORKSPACE`,
        route: `/subsystem/${encodeURIComponent(String(st.routeView ?? st.code ?? 'demo').toLowerCase())}`,
        badgeBg: '#002855',
      }));

    return [...core, ...external];
  }, [bootstrap?.systemTypes, progSlug, program.code]);

  return (
    <div id="homePdProgramView" className="space-y-6 pb-8">
      {/* Executive Program Directorate Identity Banner */}
      <div className="w-full">
        <div
          id="pdRightBannerBox"
          className="relative flex min-h-[144px] w-full flex-col justify-between overflow-hidden border border-slate-200 border-l-4 p-7 shadow-sm dark:border-slate-700/80 sm:p-8"
          style={{
            ...getBannerBoxStyle(theme, isDark),
            borderLeftColor: theme.accent,
          }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <BannerPatternSvg theme={theme} variant="wide" />
          </div>

          <div className="relative z-10 flex flex-col gap-3.5">
            {isExdOrUp && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/?school=${encodeURIComponent(schoolId)}`)}
                  className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#002855] shadow-xs transition hover:bg-slate-100 dark:border-amber-500/50 dark:bg-[#10151E] dark:text-amber-300 dark:hover:bg-[#182232]"
                >
                  <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
                  <span>Back to {schoolName.toUpperCase()}</span>
                </button>
              </div>
            )}

            <div className="max-w-4xl space-y-2">
              <div className="apc-banner-kicker">
                <span>{schoolName.toUpperCase()}</span>
                <span className="opacity-50">&bull;</span>
                <span>PROGRAM DIRECTOR WORKBENCH</span>
                <span className="opacity-50">&bull;</span>
                <span>{program.code}</span>
              </div>
              <h2 className="flex flex-wrap items-center gap-2 text-2xl font-black uppercase tracking-tight sm:text-3xl">
                {degreePrefix && <span style={{ color: txtColors.prefix }}>{degreePrefix}</span>}
                <span style={{ color: txtColors.title }}>{degreeMain}</span>
              </h2>
            </div>
          </div>
        </div>
      </div>

      {/* Academic Subsystems Grid (1:1 legacy cards) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 px-0.5">
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-600 dark:text-slate-400">
            Academic Subsystems
          </h3>
          <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
            {subsystems.length} Modules
          </span>
        </div>

        <div id="pdSubsystemsGrid" className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {subsystems.map((sub) => (
            <div
              key={sub.id}
              onClick={() => navigate(sub.route)}
              className="group flex cursor-pointer flex-col justify-between border border-slate-200 border-t-4 border-t-[#002855] bg-white p-5 shadow-xs transition hover:border-[#002855] hover:shadow-md dark:border-slate-700 dark:border-t-[#E5A823] dark:bg-[#131923]"
            >
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-12 shrink-0 items-center justify-center font-mono text-[11px] font-black uppercase text-[#E5A823]"
                    style={{ backgroundColor: sub.badgeBg }}
                  >
                    {sub.code}
                  </div>
                  <h4 className="text-sm font-black uppercase tracking-wide text-[#002855] dark:text-white">
                    {sub.name}
                  </h4>
                </div>

                {sub.quickLinks && sub.quickLinks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {sub.quickLinks.map((ql) => (
                      <button
                        key={ql.label}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(ql.route);
                        }}
                        className="cursor-pointer border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 transition hover:border-[#002855] hover:bg-slate-100 hover:text-[#002855] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-[#E5A823] dark:hover:text-[#E5A823]"
                      >
                        {ql.label} &rarr;
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(sub.route);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#002855] transition group-hover:border-[#002855] group-hover:bg-[#002855] group-hover:text-white dark:border-slate-700 dark:bg-slate-800/60 dark:text-amber-300 dark:group-hover:border-[#E5A823] dark:group-hover:bg-[#E5A823] dark:group-hover:text-slate-950"
                >
                  <span>{sub.ctaLabel}</span>
                  <span>&rarr;</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
