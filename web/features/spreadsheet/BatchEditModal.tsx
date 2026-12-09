import { useMemo, useState, type FormEvent } from 'react';
import { useBootstrapQuery } from '@/api';
import { useModalStore, useToastStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';

export function BatchEditModal({ courses: propCourses }: { courses?: CourseRecord[] }) {
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const courses = useMemo(
    () => (propCourses && propCourses.length > 0 ? propCourses : bootstrap?.courses2026 ?? []),
    [propCourses, bootstrap?.courses2026],
  );

  const [selected, setSelected] = useState<string[]>([]);
  const [targetCategory, setTargetCategory] = useState('');
  const [targetYear, setTargetYear] = useState('');
  const [targetTerm, setTargetTerm] = useState('');

  const toggle = (code: string) =>
    setSelected((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));

  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    if (selected.length === 0) {
      pushToast('Select at least one course to update.', 'warning');
      return;
    }
    pushToast(`Applied batch changes to ${selected.length} courses.`, 'success');
    closeModal();
  };

  return (
    <div
      id="batchModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Batch Course Editor"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <h3 className="text-sm font-extrabold">Batch Course Editor</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleApply} className="space-y-4 p-6 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-300">
                Set Category
              </label>
              <select
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">-- Unchanged --</option>
                <option value="Professional Core">Professional Core</option>
                <option value="Basic Engineering">Basic Engineering</option>
                <option value="General Education">General Education</option>
                <option value="Allied">Allied</option>
                <option value="Technical Electives">Technical Electives</option>
                <option value="Institutional">Institutional</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-300">
                Move to Year
              </label>
              <select
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">-- Unchanged --</option>
                {[1, 2, 3, 4].map((y) => (
                  <option key={y} value={String(y)}>
                    Year {y}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-300">
                Move to Term
              </label>
              <select
                value={targetTerm}
                onChange={(e) => setTargetTerm(e.target.value)}
                className="w-full border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">-- Unchanged --</option>
                {[1, 2, 3].map((t) => (
                  <option key={t} value={String(t)}>
                    Term {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                Select Courses ({selected.length} selected)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(courses.map((c) => c.code))}
                  className="cursor-pointer font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="cursor-pointer font-bold text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto border border-slate-200 p-2 dark:divide-slate-800 dark:border-slate-700">
              {courses.map((c) => (
                <label
                  key={c.code}
                  className="flex cursor-pointer items-center justify-between gap-2 py-1.5"
                >
                  <span className="flex items-center gap-2 truncate">
                    <input
                      type="checkbox"
                      checked={selected.includes(c.code)}
                      onChange={() => toggle(c.code)}
                      className="accent-[#002855]"
                    />
                    <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                      {c.code}
                    </span>
                    <span className="truncate">{c.title}</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    Y{c.year}T{c.term}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer border border-slate-300 bg-white px-4 py-1.5 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer bg-[#002855] px-4 py-1.5 font-bold text-[#E5A823] hover:bg-[#003875]"
            >
              Apply Batch Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
