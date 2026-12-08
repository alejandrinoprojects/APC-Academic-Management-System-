import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import {
  computeProgramCompliance,
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
} from '@/features/ched/chedParser';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore } from '@/store';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const compliance = useMemo(
    () =>
      computeProgramCompliance(
        activeProgramCode,
        courses,
        (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
        (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
      ),
    [activeProgramCode, bootstrap?.chedBenchmarks, bootstrap?.chedCmoRegistry, courses],
  );

  const termLoads = useMemo(() => {
    const buckets: Array<{ label: string; units: number; count: number }> = [];
    for (let y = 1; y <= 4; y++) {
      for (let t = 1; t <= 3; t++) {
        const list = courses.filter((c) => Number(c.year) === y && Number(c.term) === t);
        const units = list.reduce((s, c) => s + (Number(c.units) || 0), 0);
        if (list.length > 0 || y <= 4) {
          buckets.push({ label: `Y${y}T${t}`, units, count: list.length });
        }
      }
    }
    return buckets;
  }, [courses]);

  const maxTermUnits = Math.max(24, ...termLoads.map((b) => b.units));

  return (
    <section id="view-dashboard" className="space-y-5">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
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
                Curriculum Analytics Dashboard — {activeProgramCode}
              </h2>
              <p className="text-xs text-slate-500">
                Trimester unit distribution, CHED benchmark compliance, and course load overview.
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/flowchart`)}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823]"
            >
              Open Flowchart &rarr;
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total Courses</div>
            <div className="mt-1 font-mono text-2xl font-black text-[#002855] dark:text-white">
              {courses.length}
            </div>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total Credit Units</div>
            <div className="mt-1 font-mono text-2xl font-black text-[#002855] dark:text-[#E5A823]">
              {compliance.totalActualUnits.toFixed(1)}u
            </div>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase text-slate-500">CHED Variance</div>
            <div
              className={`mt-1 font-mono text-2xl font-black ${
                compliance.totalDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {compliance.totalDelta >= 0 ? '+' : ''}
              {compliance.totalDelta.toFixed(1)}u
            </div>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase text-slate-500">Avg Units / Term</div>
            <div className="mt-1 font-mono text-2xl font-black text-slate-800 dark:text-white">
              {(compliance.totalActualUnits / Math.max(1, termLoads.filter((b) => b.units > 0).length)).toFixed(1)}u
            </div>
          </div>
        </div>

        {/* Trimester Unit Load Chart */}
        <div className="space-y-3 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Trimester Unit Load Distribution (Y1T1 &ndash; Y4T3)
          </div>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
            {termLoads.map((b) => {
              const heightPct = Math.round((b.units / maxTermUnits) * 100);
              const overloaded = b.units > 21;
              return (
                <div key={b.label} className="flex flex-col items-center gap-1">
                  <span className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    {b.units}u
                  </span>
                  <div className="flex h-32 w-full items-end bg-slate-200/70 p-0.5 dark:bg-slate-800">
                    <div
                      className={`w-full transition-all ${overloaded ? 'bg-amber-500' : 'bg-[#002855] dark:bg-[#E5A823]'}`}
                      style={{ height: `${heightPct}%` }}
                      title={`${b.label}: ${b.units} units (${b.count} courses)`}
                    />
                  </div>
                  <span className="font-mono text-[10px] font-bold text-slate-500">{b.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {compliance.categories.map((cat) => (
            <div
              key={cat.categoryId}
              className="space-y-1.5 border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">{cat.label}</span>
                <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                  {cat.actualUnits.toFixed(1)}u / {cat.minUnits.toFixed(1)}u
                </span>
              </div>
              <div className="h-2 w-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={cat.compliant ? 'h-full bg-emerald-500' : 'h-full bg-rose-500'}
                  style={{ width: `${cat.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
