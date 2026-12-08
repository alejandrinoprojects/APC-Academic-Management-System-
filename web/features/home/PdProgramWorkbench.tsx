import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { BannerPatternSvg } from '@/features/schools/BannerPatternSvg';
import { resolveProgramTheme } from '@/features/schools/bannerThemes';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SCHOOL, PROGRAM_TO_SLUG } from '@/router/slugs';
import type { ProgramRecord } from '@/types/school';

interface SubsystemCard {
  id: string;
  code: string;
  name: string;
  description: string;
  route: string;
  accent: string;
}

export function PdProgramWorkbench({ programCode }: { programCode: string }) {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isExdOrUp } = usePermissions();

  const progSlug = PROGRAM_TO_SLUG[programCode] ?? programCode.toLowerCase();

  const { schoolId, schoolName, program } = useMemo(() => {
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
          schoolName: s.fullName || `School of ${s.name}`,
          program: pObj,
        };
      }
    }
    const fallbackSchoolId = PROGRAM_TO_SCHOOL[programCode] ?? 'soe';
    return {
      schoolId: fallbackSchoolId,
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

  const theme = resolveProgramTheme(program.code, schoolId, program.color);

  const subsystems = useMemo<SubsystemCard[]>(() => {
    const core: SubsystemCard[] = [
      {
        id: 'cms-curriculum',
        code: 'CMS',
        name: 'Curriculum Management',
        description:
          'Interactive prerequisite flowchart, master spreadsheet, OBE alignment matrix, CHED compliance, and versioning archive.',
        route: `/${progSlug}/curriculum-home`,
        accent: '#0EA5E9',
      },
      {
        id: 'sms-syllabus',
        code: 'SMS',
        name: 'Syllabus Management',
        description:
          'Course syllabi authoring, Intended Learning Outcomes (ILOs), CDIO standards, and assessment rubrics.',
        route: `/${progSlug}/syllabus`,
        accent: '#8B5CF6',
      },
      {
        id: 'course-mgmt',
        code: 'COURSE',
        name: 'Course Management',
        description:
          'Course catalog directory, prerequisite & corequisite validation, credit loads, and official registrar sheets.',
        route: `/${progSlug}/course`,
        accent: '#10B981',
      },
    ];

    const external = (bootstrap?.systemTypes ?? [])
      .filter((st) => st.launchMode === 'iframe' && st.baseUrl)
      .map((st) => ({
        id: String(st.id ?? st.code),
        code: String(st.code ?? 'SUB'),
        name: String(st.name ?? st.code ?? 'External Subsystem'),
        description: String(st.description ?? 'Integrated APC Academic Subsystem (iframe bridge).'),
        route: `/subsystem/${encodeURIComponent(String(st.routeView ?? st.code ?? 'demo').toLowerCase())}`,
        accent: '#E5A823',
      }));

    return [...core, ...external];
  }, [bootstrap?.systemTypes, progSlug]);

  return (
    <div id="homePdProgramView" className="space-y-7 pb-8">
      {/* Executive Program Directorate Identity Banner */}
      <div className="w-full">
        <div
          id="pdRightBannerBox"
          className="relative flex min-h-[148px] w-full flex-col justify-between overflow-hidden border border-slate-200 border-l-4 bg-white p-7 text-slate-900 shadow-sm dark:border-slate-700/80 dark:bg-[#0D131F] dark:text-white sm:p-8"
          style={{ borderLeftColor: theme.accent }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-15 dark:opacity-30">
            <BannerPatternSvg theme={theme} />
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
                  <span>Back to School Overview</span>
                </button>
              </div>
            )}

            <div className="max-w-4xl space-y-2">
              <div className="apc-banner-kicker">
                <span>{schoolName.toUpperCase()}</span>
                <span className="opacity-50">&bull;</span>
                <span>ACADEMIC WORKBENCH</span>
                <span className="opacity-50">&bull;</span>
                <span>{program.code}</span>
              </div>
              <h2 className="flex items-center gap-2 text-2xl font-black uppercase tracking-tight sm:text-3xl">
                <span>{program.name}</span>
              </h2>
            </div>
          </div>
        </div>
      </div>

      {/* Academic Subsystems Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 px-0.5">
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-600 dark:text-slate-400">
            Academic Subsystems
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/cmo-manager?program=${encodeURIComponent(program.code)}`)}
              className="cursor-pointer border border-[#E5A823]/60 bg-[#002855] px-3 py-1 text-xs font-bold text-[#E5A823] shadow-xs transition hover:bg-[#001f42]"
            >
              CMO Manager &rarr;
            </button>
            <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
              {subsystems.length} Modules
            </span>
          </div>
        </div>

        <div id="pdSubsystemsGrid" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {subsystems.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(sub.route)}
              className="group flex cursor-pointer flex-col justify-between border border-slate-200 border-t-4 bg-white p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[#002855] hover:shadow-md dark:border-slate-700 dark:bg-[#131923] dark:hover:border-[#E5A823]"
              style={{ borderTopColor: sub.accent }}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className="px-2 py-0.5 font-mono text-[10px] font-black uppercase text-white"
                    style={{ backgroundColor: sub.accent }}
                  >
                    {sub.code}
                  </span>
                  <span className="text-xs font-bold text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#002855] dark:group-hover:text-[#E5A823]">
                    Open &rarr;
                  </span>
                </div>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {sub.name}
                </h4>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {sub.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
