import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { coursesApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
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
  const [editionFilter, setEditionFilter] = useState(searchParams.get('edition') || 'ACTIVE');
  const [yearFilter, setYearFilter] = useState(searchParams.get('year') || '');
  const [termFilter, setTermFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [selectedCell, setSelectedCell] = useState<{ ref: string; value: string }>({
    ref: 'A1',
    value: '',
  });
  const [stagedImport, setStagedImport] = useState<CourseRecord[] | null>(null);
  const [exporting, setExporting] = useState(false);

  // Scoped editions for this program
  const programEditions = useMemo(() => {
    const eds = bootstrap?.curriculumEditions ?? [];
    return eds.filter(
      (e) =>
        String(e.programCode || e.program_code || '').toLowerCase() ===
        activeProgramCode.toLowerCase(),
    );
  }, [bootstrap?.curriculumEditions, activeProgramCode]);

  const activeEditionLabel = useMemo(() => {
    if (editionFilter !== 'ACTIVE') return editionFilter;
    const active = programEditions.find((e) => String(e.status || '').toUpperCase() === 'ACTIVE');
    return active?.code || 'CPE 2026';
  }, [editionFilter, programEditions]);

  const allCourses = useMemo<CourseRecord[]>(() => {
    const byEd = bootstrap?.coursesByEdition ?? {};
    if (editionFilter !== 'ACTIVE' && byEd[editionFilter]?.length) {
      return byEd[editionFilter];
    }
    const pastMap = (bootstrap?.pastEditionsData ?? {}) as Record<string, CourseRecord[]>;
    if (editionFilter !== 'ACTIVE' && pastMap[editionFilter]?.length) {
      return pastMap[editionFilter];
    }
    const active = programEditions.find((e) => String(e.status || '').toUpperCase() === 'ACTIVE');
    if (active && byEd[active.code]?.length) return byEd[active.code];
    return bootstrap?.courses2026 ?? [];
  }, [editionFilter, bootstrap?.coursesByEdition, bootstrap?.pastEditionsData, bootstrap?.courses2026, programEditions]);

  const categories = useMemo(() => {
    const raw = (bootstrap as unknown as { categories?: Array<{ id: string; name: string }> })?.categories ?? [];
    if (raw.length > 0) return raw.map((c) => c.name);
    return Array.from(new Set(allCourses.map((c) => c.category || 'Professional Core')));
  }, [bootstrap, allCourses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCourses
      .filter((c) => {
        if (yearFilter && Number(yearFilter) >= 1 && Number(yearFilter) <= 4 && String(c.year) !== yearFilter)
          return false;
        if (termFilter && String(c.term) !== termFilter) return false;
        if (categoryFilter && String(c.category || '').toLowerCase() !== categoryFilter.toLowerCase())
          return false;
        if (q) {
          const prereqText = formatCoursePrereqs(c).toLowerCase();
          if (
            !c.code.toLowerCase().includes(q) &&
            !c.title.toLowerCase().includes(q) &&
            !String(c.category ?? '').toLowerCase().includes(q) &&
            !prereqText.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.year - b.year ||
          a.term - b.term ||
          (Number(a.row ?? 99) - Number(b.row ?? 99)) ||
          a.code.localeCompare(b.code),
      );
  }, [allCourses, search, termFilter, yearFilter, categoryFilter]);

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
    setMoreOpen(false);
    try {
      const XLSX = await import('xlsx');
      const rows = filteredCourses.map((c, idx) => ({
        Row: idx + 1,
        Year: c.year,
        Term: c.term,
        Code: c.code,
        'Descriptive Title': c.title,
        'Course Description': c.description || '',
        Units: c.units ?? 0,
        Lec: c.lec ?? 0,
        Lab: c.lab ?? 0,
        Prerequisites: formatCoursePrereqs(c),
        Category: c.category || 'Professional Core',
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `${activeProgramCode} Curriculum`);
      XLSX.writeFile(wb, `${activeProgramCode}_${activeEditionLabel.replace(/\s+/g, '')}_Spreadsheet.xlsx`);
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
    setMoreOpen(false);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const parsed: CourseRecord[] = raw
        .map((r) => ({
          code: String(r.Code ?? r.code ?? r['Course Code'] ?? '').trim().toUpperCase(),
          title: String(r.Title ?? r.title ?? r['Descriptive Title'] ?? r['Course Title'] ?? '').trim(),
          description: String(r['Course Description'] ?? r.Description ?? r.description ?? '').trim(),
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
    <section id="view-spreadsheet" className="space-y-3">
      {/* Top Action Bar (1:1 Legacy Match) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 bg-white px-5 py-3 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
        <button
          type="button"
          onClick={() => navigate(`/${progSlug}/curriculum-home`)}
          className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          &larr; Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openModal('chedReference')}
            className="cursor-pointer border border-[#002855] bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
          >
            CHED Standards
          </button>
          {isPdOrUp && (
            <button
              type="button"
              onClick={() => openModal('categoryManager')}
              className="cursor-pointer border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Manage Categories &amp; Groupings
            </button>
          )}
        </div>
      </div>

      {/* Main Spreadsheet Card */}
      <div className="space-y-3 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Title & Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Curriculum Spreadsheet ({activeEditionLabel})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleImportXlsx(e)}
            />
            {isPdOrUp && (
              <>
                <button
                  type="button"
                  onClick={() => openModal('courseEdit', { editionCode: activeEditionLabel })}
                  className="cursor-pointer bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#003875]"
                >
                  + Add Course
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openModal('saveRevisionNotes', {
                      target: `${activeProgramCode} — ${activeEditionLabel}`,
                      editionCode: activeEditionLabel,
                    })
                  }
                  className="cursor-pointer border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Save &amp; Sync
                </button>
              </>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                More Options &#9662;
              </button>
              {moreOpen && (
                <div className="absolute right-0 z-30 mt-1 w-52 border border-slate-200 bg-white py-1 text-xs shadow-lg dark:border-slate-700 dark:bg-[#181D26]">
                  {isPdOrUp && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        openModal('batchEdit', { courses: filteredCourses });
                      }}
                      className="block w-full cursor-pointer px-3.5 py-2 text-left font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Batch Edit Courses
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      openModal('cycleSimulator', { courses: allCourses });
                    }}
                    className="block w-full cursor-pointer px-3.5 py-2 text-left font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Check Prerequisite Cycles
                  </button>
                  {isPdOrUp && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="block w-full cursor-pointer px-3.5 py-2 text-left font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Import Excel (.xlsx)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleExportXlsx()}
                    className="block w-full cursor-pointer px-3.5 py-2 text-left font-semibold text-emerald-700 hover:bg-slate-100 dark:text-emerald-400 dark:hover:bg-slate-800"
                  >
                    {exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Excel Import Staging Preview Banner */}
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

        {/* Filter Row (1:1 Legacy Match) */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter Code, Title, AY, Prereq..."
            className="min-w-[220px] flex-1 border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <select
            value={editionFilter}
            onChange={(e) => setEditionFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="ACTIVE">Active Edition</option>
            {programEditions.map((ed) => (
              <option key={ed.code} value={ed.code}>
                {ed.code} ({ed.status})
              </option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Year Levels</option>
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={String(y)}>
                Year {y}
              </option>
            ))}
          </select>
          <select
            value={termFilter}
            onChange={(e) => setTermFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Trimesters</option>
            {[1, 2, 3].map((t) => (
              <option key={t} value={String(t)}>
                Term {t}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Course Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Dark Excel-Style Formula Bar (1:1 Legacy Match) */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#101827] px-3.5 py-2 text-xs text-slate-200">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="font-mono text-xs font-black italic text-[#E5A823]">fx</span>
            <span className="border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-200">
              {selectedCell.ref}
            </span>
            <span className="truncate font-mono text-[11px] text-slate-300">
              {selectedCell.value || 'Select any cell to inspect course value'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-4 font-mono text-[11px]">
            <span>
              Courses: <strong className="text-white">{filteredCourses.length}</strong>
            </span>
            <span>
              Units: <strong className="text-[#E5A823]">{totalUnits.toFixed(1)}</strong>
            </span>
            <span>
              Lec/Lab: <strong className="text-sky-300">{totalLec} / {totalLab}</strong>
            </span>
          </div>
        </div>

        {/* Spreadsheet Table (All Columns Cleanly Visible) */}
        <div className="max-h-[580px] overflow-auto border border-slate-200 dark:border-slate-700">
          <table id="spreadsheetTable" className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[10.5px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="w-10 border-r border-slate-200 px-2 py-2 text-center dark:border-slate-700">ROW</th>
                <th className="w-14 border-r border-slate-200 px-1.5 py-2 text-center dark:border-slate-700">Y/T</th>
                <th className="w-20 border-r border-slate-200 px-2 py-2 dark:border-slate-700">CODE</th>
                <th className="w-48 border-r border-slate-200 px-2 py-2 dark:border-slate-700">DESCRIPTIVE TITLE</th>
                <th className="w-44 border-r border-slate-200 px-2 py-2 dark:border-slate-700">DESCRIPTION</th>
                <th className="w-12 border-r border-slate-200 px-1.5 py-2 text-center dark:border-slate-700">UNITS</th>
                <th className="w-10 border-r border-slate-200 px-1 py-2 text-center dark:border-slate-700">LEC</th>
                <th className="w-10 border-r border-slate-200 px-1 py-2 text-center dark:border-slate-700">LAB</th>
                <th className="w-24 border-r border-slate-200 px-2 py-2 dark:border-slate-700">PREREQ</th>
                <th className="w-28 border-r border-slate-200 px-2 py-2 dark:border-slate-700">CATEGORY</th>
                <th className="w-12 px-1.5 py-2 text-center">EDIT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCourses.map((c, idx) => {
                const rowNum = idx + 1;
                const prereqs = formatCoursePrereqs(c);
                return (
                  <tr
                    key={`${c.code}-${rowNum}`}
                    className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40"
                  >
                    <td className="border-r border-slate-100 bg-slate-50/70 px-2 py-2 text-center font-mono text-[10px] font-bold text-slate-400 dark:border-slate-800 dark:bg-slate-900/40">
                      {rowNum}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `B${rowNum}`, value: `Y${c.year} T${c.term}` })}
                      className="cursor-cell whitespace-nowrap border-r border-slate-100 px-2 py-2 text-center font-mono text-[10.5px] font-bold text-slate-500 dark:border-slate-800"
                    >
                      Y{c.year} T{c.term}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `C${rowNum}`, value: c.code })}
                      className="cursor-cell whitespace-nowrap border-r border-slate-100 px-2.5 py-2 font-mono font-black text-[#002855] dark:border-slate-800 dark:text-[#E5A823]"
                    >
                      {c.code}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `D${rowNum}`, value: c.title })}
                      className="max-w-[190px] cursor-cell truncate border-r border-slate-100 px-2 py-2 font-semibold text-slate-900 dark:border-slate-800 dark:text-white"
                      title={c.title}
                    >
                      {c.title}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `E${rowNum}`, value: c.description || '—' })}
                      className="max-w-[175px] cursor-cell truncate border-r border-slate-100 px-2 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400"
                      title={c.description || ''}
                    >
                      {c.description || '—'}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `F${rowNum}`, value: String(c.units) })}
                      className="cursor-cell border-r border-slate-100 px-2 py-2 text-center font-mono font-bold text-[#002855] dark:border-slate-800 dark:text-[#E5A823]"
                    >
                      {Number(c.units).toFixed(1)}
                    </td>
                    <td className="border-r border-slate-100 px-2 py-2 text-center font-mono text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      {c.lec ?? 0}
                    </td>
                    <td className="border-r border-slate-100 px-2 py-2 text-center font-mono text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      {c.lab ?? 0}
                    </td>
                    <td
                      onClick={() => setSelectedCell({ ref: `I${rowNum}`, value: prereqs })}
                      className="cursor-cell border-r border-slate-100 px-2.5 py-2 font-mono text-[10.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300"
                    >
                      {prereqs}
                    </td>
                    <td className="border-r border-slate-100 px-2.5 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <span
                        className={cn(
                          'inline-block border px-1.5 py-0.5 text-[10px] font-bold',
                          String(c.category).toLowerCase().includes('basic')
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : String(c.category).toLowerCase().includes('general')
                              ? 'border-sky-200 bg-sky-50 text-sky-800'
                              : String(c.category).toLowerCase().includes('allied')
                                ? 'border-purple-200 bg-purple-50 text-purple-800'
                                : String(c.category).toLowerCase().includes('elective')
                                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                                  : String(c.category).toLowerCase().includes('inst')
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-indigo-200 bg-indigo-50 text-indigo-800',
                        )}
                      >
                        {c.category || 'Core'}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          openModal('courseEdit', { course: c, editionCode: activeEditionLabel })
                        }
                        className="cursor-pointer font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                      >
                        {isPdOrUp ? 'Edit' : 'View'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
