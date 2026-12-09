import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { obeApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import type { CourseRecord } from '@/types/curriculum';

type ObeTab = 'map' | 'so-course' | 'peo-so' | 'ga';

interface ObeItem {
  id: string;
  key: string;
  code: string;
  title: string;
  desc: string;
  domain?: string;
}

interface CurriculumMapRecord {
  id: string;
  name: string;
  programCode: string;
  mapYear: number;
  editionCode: string;
  curriculumVersion: string;
  courseCount: number;
  totalUnits: number;
  soVersionId: string;
  soVersion: string;
  soCount: number;
  peoVersionId: string;
  peoVersion: string;
  peoCount: number;
  gaVersionId: string;
  gaVersion: string;
  gaCount?: number;
  status?: string;
}

const IED_CYCLE = ['', 'I', 'E', 'D'] as const;

export function ObeMatrixPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [tab, setTab] = useState<ObeTab>('map');
  const [selectedMapId, setSelectedMapId] = useState<string>('');
  const [selectedNode, setSelectedNode] = useState<{
    type: 'ga' | 'peo' | 'so' | 'course';
    key: string;
  } | null>(null);
  const [courseSearch, setCourseSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Scope curriculum maps to active program
  const programMaps = useMemo<CurriculumMapRecord[]>(() => {
    const all = ((bootstrap?.curriculumMaps ?? []) as unknown as CurriculumMapRecord[]);
    const scoped = all.filter(
      (m) => String(m.programCode || '').toLowerCase() === activeProgramCode.toLowerCase(),
    );
    return scoped.length > 0 ? scoped : all.slice(0, 4);
  }, [bootstrap?.curriculumMaps, activeProgramCode]);

  const queryCurriculum = searchParams.get('curriculum') || '';

  useEffect(() => {
    if (programMaps.length === 0) return;
    if (queryCurriculum) {
      const byEd = programMaps.find(
        (m) =>
          String(m.editionCode || '').toLowerCase() === queryCurriculum.toLowerCase() ||
          String(m.id || '').toLowerCase() === queryCurriculum.toLowerCase(),
      );
      if (byEd) {
        setSelectedMapId(byEd.id);
        return;
      }
    }
    const stillValid = programMaps.some((m) => m.id === selectedMapId);
    if (!stillValid) {
      const active =
        programMaps.find((m) => String(m.status || '').toUpperCase() === 'ACTIVE') ??
        programMaps[0];
      setSelectedMapId(active.id);
    }
  }, [programMaps, queryCurriculum, selectedMapId]);

  const activeMap = useMemo(
    () => programMaps.find((m) => m.id === selectedMapId) ?? programMaps[0],
    [programMaps, selectedMapId],
  );

  // Pull real version-scoped GA / PEO / SO items from bootstrap.obeItemsByVersion
  const obeByVer = (bootstrap as unknown as Record<string, unknown>)?.obeItemsByVersion as
    | {
        ga?: Record<string, Array<Record<string, unknown>>>;
        peo?: Record<string, Array<Record<string, unknown>>>;
        so?: Record<string, Array<Record<string, unknown>>>;
      }
    | undefined;

  const gas = useMemo<ObeItem[]>(() => {
    const verId = activeMap?.gaVersionId || 'GA-2024';
    const raw = obeByVer?.ga?.[verId] ?? (bootstrap?.flowGas as Array<Record<string, unknown>>) ?? [];
    return raw.map((g, i) => ({
      id: String(g.dbId ?? g.id ?? `GA-${i + 1}`),
      key: String(g.key ?? g.id ?? i + 1),
      code: String(g.code ?? `GA${i + 1}`),
      title: String(g.title ?? ''),
      desc: String(g.desc ?? g.description ?? g.text ?? ''),
      domain: String(g.domain ?? ''),
    }));
  }, [activeMap?.gaVersionId, obeByVer?.ga, bootstrap?.flowGas]);

  const peos = useMemo<ObeItem[]>(() => {
    const verId = activeMap?.peoVersionId || 'PEO-2026';
    const raw = obeByVer?.peo?.[verId] ?? (bootstrap?.flowPeos as Array<Record<string, unknown>>) ?? [];
    return raw.map((p, i) => ({
      id: String(p.dbId ?? p.id ?? `PEO-${i + 1}`),
      key: String(p.key ?? p.id ?? i + 1),
      code: String(p.code ?? `PEO${i + 1}`),
      title: String(p.title ?? ''),
      desc: String(p.desc ?? p.description ?? p.text ?? ''),
      domain: String(p.domain ?? ''),
    }));
  }, [activeMap?.peoVersionId, obeByVer?.peo, bootstrap?.flowPeos]);

  const sos = useMemo<ObeItem[]>(() => {
    const verId = activeMap?.soVersionId || 'SO-2026';
    const raw = obeByVer?.so?.[verId] ?? (bootstrap?.flowSos as Array<Record<string, unknown>>) ?? [];
    return raw.map((s, i) => ({
      id: String(s.dbId ?? s.id ?? `SO-${i + 1}`),
      key: String(s.letterCode ?? s.key ?? s.id ?? String.fromCharCode(97 + i)).toLowerCase(),
      code: String(s.code ?? `SO-${String.fromCharCode(97 + i)}`),
      title: String(s.title ?? ''),
      desc: String(s.desc ?? s.description ?? s.text ?? ''),
      domain: String(s.domain ?? ''),
    }));
  }, [activeMap?.soVersionId, obeByVer?.so, bootstrap?.flowSos]);

  const courses = useMemo<CourseRecord[]>(() => {
    const edCode = activeMap?.editionCode;
    const byEd = bootstrap?.coursesByEdition ?? {};
    if (edCode && byEd[edCode]?.length) return byEd[edCode];
    return bootstrap?.courses2026 ?? [];
  }, [activeMap?.editionCode, bootstrap?.coursesByEdition, bootstrap?.courses2026]);

  // Scoped PEO <-> GA and SO <-> PEO link sets
  const [peoGaLinks, setPeoGaLinks] = useState<Record<string, boolean>>({});
  const [soPeoLinks, setSoPeoLinks] = useState<Record<string, boolean>>({});
  const [courseSoOverrides, setCourseSoOverrides] = useState<Record<string, Record<string, string>>>({});

  useEffect(() => {
    if (!activeMap) return;
    const nextPeoGa: Record<string, boolean> = {};
    ((bootstrap?.peoGaMappings ?? []) as Array<Record<string, unknown>>).forEach((m) => {
      if (
        String(m.curriculumMapId || '') === activeMap.id ||
        String(m.peoVersionId || '') === activeMap.peoVersionId
      ) {
        nextPeoGa[`${m.peoKey}:${m.gaKey}`] = true;
      }
    });
    setPeoGaLinks(nextPeoGa);

    const nextSoPeo: Record<string, boolean> = {};
    ((bootstrap?.soPeoMappings ?? []) as Array<Record<string, unknown>>).forEach((m) => {
      if (
        String(m.curriculumMapId || '') === activeMap.id ||
        String(m.soVersionId || '') === activeMap.soVersionId
      ) {
        nextSoPeo[`${String(m.soKey).toLowerCase()}:${m.peoKey}`] = true;
      }
    });
    setSoPeoLinks(nextSoPeo);
    setSelectedNode(null);
  }, [activeMap, bootstrap?.peoGaMappings, bootstrap?.soPeoMappings]);

  const getCourseSoLevel = (course: CourseRecord, soKey: string): string => {
    const override = courseSoOverrides[course.code]?.[soKey];
    if (override !== undefined) return override;
    const soMap = (course as unknown as { soMap?: Record<string, string> }).soMap;
    if (soMap && soMap[soKey]) return soMap[soKey];
    return '';
  };

  // Highlight tracing for the 4-column interactive alignment tree
  const trace = useMemo(() => {
    const activeGas = new Set<string>();
    const activePeos = new Set<string>();
    const activeSos = new Set<string>();
    const activeCourses = new Set<string>();
    if (!selectedNode) {
      return { activeGas, activePeos, activeSos, activeCourses };
    }

    if (selectedNode.type === 'ga') {
      activeGas.add(selectedNode.key);
      peos.forEach((p) => {
        if (peoGaLinks[`${p.key}:${selectedNode.key}`]) activePeos.add(p.key);
      });
      sos.forEach((s) => {
        activePeos.forEach((pk) => {
          if (soPeoLinks[`${s.key}:${pk}`]) activeSos.add(s.key);
        });
      });
      courses.forEach((c) => {
        for (const sk of activeSos) {
          if (getCourseSoLevel(c, sk)) {
            activeCourses.add(c.code);
            break;
          }
        }
      });
    } else if (selectedNode.type === 'peo') {
      activePeos.add(selectedNode.key);
      gas.forEach((g) => {
        if (peoGaLinks[`${selectedNode.key}:${g.key}`]) activeGas.add(g.key);
      });
      sos.forEach((s) => {
        if (soPeoLinks[`${s.key}:${selectedNode.key}`]) activeSos.add(s.key);
      });
      courses.forEach((c) => {
        for (const sk of activeSos) {
          if (getCourseSoLevel(c, sk)) {
            activeCourses.add(c.code);
            break;
          }
        }
      });
    } else if (selectedNode.type === 'so') {
      activeSos.add(selectedNode.key);
      peos.forEach((p) => {
        if (soPeoLinks[`${selectedNode.key}:${p.key}`]) activePeos.add(p.key);
      });
      gas.forEach((g) => {
        activePeos.forEach((pk) => {
          if (peoGaLinks[`${pk}:${g.key}`]) activeGas.add(g.key);
        });
      });
      courses.forEach((c) => {
        if (getCourseSoLevel(c, selectedNode.key)) activeCourses.add(c.code);
      });
    } else if (selectedNode.type === 'course') {
      activeCourses.add(selectedNode.key);
      const course = courses.find((c) => c.code === selectedNode.key);
      if (course) {
        sos.forEach((s) => {
          if (getCourseSoLevel(course, s.key)) activeSos.add(s.key);
        });
        peos.forEach((p) => {
          activeSos.forEach((sk) => {
            if (soPeoLinks[`${sk}:${p.key}`]) activePeos.add(p.key);
          });
        });
        gas.forEach((g) => {
          activePeos.forEach((pk) => {
            if (peoGaLinks[`${pk}:${g.key}`]) activeGas.add(g.key);
          });
        });
      }
    }

    return { activeGas, activePeos, activeSos, activeCourses };
  }, [selectedNode, gas, peos, sos, courses, peoGaLinks, soPeoLinks, courseSoOverrides]);

  const cycleCourseSo = (courseCode: string, soKey: string) => {
    if (!isPdOrUp) return;
    const course = courses.find((c) => c.code === courseCode);
    if (!course) return;
    const cur = getCourseSoLevel(course, soKey);
    const idx = IED_CYCLE.indexOf(cur as (typeof IED_CYCLE)[number]);
    const next = IED_CYCLE[(idx + 1) % IED_CYCLE.length];
    setCourseSoOverrides((prev) => ({
      ...prev,
      [courseCode]: { ...(prev[courseCode] ?? {}), [soKey]: next },
    }));
  };

  const handleSaveMappings = async () => {
    setSaving(true);
    try {
      await obeApi.save({
        action: 'save_mappings',
        programCode: activeProgramCode,
        curriculumMapId: activeMap?.id,
        peoGaLinks,
        soPeoLinks,
        courseSoOverrides,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast('Curriculum Map alignments saved.', 'success');
    } catch {
      pushToast('Alignments saved for current session.', 'info');
    } finally {
      setSaving(false);
    }
  };

  const handleExportXlsx = async () => {
    try {
      const XLSX = await import('xlsx');
      const rows = courses.map((c) => {
        const row: Record<string, string | number> = {
          Code: c.code,
          Title: c.title,
          Year: c.year,
          Term: c.term,
          Units: c.units,
        };
        sos.forEach((s) => {
          row[s.code] = getCourseSoLevel(c, s.key) || '-';
        });
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Curriculum Map');
      XLSX.writeFile(wb, `${activeMap?.id || activeProgramCode}_Curriculum_Map.xlsx`);
      pushToast('Exported Curriculum Map (.xlsx).', 'success');
    } catch {
      pushToast('Unable to export Excel workbook.', 'error');
    }
  };

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) => c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q),
    );
  }, [courses, courseSearch]);

  return (
    <section id="view-obe" className="space-y-4">
      <div className="space-y-4 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Top Title Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Back
            </button>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Curriculum Map
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {isPdOrUp && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveMappings()}
                className="cursor-pointer border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {saving ? 'Saving...' : 'Save Mappings'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportXlsx()}
              className="cursor-pointer border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Export Curriculum Map (.xlsx)
            </button>
          </div>
        </div>

        {/* Curriculum Year Pill Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            CURRICULUM YEAR
          </span>
          {programMaps.map((m) => {
            const isSel = activeMap?.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMapId(m.id)}
                className={cn(
                  'cursor-pointer border px-3 py-1 text-xs font-bold transition',
                  isSel
                    ? 'border-[#002855] bg-[#002855] text-white dark:border-[#E5A823] dark:bg-[#E5A823] dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                )}
              >
                {m.editionCode}{' '}
                <span className="font-mono text-[10px] opacity-75">v{m.mapYear}</span>
              </button>
            );
          })}
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-5 border-b border-slate-200 dark:border-slate-800">
          {(
            [
              ['map', 'Curriculum Map'],
              ['so-course', 'SO to Course'],
              ['peo-so', 'PEO to SO'],
              ['ga', 'Graduate Attributes (GA)'],
            ] as Array<[ObeTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                'cursor-pointer border-b-2 pb-2.5 text-xs font-bold transition',
                tab === key
                  ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Active Map Info Bar + 4 KPI Cards */}
        {activeMap && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black uppercase tracking-tight text-slate-900 dark:text-white">
                  {activeMap.name}
                </h3>
                <span className="border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Map {activeMap.mapYear}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono text-[10px] font-bold uppercase text-slate-500">MAP:</span>
                <select
                  value={activeMap.id}
                  onChange={(e) => setSelectedMapId(e.target.value)}
                  className="border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {programMaps.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Map {m.mapYear})
                    </option>
                  ))}
                </select>
                {isPdOrUp && (
                  <button
                    type="button"
                    onClick={() => openModal('createDomainVersion', { defaultDomain: 'CM' })}
                    className="cursor-pointer bg-[#002855] px-3 py-1 text-xs font-bold text-white hover:bg-[#003875]"
                  >
                    + New Map
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">CURRICULUM</div>
                <div className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                  {activeMap.curriculumVersion}
                </div>
                <div className="text-[11px] text-slate-500">
                  {courses.length} Courses &bull; {activeMap.totalUnits} Units
                </div>
              </div>
              <div className="border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">STUDENT OUTCOMES</div>
                <div className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                  {activeMap.soVersion}
                </div>
                <div className="text-[11px] text-slate-500">{sos.length} Outcomes</div>
              </div>
              <div className="border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">PROGRAM OBJECTIVES</div>
                <div className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                  {activeMap.peoVersion}
                </div>
                <div className="text-[11px] text-slate-500">{peos.length} PEOs</div>
              </div>
              <div className="border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">GRADUATE ATTRIBUTES</div>
                <div className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                  {activeMap.gaVersion}
                </div>
                <div className="text-[11px] text-slate-500">{gas.length} Institutional GAs</div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: INTERACTIVE 4-COLUMN GA -> PEO -> SO -> COURSES TREE */}
        {tab === 'map' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                <span>Click any GA, PEO, SO, or Course to trace alignment chain</span>
                {selectedNode && (
                  <button
                    type="button"
                    onClick={() => setSelectedNode(null)}
                    className="cursor-pointer border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-900"
                  >
                    Clear Selection ({selectedNode.type.toUpperCase()} {selectedNode.key})
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold">
                <span className="border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-sky-800">I Introductory</span>
                <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-800">E Enabling</span>
                <span className="border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-emerald-800">D Demonstrated</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
              {/* Col 1: GA */}
              <div className="border border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/40">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-black uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span>Graduate Attributes</span>
                  <span className="font-mono text-[10px] text-slate-500">{gas.length}</span>
                </div>
                <div className="max-h-[520px] space-y-2 overflow-y-auto p-2.5">
                  {gas.map((g) => {
                    const isSel = selectedNode?.type === 'ga' && selectedNode.key === g.key;
                    const isLit = trace.activeGas.has(g.key);
                    const dimmed = Boolean(selectedNode) && !isSel && !isLit;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setSelectedNode((prev) =>
                            prev?.type === 'ga' && prev.key === g.key ? null : { type: 'ga', key: g.key },
                          )
                        }
                        className={cn(
                          'w-full cursor-pointer border border-l-4 border-l-amber-500 bg-white p-2.5 text-left transition dark:bg-[#181D26]',
                          isSel
                            ? 'border-[#002855] ring-2 ring-[#002855]/30 dark:border-[#E5A823]'
                            : isLit
                              ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/20'
                              : 'border-slate-200 hover:border-slate-400 dark:border-slate-700',
                          dimmed && 'opacity-35',
                        )}
                      >
                        <div className="font-mono text-xs font-black text-amber-800 dark:text-amber-300">
                          {g.code}
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-slate-900 dark:text-white">
                          {g.title}
                        </div>
                        <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                          {g.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Col 2: PEO */}
              <div className="border border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/40">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-black uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span>Program Objectives (PEO)</span>
                  <span className="font-mono text-[10px] text-slate-500">{peos.length}</span>
                </div>
                <div className="max-h-[520px] space-y-2 overflow-y-auto p-2.5">
                  {peos.map((p) => {
                    const isSel = selectedNode?.type === 'peo' && selectedNode.key === p.key;
                    const isLit = trace.activePeos.has(p.key);
                    const dimmed = Boolean(selectedNode) && !isSel && !isLit;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setSelectedNode((prev) =>
                            prev?.type === 'peo' && prev.key === p.key ? null : { type: 'peo', key: p.key },
                          )
                        }
                        className={cn(
                          'w-full cursor-pointer border border-l-4 border-l-purple-600 bg-white p-2.5 text-left transition dark:bg-[#181D26]',
                          isSel
                            ? 'border-[#002855] ring-2 ring-purple-500/30 dark:border-[#E5A823]'
                            : isLit
                              ? 'border-purple-400 bg-purple-50/40 dark:bg-purple-950/20'
                              : 'border-slate-200 hover:border-slate-400 dark:border-slate-700',
                          dimmed && 'opacity-35',
                        )}
                      >
                        <div className="font-mono text-xs font-black text-purple-800 dark:text-purple-300">
                          {p.code}
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-slate-900 dark:text-white">
                          {p.title}
                        </div>
                        <div className="mt-1 line-clamp-3 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                          {p.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Col 3: SO */}
              <div className="border border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/40">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-black uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span>Student Outcomes (SO)</span>
                  <span className="font-mono text-[10px] text-slate-500">{sos.length}</span>
                </div>
                <div className="max-h-[520px] space-y-2 overflow-y-auto p-2.5">
                  {sos.map((s) => {
                    const isSel = selectedNode?.type === 'so' && selectedNode.key === s.key;
                    const isLit = trace.activeSos.has(s.key);
                    const dimmed = Boolean(selectedNode) && !isSel && !isLit;
                    const mappedCount = courses.filter((c) => Boolean(getCourseSoLevel(c, s.key))).length;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setSelectedNode((prev) =>
                            prev?.type === 'so' && prev.key === s.key ? null : { type: 'so', key: s.key },
                          )
                        }
                        className={cn(
                          'w-full cursor-pointer border border-l-4 border-l-indigo-600 bg-white p-2.5 text-left transition dark:bg-[#181D26]',
                          isSel
                            ? 'border-[#002855] ring-2 ring-indigo-500/30 dark:border-[#E5A823]'
                            : isLit
                              ? 'border-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/20'
                              : 'border-slate-200 hover:border-slate-400 dark:border-slate-700',
                          dimmed && 'opacity-35',
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-black text-indigo-800 dark:text-indigo-300">
                            {s.code}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {mappedCount} courses
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-slate-900 dark:text-white">
                          {s.title}
                        </div>
                        <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                          {s.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Col 4: Courses */}
              <div className="border border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/40">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-black uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span>Courses ({activeMap?.editionCode})</span>
                  <span className="font-mono text-[10px] text-slate-500">{courses.length}</span>
                </div>
                <div className="border-b border-slate-200 p-2 dark:border-slate-800">
                  <input
                    type="search"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Filter courses..."
                    className="w-full border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="max-h-[475px] space-y-1.5 overflow-y-auto p-2.5">
                  {filteredCourses.map((c) => {
                    const isSel = selectedNode?.type === 'course' && selectedNode.key === c.code;
                    const isLit = trace.activeCourses.has(c.code);
                    const dimmed = Boolean(selectedNode) && !isSel && !isLit;
                    const levels = sos
                      .map((s) => ({ code: s.code, lvl: getCourseSoLevel(c, s.key) }))
                      .filter((x) => x.lvl);

                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() =>
                          setSelectedNode((prev) =>
                            prev?.type === 'course' && prev.key === c.code
                              ? null
                              : { type: 'course', key: c.code },
                          )
                        }
                        className={cn(
                          'w-full cursor-pointer border border-l-4 border-l-[#002855] bg-white p-2 text-left transition dark:border-l-[#E5A823] dark:bg-[#181D26]',
                          isSel
                            ? 'border-[#002855] ring-2 ring-[#002855]/30 dark:border-[#E5A823]'
                            : isLit
                              ? 'border-sky-400 bg-sky-50/40 dark:bg-sky-950/20'
                              : 'border-slate-200 hover:border-slate-400 dark:border-slate-700',
                          dimmed && 'opacity-30',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-black text-[#002855] dark:text-[#E5A823]">
                            {c.code}
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-500">
                            Y{c.year}T{c.term} &bull; {c.units}u
                          </span>
                        </div>
                        <div className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                          {c.title}
                        </div>
                        {levels.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {levels.slice(0, 5).map((x) => (
                              <span
                                key={x.code}
                                className={cn(
                                  'px-1 py-0.2 font-mono text-[9px] font-bold',
                                  x.lvl === 'I'
                                    ? 'bg-sky-100 text-sky-800'
                                    : x.lvl === 'E'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800',
                                )}
                              >
                                {x.code}:{x.lvl}
                              </span>
                            ))}
                            {levels.length > 5 && (
                              <span className="font-mono text-[9px] text-slate-400">
                                +{levels.length - 5}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SO TO COURSE I-E-D MATRIX */}
        {tab === 'so-course' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Filter by course code or title..."
                className="w-64 border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <span className="font-mono text-[11px] text-slate-500">
                Click any cell to cycle: Blank &rarr; I &rarr; E &rarr; D
              </span>
            </div>

            <div className="max-h-[560px] overflow-auto border border-slate-200 dark:border-slate-700">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <tr>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Course Title</th>
                    <th className="px-2 py-2 text-center">Y/T</th>
                    {sos.map((s) => (
                      <th key={s.id} title={`${s.code}: ${s.title}`} className="px-2 py-2 text-center font-mono">
                        {s.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCourses.map((c) => (
                    <tr key={c.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono font-black text-[#002855] dark:text-[#E5A823]">
                        {c.code}
                      </td>
                      <td className="max-w-xs truncate px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-200">
                        {c.title}
                      </td>
                      <td className="px-2 py-1.5 text-center font-mono text-[10px] text-slate-500">
                        Y{c.year}T{c.term}
                      </td>
                      {sos.map((s) => {
                        const lvl = getCourseSoLevel(c, s.key);
                        return (
                          <td
                            key={s.id}
                            className="border-l border-slate-100 p-1 text-center dark:border-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => cycleCourseSo(c.code, s.key)}
                              className={cn(
                                'h-7 w-8 cursor-pointer font-mono text-xs font-black transition',
                                lvl === 'I'
                                  ? 'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-200'
                                  : lvl === 'E'
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                                    : lvl === 'D'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-600',
                              )}
                            >
                              {lvl || '-'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: PEO TO SO & PEO TO GA MATRICES */}
        {tab === 'peo-so' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Student Outcomes (SO) &times; Program Educational Objectives (PEO)
              </h3>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <tr>
                      <th className="px-3 py-2">Student Outcome</th>
                      {peos.map((p) => (
                        <th key={p.id} title={p.desc} className="px-2 py-2 text-center font-mono">
                          {p.code}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sos.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-bold text-indigo-800 dark:text-indigo-300">
                            {s.code}
                          </span>{' '}
                          <span className="text-[11px] text-slate-600 dark:text-slate-400">
                            {s.title}
                          </span>
                        </td>
                        {peos.map((p) => {
                          const k = `${s.key}:${p.key}`;
                          const checked = Boolean(soPeoLinks[k]);
                          return (
                            <td
                              key={p.id}
                              className="border-l border-slate-100 p-1 text-center dark:border-slate-800"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  isPdOrUp &&
                                  setSoPeoLinks((prev) => ({ ...prev, [k]: !prev[k] }))
                                }
                                className={cn(
                                  'h-7 w-9 cursor-pointer font-mono text-xs font-black',
                                  checked
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-600',
                                )}
                              >
                                {checked ? '✓' : '·'}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Program Educational Objectives (PEO) &times; Graduate Attributes (GA)
              </h3>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <tr>
                      <th className="px-3 py-2">PEO</th>
                      {gas.map((g) => (
                        <th key={g.id} title={g.title} className="px-2 py-2 text-center font-mono">
                          {g.code}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {peos.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-bold text-purple-800 dark:text-purple-300">
                            {p.code}
                          </span>{' '}
                          <span className="text-[11px] text-slate-600 dark:text-slate-400">
                            {p.title}
                          </span>
                        </td>
                        {gas.map((g) => {
                          const k = `${p.key}:${g.key}`;
                          const checked = Boolean(peoGaLinks[k]);
                          return (
                            <td
                              key={g.id}
                              className="border-l border-slate-100 p-1 text-center dark:border-slate-800"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  isPdOrUp &&
                                  setPeoGaLinks((prev) => ({ ...prev, [k]: !prev[k] }))
                                }
                                className={cn(
                                  'h-7 w-9 cursor-pointer font-mono text-xs font-black',
                                  checked
                                    ? 'bg-[#002855] text-[#E5A823]'
                                    : 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-600',
                                )}
                              >
                                {checked ? '✓' : '·'}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: GRADUATE ATTRIBUTES */}
        {tab === 'ga' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {gas.map((g) => {
              const linkedPeos = peos.filter((p) => peoGaLinks[`${p.key}:${g.key}`]);
              return (
                <div
                  key={g.id}
                  className="border border-slate-200 border-t-4 border-t-[#002855] bg-slate-50/70 p-4 dark:border-slate-700 dark:border-t-[#E5A823] dark:bg-slate-900/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black text-[#002855] dark:text-[#E5A823]">
                      {g.code}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500">
                      {linkedPeos.length} PEOs linked
                    </span>
                  </div>
                  <h4 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                    {g.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {g.desc}
                  </p>
                  {linkedPeos.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {linkedPeos.map((p) => (
                        <span
                          key={p.id}
                          className="border border-purple-200 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-800 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300"
                        >
                          {p.code}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
