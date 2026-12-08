import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { useModalStore, useNavigationStore } from '@/store';
import {
  computeProgramCompliance,
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
} from './chedParser';

export function ChedReferenceDrawer() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const closeModal = useModalStore((s) => s.closeModal);

  const [filter, setFilter] = useState('');

  const compliance = useMemo(() => {
    return computeProgramCompliance(
      activeProgramCode,
      bootstrap?.courses2026 ?? [],
      (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
      (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
    );
  }, [activeProgramCode, bootstrap?.chedBenchmarks, bootstrap?.chedCmoRegistry, bootstrap?.courses2026]);

  const filteredBenchmarks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return compliance.benchmarks;
    return compliance.benchmarks.filter(
      (b) =>
        b.courseTitle.toLowerCase().includes(q) ||
        String(b.courseClassification ?? '').toLowerCase().includes(q),
    );
  }, [compliance.benchmarks, filter]);

  const handleOpenManager = () => {
    closeModal();
    navigate(`/cmo-manager?program=${encodeURIComponent(activeProgramCode)}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px] no-print"
      onClick={closeModal}
      role="dialog"
      aria-modal="true"
      aria-label="CHED Standards Reference"
    >
      <aside
        id="chedReferenceDrawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l-2 border-[#002855] bg-white shadow-2xl dark:border-[#E5A823] dark:bg-[#131923]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#E5A823] bg-[#002855] px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold uppercase tracking-wide text-white">
              {compliance.activeCmo?.cmoReference || `${activeProgramCode} CHED Standards`}
            </div>
            <div className="truncate font-mono text-[10.5px] text-slate-300">
              {activeProgramCode} &bull; {compliance.totalActualUnits.toFixed(1)} /{' '}
              {compliance.totalMinUnits.toFixed(1)} min units (
              {compliance.totalDelta >= 0 ? '+' : ''}
              {compliance.totalDelta.toFixed(1)}u)
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenManager}
              className="cursor-pointer bg-[#E5A823] px-2 py-1 text-[10.5px] font-extrabold text-[#001f42]"
            >
              Manage
            </button>
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer bg-white/10 px-2 py-1 text-xs font-bold text-white hover:bg-white/20"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Filter Input */}
        <div className="shrink-0 border-b border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter CHED requirements or categories..."
            className="w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#E5A823] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* Category Progress Cards */}
          <div className="space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Category Minimums vs Current Units
            </div>
            {compliance.categories.map((cat) => (
              <div
                key={cat.categoryId}
                className="space-y-1 border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{cat.label}</span>
                  <span
                    className={`font-mono text-[10.5px] font-bold ${
                      cat.compliant
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {cat.minUnits > 0
                      ? cat.compliant
                        ? `+${cat.delta.toFixed(1)}u`
                        : `${cat.delta.toFixed(1)}u needed`
                      : 'Institutional'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  <span>
                    {cat.actualUnits.toFixed(1)}u / {cat.minUnits.toFixed(1)}u min
                  </span>
                  <span>{cat.pct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                  <div
                    className={cat.compliant ? 'h-full bg-emerald-500' : 'h-full bg-rose-500'}
                    style={{ width: `${cat.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Required Benchmark Items */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Required Benchmark Courses ({filteredBenchmarks.length})
              </span>
              <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                {compliance.matchedCount}/{compliance.benchmarks.length} matched
              </span>
            </div>

            {filteredBenchmarks.length === 0 ? (
              <div className="border border-dashed border-slate-300 p-4 text-center text-slate-500 dark:border-slate-700">
                No matching CHED benchmark requirements.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {filteredBenchmarks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {b.courseTitle}
                      </div>
                      <div className="truncate text-[10px] text-slate-500">
                        {b.courseClassification || 'Required'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#002855] dark:text-[#E5A823]">
                        {Number(b.minCreditUnits).toFixed(1)}u
                      </span>
                      <span
                        className={`px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          b.matched
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {b.matched ? 'Met' : 'Check'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
