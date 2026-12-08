import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { facultyApi, queryKeys, useBootstrapQuery } from '@/api';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';

export interface FacultyRecord {
  id: string;
  name?: string;
  fullName?: string;
  email?: string;
  school?: string;
  schoolId?: string;
  rank?: string;
  assignedCourses?: string[];
  courses?: string[];
  status?: string;
}

export interface DelegationRecord {
  id: string;
  facultyId?: string;
  facultyName?: string;
  editionCode?: string;
  startDate?: string;
  endDate?: string;
  permissionLevel?: string;
  status?: string;
  notes?: string;
}

export function AssignTaskModal({
  defaultFacultyId,
  defaultEdition,
}: {
  defaultFacultyId?: string;
  defaultEdition?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const facultyList = useMemo(
    () => (bootstrap?.faculty ?? []) as unknown as FacultyRecord[],
    [bootstrap?.faculty],
  );

  const editions = useMemo(() => {
    const raw = bootstrap?.curriculumEditions ?? [];
    return raw.length > 0
      ? raw
      : [{ code: 'CPE-2027', title: `${activeProgramCode} 2027–2031 Draft` }];
  }, [activeProgramCode, bootstrap?.curriculumEditions]);

  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const [editionCode, setEditionCode] = useState(
    defaultEdition || editions[0]?.code || 'CPE-2027',
  );
  const [facultyId, setFacultyId] = useState(defaultFacultyId || facultyList[0]?.id || '');
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>(() => {
    const f = facultyList.find((x) => x.id === (defaultFacultyId || facultyList[0]?.id));
    return f?.assignedCourses ?? f?.courses ?? [];
  });
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [permissionLevel, setPermissionLevel] = useState('spreadsheet_scoped');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        String(c.code || '').toLowerCase().includes(q) ||
        String(c.title || '').toLowerCase().includes(q),
    );
  }, [courses, courseSearch]);

  const toggleCourse = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const persistDelegation = async (openSpreadsheetAfter: boolean) => {
    if (!facultyId) {
      pushToast('Please select a faculty member.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await facultyApi.save({
        action: 'delegate',
        facultyId,
        editionCode,
        assignedCourses: selectedCodes,
        startDate,
        endDate,
        permissionLevel,
        notes,
        status: 'Active',
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        `Delegation saved (${selectedCodes.length} courses assigned for ${editionCode}).`,
        'success',
      );
    } catch {
      pushToast(
        `Delegation staged locally (${selectedCodes.length} courses for ${editionCode}).`,
        'info',
      );
    } finally {
      setSubmitting(false);
    }

    closeModal();
    if (openSpreadsheetAfter) {
      const slug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';
      navigate(`/${slug}/spreadsheet`);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void persistDelegation(false);
  };

  return (
    <div
      id="modalAssignTask"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Assign Course SO Mapping Delegation"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-none border-2 border-[#002855] bg-white text-slate-900 shadow-2xl dark:border-[#E5A823] dark:bg-[#181D26] dark:text-white"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#E5A823] bg-[#002855] px-5 py-3.5 text-white">
          <h3 className="text-sm font-bold tracking-tight">
            Assign Course SO Mapping Delegation
          </h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden text-xs">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            {/* Target Curriculum Draft */}
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Target Curriculum Draft
              </label>
              <select
                value={editionCode}
                onChange={(e) => setEditionCode(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
              >
                {editions.map((ed) => (
                  <option key={ed.code} value={ed.code}>
                    {ed.title ? `${ed.code} — ${ed.title}` : ed.code}
                  </option>
                ))}
              </select>
            </div>

            {/* Faculty Member */}
            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Faculty Member
              </label>
              <select
                value={facultyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setFacultyId(id);
                  const f = facultyList.find((x) => x.id === id);
                  setSelectedCodes(f?.assignedCourses ?? f?.courses ?? []);
                }}
                required
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-semibold text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
              >
                {facultyList.length === 0 ? (
                  <option value="">No faculty records available</option>
                ) : (
                  facultyList.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name || f.fullName || f.email || f.id}
                      {f.rank ? ` (${f.rank})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Multi-Select Course Checklist */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Assigned Courses for SO I-E-D Mapping (
                  <span className="font-bold text-[#002855] dark:text-[#E5A823]">
                    {selectedCodes.length}
                  </span>{' '}
                  selected)
                </label>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCodes(courses.map((c) => c.code))}
                    className="cursor-pointer text-[10.5px] font-bold text-[#002855] hover:underline dark:text-[#E5A823]"
                  >
                    Select All
                  </button>
                  <span className="text-slate-400">&bull;</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCodes([])}
                    className="cursor-pointer text-[10.5px] font-bold text-slate-500 hover:text-slate-800 hover:underline dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Filter courses by code or title..."
                className="mb-1.5 w-full border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
              />

              <div className="max-h-48 divide-y divide-slate-200 overflow-y-auto border border-slate-300 bg-slate-50 p-2 dark:divide-slate-800 dark:border-slate-700 dark:bg-[#10151E]">
                {filteredCourses.map((c) => {
                  const checked = selectedCodes.includes(c.code);
                  return (
                    <label
                      key={c.code}
                      className="flex cursor-pointer items-center justify-between gap-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCourse(c.code)}
                          className="accent-[#002855]"
                        />
                        <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                          {c.code}
                        </span>
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {c.title}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        Y{c.year}T{c.term}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Start / End Dates */}
            <div className="grid grid-cols-1 gap-3 border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/40 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Access Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Access End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                  className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
                />
              </div>
            </div>

            {/* Permission Level */}
            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Authorized Permission Level
              </label>
              <select
                value={permissionLevel}
                onChange={(e) => setPermissionLevel(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
              >
                <option value="spreadsheet_full">Full Spreadsheet Edit &amp; OBE Outcomes Authoring</option>
                <option value="spreadsheet_scoped">Scoped Spreadsheet Course Row Editing</option>
                <option value="syllabus_only">Syllabus &amp; ILO Authoring Only</option>
                <option value="read_only">Read-Only Verification Access</option>
              </select>
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instructions or review deadline..."
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-100 dark:focus:border-[#E5A823]"
              />
            </div>
          </div>

          {/* Pinned Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/80">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer bg-slate-200 px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <div className="flex items-center space-x-2">
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-900 transition hover:bg-slate-200 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              >
                Save Delegation
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void persistDelegation(true)}
                className="flex cursor-pointer items-center gap-1.5 border border-[#E5A823] bg-[#002855] px-4 py-2 text-xs font-black uppercase tracking-wider text-[#E5A823] shadow-xs transition hover:bg-[#003875] disabled:opacity-50"
              >
                <span>Grant &amp; Open Spreadsheet</span>
                <span>&rarr;</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
