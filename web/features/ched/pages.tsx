import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { benchmarksApi, queryKeys, useBootstrapQuery } from '@/api';
import {
  autoUpdateCmoWithAi,
  parseCmoWithAi,
  type AiCmoParseResponse,
} from '@/api/aiBackend';
import { ENV } from '@/config/env';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useToastStore } from '@/store';
import {
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
  type ChedStagingRecord,
} from './chedParser';
import {
  CmoPdfImportPanel,
  type ParseMode,
  type StagedImportPayload,
} from './CmoPdfImportPanel';

type CmoTab = 'registry' | 'staging';

export function CmoManagerPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const activeSchoolId = useNavigationStore((s) => s.activeSchoolId);
  const pushToast = useToastStore((s) => s.pushToast);

  const bootstrapSchools = bootstrap?.schools ?? [];
  const activeSchool = useMemo(
    () =>
      bootstrapSchools.find((s) => s.id.toLowerCase() === (activeSchoolId ?? '').toLowerCase()) ??
      bootstrapSchools[0],
    [bootstrapSchools, activeSchoolId],
  );
  const fallbackProgram = useMemo(() => {
    const progs = (activeSchool?.programs ?? []) as Array<{ code?: string } | string>;
    const first = progs[0];
    return typeof first === 'string' ? first : first?.code ?? '';
  }, [activeSchool]);

  const programCode = searchParams.get('program') || activeProgramCode || fallbackProgram;
  const progSlug = PROGRAM_TO_SLUG[programCode] ?? programCode.toLowerCase();

  const [activeTab, setActiveTab] = useState<CmoTab>('registry');
  const [showAllPrograms, setShowAllPrograms] = useState(false);
  const [stagingBusy, setStagingBusy] = useState(false);

  // Auto-update / side-by-side comparison state
  const [updatingProgram, setUpdatingProgram] = useState<string | null>(null);
  const [updatingSourceUrl, setUpdatingSourceUrl] = useState<string>('');
  const [manualPdfBase64, setManualPdfBase64] = useState<string | null>(null);
  const [manualFilename, setManualFilename] = useState<string>('');
  const [parsing, setParsing] = useState(false);
  const [updateReport, setUpdateReport] = useState<AiCmoParseResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allRegistry = useMemo(
    () => (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
    [bootstrap?.chedCmoRegistry],
  );
  const allBenchmarks = useMemo(
    () => (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
    [bootstrap?.chedBenchmarks],
  );
  const allStaging = useMemo(
    () => (bootstrap?.chedImportStaging ?? []) as unknown as ChedStagingRecord[],
    [bootstrap?.chedImportStaging],
  );

  // Scope strictly to the currently managed program unless Admin explicitly toggles All Programs
  const registry = useMemo(() => {
    if (showAllPrograms) return allRegistry;
    return allRegistry.filter(
      (r) => String(r.programCode || '').toLowerCase() === programCode.toLowerCase(),
    );
  }, [allRegistry, programCode, showAllPrograms]);

  const programBenchmarks = useMemo(
    () =>
      allBenchmarks.filter(
        (b) => String(b.programCode || '').toLowerCase() === programCode.toLowerCase(),
      ),
    [allBenchmarks, programCode],
  );

  const staging = useMemo(() => {
    if (showAllPrograms) return allStaging;
    return allStaging.filter(
      (s) => String(s.programCode || programCode).toLowerCase() === programCode.toLowerCase(),
    );
  }, [allStaging, programCode, showAllPrograms]);

  const benchmarkTotals = useMemo(() => {
    const lec = programBenchmarks.reduce((s, b) => s + (Number(b.minLecHours) || 0), 0);
    const lab = programBenchmarks.reduce((s, b) => s + (Number(b.minLabHours) || 0), 0);
    const units = programBenchmarks.reduce((s, b) => s + (Number(b.minCreditUnits) || 0), 0);
    return { lec, lab, units };
  }, [programBenchmarks]);

  const runAutoUpdate = async (
    targetProg: string,
    sourceUrl = '',
    opts?: { coverPage?: number; summaryPages?: number[]; mode?: ParseMode },
  ) => {
    setActiveTab('registry');
    setUpdatingProgram(targetProg);
    setUpdatingSourceUrl(sourceUrl);
    setManualPdfBase64(null);
    setManualFilename('');
    setParsing(true);
    try {
      const payload = await autoUpdateCmoWithAi({
        programCode: targetProg,
        sourceUrl: sourceUrl || undefined,
        coverPage: opts?.coverPage,
        summaryPages: opts?.summaryPages,
        mode: opts?.mode ?? 'auto',
      });
      setUpdateReport(payload);
      if (!payload.ok || !payload.data) {
        pushToast(payload.error || `Failed to fetch ${targetProg} CMO.`, 'warning');
        return;
      }
      const courseCount = payload.data.courses?.length ?? payload.data.items?.length ?? 0;
      if (payload.status === 'verified') {
        pushToast(
          `Verified ${targetProg} (${payload.data.cmoReference}, ${courseCount} courses, ${payload.data.minTotalUnits}u).`,
          'success',
        );
      } else {
        pushToast(`Parsed ${targetProg} CMO. Review flagged checks before applying.`, 'warning');
      }
    } catch {
      pushToast(`AI backend offline at ${ENV.aiBackendUrl}.`, 'warning');
    } finally {
      setParsing(false);
    }
  };

  const handleManualPdfSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActiveTab('registry');
    setUpdatingProgram(programCode);
    setUpdatingSourceUrl('');
    setManualFilename(file.name);
    setParsing(true);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read PDF'));
        reader.readAsDataURL(file);
      });
      setManualPdfBase64(b64);
      const payload = await parseCmoWithAi({ pdfBase64: b64, mode: 'auto' });
      setUpdateReport(payload);
      if (!payload.ok) {
        pushToast(payload.error || 'PDF parse failed.', 'warning');
      }
    } catch {
      pushToast(`AI backend offline at ${ENV.aiBackendUrl}.`, 'warning');
    } finally {
      setParsing(false);
    }
  };

  const handleReparse = (opts: {
    coverPage?: number;
    summaryPages?: number[];
    mode: ParseMode;
  }) => {
    if (!updatingProgram) return;
    if (manualPdfBase64) {
      setParsing(true);
      void parseCmoWithAi({
        pdfBase64: manualPdfBase64,
        coverPage: opts.coverPage,
        summaryPages: opts.summaryPages,
        mode: opts.mode,
      })
        .then(setUpdateReport)
        .catch(() => pushToast(`AI backend offline at ${ENV.aiBackendUrl}.`, 'warning'))
        .finally(() => setParsing(false));
      return;
    }
    void runAutoUpdate(updatingProgram, updatingSourceUrl, opts);
  };

  const handleApplyUpdate = async (payload: StagedImportPayload) => {
    setStagingBusy(true);
    try {
      await benchmarksApi.save({
        action: 'stage_import',
        programCode: payload.programCode,
        cmoReference: payload.cmoReference,
        effectiveYear: payload.effectiveYear || undefined,
        title: payload.title || undefined,
        totalMinUnits: payload.minTotalUnits ?? undefined,
        sourceUrl: payload.sourceUrl || undefined,
        sourceType: payload.sourceType,
        filename: payload.filename,
        items: payload.items,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        `Applied update for ${payload.programCode} (${payload.items.length} courses).`,
        'success',
      );
      setUpdatingProgram(null);
      setUpdateReport(null);
      setActiveTab('staging');
    } catch {
      pushToast(`Prepared ${payload.items.length} courses locally (backend sync unavailable).`, 'info');
    } finally {
      setStagingBusy(false);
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
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-center gap-4">
            {(
              [
                ['registry', `${programCode} Standard`],
                ['staging', `Staging Queue (${staging.length})`],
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

          <div className="flex shrink-0 items-center gap-2 py-2">
            {isAdmin && allRegistry.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllPrograms((v) => !v)}
                className={cn(
                  'cursor-pointer border px-2.5 py-1.5 text-xs font-bold',
                  showAllPrograms
                    ? 'border-[#002855] bg-slate-200 text-[#002855] dark:border-[#E5A823] dark:bg-slate-800 dark:text-[#E5A823]'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                )}
              >
                {showAllPrograms ? `Showing All (${allRegistry.length})` : `${programCode} Only`}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={(e) => void handleManualPdfSelect(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Upload PDF
            </button>
            <button
              type="button"
              disabled={parsing}
              onClick={() => {
                const activeRec = allRegistry.find(
                  (r) => r.programCode?.toLowerCase() === programCode.toLowerCase(),
                );
                void runAutoUpdate(programCode, activeRec?.sourceUrl || '');
              }}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
            >
              {parsing && updatingProgram === programCode ? 'Updating...' : `Update ${programCode}`}
            </button>
          </div>
        </div>

        <div className="p-5 text-xs">
          {/* TAB 1: PROGRAM CMO REGISTRY + FULL PRESCRIBED COURSES TABLE */}
          {activeTab === 'registry' && (
            <div className="space-y-4">
              {updatingProgram && (
                <CmoPdfImportPanel
                  targetProgramCode={updatingProgram}
                  parsing={parsing}
                  stagingBusy={stagingBusy}
                  report={updateReport}
                  filename={manualFilename}
                  onReparse={handleReparse}
                  onApply={handleApplyUpdate}
                  onClose={() => {
                    setUpdatingProgram(null);
                    setUpdateReport(null);
                  }}
                  onNotify={(msg, tone) => pushToast(msg, tone)}
                />
              )}

              {registry.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
                  No CHED CMO registered for {programCode}. Click Update {programCode} to fetch and verify the official CMO.
                </div>
              ) : (
                <div
                  className={cn(
                    'grid grid-cols-1 gap-3',
                    registry.length > 1 && 'md:grid-cols-2',
                  )}
                >
                  {registry.map((r) => {
                    const rowsForCmo = allBenchmarks.filter(
                      (b) =>
                        b.cmoRegistryId === r.id ||
                        String(b.programCode || '').toLowerCase() ===
                          String(r.programCode || '').toLowerCase(),
                    );
                    const lecSum = rowsForCmo.reduce((s, b) => s + (Number(b.minLecHours) || 0), 0);
                    const labSum = rowsForCmo.reduce((s, b) => s + (Number(b.minLabHours) || 0), 0);
                    const isUpdatingThis = parsing && updatingProgram === r.programCode;
                    return (
                      <div
                        key={r.id}
                        className="space-y-2 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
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
                          <button
                            type="button"
                            disabled={parsing}
                            onClick={() => void runAutoUpdate(r.programCode, r.sourceUrl || '')}
                            className="shrink-0 cursor-pointer border border-slate-300 bg-white px-3 py-1 text-[11px] font-bold text-[#002855] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]"
                          >
                            {isUpdatingThis ? 'Updating...' : 'Update'}
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-400">
                          <span>
                            {rowsForCmo.length} prescribed courses &bull; {lecSum} Lec &bull; {labSum} Lab
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {Number(r.totalMinUnits || 0).toFixed(1)} min units
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Active Program Prescribed Courses Table (Every Course + Lec / Lab / Units) */}
              {!showAllPrograms && programBenchmarks.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Prescribed CHED Courses &mdash; {programCode} ({programBenchmarks.length})
                    </h3>
                    <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Total: {benchmarkTotals.lec} Lec &bull; {benchmarkTotals.lab} Lab &bull;{' '}
                      {benchmarkTotals.units.toFixed(1)} Units
                    </span>
                  </div>

                  <div className="max-h-[460px] overflow-auto border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[10.5px] font-bold uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <tr>
                          <th className="w-10 px-2.5 py-2 text-center">#</th>
                          <th className="px-3 py-2">Course Title</th>
                          <th className="px-3 py-2">Section / Classification</th>
                          <th className="w-16 px-2.5 py-2 text-right">Lec</th>
                          <th className="w-16 px-2.5 py-2 text-right">Lab</th>
                          <th className="w-20 px-2.5 py-2 text-right">Units</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {programBenchmarks.map((b, idx) => (
                          <tr
                            key={b.id || idx}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-2.5 py-1.5 text-center font-mono text-[10px] text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-white">
                              {b.courseTitle}
                            </td>
                            <td className="px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                              {b.courseClassification || '—'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-slate-700 dark:text-slate-300">
                              {b.minLecHours ?? 0}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-slate-700 dark:text-slate-300">
                              {b.minLabHours ?? 0}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                              {Number(b.minCreditUnits || 0).toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: STAGING */}
          {activeTab === 'staging' && (
            <div className="space-y-3">
              {staging.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
                  No pending CHED CMO import batches for {programCode}.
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
  return <DashboardPage />;
}
