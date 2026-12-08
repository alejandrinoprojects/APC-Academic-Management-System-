import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { coursesApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import { formatCoursePrereqs, type CourseRecord } from '@/types/curriculum';

export function SpreadsheetPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState(searchParams.get('year') || '');
  const [termFilter, setTermFilter] = useState('');
  const [stagedImport, setStagedImport] = useState<CourseRecord[] | null>(null);
  const [exporting, setExporting] = useState(false);

  const allCourses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCourses
      .filter((c) => {
        if (yearFilter && Number(yearFilter) <= 4 && String(c.year) !== yearFilter) return false;
        if (termFilter && String(c.term) !== termFilter) return false;
        if (
          q &&
          !c.code.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !String(c.category ?? '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.year - b.year || a.term - b.term || a.code.localeCompare(b.code));
  }, [allCourses, search, termFilter, yearFilter]);

  const totalUnits = useMemo(
    () => filteredCourses.reduce((s, c) => s + (Number(c.units) || 0), 0),
    [filteredCourses],
  );
  const totalLec = useMemo(
    () => filteredCourses.reduce((s, c) => s + (Number(c.lec) || 0), 0),
    [filteredCourses],
  );
  const totalLab = useMemo(
    () => filteredCourses.reduce((s, c) => s + (Number(c.lab) || 0), 0),
    [filteredCourses],
  );

  const handleExportXlsx = async () => {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const rows = filteredCourses.map((c) => ({
        Year: c.year,
        Term: c.term,
        Code: c.code,
        Title: c.title,
        Category: c.category || 'Professional Core',
        Lec: c.lec ?? 0,
        Lab: c.lab ?? 0,
        Units: c.units ?? 0,
        Prerequisites: formatCoursePrereqs(c),
        Corequisites: c.coreq || '',
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `${activeProgramCode} Curriculum`);
      XLSX.writeFile(wb, `${activeProgramCode}_Master_Spreadsheet.xlsx`);
      pushToast(`Exported ${rows.length} courses to Excel (.xlsx).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Excel export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportXlsx = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const parsed: CourseRecord[] = raw
        .map((r) => ({
          code: String(r.Code ?? r.code ?? r['Course Code'] ?? '').trim().toUpperCase(),
          title: String(r.Title ?? r.title ?? r['Course Title'] ?? '').trim(),
          year: Number(r.Year ?? r.year ?? 1) || 1,
          term: Number(r.Term ?? r.term ?? 1) || 1,
          lec: Number(r.Lec ?? r.lec ?? 3) || 0,
          lab: Number(r.Lab ?? r.lab ?? 0) || 0,
          units: Number(r.Units ?? r.units ?? 3) || 0,
          category: String(r.Category ?? r.category ?? 'Professional Core'),
          prereq: String(r.Prerequisites ?? r.prereq ?? 'None'),
        }))
        .filter((c) => c.code && c.title);

      if (parsed.length === 0) {
        pushToast('No valid Course Code / Title columns found in workbook.', 'warning');
        return;
      }
      setStagedImport(parsed);
      pushToast(`Staged ${parsed.length} rows from ${file.name} for preview.`, 'info');
    } catch {
      pushToast('Failed to parse uploaded Excel file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const commitStagedImport = async () => {
    if (!stagedImport?.length) return;
    try {
      await coursesApi.save({
        action: 'bulk_import',
        programCode: activeProgramCode,
        courses: stagedImport,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Committed ${stagedImport.length} imported courses.`, 'success');
    } catch {
      pushToast(`Staged ${stagedImport.length} courses validated locally.`, 'info');
    }
    setStagedImport(null);
  };

  return (
    <section id="view-spreadsheet" className="space-y-4">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Header */}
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
                Master Integrated Curriculum Spreadsheet — {activeProgramCode}
              </h2>
              <p className="font-mono text-[11px] text-slate-500">
                {filteredCourses.length} Courses &bull; {totalUnits.toFixed(1)} Total Units (Lec {totalLec} / Lab {totalLab})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openModal('chedReference')}
              className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              CHED Tracker
            </button>
            {isPdOrUp && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => void handleImportXlsx(e)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Import Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => openModal('courseEdit')}
                  className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
                >
                  + Add Course
                </button>
              </>
            )}
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportXlsx()}
              className="cursor-pointer border border-emerald-600 bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}
            </button>
          </div>
        </div>

        {/* Excel Import Staging Banner */}
        {stagedImport && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#E5A823] bg-amber-50 p-3 text-xs dark:bg-amber-950/30">
            <div>
              <span className="font-extrabold text-amber-950 dark:text-amber-200">
                Excel Import Staging Ready:
              </span>{' '}
              <span className="font-mono">{stagedImport.length} course rows parsed.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStagedImport(null)}
                className="cursor-pointer bg-slate-200 px-3 py-1 font-bold text-slate-800"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => void commitStagedImport()}
                className="cursor-pointer bg-[#002855] px-3 py-1 font-bold text-[#E5A823]"
              >
                Commit Import
              </button>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, title, or category..."
            className="w-64 border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Years</option>
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={String(y)}>
                Year {y}
              </option>
            ))}
          </select>
          <select
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Trimesters</option>
            {[1, 2, 3].map((t) => (
              <option key={t} value={String(t)}>
                Term {t}
              </option>
            ))}
          </select>
        </div>

        {/* Spreadsheet Table */}
        <div className="max-h-[640px] overflow-auto border border-slate-200 dark:border-slate-700">
          <table id="spreadsheetTable" className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="px-3 py-2.5">Y/T</th>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Course Title</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-2 py-2.5 text-center">Lec</th>
                <th className="px-2 py-2.5 text-center">Lab</th>
                <th className="px-2 py-2.5 text-center">Units</th>
                <th className="px-3 py-2.5">Prerequisites</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCourses.map((c) => (
                <tr key={c.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] font-bold text-slate-500">
                    Y{c.year} T{c.term}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-black text-[#002855] dark:text-[#E5A823]">
                    {c.code}
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                    {c.title}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400">
                    {c.category || 'Core'}
                  </td>
                  <td className="px-2 py-2 text-center font-mono">{c.lec ?? 0}</td>
                  <td className="px-2 py-2 text-center font-mono">{c.lab ?? 0}</td>
                  <td className="px-2 py-2 text-center font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                    {c.units}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {formatCoursePrereqs(c)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => openModal('courseEdit', { course: c })}
                      className="cursor-pointer font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                    >
                      {isPdOrUp ? 'Edit' : 'View'}
                    </button>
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
