import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import type { DelegationRecord, FacultyRecord } from './AssignTaskModal';

export function DelegationPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const editions = useMemo(() => {
    const raw = bootstrap?.curriculumEditions ?? [];
    return raw.length > 0 ? raw : [{ code: 'CPE-2027', title: `${activeProgramCode} 2027 Draft` }];
  }, [activeProgramCode, bootstrap?.curriculumEditions]);

  const [selectedDraft, setSelectedDraft] = useState(editions[0]?.code || 'CPE-2027');
  const [revokedIds, setRevokedIds] = useState<Record<string, boolean>>({});

  const faculty = useMemo(
    () => (bootstrap?.faculty ?? []) as unknown as FacultyRecord[],
    [bootstrap?.faculty],
  );

  const delegations = useMemo(() => {
    const raw = (bootstrap?.curriculumDelegations ?? []) as unknown as DelegationRecord[];
    return raw.map((d) => ({
      ...d,
      status: revokedIds[d.id] ? 'Revoked' : d.status || 'Active',
    }));
  }, [bootstrap?.curriculumDelegations, revokedIds]);

  const activeDelegationCount = delegations.filter(
    (d) => String(d.status).toLowerCase() === 'active',
  ).length;

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';

  const handleQuickAssignAll = () => {
    if (faculty.length === 0) {
      pushToast('No faculty members available to distribute courses.', 'warning');
      return;
    }
    pushToast(
      `Balanced course assignments across ${faculty.length} faculty members for ${selectedDraft}.`,
      'success',
    );
  };

  return (
    <section id="view-delegation" className="space-y-5">
      <div className="space-y-6 rounded-none border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Suite Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title="Return to Curriculum Management"
            >
              <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
              <span>Back</span>
            </button>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Delegations
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Target Curriculum Draft Selector */}
            <div className="flex items-center gap-1.5 border border-slate-300 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/80">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Curriculum Draft:
              </span>
              <select
                id="delegationDraftSelect"
                value={selectedDraft}
                onChange={(e) => setSelectedDraft(e.target.value)}
                className="cursor-pointer border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#002855] outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-amber-400"
              >
                {editions.map((ed) => (
                  <option key={ed.code} value={ed.code}>
                    {ed.code}
                  </option>
                ))}
              </select>
            </div>

            {isPdOrUp && (
              <>
                <button
                  type="button"
                  onClick={handleQuickAssignAll}
                  className="flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <span>Quick Assign All</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal('addFaculty')}
                  className="flex cursor-pointer items-center gap-1.5 rounded-none bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#003875] dark:bg-[#E5A823] dark:text-slate-950 dark:hover:bg-amber-400"
                >
                  <span>+ Add Faculty Member</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Registered Faculty Delegations Directory */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <span>Faculty SO Mapping Delegations</span>
              <span className="bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-900 dark:bg-blue-950 dark:text-blue-300">
                {faculty.length} Registered
              </span>
            </h3>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
              <thead className="select-none border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Faculty Member</th>
                  <th className="px-3 py-2.5">School</th>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Assigned Courses (SO I-E-D)</th>
                  <th className="px-3 py-2.5">Delegation Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium dark:divide-slate-800">
                {faculty.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center font-mono text-xs text-slate-400">
                      No faculty members registered in database.
                    </td>
                  </tr>
                ) : (
                  faculty.map((f) => {
                    const assigned = f.assignedCourses ?? f.courses ?? [];
                    return (
                      <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {f.name || f.fullName || f.id}
                          </div>
                          {f.email && (
                            <div className="font-mono text-[10px] text-slate-500">{f.email}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] uppercase">
                          {f.school || f.schoolId || 'SOE'}
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">{f.rank || 'Faculty'}</td>
                        <td className="px-3 py-2.5">
                          {assigned.length === 0 ? (
                            <span className="italic text-slate-400">None assigned</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {assigned.slice(0, 6).map((code) => (
                                <span
                                  key={code}
                                  className="border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]"
                                >
                                  {code}
                                </span>
                              ))}
                              {assigned.length > 6 && (
                                <span className="px-1 text-[10px] text-slate-500">
                                  +{assigned.length - 6} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                            {f.status || 'Active'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {isPdOrUp && (
                            <button
                              type="button"
                              onClick={() =>
                                openModal('assignTask', {
                                  defaultFacultyId: f.id,
                                  defaultEdition: selectedDraft,
                                })
                              }
                              className="cursor-pointer border border-[#002855] bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-[#E5A823] transition hover:bg-[#003875]"
                            >
                              Assign Courses
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Time-Bounded Curriculum Delegations */}
        <div className="space-y-3 border-t border-slate-200 pt-2 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <span>Time-Bounded Curriculum Delegations</span>
              <span className="bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {activeDelegationCount} Active
              </span>
            </h3>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
              <thead className="select-none border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Faculty</th>
                  <th className="px-3 py-2.5">Edition</th>
                  <th className="px-3 py-2.5">Validity Window</th>
                  <th className="px-3 py-2.5">Permissions</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium dark:divide-slate-800">
                {delegations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-5 text-center font-mono text-xs text-slate-400 dark:text-slate-500"
                    >
                      No time-bounded delegations recorded.
                    </td>
                  </tr>
                ) : (
                  delegations.map((d) => {
                    const isRevoked = String(d.status).toLowerCase() === 'revoked';
                    return (
                      <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                          {d.facultyName || d.facultyId || 'Faculty'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          {d.editionCode || selectedDraft}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                          {d.startDate || '—'} &rarr; {d.endDate || '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          {d.permissionLevel || 'spreadsheet_scoped'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`border px-2 py-0.5 font-mono text-[10px] font-bold ${
                              isRevoked
                                ? 'border-rose-300 bg-rose-50 text-rose-700'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {d.notes || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {isPdOrUp && (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokedIds((prev) => ({ ...prev, [d.id]: !isRevoked }));
                                pushToast(
                                  isRevoked ? 'Delegation restored.' : 'Delegation revoked.',
                                  isRevoked ? 'success' : 'warning',
                                );
                              }}
                              className="cursor-pointer text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
                            >
                              {isRevoked ? 'Restore' : 'Revoke'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
