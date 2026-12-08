import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useAuthStore } from '@/store';
import type { DelegationRecord, FacultyRecord } from '@/features/delegation/AssignTaskModal';

export function FacultyHomeView({ programCode }: { programCode: string }) {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const user = useAuthStore((s) => s.user);
  const progSlug = PROGRAM_TO_SLUG[programCode] ?? programCode.toLowerCase();

  const facultyList = (bootstrap?.faculty ?? []) as unknown as FacultyRecord[];
  const me = facultyList.find(
    (f) => f.email?.toLowerCase() === user?.email?.toLowerCase(),
  );
  const assignedCourses = me?.assignedCourses ?? me?.courses ?? [];

  const delegations = ((bootstrap?.curriculumDelegations ?? []) as unknown as DelegationRecord[])
    .filter((d) => String(d.status ?? 'Active').toLowerCase() === 'active');

  return (
    <div id="homeFacultyWorkerView" className="space-y-4">
      {/* Supervisor Callout Line */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-purple-400 bg-purple-950 p-4 text-purple-100 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center bg-purple-800 text-[10px] font-bold text-white">
              FM
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-purple-200">
              Faculty Member Workbench
            </h3>
          </div>
          <p className="text-xs text-purple-200">
            Program Director &mdash; <strong className="text-white">{programCode}</strong> &bull;{' '}
            <strong>{user?.schoolName || 'School of Engineering'}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate(`/${progSlug}/spreadsheet`)}
          className="cursor-pointer border border-amber-500 bg-[#E5A823] px-3.5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 shadow-sm transition hover:bg-amber-400"
        >
          Open Spreadsheet &rarr;
        </button>
      </div>

      {/* Faculty Assigned Tasks Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 border border-slate-300 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-[#131923] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-700">
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
              Assigned Tasks
            </h4>
            <span className="border border-purple-200 bg-purple-50 px-2 py-0.5 font-mono text-[10px] font-bold text-purple-800">
              {delegations.length} Tasks
            </span>
          </div>
          <div className="space-y-2.5">
            {delegations.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No active delegation tasks assigned.
              </p>
            ) : (
              delegations.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {d.editionCode || programCode} — {d.permissionLevel || 'SO Mapping'}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {d.startDate || 'Active'} &rarr; {d.endDate || 'Open'}
                      {d.notes ? ` • ${d.notes}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/${progSlug}/spreadsheet`)}
                    className="cursor-pointer bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-[#E5A823]"
                  >
                    Open
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-3 border border-slate-300 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-[#131923]">
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-700">
              <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
                Assigned Delegation Load
              </h4>
              <span className="bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                {assignedCourses.length} Courses
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
              {assignedCourses.length === 0 ? (
                <span className="text-slate-400">No individual course codes scoped yet.</span>
              ) : (
                assignedCourses.map((code) => (
                  <span
                    key={code}
                    className="border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]"
                  >
                    {code}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
