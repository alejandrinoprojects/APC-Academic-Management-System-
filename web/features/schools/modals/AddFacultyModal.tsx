import { useMemo, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { facultyApi, queryKeys, useBootstrapQuery } from '@/api';
import { useModalStore, useToastStore } from '@/store';

export function AddFacultyModal() {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const schools = (bootstrap?.schools ?? []).filter((s) => !s.archived);
  const courses = useMemo(() => bootstrap?.courses2026 ?? [], [bootstrap?.courses2026]);

  const [schoolId, setSchoolId] = useState(schools[0]?.id || 'soe');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [rank, setRank] = useState('Assistant Professor');
  const [cluster, setCluster] = useState('Hardware & Embedded Systems');
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSaving(true);
    try {
      await facultyApi.save({
        action: 'create',
        schoolId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        rank,
        cluster,
        assignedCourses: selectedCodes,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Registered faculty member ${name.trim()}.`, 'success');
      closeModal();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to register faculty member.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="modalAddFaculty"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Add Faculty Member"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-none border-2 border-[#002855] bg-white text-slate-900 shadow-2xl dark:border-[#E5A823] dark:bg-[#181D26] dark:text-white"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#E5A823] bg-[#002855] px-5 py-3.5 text-white">
          <h3 className="text-sm font-bold tracking-tight">Add Faculty Member</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden text-xs">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Academic School <span className="text-rose-500">*</span>
              </label>
              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                required
                className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2 font-medium text-slate-900 focus:border-[#002855] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#E5A823]"
              >
                {schools.length > 0 ? (
                  schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName || s.name}
                    </option>
                  ))
                ) : (
                  <option value="soe">School of Engineering (SoE)</option>
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Faculty Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2 font-medium text-slate-900 focus:border-[#002855] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#E5A823]"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Entra ID Account / Official Email <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-slate-900 focus:border-[#002855] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#E5A823]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Academic Rank
                </label>
                <select
                  value={rank}
                  onChange={(e) => setRank(e.target.value)}
                  className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2 font-medium text-slate-900 focus:border-[#002855] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Assistant Professor">Assistant Professor</option>
                  <option value="Associate Professor">Associate Professor</option>
                  <option value="Professor">Full Professor</option>
                  <option value="Senior Lecturer">Senior Lecturer</option>
                  <option value="Faculty Contributor">Faculty Contributor</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Assigned Cluster
                </label>
                <select
                  value={cluster}
                  onChange={(e) => setCluster(e.target.value)}
                  className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2 font-medium text-slate-900 focus:border-[#002855] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Hardware & Embedded Systems">Hardware &amp; Embedded Systems</option>
                  <option value="Computer Networks & Security">Computer Networks &amp; Security</option>
                  <option value="Software Systems & AI">Software Systems &amp; AI</option>
                  <option value="Signal Processing & Comms">Signal Processing &amp; Comms</option>
                  <option value="General Engineering">General Engineering</option>
                </select>
              </div>
            </div>

            {/* Course Scope Checklist */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Assigned Course Scope (
                  <span className="font-bold text-[#047857]">{selectedCodes.length}</span> selected)
                </label>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCodes(courses.map((c) => c.code))}
                    className="cursor-pointer text-[10.5px] font-bold text-[#047857] hover:underline"
                  >
                    Select All
                  </button>
                  <span className="text-slate-400">&bull;</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCodes([])}
                    className="cursor-pointer text-[10.5px] font-bold text-slate-500 hover:underline"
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
                className="mb-1.5 w-full rounded-none border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="max-h-44 divide-y divide-slate-200 overflow-y-auto border border-slate-300 bg-slate-50 p-2 dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                {filteredCourses.map((c) => (
                  <label
                    key={c.code}
                    className="flex cursor-pointer items-center justify-between gap-2 py-1.5"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        checked={selectedCodes.includes(c.code)}
                        onChange={() => toggleCourse(c.code)}
                        className="accent-[#047857]"
                      />
                      <span className="font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                        {c.code}
                      </span>
                      <span className="truncate text-slate-700 dark:text-slate-300">{c.title}</span>
                    </span>
                    <span className="shrink-0 bg-slate-200/80 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      Y{c.year}T{c.term}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/80">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer bg-slate-200 px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex cursor-pointer items-center gap-1.5 rounded-none bg-[#047857] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#065f46] disabled:opacity-50"
            >
              <span>+</span>
              <span>Register Faculty Member</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
