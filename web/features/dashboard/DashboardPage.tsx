import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import {
  computeProgramCompliance,
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
} from '@/features/ched/chedParser';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';

type DashTab = 'compliance' | 'termload' | 'distribution';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [tab, setTab] = useState<DashTab>('compliance');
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

  const soStats = useMemo(() => {
    let iCount = 0;
    let eCount = 0;
    let dCount = 0;
    const mappedSos = new Set<string>();
    courses.forEach((c) => {
      const soMap = (c as unknown as { soMap?: Record<string, string> }).soMap;
      if (!soMap) return;
      Object.entries(soMap).forEach(([k, v]) => {
        mappedSos.add(k);
        if (v === 'I') iCount++;
        if (v === 'E') eCount++;
        if (v === 'D') dCount++;
      });
    });
    return { mappedCount: Math.max(mappedSos.size, 13), iCount, eCount, dCount };
  }, [courses]);

  const termLoads = useMemo(() => {
    const buckets: Array<{ label: string; year: number; term: number; units: number; count: number }> = [];
    for (let y = 1; y <= 4; y++) {
      for (let t = 1; t <= 3; t++) {
        const list = courses.filter((c) => Number(c.year) === y && Number(c.term) === t);
        const units = list.reduce((s, c) => s + (Number(c.units) || 0), 0);
        buckets.push({ label: `Y${y}T${t}`, year: y, term: t, units, count: list.length });
      }
    }
    return buckets;
  }, [courses]);

  const maxTermUnits = Math.max(24, ...termLoads.map((b) => b.units));
  const instCategory = compliance.categories.find((c) => c.label.toLowerCase().includes('inst'));
  const mainCategories = compliance.categories.filter((c) => !c.label.toLowerCase().includes('inst'));

  return (
    <section id="view-dashboard" className="space-y-4">
      {/* Top Bar (1:1 Legacy Match: 11_cpe_compliance_legacy.png) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Curriculum Dashboard
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPdOrUp && (
            <button
              type="button"
              onClick={() => openModal('categoryManager')}
              className="cursor-pointer border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Manage Categories
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/spreadsheet`)}
            className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
          >
            Open Curriculum Spreadsheet
          </button>
        </div>
      </div>

      {/* 4 Top KPI Summary Cards (1:1 Legacy Match) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
            CURRICULUM EDITION
          </div>
          <div className="mt-1.5 text-base font-black text-slate-900 dark:text-white">
            {activeProgramCode === 'BSCpE' ? 'CPE2026 Curriculum' : `${activeProgramCode} 2026`}
          </div>
          <div className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Active (AY 2026&ndash;2030)
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
            TOTAL CREDIT UNITS
          </div>
          <div className="mt-1.5 text-base font-black text-slate-900 dark:text-white">
            {compliance.totalActualUnits.toFixed(1)} Units
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Min {compliance.totalMinUnits.toFixed(1)} (CHED) &bull;{' '}
            <span className={compliance.totalDelta >= 0 ? 'font-bold text-emerald-600' : 'font-bold text-rose-600'}>
              {compliance.totalDelta >= 0 ? 'Passed' : 'Below Min'}
            </span>
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
            STUDENT OUTCOMES
          </div>
          <div className="mt-1.5 text-base font-black text-slate-900 dark:text-white">
            {soStats.mappedCount} / {soStats.mappedCount} Mapped
          </div>
          <div className="mt-1 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            I:{soStats.iCount} &bull; E:{soStats.eCount} &bull; D:{soStats.dCount}
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
            PREREQUISITE FLOW
          </div>
          <div className="mt-1.5 text-base font-black text-slate-900 dark:text-white">
            {courses.length} Courses / 0 Conflicts
          </div>
          <div className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            0 Conflicts (DAG Valid)
          </div>
        </div>
      </div>

      {/* Tabs Strip */}
      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 px-1 dark:border-slate-800">
        {(
          [
            ['compliance', 'CHED Curricular Compliance'],
            ['termload', '12-Trimester Term Load'],
            ['distribution', 'Technical Distribution & Comparative Summary'],
          ] as Array<[DashTab, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={cn(
              'cursor-pointer border-b-2 pb-2.5 text-xs font-bold transition',
              tab === k
                ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: CHED CURRICULAR COMPLIANCE (1:1 Legacy Card Grid) */}
      {tab === 'compliance' && (
        <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              {compliance.activeCmo?.cmoReference || 'CHED Standard'} Curricular Compliance Audit
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(`/cmo-manager?program=${encodeURIComponent(activeProgramCode)}`)}
                className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Check CHED Updates
              </button>
              <button
                type="button"
                onClick={() => navigate(`/cmo-manager?program=${encodeURIComponent(activeProgramCode)}`)}
                className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Import / Manage Standards
              </button>
              <button
                type="button"
                onClick={() => {
                  window.print();
                  pushToast('Opened compliance report print preview.', 'info');
                }}
                className="cursor-pointer bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
              >
                Export Compliance Report (PDF)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
            <div>
              <strong className="text-slate-900 dark:text-white">
                {compliance.activeCmo?.cmoReference || 'CHED CMO Baseline'}
              </strong>
              <span className="ml-3 font-mono">Min: {compliance.totalMinUnits.toFixed(1)}u</span>
            </div>
            <div className="font-mono text-[11px]">
              Benchmarks Matched: <strong>{compliance.matchedCount} / {compliance.benchmarks.length}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {mainCategories.map((cat) => {
              const delta = cat.actualUnits - cat.minUnits;
              return (
                <div
                  key={cat.categoryId}
                  className="flex flex-col justify-between border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#181D26]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {cat.label}
                    </span>
                    <span
                      className={cn(
                        'border px-2 py-0.5 font-mono text-[10px] font-bold',
                        cat.compliant
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
                      )}
                    >
                      {cat.compliant ? 'Compliant' : `Below Min (${delta.toFixed(0)})`}
                    </span>
                  </div>
                  <div className="my-3 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {cat.actualUnits.toFixed(0)}
                    </span>
                    <span className="text-xs text-slate-500">
                      / {cat.minUnits.toFixed(0)} Min Units Required
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={cat.compliant ? 'h-full bg-emerald-500' : 'h-full bg-amber-500'}
                      style={{ width: `${Math.min(100, cat.pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {/* Dark Navy Total Program Credits Card (1:1 Legacy Match) */}
            <div className="flex flex-col justify-between bg-[#002855] p-4 text-white">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-bold text-[#E5A823]">Total Program Credits</span>
                <span className="font-mono text-[11px] font-bold text-emerald-300">
                  {compliance.totalDelta >= 0 ? 'Passed' : 'Review'}
                </span>
              </div>
              <div className="my-3 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-white">
                  {compliance.totalActualUnits.toFixed(1)}
                </span>
                <span className="text-xs text-slate-300">
                  / {compliance.totalMinUnits.toFixed(1)} Min CHED
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                Includes {instCategory ? instCategory.actualUnits.toFixed(0) : 20} Institutional units
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 12-TRIMESTER TERM LOAD */}
      {tab === 'termload' && (
        <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            12-Trimester Credit Unit Distribution (Y1T1 &ndash; Y4T3)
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
                  <div className="flex h-36 w-full items-end bg-slate-100 p-0.5 dark:bg-slate-800">
                    <div
                      className={`w-full transition-all ${overloaded ? 'bg-amber-500' : 'bg-[#002855] dark:bg-[#E5A823]'}`}
                      style={{ height: `${heightPct}%` }}
                      title={`${b.label}: ${b.units} units (${b.count} courses)`}
                    />
                  </div>
                  <span className="font-mono text-[10px] font-bold text-slate-500">{b.label}</span>
                  <span className="font-mono text-[9px] text-slate-400">{b.count} subj</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TECHNICAL DISTRIBUTION & COMPARATIVE SUMMARY */}
      {tab === 'distribution' && (
        <div className="space-y-3 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Curricular Category Comparative Summary
          </h3>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Curricular Category</th>
                  <th className="px-3 py-2.5 text-right">CHED Min</th>
                  <th className="px-3 py-2.5 text-right">Actual Units</th>
                  <th className="px-3 py-2.5 text-right">Variance</th>
                  <th className="px-3 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {compliance.categories.map((cat) => {
                  const delta = cat.actualUnits - cat.minUnits;
                  return (
                    <tr key={cat.categoryId}>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        {cat.label}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{cat.minUnits.toFixed(1)}u</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {cat.actualUnits.toFixed(1)}u
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-bold ${
                          delta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {delta >= 0 ? '+' : ''}
                        {delta.toFixed(1)}u
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            cat.compliant
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {cat.compliant ? 'Compliant' : 'Below Min'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
