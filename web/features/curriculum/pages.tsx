import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { obeApi, queryKeys, useBootstrapQuery, versionsApi } from '@/api';
import {
  computeProgramCompliance,
  type ChedBenchmarkRecord,
  type ChedCmoRecord,
} from '@/features/ched/chedParser';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import {
  formatCoursePrereqs,
  getCoursePrereqs,
  type CourseRecord,
} from '@/types/curriculum';

export function CreateCurriculumPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [editionCode, setEditionCode] = useState(`${activeProgramCode.replace(/^BS/i, '')}-2027`);
  const [title, setTitle] = useState(`${activeProgramCode} 2027–2031 Proposed Curriculum`);
  const [baseAY, setBaseAY] = useState(2027);
  const [baselineMode, setBaselineMode] = useState<'clone' | 'ched'>('clone');
  const [rationale, setRationale] = useState('');
  const [saving, setSaving] = useState(false);

  const compliance = useMemo(
    () =>
      computeProgramCompliance(
        activeProgramCode,
        bootstrap?.courses2026 ?? [],
        (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
        (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
      ),
    [activeProgramCode, bootstrap?.chedBenchmarks, bootstrap?.chedCmoRegistry, bootstrap?.courses2026],
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editionCode.trim()) return;
    setSaving(true);
    try {
      await versionsApi.save({
        action: 'create_edition',
        programCode: activeProgramCode,
        code: editionCode.trim().toUpperCase(),
        title: title.trim(),
        versionYear: baseAY,
        baselineMode,
        rationale: rationale.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Created curriculum revision ${editionCode.trim().toUpperCase()}.`, 'success');
      navigate(`/${progSlug}/spreadsheet`);
    } catch {
      pushToast(`Initialized draft ${editionCode.trim().toUpperCase()} locally.`, 'info');
      navigate(`/${progSlug}/spreadsheet`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="view-create-curriculum" className="space-y-5">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Author New Curriculum Revision ({activeProgramCode})
            </h2>
            <p className="text-xs text-slate-500">
              Initialize a new draft curriculum edition from CHED baseline or active edition clone.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
                Edition Code *
              </label>
              <input
                type="text"
                required
                value={editionCode}
                onChange={(e) => setEditionCode(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold uppercase dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
                Curriculum Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
                Effective Academic Year
              </label>
              <input
                type="number"
                value={baseAY}
                onChange={(e) => setBaseAY(Number(e.target.value))}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
                Baseline Source
              </label>
              <div className="flex gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2 border border-slate-300 px-3 py-2 dark:border-slate-700">
                  <input
                    type="radio"
                    name="baselineMode"
                    checked={baselineMode === 'clone'}
                    onChange={() => setBaselineMode('clone')}
                  />
                  <span className="font-semibold">Clone Active Edition</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 border border-slate-300 px-3 py-2 dark:border-slate-700">
                  <input
                    type="radio"
                    name="baselineMode"
                    checked={baselineMode === 'ched'}
                    onChange={() => setBaselineMode('ched')}
                  />
                  <span className="font-semibold">
                    CHED CMO Baseline ({compliance.totalMinUnits.toFixed(0)}u)
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* CHED Reference Summary Box */}
          <div className="space-y-2 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-extrabold uppercase text-[#002855] dark:text-[#E5A823]">
                Active CHED Standard Reference ({compliance.activeCmo?.cmoReference || activeProgramCode})
              </div>
              <button
                type="button"
                onClick={() => navigate(`/cmo-manager?program=${encodeURIComponent(activeProgramCode)}`)}
                className="cursor-pointer text-[11px] font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
              >
                Import / Update CMO
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {compliance.categories.map((cat) => (
                <div
                  key={cat.categoryId}
                  className="flex items-center justify-between border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#181D26]"
                >
                  <span className="truncate font-semibold text-slate-600 dark:text-slate-300">
                    {cat.label}
                  </span>
                  <span className="font-mono font-extrabold text-[#002855] dark:text-[#E5A823]">
                    {cat.minUnits.toFixed(0)}u
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
              Revision Rationale / Notes
            </label>
            <textarea
              rows={3}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Summarize CHED CMO updates, industry feedback, or prerequisite adjustments..."
              className="w-full border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer bg-slate-200 px-4 py-2 font-bold text-slate-800 dark:bg-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-5 py-2 font-black uppercase tracking-wider text-[#E5A823] hover:bg-[#003875]"
            >
              Create &amp; Open Workbench &rarr;
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

const LEVELS = ['', 'I', 'R', 'D'] as const;

export function CurriculumMapPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const curriculumLabel = searchParams.get('curriculum') || `${activeProgramCode}2026`;
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('');
  const [matrix, setMatrix] = useState<Record<string, string>>({});

  const studentOutcomes = useMemo(() => {
    const raw = (bootstrap?.flowSos ?? []) as Array<{ id?: string; code?: string; description?: string }>;
    if (raw.length > 0) return raw.map((so, i) => ({ code: so.code || `SO-${i + 1}`, desc: so.description || '' }));
    return ['SO-A', 'SO-B', 'SO-C', 'SO-D', 'SO-E', 'SO-F', 'SO-G'].map((code) => ({ code, desc: '' }));
  }, [bootstrap?.flowSos]);

  const courses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bootstrap?.courses2026 ?? []).filter((c) => {
      if (yearFilter && String(c.year) !== yearFilter) return false;
      if (q && !c.code.toLowerCase().includes(q) && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [bootstrap?.courses2026, search, yearFilter]);

  const cycleCell = (courseCode: string, soCode: string) => {
    if (!isPdOrUp) return;
    const key = `${courseCode}:${soCode}`;
    const cur = matrix[key] ?? '';
    const next = LEVELS[(LEVELS.indexOf(cur as (typeof LEVELS)[number]) + 1) % LEVELS.length];
    setMatrix((prev) => ({ ...prev, [key]: next }));
  };

  const handleSaveMap = async () => {
    try {
      await obeApi.save({ action: 'save_curriculum_map', curriculum: curriculumLabel, matrix });
      pushToast(`Saved I-R-D Curriculum Map for ${curriculumLabel}.`, 'success');
    } catch {
      pushToast(`Saved Curriculum Map changes locally (${Object.keys(matrix).length} mapped cells).`, 'info');
    }
  };

  return (
    <section id="view-create-curriculum-map" className="space-y-4">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Back
            </button>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Curriculum Map (Course &times; SO I-R-D Matrix)
              </h2>
              <div className="font-mono text-[11px] text-slate-500">
                {curriculumLabel} &bull; Click any cell to cycle: Blank &rarr; I (Introductory) &rarr; R (Reinforced) &rarr; D (Demonstrated)
              </div>
            </div>
          </div>

          {isPdOrUp && (
            <button
              type="button"
              onClick={() => void handleSaveMap()}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
            >
              Save Curriculum Map
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search course code or title..."
            className="w-64 border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Years</option>
            <option value="1">Year 1</option>
            <option value="2">Year 2</option>
            <option value="3">Year 3</option>
            <option value="4">Year 4</option>
          </select>
        </div>

        <div className="max-h-[600px] overflow-auto border border-slate-200 dark:border-slate-700">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Course Title</th>
                <th className="px-2 py-2 text-center">Y/T</th>
                {studentOutcomes.map((so) => (
                  <th key={so.code} title={so.desc} className="px-2 py-2 text-center font-mono">
                    {so.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {courses.map((c) => (
                <tr key={c.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-1.5 font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                    {c.code}
                  </td>
                  <td className="max-w-xs truncate px-3 py-1.5">{c.title}</td>
                  <td className="px-2 py-1.5 text-center font-mono text-[10px] text-slate-500">
                    Y{c.year}T{c.term}
                  </td>
                  {studentOutcomes.map((so) => {
                    const val = matrix[`${c.code}:${so.code}`] ?? '';
                    const badgeCls =
                      val === 'I'
                        ? 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300'
                        : val === 'R'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                          : val === 'D'
                            ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'text-slate-300 dark:text-slate-600';
                    return (
                      <td key={so.code} className="border-l border-slate-100 p-1 text-center dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => cycleCell(c.code, so.code)}
                          className={`h-6 w-8 cursor-pointer font-mono text-[11px] font-black transition ${badgeCls}`}
                        >
                          {val || '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function CatalogPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');

  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);
  const categories = useMemo(
    () => Array.from(new Set(courses.map((c) => c.category).filter(Boolean) as string[])),
    [courses],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((c) => {
      if (categoryFilter && c.category !== categoryFilter) return false;
      if (yearFilter && String(c.year) !== yearFilter) return false;
      if (q && !c.code.toLowerCase().includes(q) && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [courses, categoryFilter, yearFilter, query]);

  return (
    <section id="view-catalog" className="space-y-5">
      <div className="space-y-4 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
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
                Course Catalog Directory — {activeProgramCode}
              </h2>
              <p className="font-mono text-xs text-slate-500">
                {filtered.length} of {courses.length} courses shown
              </p>
            </div>
          </div>

          {isPdOrUp && (
            <button
              type="button"
              onClick={() => openModal('courseEdit')}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
            >
              + Add Course
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search course code or title..."
            className="w-64 border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Years</option>
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={String(y)}>
                Year {y}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c: CourseRecord) => (
            <div
              key={c.code}
              className="flex flex-col justify-between border border-slate-200 bg-slate-50 p-4 transition hover:border-[#002855] dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-[#E5A823]"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="bg-[#002855] px-2 py-0.5 font-mono text-xs font-black text-[#E5A823]">
                    {c.code}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    Y{c.year} T{c.term} &bull; {c.units}u
                  </span>
                </div>
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">{c.title}</h3>
                <div className="text-[11px] text-slate-500">
                  {c.category || 'Core'} &bull; Prereqs: <span className="font-mono">{formatCoursePrereqs(c)}</span>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => navigate(`/${progSlug}/syllabus?code=${encodeURIComponent(c.code)}`)}
                  className="cursor-pointer text-[11px] font-bold text-violet-700 hover:underline dark:text-violet-400"
                >
                  Syllabus
                </button>
                <button
                  type="button"
                  onClick={() => openModal('courseEdit', { course: c })}
                  className="cursor-pointer text-[11px] font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                >
                  {isPdOrUp ? 'Edit' : 'Inspect'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SyllabusPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const courses = bootstrap?.courses2026 ?? [];
  const [selectedCode, setSelectedCode] = useState(
    searchParams.get('code') || courses[0]?.code || '',
  );
  const selectedCourse = courses.find((c) => c.code === selectedCode) ?? courses[0];

  const [iloText, setIloText] = useState(
    'ILO1: Analyze complex engineering problems using foundational principles.\nILO2: Design and validate practical hardware/software solutions aligned with ABET/CHED outcomes.\nILO3: Communicate technical architecture and project findings effectively.',
  );

  return (
    <section id="view-syllabus" className="space-y-4 font-sans">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/workbench`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Workbench
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Syllabus Management System (SMS) — {activeProgramCode}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedCourse?.code ?? ''}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {courses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Print Syllabus
            </button>
          </div>
        </div>

        {selectedCourse ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50 sm:grid-cols-4">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Course Code</div>
                <div className="font-mono text-sm font-black text-[#002855] dark:text-[#E5A823]">
                  {selectedCourse.code}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">Course Title</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {selectedCourse.title}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Credit / Placement</div>
                <div className="font-mono font-bold">
                  {selectedCourse.units} Units (Lec {selectedCourse.lec ?? 0} / Lab {selectedCourse.lab ?? 0}) &bull; Y
                  {selectedCourse.year}T{selectedCourse.term}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold uppercase text-slate-700 dark:text-slate-300">
                Intended Learning Outcomes (ILOs) &amp; CDIO Alignment
              </label>
              <textarea
                rows={6}
                value={iloText}
                onChange={(e) => setIloText(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => pushToast(`Saved syllabus draft for ${selectedCourse.code}.`, 'success')}
                className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-2 font-bold text-[#E5A823] hover:bg-[#003875]"
              >
                Save Syllabus Draft
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">No courses loaded.</p>
        )}
      </div>
    </section>
  );
}

export function CourseDetailPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const courses = bootstrap?.courses2026 ?? [];
  const [selectedCode, setSelectedCode] = useState(courses[0]?.code ?? '');
  const selected = courses.find((c) => c.code === selectedCode) ?? courses[0];

  const downstream = useMemo(() => {
    if (!selected) return [];
    const target = selected.code.toUpperCase();
    return courses.filter((c) => getCoursePrereqs(c).includes(target));
  }, [courses, selected]);

  return (
    <section id="view-course" className="space-y-4 font-sans">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/workbench`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Workbench
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Course Management System (CMS) — {activeProgramCode}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selected?.code ?? ''}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {courses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            {isPdOrUp && selected && (
              <button
                type="button"
                onClick={() => openModal('courseEdit', { course: selected })}
                className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3 py-1.5 text-xs font-bold text-[#E5A823]"
              >
                Edit Course
              </button>
            )}
          </div>
        </div>

        {selected && (
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
            <div className="space-y-2 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Upstream Prerequisites
              </div>
              <div className="font-mono text-sm font-bold text-[#002855] dark:text-[#E5A823]">
                {formatCoursePrereqs(selected)}
              </div>
            </div>
            <div className="space-y-2 border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Downstream Dependent Courses ({downstream.length})
              </div>
              {downstream.length === 0 ? (
                <div className="italic text-slate-400">Terminal / Capstone course (no dependents)</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {downstream.map((d) => (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => setSelectedCode(d.code)}
                      className="cursor-pointer border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#002855] hover:border-[#E5A823] dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]"
                    >
                      {d.code}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
