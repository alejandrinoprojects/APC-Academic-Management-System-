import { useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { benchmarksApi, queryKeys, useBootstrapQuery } from '@/api';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useToastStore } from '@/store';
import {
  CHED_CAT_LABELS,
  computeProgramCompliance,
  parseCmoRawText,
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
  type ChedStagingRecord,
} from './chedParser';

type CmoTab = 'registry' | 'import' | 'staging';

export function CmoManagerPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);

  const programCode = searchParams.get('program') || activeProgramCode || 'BSCpE';
  const progSlug = PROGRAM_TO_SLUG[programCode] ?? programCode.toLowerCase();

  const [activeTab, setActiveTab] = useState<CmoTab>('registry');
  const [cmoRefInput, setCmoRefInput] = useState(`CHED CMO (${programCode})`);
  const [rawText, setRawText] = useState('');
  const [filename, setFilename] = useState('');
  const [stagingBusy, setStagingBusy] = useState(false);

  const registry = useMemo(
    () => (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
    [bootstrap?.chedCmoRegistry],
  );
  const benchmarks = useMemo(
    () => (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
    [bootstrap?.chedBenchmarks],
  );
  const staging = useMemo(
    () => (bootstrap?.chedImportStaging ?? []) as unknown as ChedStagingRecord[],
    [bootstrap?.chedImportStaging],
  );

  const parsedPreview = useMemo(() => parseCmoRawText(rawText), [rawText]);

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result ?? ''));
      pushToast(`Loaded ${file.name} into CMO parser.`, 'info');
    };
    reader.readAsText(file);
  };

  const handleStageImport = async () => {
    if (parsedPreview.length === 0) {
      pushToast('No benchmark rows parsed yet. Paste CMO requirements first.', 'warning');
      return;
    }
    setStagingBusy(true);
    try {
      await benchmarksApi.save({
        action: 'stage_import',
        programCode,
        cmoReference: cmoRefInput.trim() || `CHED CMO (${programCode})`,
        sourceType: filename ? 'file' : 'text',
        filename,
        items: parsedPreview,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Staged ${parsedPreview.length} CHED benchmark items for review.`, 'success');
      setActiveTab('staging');
    } catch {
      pushToast(`Parsed ${parsedPreview.length} items locally (backend sync unavailable).`, 'info');
    } finally {
      setStagingBusy(false);
    }
  };

  const handleSyncCatalog = async () => {
    try {
      await benchmarksApi.save({ action: 'sync_catalog', programCode });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Synced CHED CMO registry for ${programCode}.`, 'success');
    } catch {
      pushToast('CHED catalog refresh completed from local database.', 'info');
    }
  };

  return (
    <section id="view-cmo-manager" className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 border border-slate-200 border-l-4 border-l-[#002855] bg-white p-4 shadow-xs dark:border-slate-800 dark:border-l-[#E5A823] dark:bg-[#111722] sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
            <span>Back</span>
          </button>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              CMO Manager
            </h2>
            <div className="text-xs font-bold text-[#002855] dark:text-[#E5A823]">{programCode}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate(`/${progSlug}/compliance`)}
          className="cursor-pointer border border-[#002855] bg-[#002855] px-3 py-1.5 text-xs font-bold text-[#E5A823] transition hover:bg-[#003875]"
        >
          Open Compliance Audit &rarr;
        </button>
      </div>

      {/* Tabs Card */}
      <div className="overflow-hidden border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-[#131923]">
        <div className="flex items-center gap-4 overflow-x-auto border-b border-slate-200 bg-slate-50 px-5 dark:border-slate-800 dark:bg-slate-900/60">
          {(
            [
              ['registry', 'Registry & Auto-Sync'],
              ['import', 'Import CMO (File / Text)'],
              ['staging', `Staging Queue & Diffs (${staging.length})`],
            ] as Array<[CmoTab, string]>
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={cn(
                'cursor-pointer whitespace-nowrap border-b-2 py-3 text-xs font-bold transition',
                activeTab === tabKey
                  ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-5 text-xs">
          {/* TAB 1: REGISTRY */}
          {activeTab === 'registry' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-slate-600 dark:text-slate-400">
                  Registered CHED Memorandum Orders powering automated unit minimums &amp; live drawer validation.
                </p>
                <button
                  type="button"
                  onClick={() => void handleSyncCatalog()}
                  className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Sync Official Catalog
                </button>
              </div>

              {registry.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
                  No CHED CMO entries loaded yet. Use the Import CMO tab to stage one.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {registry.map((r) => {
                    const count = benchmarks.filter(
                      (b) => b.cmoRegistryId === r.id || b.programCode === r.programCode,
                    ).length;
                    const isActive = r.status === 'Active';
                    return (
                      <div
                        key={r.id}
                        className="space-y-2 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-[10px] font-bold uppercase text-[#002855] dark:text-[#E5A823]">
                              {r.programCode}
                            </div>
                            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {r.cmoReference}
                            </div>
                            {r.title && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {r.title}
                              </div>
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {r.status || 'Active'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-400">
                          <span>{count} benchmark courses</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {Number(r.totalMinUnits || 0).toFixed(1)} min units
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: IMPORT CMO */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    CMO Reference Label
                  </label>
                  <input
                    type="text"
                    value={cmoRefInput}
                    onChange={(e) => setCmoRefInput(e.target.value)}
                    className="w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Upload Text / CSV CMO File
                  </label>
                  <input
                    type="file"
                    accept=".txt,.csv,.md"
                    onChange={handleFileUpload}
                    className="w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Paste CMO Course Requirements (one per line: e.g. <code>Differential Equations | Basic Engineering | 3</code>)
                </label>
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={'General Education\nUnderstanding the Self | General Education | 3\nBasic Engineering\nDifferential Equations | Basic Engineering | 3'}
                  className="w-full border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                  Parsed Preview: {parsedPreview.length} items (
                  {parsedPreview.reduce((s, i) => s + i.minCreditUnits, 0).toFixed(1)} total units)
                </span>
                <button
                  type="button"
                  disabled={stagingBusy || parsedPreview.length === 0}
                  onClick={() => void handleStageImport()}
                  className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-2 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
                >
                  Stage Import Queue
                </button>
              </div>

              {parsedPreview.length > 0 && (
                <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        <th className="px-3 py-2">Course Requirement</th>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2 text-right">Min Units</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedPreview.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-white">
                            {item.courseTitle}
                          </td>
                          <td className="px-3 py-1.5 text-slate-500">
                            {CHED_CAT_LABELS[item.categoryId] ?? item.courseClassification}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono font-bold">
                            {item.minCreditUnits.toFixed(1)}u
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: STAGING */}
          {activeTab === 'staging' && (
            <div className="space-y-3">
              {staging.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
                  No pending CHED CMO import batches in the staging queue.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        <th className="px-3 py-2">Reference</th>
                        <th className="px-3 py-2">Program</th>
                        <th className="px-3 py-2">Source</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {staging.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">
                            {s.cmoReference || s.id}
                          </td>
                          <td className="px-3 py-2 font-mono">{s.programCode || programCode}</td>
                          <td className="px-3 py-2">{s.filename || s.sourceType || 'text'}</td>
                          <td className="px-3 py-2 font-mono">{s.status || 'Pending'}</td>
                          <td className="px-3 py-2 font-mono text-slate-500">
                            {s.createdAt || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function CompliancePage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';

  const compliance = useMemo(() => {
    return computeProgramCompliance(
      activeProgramCode,
      bootstrap?.courses2026 ?? [],
      (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
      (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
    );
  }, [activeProgramCode, bootstrap?.chedBenchmarks, bootstrap?.chedCmoRegistry, bootstrap?.courses2026]);

  return (
    <section id="view-compliance" className="space-y-5">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
              <span>Back</span>
            </button>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                CHED Compliance Audit — {activeProgramCode}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {compliance.activeCmo?.cmoReference || 'Active CHED CMO Baseline Benchmark Comparison'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/cmo-manager?program=${encodeURIComponent(activeProgramCode)}`)}
            className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
          >
            Manage CMO Standards
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Current Curriculum Units
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-[#002855] dark:text-white">
              {compliance.totalActualUnits.toFixed(1)}u
            </div>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              CHED Minimum Required
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-slate-800 dark:text-[#E5A823]">
              {compliance.totalMinUnits.toFixed(1)}u
            </div>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/60">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Unit Variance
            </div>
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
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Benchmark Items Matched
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-[#002855] dark:text-white">
              {compliance.matchedCount} / {compliance.benchmarks.length}
            </div>
          </div>
        </div>

        {/* Category Compliance Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5">Curricular Category</th>
                <th className="px-3 py-2.5 text-right">CHED Min</th>
                <th className="px-3 py-2.5 text-right">Actual</th>
                <th className="px-3 py-2.5 text-right">Variance</th>
                <th className="px-3 py-2.5">Coverage</th>
                <th className="px-3 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {compliance.categories.map((cat) => (
                <tr key={cat.categoryId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                    {cat.label}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{cat.minUnits.toFixed(1)}u</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold">
                    {cat.actualUnits.toFixed(1)}u
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono font-bold ${
                      cat.compliant ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {cat.delta >= 0 ? '+' : ''}
                    {cat.delta.toFixed(1)}u
                  </td>
                  <td className="w-40 px-3 py-2.5">
                    <div className="h-2 w-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={cat.compliant ? 'h-full bg-emerald-500' : 'h-full bg-rose-500'}
                        style={{ width: `${cat.pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        cat.compliant
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {cat.compliant ? 'Compliant' : 'Deficit'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
