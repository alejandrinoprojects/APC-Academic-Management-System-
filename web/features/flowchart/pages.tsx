import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { detectPrereqCycle } from '@/features/curriculum/CourseEditModal';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import { getCoursePrereqs } from '@/types/curriculum';
import { FlowchartCanvas } from './FlowchartCanvas';

export function FlowchartPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();
  const focusCode = searchParams.get('focus');

  const [mode, setMode] = useState<'dag' | 'table'>('dag');
  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const handleValidateDag = () => {
    for (const c of courses) {
      const cycle = detectPrereqCycle(courses, c.code, getCoursePrereqs(c));
      if (cycle) {
        pushToast(`Cycle detected: ${cycle.join(' → ')}`, 'error');
        return;
      }
    }
    pushToast(`DAG Validated: 0 circular prerequisites across ${courses.length} courses.`, 'success');
  };

  return (
    <section id="view-flowchart" className="space-y-4 font-sans">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Back
            </button>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Curriculum Prerequisite Flowchart — {activeProgramCode}
              </h2>
              <p className="text-xs text-slate-500">
                Click any course to highlight its upstream prerequisites and downstream dependents.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switch */}
            <div className="inline-flex border border-slate-300 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('dag')}
                className={cn(
                  'cursor-pointer px-3 py-1 font-bold',
                  mode === 'dag'
                    ? 'bg-[#002855] text-[#E5A823]'
                    : 'text-slate-600 dark:text-slate-300',
                )}
              >
                DAG Canvas
              </button>
              <button
                type="button"
                onClick={() => setMode('table')}
                className={cn(
                  'cursor-pointer px-3 py-1 font-bold',
                  mode === 'table'
                    ? 'bg-[#002855] text-[#E5A823]'
                    : 'text-slate-600 dark:text-slate-300',
                )}
              >
                Flowchart Table
              </button>
            </div>

            <button
              type="button"
              onClick={handleValidateDag}
              className="cursor-pointer border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              Validate DAG
            </button>
            <button
              type="button"
              onClick={() => openModal('chedReference')}
              className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              CHED Tracker
            </button>
            {isPdOrUp && (
              <button
                type="button"
                onClick={() => openModal('courseEdit')}
                className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823]"
              >
                + Add Course
              </button>
            )}
          </div>
        </div>

        {mode === 'dag' ? (
          <FlowchartCanvas courses={courses} focusCode={focusCode} readOnly={!isPdOrUp} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[1, 2, 3, 4].map((year) =>
              [1, 2, 3].map((term) => {
                const list = courses.filter(
                  (c) => Number(c.year) === year && Number(c.term) === term,
                );
                const units = list.reduce((s, c) => s + (Number(c.units) || 0), 0);
                return (
                  <div
                    key={`${year}-${term}`}
                    className="border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50"
                  >
                    <div className="flex items-center justify-between bg-[#002855] px-3 py-2 text-xs font-bold text-white">
                      <span>
                        Year {year} &bull; Term {term}
                      </span>
                      <span className="font-mono text-[#E5A823]">{units}u</span>
                    </div>
                    <div className="divide-y divide-slate-200 p-2 text-xs dark:divide-slate-800">
                      {list.map((c) => (
                        <div key={c.code} className="flex items-center justify-between gap-2 py-1.5">
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                              {c.code}
                            </span>{' '}
                            <span className="text-slate-700 dark:text-slate-200">{c.title}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-slate-500">
                            {c.units}u
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }),
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function PastCurriculumsPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const pastMeta = Object.entries(bootstrap?.pastEditionsMeta ?? {});
  const items =
    pastMeta.length > 0
      ? pastMeta.map(([code, meta]) => ({
          code,
          title: (meta as { title?: string })?.title || `${code} Historical Curriculum`,
          year: (meta as { year?: string | number })?.year || '2021',
        }))
      : [{ code: 'CPE2021', title: 'BS Computer Engineering 2021 Historical Curriculum', year: '2021' }];

  return (
    <section id="view-past-curriculums" className="space-y-4">
      <div className="space-y-4 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Historical Curriculums Archive — {activeProgramCode}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.code}
              className="flex flex-col justify-between border border-slate-200 border-t-4 border-t-slate-600 bg-slate-50 p-5 dark:border-slate-700 dark:bg-slate-900/50"
            >
              <div>
                <div className="font-mono text-xs font-bold text-slate-500">
                  {item.code} &bull; Effective {item.year}
                </div>
                <h3 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(`/${progSlug}/past-flowchart?edition=${encodeURIComponent(item.code)}`)
                }
                className="mt-4 cursor-pointer bg-[#002855] px-3 py-2 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
              >
                Open Historical Flowchart &rarr;
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PastFlowchartPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const edition = searchParams.get('edition') || 'CPE2021';
  const courses =
    bootstrap?.pastCourses2021 && bootstrap.pastCourses2021.length > 0
      ? bootstrap.pastCourses2021
      : bootstrap?.courses2026 ?? [];

  return (
    <section id="view-past-flowchart" className="space-y-4 font-sans">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/historical`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Archive
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Historical Flowchart — {edition} (Read-Only)
            </h2>
          </div>
        </div>

        <FlowchartCanvas courses={courses} readOnly />
      </div>
    </section>
  );
}
