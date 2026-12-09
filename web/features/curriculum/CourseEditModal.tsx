import { useMemo, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { coursesApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import {
  getCourseCoreqs,
  getCoursePrereqs,
  type CourseRecord,
} from '@/types/curriculum';

export function detectPrereqCycle(
  courses: CourseRecord[],
  candidateCode: string,
  candidatePrereqs: string[],
): string[] | null {
  const adj = new Map<string, string[]>();
  for (const c of courses) {
    const code = c.code.toUpperCase();
    adj.set(code, getCoursePrereqs(c));
  }
  const target = candidateCode.trim().toUpperCase();
  adj.set(
    target,
    candidatePrereqs.map((s) => s.trim().toUpperCase()).filter(Boolean),
  );

  const visited = new Set<string>();
  const stack: string[] = [];
  const inStack = new Set<string>();

  function dfs(node: string): string[] | null {
    visited.add(node);
    inStack.add(node);
    stack.push(node);
    for (const dep of adj.get(node) ?? []) {
      if (!adj.has(dep)) continue;
      if (!visited.has(dep)) {
        const res = dfs(dep);
        if (res) return res;
      } else if (inStack.has(dep)) {
        const startIdx = stack.indexOf(dep);
        return [...stack.slice(startIdx), dep];
      }
    }
    stack.pop();
    inStack.delete(node);
    return null;
  }

  return dfs(target);
}

interface RequisiteEntry {
  code: string;
  kind: 'hard' | 'coreq' | 'soft';
}

export function CourseEditModal({
  course,
  editionCode = 'CPE2026',
}: {
  course?: CourseRecord;
  editionCode?: string;
}) {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const isCreate = !course;
  const readOnly = !isPdOrUp;
  const allCourses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const [code, setCode] = useState(course?.code ?? '');
  const [title, setTitle] = useState(course?.title ?? '');
  const [category, setCategory] = useState(course?.category ?? 'Professional Core');
  const [year, setYear] = useState(Number(course?.year ?? 1));
  const [term, setTerm] = useState(Number(course?.term ?? 1));
  const [row, setRow] = useState(Number(course?.row ?? 1));
  const [lec, setLec] = useState(Number(course?.lec ?? 3));
  const [lab, setLab] = useState(Number(course?.lab ?? 0));
  const [autoCalcUnits, setAutoCalcUnits] = useState(true);
  const [units, setUnits] = useState(Number(course?.units ?? 3));

  const [requisites, setRequisites] = useState<RequisiteEntry[]>(() => {
    if (!course) return [];
    const hard = getCoursePrereqs(course).map((c) => ({ code: c, kind: 'hard' as const }));
    const co = getCourseCoreqs(course).map((c) => ({ code: c, kind: 'coreq' as const }));
    const rawSoft = (course as unknown as { softPrereqs?: string[] }).softPrereqs ?? [];
    const soft = rawSoft.map((c) => ({ code: String(c).toUpperCase(), kind: 'soft' as const }));
    return [...hard, ...co, ...soft];
  });
  const [selectedReqCode, setSelectedReqCode] = useState('');
  const [selectedReqKind, setSelectedReqKind] = useState<'hard' | 'coreq' | 'soft'>('hard');
  const [saving, setSaving] = useState(false);

  const hardPrereqs = useMemo(
    () => requisites.filter((r) => r.kind === 'hard').map((r) => r.code),
    [requisites],
  );
  const coreqCodes = useMemo(
    () => requisites.filter((r) => r.kind === 'coreq').map((r) => r.code),
    [requisites],
  );
  const softCodes = useMemo(
    () => requisites.filter((r) => r.kind === 'soft').map((r) => r.code),
    [requisites],
  );

  const cyclePath = useMemo(() => {
    if (!code.trim()) return null;
    return detectPrereqCycle(allCourses, code, hardPrereqs);
  }, [allCourses, code, hardPrereqs]);

  const handleAddRequisite = () => {
    if (!selectedReqCode) return;
    if (selectedReqCode.toUpperCase() === code.trim().toUpperCase()) {
      pushToast('A course cannot be a prerequisite of itself.', 'warning');
      return;
    }
    if (requisites.some((r) => r.code === selectedReqCode && r.kind === selectedReqKind)) {
      return;
    }
    setRequisites((prev) => [...prev, { code: selectedReqCode, kind: selectedReqKind }]);
    setSelectedReqCode('');
  };

  const handleRemoveRequisite = (reqCode: string, kind: RequisiteEntry['kind']) => {
    setRequisites((prev) => prev.filter((r) => !(r.code === reqCode && r.kind === kind)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!code.trim() || !title.trim()) {
      pushToast('Course code and title are required.', 'warning');
      return;
    }
    if (cyclePath) {
      pushToast(`Cannot save: circular prerequisite detected (${cyclePath.join(' → ')}).`, 'error');
      return;
    }

    setSaving(true);
    try {
      await coursesApi.save({
        edition: editionCode,
        programCode: activeProgramCode,
        code: code.trim().toUpperCase(),
        title: title.trim(),
        category,
        year,
        term,
        row,
        lec,
        lab,
        units,
        prereqs: hardPrereqs,
        coreqs: coreqCodes,
        softPrereqs: softCodes,
        prereq: hardPrereqs.join(', ') || 'None',
        coreq: coreqCodes.join(', '),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        isCreate
          ? `Added course ${code.trim().toUpperCase()}.`
          : `Updated course ${code.trim().toUpperCase()}.`,
        'success',
      );
      closeModal();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save course.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!course || readOnly) return;
    setSaving(true);
    try {
      await coursesApi.remove(editionCode, course.code);
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Removed course ${course.code}.`, 'warning');
      closeModal();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete course.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const availableCourses = useMemo(
    () =>
      allCourses
        .filter((c) => c.code.toUpperCase() !== code.trim().toUpperCase())
        .sort((a, b) => a.year - b.year || a.term - b.term || a.code.localeCompare(b.code)),
    [allCourses, code],
  );

  return (
    <div
      id="courseEditModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isCreate ? 'Add Curricular Course' : `Edit Course: ${course.code}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-none border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        {/* Header (1:1 Legacy Match: 07_course_edit_legacy.png) */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-700 dark:bg-[#131923]">
          <div className="flex items-center space-x-3">
            <div className="flex h-8 min-w-12 items-center justify-center border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs font-extrabold tracking-wider text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]">
              {code.trim().toUpperCase() || activeProgramCode}
            </div>
            <h3 className="text-sm font-extrabold leading-tight text-slate-900 dark:text-white">
              {isCreate ? 'Add Curricular Course' : `Edit Course: ${course.code}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-2xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
            {/* Live Cycle Detection Banner */}
            <div
              className={`flex items-center justify-between border p-3 ${
                cyclePath
                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900'
              }`}
            >
              <div>
                <span className="block font-bold leading-tight">
                  {cyclePath ? 'Circular Prerequisite Conflict Detected' : 'No prerequisite conflicts'}
                </span>
                <span className="text-[11px] opacity-85">
                  {cyclePath
                    ? `Cycle path: ${cyclePath.join(' → ')}`
                    : 'No circular prerequisites detected. Flowchart progression is valid.'}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 font-mono text-[10.5px] font-bold ${
                  cyclePath ? 'bg-rose-200 text-rose-900' : 'bg-emerald-200 text-emerald-900'
                }`}
              >
                {cyclePath ? 'CYCLE ERROR' : '0 CONFLICTS'}
              </span>
            </div>

            {/* Section 1: Identification & Academic Cluster */}
            <div className="space-y-3 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-[#E5A823]">
                1. Course Identification &amp; Academic Cluster
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Course Code *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={readOnly || !isCreate}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold uppercase text-slate-900 outline-none focus:border-[#002855] disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Descriptive Course Title *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={readOnly}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900 outline-none focus:border-[#002855] disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Course Grouping *
                  </label>
                  <select
                    disabled={readOnly}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="Basic Engineering">Basic Engineering and Sciences</option>
                    <option value="Professional Core">Professional Core Courses</option>
                    <option value="General Education">General Education (GE)</option>
                    <option value="Allied">Allied Engineering Courses</option>
                    <option value="Technical Electives">Technical Electives / Cognates</option>
                    <option value="Institutional">Institutional Courses (PE / NSTP)</option>
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Year
                    </label>
                    <select
                      disabled={readOnly}
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                      className="w-full border border-slate-300 bg-white px-2 py-2 text-center font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {[1, 2, 3, 4].map((y) => (
                        <option key={y} value={y}>
                          Year {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Trimester
                    </label>
                    <select
                      disabled={readOnly}
                      value={term}
                      onChange={(e) => setTerm(Number(e.target.value))}
                      className="w-full border border-slate-300 bg-white px-2 py-2 text-center font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {[1, 2, 3].map((t) => (
                        <option key={t} value={t}>
                          Term {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Row (1&ndash;8)
                    </label>
                    <select
                      disabled={readOnly}
                      value={row}
                      onChange={(e) => setRow(Number(e.target.value))}
                      className="w-full border border-slate-300 bg-white px-2 py-2 text-center font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
                        <option key={r} value={r}>
                          Row {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Credit Units & Contact Hours Allocation (1:1 Legacy Cards) */}
            <div className="space-y-3 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-[#E5A823]">
                  2. Credit Units &amp; Contact Hours Allocation
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoCalcUnits}
                    disabled={readOnly}
                    onChange={(e) => {
                      setAutoCalcUnits(e.target.checked);
                      if (e.target.checked) setUnits(lec + Math.round(lab / 3));
                    }}
                    className="accent-[#002855]"
                  />
                  <span>Auto-calculate credit units</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col items-center border border-slate-200 bg-slate-50/60 p-3.5 text-center dark:border-slate-700 dark:bg-slate-900/60">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Lecture Units (Lec)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    step={1}
                    disabled={readOnly}
                    value={lec}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLec(v);
                      if (autoCalcUnits) setUnits(v + (lab > 0 ? Math.max(1, Math.round(lab / 3)) : 0));
                    }}
                    className="mt-2 w-20 border border-slate-300 bg-white px-2 py-1.5 text-center font-mono text-sm font-black dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <span className="mt-1.5 text-[10px] text-slate-400">1 hr/wk = 1 unit</span>
                </div>

                <div className="flex flex-col items-center border border-slate-200 bg-slate-50/60 p-3.5 text-center dark:border-slate-700 dark:bg-slate-900/60">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Laboratory Units (Lab)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    step={1}
                    disabled={readOnly}
                    value={lab}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLab(v);
                      if (autoCalcUnits) setUnits(lec + (v > 0 ? Math.max(1, Math.round(v / 3)) : 0));
                    }}
                    className="mt-2 w-20 border border-slate-300 bg-white px-2 py-1.5 text-center font-mono text-sm font-black dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <span className="mt-1.5 text-[10px] text-slate-400">3 hrs/wk = 1 unit</span>
                </div>

                <div className="flex flex-col items-center border border-[#E5A823] bg-amber-50/50 p-3.5 text-center dark:bg-amber-950/20">
                  <span className="text-[11px] font-bold text-slate-800 dark:text-[#E5A823]">
                    Total Credit Units
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    step={0.5}
                    disabled={readOnly}
                    value={units}
                    onChange={(e) => setUnits(Number(e.target.value))}
                    className="mt-2 w-20 border border-amber-300 bg-white px-2 py-1.5 text-center font-mono text-sm font-black text-[#002855] dark:border-amber-700 dark:bg-slate-900 dark:text-[#E5A823]"
                  />
                  <span className="mt-1.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                    = {units.toFixed(1)} Credit Units ({lec} Lec + {lab} Lab)
                  </span>
                </div>
              </div>
            </div>

            {/* Section 3: Prerequisites & Requisite Classification */}
            <div className="space-y-3 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/40">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-[#E5A823]">
                3. Prerequisites &amp; Requisite Classification
              </div>

              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Active Course Prerequisites:
              </div>
              <div className="min-h-10 border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/50">
                {requisites.length === 0 ? (
                  <span className="italic text-slate-400">No prerequisites (Entry level course)</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {requisites.map((r) => (
                      <span
                        key={`${r.kind}-${r.code}`}
                        className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] font-bold ${
                          r.kind === 'coreq'
                            ? 'border-orange-300 bg-orange-50 text-orange-800'
                            : r.kind === 'soft'
                              ? 'border-violet-300 bg-violet-50 text-violet-800'
                              : 'border-indigo-300 bg-indigo-50 text-indigo-900'
                        }`}
                      >
                        <span>
                          {r.code}{' '}
                          <span className="text-[9px] uppercase opacity-75">
                            ({r.kind === 'hard' ? 'Pre' : r.kind === 'coreq' ? 'Co' : 'Soft'})
                          </span>
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRequisite(r.code, r.kind)}
                            className="cursor-pointer font-black hover:text-rose-600"
                            aria-label={`Remove ${r.code}`}
                          >
                            &times;
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedReqCode}
                    onChange={(e) => setSelectedReqCode(e.target.value)}
                    className="min-w-[220px] flex-1 border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">-- Select an existing course to add as prerequisite --</option>
                    {availableCourses.map((c) => (
                      <option key={c.code} value={c.code.toUpperCase()}>
                        {c.code} &mdash; {c.title} (Y{c.year}T{c.term})
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedReqKind}
                    onChange={(e) =>
                      setSelectedReqKind(e.target.value as 'hard' | 'coreq' | 'soft')
                    }
                    className="border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="hard">Hard Prerequisite (Prior)</option>
                    <option value="coreq">Co-Requisite (Same Term)</option>
                    <option value="soft">Soft Requisite (Advisory)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddRequisite}
                    className="cursor-pointer bg-[#002855] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#003875]"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequisites([])}
                    className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-700 dark:bg-slate-900/80">
            <div>
              {!isCreate && !readOnly && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDelete()}
                  className="cursor-pointer border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900"
                >
                  Delete Course
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="cursor-pointer border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {readOnly ? 'Close' : 'Cancel'}
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  disabled={saving || Boolean(cyclePath)}
                  className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#003875] disabled:opacity-50"
                >
                  Save &amp; Apply to Curriculum
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
