import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { BannerPatternSvg } from '@/features/schools/BannerPatternSvg';
import {
  getBannerBoxStyle,
  getBannerTextColors,
  resolveSchoolTheme,
} from '@/features/schools/bannerThemes';
import { usePermissions } from '@/hooks';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useThemeStore, useToastStore } from '@/store';
import type { ProgramRecord } from '@/types/school';

interface ApprovalRequestRecord {
  id: string;
  targetType?: string;
  editionCode?: string | null;
  curriculumMapId?: string | null;
  schoolId?: string;
  submittedByName?: string;
  submittedAt?: string;
  status?: string;
  reviewedByName?: string;
  reviewedAt?: string | null;
  submissionNotes?: string;
  reviewRemarks?: string;
}

function splitDegreeName(rawName: string): { prefix: string; title: string } {
  const m = rawName.match(
    /^(Bachelor of Science in|Bachelor of Arts in|Bachelor of|Associate in|Master of Science in|Master of)\s+(.+)$/i,
  );
  if (m) return { prefix: m[1], title: m[2] };
  return { prefix: 'Degree Program', title: rawName };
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
    Record<string, { status: string; reviewRemarks: string; reviewedByName: string; reviewedAt: string }>
  >({});

  const isDark = themeMode === 'dark';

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
        bannerStyle: 'blueprint',
        programs: [{ code: 'BSCpE', name: 'Bachelor of Science in Computer Engineering', schoolId: 'soe' }],
      }
    );
  }, [bootstrap?.schools, schoolId]);

  const schoolTheme = resolveSchoolTheme(school);
  const txtColors = getBannerTextColors(schoolTheme, isDark);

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
      return ov ? { ...r, ...ov } : r;
    });
  }, [bootstrap?.approvalRequests, decisionOverrides]);

  const pendingApprovals = approvals.filter(
    (a) =>
      !['approved', 'returned', 'rejected'].includes(String(a.status ?? 'pending').toLowerCase()) &&
      (!a.schoolId || a.schoolId.toLowerCase() === school.id.toLowerCase() || isAdmin),
  );
  const historyApprovals = approvals.filter((a) =>
    ['approved', 'returned', 'rejected'].includes(String(a.status ?? '').toLowerCase()),
  );

  const editionsByCode = useMemo(() => {
    const map: Record<string, { label?: string; academicYears?: string; totalUnits?: number; courseCount?: number }> = {};
    for (const ed of bootstrap?.curriculumEditions ?? []) {
      const rec = ed as unknown as Record<string, unknown>;
      const code = String(rec.code ?? '');
      if (code) {
        map[code] = {
          label: String(rec.label ?? rec.name ?? code),
          academicYears: String(rec.academicYears ?? rec.academic_years ?? ''),
          totalUnits: Number(rec.totalUnits ?? rec.total_units ?? 0) || undefined,
          courseCount: Number(rec.courseCount ?? rec.course_count ?? 0) || undefined,
        };
      }
    }
    return map;
  }, [bootstrap?.curriculumEditions]);

  const openProgram = (progCode: string, view = 'workbench') => {
    setActiveProgram(progCode);
    const slug = PROGRAM_TO_SLUG[progCode] ?? progCode.toLowerCase();
    navigate(`/${slug}/${view}`);
  };

  const handleDecision = (req: ApprovalRequestRecord, status: 'Approved' | 'Returned') => {
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setDecisionOverrides((prev) => ({
      ...prev,
      [req.id]: {
        status,
        reviewedByName: school.dean || `${school.id.toUpperCase()} Executive Director`,
        reviewedAt: now,
        reviewRemarks:
          status === 'Approved'
            ? 'Approved by Executive Director.'
            : 'Returned to Program Director for revision.',
      },
    }));
    const label = req.editionCode || req.curriculumMapId || req.id;
    pushToast(
      `Proposal ${label} marked as ${status}.`,
      status === 'Approved' ? 'success' : 'warning',
    );
  };

  const defaultProgSlug = PROGRAM_TO_SLUG[programs[0]?.code ?? 'BSCpE'] ?? 'cpe';
  const schoolDisplayName = school.fullName || `${school.bannerTitle || 'School of'} ${school.name}`;

  return (
    <div id="homeExdProgramsView" className="space-y-6 font-sans">
      {/* 1. EXD PANORAMIC SCHOOL BANNER (1:1 Legacy Match) */}
      <div className="flex flex-col items-stretch gap-4 md:flex-row">
        <div
          id="exdRightBannerBox"
          className="group relative flex min-h-[120px] flex-1 items-center justify-between overflow-hidden border border-slate-200 border-l-4 p-0 shadow-sm dark:border-slate-700"
          style={{
            ...getBannerBoxStyle(schoolTheme, isDark),
            borderLeftColor: schoolTheme.accent,
          }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <BannerPatternSvg theme={schoolTheme} variant="wide" />
          </div>
          <div className="relative z-10 p-6">
            <h2 className="flex flex-wrap items-center gap-2 text-2xl font-black uppercase tracking-tight sm:text-3xl">
              <span style={{ color: txtColors.prefix }}>{schoolDisplayName}</span>
              <span style={{ color: txtColors.title }}>Overview</span>
            </h2>
          </div>
          {isAdmin && (
            <div className="relative z-10 flex items-center pr-6">
              <button
                type="button"
                id="exdReturnToAdminBtn"
                onClick={() => navigate('/')}
                className="group/back inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#002855] shadow-sm transition hover:bg-slate-100 dark:border-amber-500/60 dark:bg-[#10151E]/90 dark:text-amber-300 dark:hover:bg-[#10151E] dark:hover:text-white"
              >
                <span className="transition-transform group-hover/back:-translate-x-0.5">&larr;</span>
                <span>All Academic Schools</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. EXECUTIVE APPROVALS INBOX */}
      <div id="exdApprovalInboxContainer">
        <div className="border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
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
                  pendingApprovals.map((req) => {
                    const targetCode = req.editionCode || req.curriculumMapId || req.id;
                    const edInfo = req.editionCode ? editionsByCode[req.editionCode] : undefined;
                    const totalUnits =
                      edInfo?.totalUnits ??
                      (bootstrap?.courses2026 ?? []).reduce((s, c) => s + (Number(c.units) || 0), 0);
                    const courseCount = edInfo?.courseCount ?? (bootstrap?.courses2026?.length || 0);
                    return (
                      <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <td className="border-r border-slate-200 px-3 py-2.5 dark:border-slate-800">
                          <div className="font-mono text-xs font-bold text-[#002855] dark:text-amber-300">
                            {targetCode}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">{req.id}</div>
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 dark:border-slate-800">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {edInfo?.label || targetCode}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {edInfo?.academicYears ? `${edInfo.academicYears} · ` : ''}
                            {totalUnits.toFixed(1)} Units · {courseCount} Courses
                          </div>
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-center dark:border-slate-800">
                          <span className="border border-blue-300 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                            Pending Approval
                          </span>
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 dark:border-slate-800">
                          <div className="text-[11px] text-slate-700 dark:text-slate-300">
                            {req.submissionNotes || 'Submitted for executive sign-off'}
                          </div>
                          {req.submittedByName && (
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              By {req.submittedByName}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                openModal('exdReviewProposal', {
                                  request: req,
                                  edition: edInfo,
                                  schoolName: school.fullName || `School of ${school.name}`,
                                })
                              }
                              className="cursor-pointer bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-[#E5A823] hover:bg-[#003875]"
                            >
                              Review
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecision(req, 'Approved')}
                              className="cursor-pointer bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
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
                      <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">Request</th>
                      <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">Target</th>
                      <th className="border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Outcome</th>
                      <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-800">Reviewed By</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {historyApprovals.map((h) => {
                      const isApproved = String(h.status).toLowerCase() === 'approved';
                      return (
                        <tr key={h.id}>
                          <td className="border-r border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                            {h.id}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2 font-bold text-[#002855] dark:border-slate-800 dark:text-white">
                            {h.editionCode || h.curriculumMapId || '—'}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">
                            <span
                              className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                isApproved
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {h.status}
                            </span>
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2 text-[11px] text-slate-700 dark:border-slate-800 dark:text-slate-300">
                            <span>{h.reviewedByName || '—'}</span>
                            {h.reviewedAt && (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                {h.reviewedAt.slice(0, 16)}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400">
                            {h.reviewRemarks || h.submissionNotes || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. PROGRAMS OFFERED & PROGRAM DIRECTORS GRID (Clean Typographic Cards, 1:1 Legacy Match) */}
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
            const accentColor = prog.color || schoolTheme.accent || '#FF6B00';
            const { prefix: degreePrefix, title: degreeTitle } = splitDegreeName(
              prog.name || prog.code,
            );
            return (
              <div
                key={prog.code}
                onClick={() => openProgram(prog.code, 'workbench')}
                className="program-card group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E5A823] hover:shadow-lg dark:border-slate-700/80 dark:bg-[#181D26]"
              >
                {/* Top Color Accent Bar */}
                <div className="h-1.5 w-full" style={{ backgroundColor: accentColor }} />

                {/* Clean Typographic Header */}
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 pb-3 pt-4 dark:border-slate-700/60">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      {degreePrefix}
                    </span>
                    <h3 className="mt-0.5 text-base font-black leading-snug tracking-tight text-slate-900 transition-colors group-hover:text-[#002855] dark:text-white dark:group-hover:text-[#E5A823]">
                      {degreeTitle}
                    </h3>
                  </div>
                  <span
                    className="shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-bold"
                    style={{
                      color: accentColor,
                      borderColor: `${accentColor}40`,
                      backgroundColor: `${accentColor}12`,
                    }}
                  >
                    {prog.code}
                  </span>
                </div>

                {/* Inner Body Content */}
                <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                  <div className="space-y-3.5">
                    <div>
                      <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Program Director
                      </div>
                      <div className="truncate rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700/70 dark:bg-[#10151E] dark:text-slate-100">
                        {prog.director || `${prog.code} Program Director`}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Academic Subsystems
                      </div>
                      <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2 text-[11px] dark:border-slate-700/70 dark:bg-[#10151E]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProgram(prog.code, 'curriculum-home');
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded px-2 py-1.5 font-medium text-slate-800 transition hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800/80"
                        >
                          <span>Curriculum Management</span>
                          <span className="rounded border border-[#002855]/20 bg-[#002855]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#002855] dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-300">
                            CMS
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProgram(prog.code, 'syllabus');
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded px-2 py-1.5 font-medium text-slate-800 transition hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800/80"
                        >
                          <span>Syllabus Management</span>
                          <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-400">
                            SMS
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProgram(prog.code, 'course');
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded px-2 py-1.5 font-medium text-slate-800 transition hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800/80"
                        >
                          <span>Course Management</span>
                          <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-400">
                            COURSE
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExdOrUp && (
                    <div className="flex items-center justify-end border-t border-slate-100 pt-3 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openModal('editProgram', { program: prog, schoolId: school.id });
                        }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-slate-200 bg-slate-100 text-slate-600 transition hover:bg-amber-100 hover:text-amber-700 dark:border-slate-700/70 dark:bg-[#10151E] dark:text-amber-400 dark:hover:bg-slate-800 dark:hover:text-white"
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
                    </div>
                  )}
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
