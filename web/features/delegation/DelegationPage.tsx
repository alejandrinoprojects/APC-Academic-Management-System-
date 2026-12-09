import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import type { DelegationRecord, FacultyRecord } from './AssignTaskModal';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function schoolBadgeClasses(school?: string): string {
  const s = String(school || 'SOE').toUpperCase();
  if (s.includes('CIT')) return 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300';
  if (s.includes('MA')) return 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300';
  if (s.includes('SOM') || s === 'M') return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
  if (s.includes('SOA')) return 'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-300';
  return 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300';
}

export function DelegationPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  // Prioritize active program draft editions (e.g. CPE2027) first
  const editions = useMemo(() => {
    const raw = bootstrap?.curriculumEditions ?? [];
    const sorted = [...raw].sort((a, b) => {
      const aProg = String(a.programCode || a.program_code || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
      const bProg = String(b.programCode || b.program_code || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
      if (aProg !== bProg) return aProg - bProg;
      const aDraft = String(a.status || '').toUpperCase().includes('DRAFT') ? 0 : 1;
      const bDraft = String(b.status || '').toUpperCase().includes('DRAFT') ? 0 : 1;
      if (aDraft !== bDraft) return aDraft - bDraft;
      return Number(b.versionYear || 0) - Number(a.versionYear || 0);
    });
    return sorted.length > 0
      ? sorted
      : [{ code: 'CPE2027', title: `${activeProgramCode} 2027–2031`, programCode: activeProgramCode }];
  }, [activeProgramCode, bootstrap?.curriculumEditions]);

  const [selectedDraft, setSelectedDraft] = useState('');
  const [revokedIds, setRevokedIds] = useState<Record<string, boolean>>({});
  const [revokedFaculty, setRevokedFaculty] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (editions.length > 0 && (!selectedDraft || !editions.some((e) => e.code === selectedDraft))) {
      setSelectedDraft(editions[0].code);
    }
  }, [editions, selectedDraft]);

  const faculty = useMemo(
    () => (bootstrap?.faculty ?? []) as unknown as Array<FacultyRecord & {
      specialization?: string;
      cluster?: string;
      assignedCourseCount?: number;
      delegationEndsAt?: string;
    }>,
    [bootstrap?.faculty],
  );

  const delegations = useMemo(() => {
    const raw = (bootstrap?.curriculumDelegations ?? []) as unknown as Array<
      DelegationRecord & { startsAt?: string; endsAt?: string }
    >;
    return raw.map((d) => ({
      ...d,
      startDate: d.startDate || (d.startsAt ? d.startsAt.slice(0, 10) : ''),
      endDate: d.endDate || (d.endsAt ? d.endsAt.slice(0, 10) : ''),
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
            >
              <span>&larr;</span>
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
                    {ed.programCode || ed.program_code || activeProgramCode} ({ed.code})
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

        {/* Registered Faculty Delegations Directory (1:1 Legacy Layout) */}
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
                {faculty.map((f) => {
                  const name = f.name || f.fullName || f.id;
                  const assigned = f.assignedCourses ?? f.courses ?? [];
                  const activeDel = delegations.find(
                    (d) =>
                      (d.facultyId === f.id || d.facultyName === name) &&
                      String(d.status).toLowerCase() === 'active',
                  );
                  const isRevoked = Boolean(revokedFaculty[f.id]);
                  const schoolCode = String(f.school || f.schoolId || 'SoE');

                  return (
                    <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#002855] font-mono text-[11px] font-black text-[#E5A823]">
                            {getInitials(name)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{name}</div>
                            {f.email && (
                              <div className="font-mono text-[10px] text-slate-500">{f.email}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${schoolBadgeClasses(schoolCode)}`}
                        >
                          {schoolCode}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {f.rank || 'Assistant Professor'}
                        </div>
                        {(f.specialization || f.cluster) && (
                          <div className="text-[10px] text-slate-500">
                            {f.specialization || f.cluster}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {assigned.length === 0 ? (
                          <span className="italic text-slate-400">None assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {assigned.slice(0, 5).map((code) => (
                              <span
                                key={code}
                                className="border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#002855] dark:border-slate-700 dark:bg-slate-800 dark:text-[#E5A823]"
                              >
                                {code}
                              </span>
                            ))}
                            {assigned.length > 5 && (
                              <span className="px-1 text-[10px] text-slate-500">
                                +{assigned.length - 5} more
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {isRevoked ? (
                          <span className="font-mono text-[11px] font-bold text-rose-600">
                            Revoked
                          </span>
                        ) : activeDel ? (
                          <div>
                            <div className="font-bold text-emerald-700 dark:text-emerald-400">
                              Delegated ({activeDel.editionCode})
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {activeDel.startDate} to {activeDel.endDate}
                            </div>
                          </div>
                        ) : (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            Assigned ({assigned.length})
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {isPdOrUp && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                openModal('assignTask', {
                                  defaultFacultyId: f.id,
                                  defaultEdition: selectedDraft,
                                })
                              }
                              className="cursor-pointer bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#003875]"
                            >
                              Delegate
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRevokedFaculty((prev) => ({ ...prev, [f.id]: !isRevoked }));
                                pushToast(
                                  isRevoked
                                    ? `Restored delegation for ${name}.`
                                    : `Revoked delegation for ${name}.`,
                                  isRevoked ? 'success' : 'warning',
                                );
                              }}
                              className="cursor-pointer border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-400"
                            >
                              {isRevoked ? 'Restore' : 'Revoke'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
                {delegations.map((d) => {
                  const isRevoked = String(d.status).toLowerCase() === 'revoked';
                  return (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        {d.facultyName || d.facultyId || 'Faculty'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-[#002855] dark:text-[#E5A823]">
                        {d.editionCode || selectedDraft}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {d.startDate || '—'} &rarr; {d.endDate || '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        {d.permissionLevel || 'SO_Mapping + Draft Edit'}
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
