import { useMemo, useState } from 'react';
import { useBootstrapQuery } from '@/api';
import { detectPrereqCycle } from '@/features/curriculum/CourseEditModal';
import { useModalStore } from '@/store';
import { getCoursePrereqs, type CourseRecord } from '@/types/curriculum';

export function CycleSimulatorModal({ courses: propCourses }: { courses?: CourseRecord[] }) {
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);

  const courses = useMemo(
    () => (propCourses && propCourses.length > 0 ? propCourses : bootstrap?.courses2026 ?? []),
    [propCourses, bootstrap?.courses2026],
  );

  const [sourceCode, setSourceCode] = useState(courses[0]?.code ?? '');
  const [targetPrereq, setTargetPrereq] = useState(courses[1]?.code ?? '');

  const existingCycles = useMemo(() => {
    const found: string[][] = [];
    for (const c of courses) {
      const cyc = detectPrereqCycle(courses, c.code, getCoursePrereqs(c));
      if (cyc) found.push(cyc);
    }
    return found;
  }, [courses]);

  const simulatedCycle = useMemo(() => {
    if (!sourceCode || !targetPrereq) return null;
    const base = courses.find((c) => c.code === sourceCode);
    const nextPrereqs = [...(base ? getCoursePrereqs(base) : []), targetPrereq];
    return detectPrereqCycle(courses, sourceCode, nextPrereqs);
  }, [courses, sourceCode, targetPrereq]);

  return (
    <div
      id="cycleModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Prerequisite Cycle Simulator"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <h3 className="text-sm font-extrabold">Prerequisite DAG &amp; Cycle Simulator</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="space-y-4 p-6 text-xs">
          <div
            className={`flex items-center justify-between border p-3.5 ${
              existingCycles.length > 0
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div>
              <div className="font-bold">
                {existingCycles.length === 0
                  ? 'Active Curriculum Graph Validated'
                  : `${existingCycles.length} Circular Dependencies Detected`}
              </div>
              <div className="text-[11px] opacity-85">
                {existingCycles.length === 0
                  ? `Scanned ${courses.length} courses with zero circular prerequisite chains.`
                  : existingCycles[0].join(' → ')}
              </div>
            </div>
            <span className="bg-emerald-200 px-2.5 py-0.5 font-mono text-[10.5px] font-black text-emerald-900">
              {existingCycles.length === 0 ? 'DAG VALID' : 'CONFLICT'}
            </span>
          </div>

          <div className="space-y-3 border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/50">
            <div className="font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Simulate Proposed Prerequisite Link
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-400">
                  Target Course
                </label>
                <select
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  className="w-full border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {courses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-400">
                  Proposed Prerequisite
                </label>
                <select
                  value={targetPrereq}
                  onChange={(e) => setTargetPrereq(e.target.value)}
                  className="w-full border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {courses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className={`border p-3 font-mono text-[11px] ${
                simulatedCycle
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {simulatedCycle
                ? `BLOCKED: Adding ${targetPrereq} as prerequisite of ${sourceCode} creates cycle: ${simulatedCycle.join(' → ')}`
                : `SAFE: Adding ${targetPrereq} as prerequisite of ${sourceCode} preserves acyclic progression.`}
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#003875]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
