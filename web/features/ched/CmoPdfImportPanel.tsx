import { useEffect, useMemo, useState } from 'react';
import {
  CANONICAL_CATEGORY_TO_AMS_ID,
  CANONICAL_CHED_CATEGORIES,
  type AiCmoParseResponse,
} from '@/api/aiBackend';
import { cn } from '@/lib';
import { ENV } from '@/config/env';
import type { ParsedCmoItem } from './chedParser';

export interface StagedImportPayload {
  programCode: string;
  cmoReference: string;
  effectiveYear: string;
  program: string;
  title: string;
  minTotalUnits: number | null;
  filename: string;
  sourceUrl: string;
  sourceType: 'file' | 'catalog';
  items: ParsedCmoItem[];
}

export type ParseMode = 'auto' | 'hybrid' | 'text';
type ZoomLevel = 'fit' | '125' | '175';
type ComparisonView = 'courses' | 'summary';

interface EditableSummaryRow {
  id: string;
  title: string;
  sectionGroup: string;
  category: string;
  lec: string;
  lab: string;
  units: string;
}

interface EditableCourseRow {
  id: string;
  title: string;
  sectionGroup: string;
  classification: string;
  category: string;
  categoryId: string;
  lec: string;
  lab: string;
  units: string;
  page?: number;
}

interface CmoPdfImportPanelProps {
  targetProgramCode: string;
  parsing: boolean;
  stagingBusy: boolean;
  report: AiCmoParseResponse | null;
  filename: string;
  onReparse: (opts: { coverPage?: number; summaryPages?: number[]; mode: ParseMode }) => void;
  onApply: (payload: StagedImportPayload) => Promise<void>;
  onClose: () => void;
  onNotify: (message: string, tone: 'success' | 'warning' | 'info') => void;
}

function parsePageList(raw: string): number[] | undefined {
  const nums = raw
    .split(/[,\s]+/)
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  return nums.length > 0 ? nums : undefined;
}

function toNum(raw: string): number {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}

export function CmoPdfImportPanel({
  targetProgramCode,
  parsing,
  stagingBusy,
  report,
  filename,
  onReparse,
  onApply,
  onClose,
  onNotify,
}: CmoPdfImportPanelProps) {
  const [parseMode, setParseMode] = useState<ParseMode>('auto');
  const [coverPageInput, setCoverPageInput] = useState('');
  const [summaryPagesInput, setSummaryPagesInput] = useState('');
  const [selectedPreviewKey, setSelectedPreviewKey] = useState<string>('outline-0');
  const [zoom, setZoom] = useState<ZoomLevel>('fit');
  const [viewMode, setViewMode] = useState<ComparisonView>('courses');
  const [browsePage, setBrowsePage] = useState('');

  const [cmoRef, setCmoRef] = useState('');
  const [effectiveYear, setEffectiveYear] = useState('');
  const [programName, setProgramName] = useState('');
  const [cmoTitle, setCmoTitle] = useState('');
  const [minTotalUnitsInput, setMinTotalUnitsInput] = useState('');
  const [summaryRows, setSummaryRows] = useState<EditableSummaryRow[]>([]);
  const [courseRows, setCourseRows] = useState<EditableCourseRow[]>([]);

  useEffect(() => {
    if (!report?.ok || !report.data) return;
    const d = report.data;
    setCmoRef(d.cmoReference ?? '');
    setEffectiveYear(d.effectiveYear != null ? String(d.effectiveYear) : '');
    setProgramName(d.program ?? '');
    setCmoTitle(d.title ?? '');
    setMinTotalUnitsInput(d.minTotalUnits != null ? String(d.minTotalUnits) : '');
    setCoverPageInput(report.ingest?.coverPage ? String(report.ingest.coverPage) : '');
    setSummaryPagesInput(
      report.ingest?.summaryPages?.length ? report.ingest.summaryPages.join(', ') : '',
    );

    const parsedSummary: EditableSummaryRow[] = (d.items ?? []).map((it, i) => ({
      id: `sum-${Date.now()}-${i}`,
      title: it.title,
      sectionGroup: it.sectionGroup || 'Technical',
      category: it.category || 'Professional / Major',
      lec: String(it.lec ?? 0),
      lab: String(it.lab ?? 0),
      units: String(it.units),
    }));
    setSummaryRows(parsedSummary);

    const parsedCourses: EditableCourseRow[] = (d.courses ?? []).map((c, i) => ({
      id: `crs-${Date.now()}-${i}`,
      title: c.title,
      sectionGroup: c.sectionGroup || 'Technical',
      classification: c.classification || 'General',
      category: c.category || 'Professional / Major',
      categoryId: c.categoryId || CANONICAL_CATEGORY_TO_AMS_ID[c.category] || 'cat-core',
      lec: String(c.lec ?? 0),
      lab: String(c.lab ?? 0),
      units: String(c.units ?? 0),
      page: c.page,
    }));
    setCourseRows(parsedCourses);

    setViewMode(parsedCourses.length > 0 ? 'courses' : 'summary');
    setSelectedPreviewKey(
      (report.preview?.outlineImages?.length ?? 0) > 0 ? 'outline-0' : 'summary-0',
    );
  }, [report]);

  // Build deduplicated PDF page tabs: Outline pages (p.8, p.9, p.10) + any extra Summary pages + Cover p.1
  const previewSlides = useMemo(() => {
    const slides: Array<{ key: string; label: string; image: string; page: number }> = [];
    const seenPages = new Set<number>();
    const sumPageSet = new Set(report?.ingest?.summaryPages ?? []);

    (report?.preview?.outlineImages ?? []).forEach((s, idx) => {
      if (seenPages.has(s.page)) return;
      seenPages.add(s.page);
      slides.push({
        key: `outline-${idx}`,
        label: sumPageSet.has(s.page) ? `Summary p. ${s.page}` : `Outline p. ${s.page}`,
        image: s.image,
        page: s.page,
      });
    });

    (report?.preview?.summaryImages ?? []).forEach((s, idx) => {
      if (seenPages.has(s.page)) return;
      seenPages.add(s.page);
      slides.push({
        key: `summary-${idx}`,
        label: `Summary p. ${s.page}`,
        image: s.image,
        page: s.page,
      });
    });

    if (report?.preview?.coverImage) {
      const covPage = report.preview.coverPage ?? 1;
      slides.push({
        key: 'cover',
        label: `Cover p. ${covPage}`,
        image: report.preview.coverImage,
        page: covPage,
      });
    }
    return slides;
  }, [report?.preview, report?.ingest?.summaryPages]);

  const activeSlide =
    previewSlides.find((s) => s.key === selectedPreviewKey) ?? previewSlides[0] ?? null;

  // Full PDF is cached server-side; any page renders on demand (parsing still only uses needed pages)
  const pdfFile = report?.source?.filename || '';
  const pageCount = report?.ingest?.pageCount ?? 0;
  const browseNum = Number.parseInt(browsePage, 10);
  const browsing = selectedPreviewKey === 'browse' && Number.isFinite(browseNum) && pdfFile !== '';
  const browseUrl = browsing
    ? `${ENV.aiBackendUrl}/v1/cmo/page?file=${encodeURIComponent(pdfFile)}&page=${browseNum}&dpi=130`
    : '';
  const fullPdfUrl = pdfFile
    ? `${ENV.aiBackendUrl}/v1/cmo/pdf?file=${encodeURIComponent(pdfFile)}`
    : '';
  const goToPage = (n: number) => {
    const clamped = Math.max(1, pageCount > 0 ? Math.min(pageCount, n) : n);
    setBrowsePage(String(clamped));
    setSelectedPreviewKey('browse');
  };

  const activeTotals = useMemo(() => {
    const list = viewMode === 'courses' && courseRows.length > 0 ? courseRows : summaryRows;
    const lec = Math.round(list.reduce((s, r) => s + toNum(r.lec), 0) * 100) / 100;
    const lab = Math.round(list.reduce((s, r) => s + toNum(r.lab), 0) * 100) / 100;
    const units = Math.round(list.reduce((s, r) => s + toNum(r.units), 0) * 100) / 100;
    return { lec, lab, units, count: list.length };
  }, [viewMode, courseRows, summaryRows]);

  const statedTotal = useMemo(() => {
    const val = Number.parseFloat(minTotalUnitsInput);
    return Number.isFinite(val) ? val : null;
  }, [minTotalUnitsInput]);

  const unitDelta = useMemo(() => {
    if (statedTotal === null) return null;
    return Math.round((activeTotals.units - statedTotal) * 100) / 100;
  }, [activeTotals.units, statedTotal]);

  const liveMathMatches = unitDelta !== null && Math.abs(unitDelta) <= 0.5 && activeTotals.count > 0;

  const isVerifiedState =
    liveMathMatches &&
    (report?.status === 'verified' ||
      (Boolean(report?.validation?.reasons?.length) &&
        report!.validation!.reasons.every((r) => r.code === 'TOTAL_MISMATCH')));

  const verificationLabel =
    report?.status === 'verified' && liveMathMatches
      ? 'Verified'
      : isVerifiedState
        ? 'Units Matched'
        : 'Needs Review';

  const updateSummaryRow = (id: string, patch: Partial<Omit<EditableSummaryRow, 'id'>>) => {
    setSummaryRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };
  const removeSummaryRow = (id: string) => {
    setSummaryRows((prev) => prev.filter((r) => r.id !== id));
  };
  const addSummaryRow = () => {
    setSummaryRows((prev) => [
      ...prev,
      {
        id: `sum-new-${Date.now()}`,
        title: '',
        sectionGroup: 'Technical',
        category: 'Professional / Major',
        lec: '0',
        lab: '0',
        units: '0',
      },
    ]);
  };

  const updateCourseRow = (id: string, patch: Partial<Omit<EditableCourseRow, 'id'>>) => {
    setCourseRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if (patch.category) {
          next.categoryId = CANONICAL_CATEGORY_TO_AMS_ID[patch.category] ?? next.categoryId;
        }
        return next;
      }),
    );
  };
  const removeCourseRow = (id: string) => {
    setCourseRows((prev) => prev.filter((r) => r.id !== id));
  };
  const addCourseRow = () => {
    setCourseRows((prev) => [
      ...prev,
      {
        id: `crs-new-${Date.now()}`,
        title: '',
        sectionGroup: 'Technical',
        classification: 'E. Professional Courses',
        category: 'Professional / Major',
        categoryId: 'cat-core',
        lec: '3',
        lab: '0',
        units: '3',
      },
    ]);
  };

  const handleReparseClick = () => {
    if (parsing) return;
    const cov = Number.parseInt(coverPageInput.trim(), 10);
    onReparse({
      coverPage: Number.isFinite(cov) && cov > 0 ? cov : undefined,
      summaryPages: parsePageList(summaryPagesInput),
      mode: parseMode,
    });
  };

  const handleApplyClick = async () => {
    // Prefer committing the full per-course list (with lec/lab/units) when available
    const validItems: ParsedCmoItem[] =
      courseRows.length > 0
        ? courseRows
            .map((c) => ({
              courseTitle: c.title.trim(),
              courseClassification: c.classification.trim() || c.category,
              sectionGroup: c.sectionGroup,
              categoryId: c.categoryId || CANONICAL_CATEGORY_TO_AMS_ID[c.category] || 'cat-core',
              minLecHours: toNum(c.lec),
              minLabHours: toNum(c.lab),
              minCreditUnits: toNum(c.units),
            }))
            .filter((it) => it.courseTitle.length > 0 && it.minCreditUnits > 0)
        : summaryRows
            .map((r) => ({
              courseTitle: r.title.trim(),
              courseClassification: r.category,
              sectionGroup: r.sectionGroup,
              categoryId: CANONICAL_CATEGORY_TO_AMS_ID[r.category] ?? 'cat-core',
              minLecHours: toNum(r.lec),
              minLabHours: toNum(r.lab),
              minCreditUnits: toNum(r.units),
            }))
            .filter((it) => it.courseTitle.length > 0 && it.minCreditUnits > 0);

    if (validItems.length === 0) {
      onNotify('Add at least one valid course row before applying.', 'warning');
      return;
    }

    await onApply({
      programCode: targetProgramCode,
      cmoReference: cmoRef.trim() || `CHED CMO (${targetProgramCode})`,
      effectiveYear: effectiveYear.trim(),
      program: programName.trim(),
      title: cmoTitle.trim(),
      minTotalUnits: statedTotal ?? activeTotals.units,
      filename: report?.source?.filename || filename,
      sourceUrl: report?.source?.sourceUrl || '',
      sourceType: report?.source?.sourceUrl ? 'catalog' : 'file',
      items: validItems,
    });
  };

  return (
    <div className="space-y-3 border-2 border-[#002855] bg-slate-50 p-3 dark:border-[#E5A823] dark:bg-slate-900/60">
      {/* Comparison Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
          <span>{targetProgramCode} Update Comparison</span>
          {(report?.source?.filename || filename) && (
            <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
              {report?.source?.filename || filename}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Close
        </button>
      </div>

      {/* Side-by-Side Grid: Actual PDF Pages (Left) vs Parsed Courses & Summary (Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* LEFT PANE: Actual PDF Outline & Summary Pages */}
        <div className="flex flex-col border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#0f1520]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-center gap-1">
              {previewSlides.map((slide) => (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => setSelectedPreviewKey(slide.key)}
                  className={cn(
                    'cursor-pointer border px-2 py-1 font-mono text-[11px] font-bold',
                    activeSlide?.key === slide.key && selectedPreviewKey !== 'browse'
                      ? 'border-[#002855] bg-[#002855] text-[#E5A823] dark:border-[#E5A823]'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                  )}
                >
                  {slide.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {(['fit', '125', '175'] as ZoomLevel[]).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={cn(
                    'cursor-pointer border px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                    zoom === z
                      ? 'border-[#002855] bg-[#002855] text-white dark:border-[#E5A823] dark:bg-[#E5A823] dark:text-[#001f42]'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
                  )}
                >
                  {z === 'fit' ? 'Fit' : `${z}%`}
                </button>
              ))}
            </div>
          </div>

          <div className="relative h-[620px] overflow-auto bg-slate-100 p-3 dark:bg-slate-950">
            {parsing ? (
              <div className="flex h-full items-center justify-center font-mono text-xs text-slate-600 dark:text-slate-400">
                Fetching and parsing {targetProgramCode} CMO...
              </div>
            ) : browsing ? (
              <img
                key={browseUrl}
                src={browseUrl}
                alt={`PDF page ${browseNum}`}
                className="mx-auto block border border-slate-300 bg-white shadow-xs dark:border-slate-700"
                style={{
                  width: zoom === 'fit' ? '100%' : `${zoom}%`,
                  maxWidth: zoom === 'fit' ? '100%' : 'none',
                  height: 'auto',
                }}
              />
            ) : activeSlide ? (
              <img
                src={activeSlide.image}
                alt={activeSlide.label}
                className="mx-auto block border border-slate-300 bg-white shadow-xs dark:border-slate-700"
                style={{
                  width: zoom === 'fit' ? '100%' : `${zoom}%`,
                  maxWidth: zoom === 'fit' ? '100%' : 'none',
                  height: 'auto',
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                {report?.error || 'No page image available.'}
              </div>
            )}
          </div>

          {/* Whole-PDF page browser (parsing only uses the needed pages) */}
          {pdfFile && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-1.5 text-[11px] dark:border-slate-800 dark:bg-[#0f1520]">
              <div className="flex items-center gap-1">
                <span className="font-bold uppercase text-slate-600 dark:text-slate-400">Full PDF</span>
                <button
                  type="button"
                  onClick={() => goToPage((Number.isFinite(browseNum) ? browseNum : 1) - 1)}
                  className="cursor-pointer border border-slate-300 px-2 py-0.5 font-mono font-bold dark:border-slate-700 dark:text-slate-200"
                >
                  &lsaquo;
                </button>
                <input
                  type="number"
                  min={1}
                  max={pageCount || undefined}
                  aria-label="Go to PDF page"
                  value={browsePage}
                  onChange={(e) => setBrowsePage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') goToPage(Number.parseInt(browsePage, 10) || 1);
                  }}
                  className="w-14 border border-slate-300 bg-white px-1.5 py-0.5 text-center font-mono text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <span className="font-mono text-slate-500">{pageCount ? `/ ${pageCount}` : ''}</span>
                <button
                  type="button"
                  onClick={() => goToPage((Number.isFinite(browseNum) ? browseNum : 0) + 1)}
                  className="cursor-pointer border border-slate-300 px-2 py-0.5 font-mono font-bold dark:border-slate-700 dark:text-slate-200"
                >
                  &rsaquo;
                </button>
                <button
                  type="button"
                  onClick={() => goToPage(Number.parseInt(browsePage, 10) || 1)}
                  className="cursor-pointer border border-[#002855] bg-[#002855] px-2 py-0.5 font-bold text-[#E5A823]"
                >
                  Go
                </button>
              </div>
              <a
                href={fullPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[#002855] underline dark:text-[#E5A823]"
              >
                Open full PDF
              </a>
            </div>
          )}

          {/* Page Override Controls */}
          <div className="flex flex-wrap items-end justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label
                  htmlFor="cmoCoverPage"
                  className="mb-0.5 block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400"
                >
                  Cover
                </label>
                <input
                  id="cmoCoverPage"
                  type="text"
                  value={coverPageInput}
                  onChange={(e) => setCoverPageInput(e.target.value)}
                  className="w-14 border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="cmoSummaryPages"
                  className="mb-0.5 block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400"
                >
                  Summary Pages
                </label>
                <input
                  id="cmoSummaryPages"
                  type="text"
                  value={summaryPagesInput}
                  onChange={(e) => setSummaryPagesInput(e.target.value)}
                  className="w-24 border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="cmoParseMode"
                  className="mb-0.5 block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400"
                >
                  Mode
                </label>
                <select
                  id="cmoParseMode"
                  value={parseMode}
                  onChange={(e) => setParseMode(e.target.value as ParseMode)}
                  className="border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="auto">Auto</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="text">Text</option>
                </select>
              </div>
              {report?.ingest?.pageCount && (
                <span className="pb-1 font-mono text-[11px] text-slate-500">
                  / {report.ingest.pageCount}p
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={parsing}
              onClick={handleReparseClick}
              className="cursor-pointer border border-[#002855] bg-[#002855] px-3 py-1 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
            >
              Re-parse
            </button>
          </div>
        </div>

        {/* RIGHT PANE: Verification + Metadata + Full Courses / Summary Table with Lec/Lab/Units */}
        <div className="flex flex-col space-y-3 border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-[#0f1520]">
          {report && (
            <div
              className={cn(
                'border px-3 py-2 text-xs',
                isVerifiedState
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span>{verificationLabel}</span>
                <span className="font-mono text-[11px]">
                  {activeTotals.lec} Lec &bull; {activeTotals.lab} Lab &bull;{' '}
                  {activeTotals.units.toFixed(1)}u / {statedTotal !== null ? `${statedTotal.toFixed(1)}u` : '—'}
                  {report.latencySec != null && ` (${report.latencySec}s)`}
                </span>
              </div>
              {!isVerifiedState && (report.validation?.reasons?.length ?? 0) > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 font-mono text-[11px]">
                  {report.validation!.reasons.map((r, i) => (
                    <li key={i}>
                      [{r.code}] {r.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
            <div className="sm:col-span-3">
              <label
                htmlFor="cmoMetaRef"
                className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                CMO Reference
              </label>
              <input
                id="cmoMetaRef"
                type="text"
                value={cmoRef}
                onChange={(e) => setCmoRef(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-1">
              <label
                htmlFor="cmoMetaYear"
                className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                Year
              </label>
              <input
                id="cmoMetaYear"
                type="text"
                value={effectiveYear}
                onChange={(e) => setEffectiveYear(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cmoMetaUnits"
                className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                Min Total Units
              </label>
              <input
                id="cmoMetaUnits"
                type="number"
                step="0.5"
                value={minTotalUnitsInput}
                onChange={(e) => setMinTotalUnitsInput(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="cmoMetaProgram"
                className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                Program
              </label>
              <input
                id="cmoMetaProgram"
                type="text"
                value={programName}
                onChange={(e) => setProgramName(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="cmoMetaTitle"
                className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                Title
              </label>
              <input
                id="cmoMetaTitle"
                type="text"
                value={cmoTitle}
                onChange={(e) => setCmoTitle(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Courses vs Summary Switcher */}
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setViewMode('courses')}
                className={cn(
                  'cursor-pointer border-b-2 pb-1.5 text-xs font-bold',
                  viewMode === 'courses'
                    ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
                )}
              >
                Courses ({courseRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('summary')}
                className={cn(
                  'cursor-pointer border-b-2 pb-1.5 text-xs font-bold',
                  viewMode === 'summary'
                    ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
                )}
              >
                Summary ({summaryRows.length})
              </button>
            </div>
            <span className="pb-1.5 font-mono text-[10.5px] text-slate-500">
              Lec / Lab / Units
            </span>
          </div>

          {/* COURSES TABLE (Every Prescribed Course with Section, Lec, Lab, Units) */}
          {viewMode === 'courses' && (
            <div className="max-h-[410px] flex-1 overflow-auto border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[10.5px] font-bold uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <tr>
                    <th className="px-2 py-2">Course Title</th>
                    <th className="w-36 px-2 py-2">Section</th>
                    <th className="w-14 px-1.5 py-2 text-right">Lec</th>
                    <th className="w-14 px-1.5 py-2 text-right">Lab</th>
                    <th className="w-16 px-1.5 py-2 text-right">Units</th>
                    <th className="w-7 px-1 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {courseRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                        {parsing
                          ? 'Extracting full course outline...'
                          : 'No individual courses detected on outline pages. Switch to Summary or adjust pages.'}
                      </td>
                    </tr>
                  ) : (
                    courseRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            aria-label="Course title"
                            value={row.title}
                            onChange={(e) => updateCourseRow(row.id, { title: e.target.value })}
                            className="w-full border border-transparent bg-transparent px-1 py-0.5 font-medium text-slate-900 outline-none focus:border-slate-300 focus:bg-white dark:text-white dark:focus:border-slate-700 dark:focus:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            aria-label="Course section"
                            value={row.classification}
                            onChange={(e) =>
                              updateCourseRow(row.id, { classification: e.target.value })
                            }
                            className="w-full truncate border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-slate-600 outline-none focus:border-slate-300 focus:bg-white dark:text-slate-300 dark:focus:border-slate-700 dark:focus:bg-slate-950"
                            title={row.classification}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            aria-label="Lecture hours"
                            value={row.lec}
                            onChange={(e) => updateCourseRow(row.id, { lec: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            aria-label="Lab hours"
                            value={row.lab}
                            onChange={(e) => updateCourseRow(row.id, { lab: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label="Credit units"
                            value={row.units}
                            onChange={(e) => updateCourseRow(row.id, { units: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="px-1 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => removeCourseRow(row.id)}
                            aria-label="Remove course"
                            className="cursor-pointer px-1 text-slate-400 hover:text-rose-600"
                          >
                            &times;
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SUMMARY TABLE (With Lec, Lab, Units) */}
          {viewMode === 'summary' && (
            <div className="max-h-[410px] flex-1 overflow-auto border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[10.5px] font-bold uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <tr>
                    <th className="px-2 py-2">Category Row</th>
                    <th className="w-36 px-2 py-2">Classification</th>
                    <th className="w-14 px-1.5 py-2 text-right">Lec</th>
                    <th className="w-14 px-1.5 py-2 text-right">Lab</th>
                    <th className="w-16 px-1.5 py-2 text-right">Units</th>
                    <th className="w-7 px-1 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                        {parsing ? 'Extracting summary rows...' : 'No summary rows extracted.'}
                      </td>
                    </tr>
                  ) : (
                    summaryRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            aria-label="Category row title"
                            value={row.title}
                            onChange={(e) => updateSummaryRow(row.id, { title: e.target.value })}
                            className="w-full border border-transparent bg-transparent px-1 py-0.5 font-medium text-slate-900 outline-none focus:border-slate-300 focus:bg-white dark:text-white dark:focus:border-slate-700 dark:focus:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <select
                            aria-label="Classification"
                            value={row.category}
                            onChange={(e) => updateSummaryRow(row.id, { category: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-1 text-[11px] text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            {CANONICAL_CHED_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1 py-1.5">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            aria-label="Lecture hours"
                            value={row.lec}
                            onChange={(e) => updateSummaryRow(row.id, { lec: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          />
                        </td>
                        <td className="px-1 py-1.5">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            aria-label="Lab hours"
                            value={row.lab}
                            onChange={(e) => updateSummaryRow(row.id, { lab: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          />
                        </td>
                        <td className="px-1 py-1.5">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label="Units"
                            value={row.units}
                            onChange={(e) => updateSummaryRow(row.id, { units: e.target.value })}
                            className="w-full border border-slate-200 bg-white px-1 py-0.5 text-right font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeSummaryRow(row.id)}
                            aria-label="Remove row"
                            className="cursor-pointer px-1 text-slate-400 hover:text-rose-600"
                          >
                            &times;
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={viewMode === 'courses' ? addCourseRow : addSummaryRow}
                className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {viewMode === 'courses' ? 'Add Course' : 'Add Row'}
              </button>
              <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                {activeTotals.count} {viewMode === 'courses' ? 'courses' : 'rows'} &bull;{' '}
                {activeTotals.lec} Lec &bull; {activeTotals.lab} Lab &bull;{' '}
                {activeTotals.units.toFixed(1)}u
              </span>
            </div>

            <button
              type="button"
              disabled={stagingBusy || parsing || (courseRows.length === 0 && summaryRows.length === 0)}
              onClick={() => void handleApplyClick()}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
            >
              Apply Update ({courseRows.length > 0 ? `${courseRows.length} courses` : `${summaryRows.length} rows`})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
