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
  const [lec, setLec] = useState(Number(course?.lec ?? 3));
  const [lab, setLab] = useState(Number(course?.lab ?? 0));
  const [units, setUnits] = useState(Number(course?.units ?? 3));
  const [prereq, setPrereq] = useState(course ? getCoursePrereqs(course).join(', ') : '');
  const [coreq, setCoreq] = useState(course ? getCourseCoreqs(course).join(', ') : '');
  const [saving, setSaving] = useState(false);

  const cyclePath = useMemo(() => {
    if (!code.trim()) return null;
    const list = prereq
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== 'none');
    return detectPrereqCycle(allCourses, code, list);
  }, [allCourses, code, prereq]);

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
      const prereqsList = prereq
        .split(/[,;/]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && s !== 'NONE');
      const coreqsList = coreq
        .split(/[,;/]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && s !== 'NONE');
      await coursesApi.save({
        edition: editionCode,
        programCode: activeProgramCode,
        code: code.trim().toUpperCase(),
        title: title.trim(),
        category,
        year,
        term,
        lec,
        lab,
        units,
        prereqs: prereqsList,
        coreqs: coreqsList,
        prereq: prereqsList.join(', ') || 'None',
        coreq: coreqsList.join(', '),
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

  return (
    <div
      id="courseEditModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isCreate ? 'Add Curricular Course' : 'Edit Curricular Course'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-none border-2 border-[#002855] bg-white text-slate-900 shadow-2xl dark:border-[#E5A823] dark:bg-[#181D26] dark:text-white"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#E5A823] bg-[#002855] px-6 py-4 text-white">
          <div className="flex items-center space-x-3">
            <div className="flex h-8 min-w-10 items-center justify-center border border-slate-300 bg-slate-100 px-2.5 font-mono text-xs font-bold tracking-wider text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300">
              {code.trim().toUpperCase() || activeProgramCode}
            </div>
            <h3 className="text-sm font-bold leading-tight">
              {isCreate ? 'Add Curricular Course' : `Edit Curricular Course — ${course.code}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-2xl font-bold leading-none text-slate-400 hover:text-white"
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
              className={`flex items-center justify-between border p-3 shadow-xs ${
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
                    : 'DAG validation passed with zero circular dependencies.'}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 font-mono text-[11px] font-bold ${
                  cyclePath ? 'bg-rose-200 text-rose-900' : 'bg-emerald-200 text-emerald-900'
                }`}
              >
                {cyclePath ? 'CYCLE ERROR' : '0 CONFLICTS'}
              </span>
            </div>

            {readOnly && (
              <div className="flex items-center justify-between border border-amber-300 bg-amber-50 p-3 text-amber-900 shadow-xs">
                <div>
                  <span className="block font-bold">View-Only Course Mode</span>
                  <span className="text-[11px]">
                    Editing curriculum courses requires Program Director or Administrator role.
                  </span>
                </div>
                <span className="bg-amber-200 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-950">
                  READ-ONLY
                </span>
              </div>
            )}

            {/* Section 1: Identification */}
            <div className="space-y-3 border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="text-xs font-bold uppercase tracking-wider text-[#002855] dark:text-[#E5A823]">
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
                    placeholder="CPE101"
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold uppercase text-slate-900 shadow-xs outline-none focus:border-[#002855] disabled:opacity-65 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                    placeholder="Computer Engineering as a Discipline"
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900 shadow-xs outline-none focus:border-[#002855] disabled:opacity-65 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 shadow-xs outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="Basic Engineering">Basic Engineering and Sciences</option>
                    <option value="Professional Core">Professional Core Courses</option>
                    <option value="General Education">General Education (GE)</option>
                    <option value="Allied">Allied Engineering Courses</option>
                    <option value="Technical Electives">Technical Electives / Cognates</option>
                    <option value="Institutional">Institutional Courses (PE / NSTP)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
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
                </div>
              </div>
            </div>

            {/* Section 2: Credit Units & Prerequisites */}
            <div className="space-y-3 border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="text-xs font-bold uppercase tracking-wider text-[#002855] dark:text-[#E5A823]">
                2. Credit Load &amp; Prerequisite Wiring
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Lecture Units
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    step={0.5}
                    disabled={readOnly}
                    value={lec}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLec(v);
                      setUnits(v + lab);
                    }}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Lab Units
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    step={0.5}
                    disabled={readOnly}
                    value={lab}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLab(v);
                      setUnits(lec + v);
                    }}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Total Units
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    step={0.5}
                    disabled={readOnly}
                    value={units}
                    onChange={(e) => setUnits(Number(e.target.value))}
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold text-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-[#E5A823]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Prerequisites (comma-separated codes)
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={prereq}
                    onChange={(e) => setPrereq(e.target.value)}
                    placeholder="e.g. MATH101, PHYS101"
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Corequisites (optional)
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={coreq}
                    onChange={(e) => setCoreq(e.target.value)}
                    placeholder="e.g. CPE101L"
                    className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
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
                  className="cursor-pointer border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  Delete Course
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="cursor-pointer bg-slate-200 px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200"
              >
                {readOnly ? 'Close' : 'Cancel'}
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  disabled={saving || Boolean(cyclePath)}
                  className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-1.5 text-xs font-black uppercase tracking-wider text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
                >
                  {isCreate ? 'Add Course' : 'Save Course'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
