import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { BannerPatternSvg } from '@/features/schools/BannerPatternSvg';
import {
  getBannerGradient,
  resolveProgramTheme,
  resolveSchoolTheme,
} from '@/features/schools/bannerThemes';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useThemeStore, useToastStore } from '@/store';
import type { ProgramRecord } from '@/types/school';

interface ApprovalRequestRecord {
  id: string;
  curriculumCode?: string;
  target?: string;
  programCode?: string;
  status?: string;
  notes?: string;
  remarks?: string;
  reviewedBy?: string;
}

export function ExdProgramsView({ schoolId }: { schoolId: string }) {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin, isExdOrUp } = usePermissions();
  const setActiveProgram = useNavigationStore((s) => s.setActiveProgram);
  const openModal = useModalStore((s) => s.openModal);
  const themeMode = useThemeStore((s) => s.theme);
  const pushToast = useToastStore((s) => s.pushToast);

  const [decisionOverrides, setDecisionOverrides] = useState<
    Record<string, { status: string; remarks: string }>
  >({});

  const school = useMemo(() => {
    const list = bootstrap?.schools ?? [];
    return (
      list.find((s) => s.id.toLowerCase() === schoolId.toLowerCase()) ??
      list[0] ?? {
        id: 'soe',
        name: 'Engineering',
        bannerTitle: 'SCHOOL OF',
        fullName: 'School of Engineering',
        color: '#FF6B00',
        programs: [{ code: 'BSCpE', name: 'Bachelor of Science in Computer Engineering', schoolId: 'soe' }],
      }
    );
  }, [bootstrap?.schools, schoolId]);

  const schoolTheme = resolveSchoolTheme(school.id, school.color);

  const programs = useMemo<ProgramRecord[]>(() => {
    return (school.programs ?? [])
      .map((p) =>
        typeof p === 'string'
          ? { code: p, name: p, schoolId: school.id }
          : { ...p, schoolId: p.schoolId ?? school.id },
      )
      .filter((p) => !p.archived);
  }, [school]);

  const approvals = useMemo(() => {
    const raw = (bootstrap?.approvalRequests ?? []) as unknown as ApprovalRequestRecord[];
    return raw.map((r) => {
      const ov = decisionOverrides[r.id];
      return ov ? { ...r, status: ov.status, remarks: ov.remarks } : r;
    });
  }, [bootstrap?.approvalRequests, decisionOverrides]);

  const pendingApprovals = approvals.filter(
    (a) => !['approved', 'returned', 'rejected'].includes(String(a.status ?? 'pending').toLowerCase()),
  );
  const historyApprovals = approvals.filter((a) =>
    ['approved', 'returned', 'rejected'].includes(String(a.status ?? '').toLowerCase()),
  );

  const openProgram = (progCode: string, view = 'workbench') => {
    setActiveProgram(progCode);
    const slug = PROGRAM_TO_SLUG[progCode] ?? progCode.toLowerCase();
    navigate(`/${slug}/${view}`);
  };

  const handleDecision = (req: ApprovalRequestRecord, status: 'Approved' | 'Returned') => {
    setDecisionOverrides((prev) => ({
      ...prev,
      [req.id]: {
        status,
        remarks:
          status === 'Approved'
            ? 'Approved by Executive Director'
            : 'Returned to Program Director for revision',
      },
    }));
    pushToast(`Proposal ${req.curriculumCode || req.id} marked as ${status}.`, status === 'Approved' ? 'success' : 'warning');
  };

  const defaultProgSlug = PROGRAM_TO_SLUG[programs[0]?.code ?? 'BSCpE'] ?? 'cpe';

  return (
    <div id="homeExdProgramsView" className="space-y-6 font-sans">
      {/* 1. EXD PANORAMIC SCHOOL BANNER */}
      <div className="flex flex-col items-stretch gap-4 md:flex-row">
        <div
          id="exdRightBannerBox"
          className="group relative flex min-h-[140px] flex-1 items-center justify-between overflow-hidden border border-slate-200 border-l-4 bg-white p-0 shadow-sm dark:border-slate-700 dark:bg-[#0D131F]"
          style={{ borderLeftColor: schoolTheme.accent }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-20 dark:opacity-35">
            <BannerPatternSvg theme={schoolTheme} />
          </div>
          <div className="relative z-10 space-y-2.5 p-6">
            {isAdmin && (
              <div>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="group/back inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#002855] shadow-xs transition hover:bg-slate-100 dark:border-amber-500/50 dark:bg-[#10151E] dark:text-amber-300 dark:hover:bg-[#182232]"
                >
                  <span className="transition-transform group-hover/back:-translate-x-0.5">
                    &larr;
                  </span>
                  <span>Back to All Academic Schools</span>
                </button>
              </div>
            )}
            <div className="apc-banner-kicker">
              <span>{school.bannerTitle || 'SCHOOL OF'}</span>
              <span className="opacity-50">&bull;</span>
              <span>EXECUTIVE DIRECTORATE</span>
            </div>
            <h2 className="flex items-center gap-2 text-2xl font-black uppercase tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              <span>{school.fullName || `School of ${school.name}`}</span>
            </h2>
          </div>
        </div>
      </div>

      {/* 2. EXECUTIVE APPROVALS INBOX */}
      <div id="exdApprovalInboxContainer">
        <div className="border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Executive Approvals
              </h3>
              <span className="bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                {pendingApprovals.length} Pending
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/cmo-manager')}
                className="cursor-pointer text-xs font-semibold text-[#002855] hover:underline dark:text-amber-400"
              >
                CMO Manager &rarr;
              </button>
              <button
                type="button"
                onClick={() => navigate(`/${defaultProgSlug}/versioning-history`)}
                className="cursor-pointer text-xs font-semibold text-[#002855] hover:underline dark:text-amber-400"
              >
                Version Archive &rarr;
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-mono text-[10px] font-bold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">ID</th>
                  <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">Curriculum</th>
                  <th className="border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Status</th>
                  <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">Notes</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingApprovals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-5 text-center font-mono text-xs text-slate-400">
                      No pending curriculum approval proposals for this school.
                    </td>
                  </tr>
                ) : (
                  pendingApprovals.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="border-r border-slate-200 px-3 py-2 font-mono text-[11px] dark:border-slate-800">
                        {req.id}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-2 font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                        {req.curriculumCode || req.target || req.programCode || 'Proposal'}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">
                        <span className="border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                          {req.status || 'Pending'}
                        </span>
                      </td>
                      <td className="border-r border-slate-200 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                        {req.notes || 'Submitted for executive sign-off'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecision(req, 'Approved')}
                            className="cursor-pointer bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(req, 'Returned')}
                            className="cursor-pointer border border-rose-300 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            Return
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {historyApprovals.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Approval History
              </h4>
              <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-mono text-[10px] font-bold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Request</th>
                      <th className="px-3 py-2">Target</th>
                      <th className="px-3 py-2 text-center">Outcome</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {historyApprovals.map((h) => (
                      <tr key={h.id}>
                        <td className="px-3 py-2 font-mono text-[11px]">{h.id}</td>
                        <td className="px-3 py-2 font-bold">{h.curriculumCode || h.target}</td>
                        <td className="px-3 py-2 text-center font-mono text-[10px] font-bold">
                          {h.status}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">
                          {h.remarks || h.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. PROGRAMS OFFERED & PROGRAM DIRECTORS GRID */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Programs Offered and Program Directors:
          </h2>
        </div>

        <div
          id="exdDegreeProgramsGrid"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {programs.map((prog) => {
            const pTheme = resolveProgramTheme(prog.code, school.id, prog.color);
            return (
              <div
                key={prog.code}
                onClick={() => openProgram(prog.code, 'workbench')}
                className="program-card group relative flex cursor-pointer flex-col justify-between overflow-hidden border border-slate-200 bg-white shadow-md transition hover:-translate-y-0.5 hover:border-[#E5A823] hover:shadow-xl dark:border-slate-700/80 dark:bg-[#181D26]"
              >
                <div
                  className="relative flex h-28 flex-col items-center justify-center overflow-hidden p-3 text-center"
                  style={{ background: getBannerGradient(pTheme, themeMode === 'dark') }}
                >
                  <BannerPatternSvg theme={pTheme} />
                  <div className="relative z-10">
                    <div
                      className="font-mono text-2xl font-black tracking-wider drop-shadow"
                      style={{ color: pTheme.accent }}
                    >
                      {prog.code}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] font-bold text-slate-100">
                      {prog.name}
                    </div>
                  </div>
                </div>

                <div className="h-0.5 w-full" style={{ backgroundColor: pTheme.accent }} />

                <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Program Director:
                      </label>
                      <div className="border border-slate-200 bg-slate-50 p-2 text-xs font-medium text-slate-900 dark:border-slate-700/70 dark:bg-[#10151E] dark:text-white">
                        {prog.director || `${prog.code} Program Director`}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openProgram(prog.code, 'flowchart');
                        }}
                        className="cursor-pointer border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-[#002855] hover:text-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-200 dark:hover:border-[#E5A823]"
                      >
                        Flowchart
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openProgram(prog.code, 'spreadsheet');
                        }}
                        className="cursor-pointer border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-[#002855] hover:text-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-200 dark:hover:border-[#E5A823]"
                      >
                        Spreadsheet
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[11px] font-bold text-[#002855] group-hover:underline dark:text-[#E5A823]">
                      Open Workbench &rarr;
                    </span>
                    {isExdOrUp && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openModal('editProgram', { program: prog, schoolId: school.id });
                        }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-[#002855] dark:border-slate-700 dark:bg-[#10151E] dark:text-slate-300 dark:hover:text-[#E5A823]"
                        title={`Edit ${prog.code}`}
                        aria-label={`Edit ${prog.code}`}
                      >
                        <svg
                          aria-hidden="true"
                          className="h-4 w-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isExdOrUp && (
            <button
              type="button"
              onClick={() => openModal('addProgram', { defaultSchoolId: school.id })}
              className="program-card group flex min-h-[320px] cursor-pointer select-none flex-col items-center justify-center border-2 border-dashed border-slate-300 bg-white p-8 text-center shadow-md transition-all duration-200 hover:-translate-y-1 hover:border-[#E5A823] hover:bg-slate-50 hover:shadow-xl dark:border-slate-700 dark:bg-[#181D26]/60 dark:hover:bg-[#181D26]"
            >
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-2xl font-light text-slate-400 transition group-hover:border-[#E5A823] group-hover:bg-[#E5A823]/10 group-hover:text-[#E5A823] dark:border-slate-700 dark:bg-[#10151E]">
                +
              </div>
              <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-slate-800 group-hover:text-[#002855] dark:text-slate-200 dark:group-hover:text-white">
                Add Degree Program
              </h3>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
