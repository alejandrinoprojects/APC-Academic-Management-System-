import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { registrarApi, useBootstrapQuery } from '@/api';
import { cn } from '@/lib';
import { formatCoursePrereqs } from '@/types/curriculum';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useToastStore } from '@/store';

const REGISTRAR_SHEETS = [
  { id: 1, tab: '1. Flowchart', title: 'Sheet 1: Official Flowchart' },
  { id: 2, tab: '2. Prospectus', title: 'Sheet 2: Curriculum Prospectus' },
  { id: 3, tab: '3. Course Catalog', title: 'Sheet 3: Course Catalog' },
  { id: 4, tab: '4. Program Study', title: 'Sheet 4: Program of Study' },
  { id: 5, tab: '5. Curriculum Map', title: 'Sheet 5: Curriculum Map' },
  { id: 6, tab: '6. Comparative Summary', title: 'Sheet 6: Comparative Summary' },
  { id: 7, tab: '7. Summary of Units', title: 'Sheet 7: Summary of Units' },
] as const;

type ViewFormat = 'doc' | 'sheet';

interface GridCellCoord {
  row: number;
  col: number;
}

const COLUMNS = ['Code', 'Course Title', 'Year', 'Term', 'Lec', 'Lab', 'Units', 'Category', 'Prerequisites'];

function colLetter(colIdx: number): string {
  return String.fromCharCode(65 + colIdx);
}

export function RegistrarDocsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);

  const initialSheet = Math.min(7, Math.max(1, Number(searchParams.get('sheet') || 1)));
  const [activeSheet, setActiveSheet] = useState<number>(initialSheet);
  const [viewFormat, setViewFormat] = useState<ViewFormat>('doc');
  const [editMode, setEditMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCell, setSelectedCell] = useState<GridCellCoord>({ row: 0, col: 0 });
  const [cellOverrides, setCellOverrides] = useState<Record<string, string>>({});
  const [pdfLoading, setPdfLoading] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';
  const currentSheetMeta = REGISTRAR_SHEETS.find((s) => s.id === activeSheet) ?? REGISTRAR_SHEETS[0];

  const baseRows = useMemo(() => {
    const courses = bootstrap?.courses2026 ?? [];
    return courses.map((c) => [
      String(c.code ?? ''),
      String(c.title ?? ''),
      String(c.year ?? ''),
      String(c.term ?? ''),
      String(c.lec ?? 0),
      String(c.lab ?? 0),
      String(c.units ?? 0),
      String(c.category ?? ''),
      formatCoursePrereqs(c),
    ]);
  }, [bootstrap?.courses2026]);

  const rows = useMemo(() => {
    return baseRows.map((row, rIdx) =>
      row.map((val, cIdx) => cellOverrides[`${activeSheet}:${rIdx}:${cIdx}`] ?? val),
    );
  }, [activeSheet, baseRows, cellOverrides]);

  const filteredRowIndices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows.map((_, i) => i);
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.some((cell) => cell.toLowerCase().includes(q)))
      .map(({ i }) => i);
  }, [rows, searchQuery]);

  const switchSheet = (sheetId: number) => {
    setActiveSheet(sheetId);
    setPdfLoading(true);
    const next = new URLSearchParams(searchParams);
    next.set('sheet', String(sheetId));
    setSearchParams(next, { replace: true });
  };

  const selectedCoordLabel = `${colLetter(selectedCell.col)}${selectedCell.row + 1}`;
  const selectedCellValue = rows[selectedCell.row]?.[selectedCell.col] ?? '';

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    setCellOverrides((prev) => ({
      ...prev,
      [`${activeSheet}:${rIdx}:${cIdx}`]: val,
    }));
  };

  const handleSaveEdits = async () => {
    try {
      await registrarApi.save({
        programCode: activeProgramCode,
        sheet: activeSheet,
        overrides: cellOverrides,
      });
      pushToast(`Saved & synced edits for ${currentSheetMeta.title}.`, 'success');
    } catch {
      pushToast(`Saved edits locally for ${currentSheetMeta.title}.`, 'info');
    }
    setEditMode(false);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void sectionRef.current?.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const handleExportSpreadsheet = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [COLUMNS.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProgramCode}_Sheet${activeSheet}_Registrar.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Exported ${currentSheetMeta.title} (${rows.length} rows).`, 'success');
  };

  const pdfUrl = `/ams_api/v1/registrar-pdf?sheet=${activeSheet}`;

  return (
    <section ref={sectionRef} id="view-registrar" className="space-y-4">
      {/* Top Action & Customization Bar */}
      <div className="space-y-4 rounded-none border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Return to Curriculum Management Homepage"
          >
            <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
            <span>Back</span>
          </button>
          <div>
            <h2
              id="regDocHeaderTitle"
              className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white"
            >
              Official Documents — {activeProgramCode}
            </h2>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditMode((v) => !v);
                if (!editMode) setViewFormat('sheet');
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-none bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#001f42]"
            >
              <span>{editMode ? 'Exit Edit Mode' : 'Edit Document'}</span>
            </button>

            {editMode && (
              <button
                type="button"
                onClick={() => void handleSaveEdits()}
                className="flex cursor-pointer items-center gap-1.5 rounded-none bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <span>Save &amp; Sync</span>
              </button>
            )}
          </div>

          {/* Document / Spreadsheet Mode Toggle */}
          <div className="inline-flex items-center rounded-none border border-slate-300 bg-slate-100 p-1 shadow-2xs dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewFormat('doc')}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-none px-3 py-1 text-xs transition',
                viewFormat === 'doc'
                  ? 'border border-slate-200 bg-white font-bold text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                  : 'font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
              )}
            >
              <span>Document View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewFormat('sheet')}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-none px-3 py-1 text-xs transition',
                viewFormat === 'sheet'
                  ? 'border border-slate-200 bg-white font-bold text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                  : 'font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
              )}
            >
              <span>Spreadsheet View</span>
            </button>
          </div>

          {/* Utility Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="flex cursor-pointer items-center gap-1.5 rounded-none border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>Focus Mode</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex cursor-pointer items-center gap-1.5 rounded-none border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>Print Sheet</span>
            </button>
            <button
              type="button"
              onClick={handleExportSpreadsheet}
              className="flex cursor-pointer items-center gap-1.5 rounded-none border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>Export Table (.csv)</span>
            </button>
          </div>
        </div>
      </div>

      {/* 7-Page Document Tab Navigation Bar */}
      <div className="flex w-full max-w-full flex-wrap items-center justify-between gap-2 rounded-none border border-slate-300 bg-white p-2 text-xs font-bold shadow-sm dark:border-slate-700 dark:bg-slate-900 no-print">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {REGISTRAR_SHEETS.map((sheet) => {
            const isActive = sheet.id === activeSheet;
            return (
              <button
                key={sheet.id}
                type="button"
                onClick={() => switchSheet(sheet.id)}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-none border px-3 py-2 transition',
                  isActive
                    ? 'border-apc-blue bg-apc-blue text-white shadow hover:bg-[#003875]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                )}
              >
                <span>{sheet.tab}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DOCUMENT VIEW (PDF Viewer) */}
      {viewFormat === 'doc' ? (
        <div id="regDocPdfWrapper" className="flex w-full flex-col space-y-2 py-2">
          <div className="flex w-full items-center justify-between border border-slate-300 bg-white p-3 text-xs text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <div className="flex items-center space-x-2.5">
              {pdfLoading && (
                <svg
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin text-rose-600"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
              )}
              <span className="font-bold">
                {pdfLoading
                  ? `Loading ${currentSheetMeta.title} PDF...`
                  : `${currentSheetMeta.title} — Official Letter PDF`}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="flex cursor-pointer items-center gap-1 rounded-none bg-rose-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs hover:bg-rose-700"
              >
                <span>Download PDF</span>
              </a>
            </div>
          </div>

          <iframe
            id="regDocPdfFrame"
            src={pdfUrl}
            onLoad={() => setPdfLoading(false)}
            className="w-full border border-slate-400 bg-slate-800 shadow-md"
            style={{ height: 'calc(100vh - 230px)', minHeight: '720px' }}
            title={`${currentSheetMeta.title} PDF Viewer`}
          />
        </div>
      ) : (
        /* SPREADSHEET GRID VIEW */
        <div id="regDocSpreadsheetWrapper" className="w-full space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-slate-300 bg-white p-3 text-xs shadow-xs dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center space-x-2">
              <span className="border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                Spreadsheet Grid Mode
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {currentSheetMeta.title}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                ({filteredRowIndices.length} Rows)
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter active sheet rows..."
                className="w-56 rounded-none border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={handleExportSpreadsheet}
                className="flex cursor-pointer items-center gap-1.5 rounded-none border border-emerald-500/40 bg-[#002855] px-3 py-1.5 text-xs font-bold text-emerald-400 shadow-xs transition hover:bg-[#001f42]"
              >
                <span>Export Table</span>
              </button>
            </div>
          </div>

          {/* Formula Bar */}
          <div className="flex items-center gap-2 border border-slate-300 bg-slate-100 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800">
            <span className="min-w-12 border border-slate-300 bg-white px-2 py-0.5 text-center font-bold text-slate-700 shadow-2xs dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300">
              {selectedCoordLabel}
            </span>
            <span className="select-none text-sm font-bold italic text-slate-400">fx</span>
            <input
              type="text"
              value={selectedCellValue}
              readOnly={!editMode}
              onChange={(e) => updateCell(selectedCell.row, selectedCell.col, e.target.value)}
              placeholder="Select any cell to inspect or enable Edit Document to modify..."
              className="flex-1 rounded-none border border-slate-300 bg-white px-2 py-0.5 text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
            {editMode && (
              <span className="whitespace-nowrap text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                Editing
              </span>
            )}
          </div>

          {/* Grid Table */}
          <div className="max-h-[640px] overflow-auto border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="w-10 border-r border-slate-200 px-2 py-2 text-center font-mono text-[10px] text-slate-400 dark:border-slate-700">
                    #
                  </th>
                  {COLUMNS.map((col, cIdx) => (
                    <th
                      key={col}
                      className="border-r border-slate-200 px-2.5 py-2 text-[11px] uppercase tracking-wider dark:border-slate-700"
                    >
                      <span className="mr-1 font-mono text-[10px] text-slate-400">
                        {colLetter(cIdx)}
                      </span>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRowIndices.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length + 1} className="py-8 text-center text-slate-400">
                      No courses loaded for {activeProgramCode}.
                    </td>
                  </tr>
                ) : (
                  filteredRowIndices.map((rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-800/50">
                        {rIdx + 1}
                      </td>
                      {rows[rIdx].map((cellVal, cIdx) => {
                        const isSelected = selectedCell.row === rIdx && selectedCell.col === cIdx;
                        return (
                          <td
                            key={cIdx}
                            onClick={() => setSelectedCell({ row: rIdx, col: cIdx })}
                            className={cn(
                              'border-r border-slate-200 px-2.5 py-1.5 dark:border-slate-800',
                              isSelected && 'ring-2 ring-inset ring-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30',
                              cIdx === 0 && 'font-mono font-bold text-[#002855] dark:text-[#E5A823]',
                            )}
                          >
                            {editMode && isSelected ? (
                              <input
                                type="text"
                                value={cellVal}
                                autoFocus
                                onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                                className="w-full bg-transparent text-xs outline-none"
                              />
                            ) : (
                              cellVal
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
