import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';

type DomainTab = 'maps' | 'so' | 'peo' | 'ga' | 'mvv' | 'batches' | 'archive';

interface CurriculumMapRow {
  id: string;
  name: string;
  programCode: string;
  mapYear: number;
  editionCode: string;
  curriculumVersion: string;
  courseCount: number;
  totalUnits: number;
  soVersion: string;
  peoVersion: string;
  gaVersion: string;
  mvvVersion?: string;
  status?: string;
  effective?: string;
  updatedAt?: string;
}

interface DomainVersionRow {
  id: string;
  name?: string;
  title?: string;
  programCode?: string;
  versionYear?: number;
  status?: string;
  effective?: string;
  notes?: string;
  count?: number;
  standard?: string;
  items?: Array<Record<string, unknown>>;
}

interface PastEditionMeta {
  id?: string;
  editionTitle?: string;
  generation?: string;
  academicYears?: string;
  badge?: string;
  bannerBorder?: string;
  totalTerms?: number;
  totalUnits?: string;
  totalCourses?: string;
}

export function VersioningHistoryPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [tab, setTab] = useState<DomainTab>('maps');
  const [inspectedItem, setInspectedItem] = useState<{
    title: string;
    subtitle: string;
    details: Array<{ label: string; value: string }>;
  } | null>(null);

  // Prioritize active program first (1:1 legacy sort order: BSCpE 2026 Active, 2027 Draft, 2025, 2021, then others)
  const maps = useMemo<CurriculumMapRow[]>(() => {
    const raw = ((bootstrap?.curriculumMaps ?? []) as unknown as CurriculumMapRow[]);
    return [...raw].sort((a, b) => {
      const aMatch = String(a.programCode || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
      const bMatch = String(b.programCode || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      const rank = (s?: string) => {
        const u = String(s || '').toUpperCase();
        if (u === 'ACTIVE') return 0;
        if (u.includes('DRAFT')) return 1;
        return 2;
      };
      if (aMatch === 0 && rank(a.status) !== rank(b.status)) {
        return rank(a.status) - rank(b.status);
      }
      return Number(b.mapYear || 0) - Number(a.mapYear || 0);
    });
  }, [bootstrap?.curriculumMaps, activeProgramCode]);

  const versionsByDomain = (bootstrap?.versions ?? {}) as unknown as Record<string, DomainVersionRow[]>;

  const domainRows = useMemo<DomainVersionRow[]>(() => {
    if (tab === 'so' || tab === 'peo' || tab === 'ga' || tab === 'mvv') {
      const list = versionsByDomain[tab] ?? [];
      return [...list].sort((a, b) => {
        const aMatch = String(a.programCode || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
        const bMatch = String(b.programCode || '').toLowerCase() === activeProgramCode.toLowerCase() ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return Number(b.versionYear || 0) - Number(a.versionYear || 0);
      });
    }
    return [];
  }, [tab, versionsByDomain, activeProgramCode]);

  const batchRows = useMemo(() => {
    const eds = bootstrap?.curriculumEditions ?? [];
    return [...eds].sort((a, b) => {
      const aMatch =
        String(a.programCode || a.program_code || '').toLowerCase() === activeProgramCode.toLowerCase()
          ? 0
          : 1;
      const bMatch =
        String(b.programCode || b.program_code || '').toLowerCase() === activeProgramCode.toLowerCase()
          ? 0
          : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return Number(b.versionYear || 0) - Number(a.versionYear || 0);
    });
  }, [bootstrap?.curriculumEditions, activeProgramCode]);

  const archiveItems = useMemo(() => {
    const meta = (bootstrap?.pastEditionsMeta ?? {}) as Record<string, PastEditionMeta>;
    return Object.entries(meta).map(([code, m]) => ({
      code,
      editionTitle: m.editionTitle || `${code} Edition`,
      generation: m.generation || 'Archived Baseline',
      academicYears: m.academicYears || 'Archived',
      badge: m.badge || 'ARCHIVE',
      bannerBorder: m.bannerBorder || 'border-t-[#002855]',
      totalTerms: m.totalTerms ?? 12,
      totalUnits: m.totalUnits || '169.0 u',
      totalCourses: m.totalCourses || '69 Subj',
    }));
  }, [bootstrap?.pastEditionsMeta]);

  const handleExportArchive = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      program: activeProgramCode,
      curriculumMaps: maps,
      versions: versionsByDomain,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APC_Version_Registry_${activeProgramCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported Version Registry JSON.', 'success');
  };

  const renderStatusPill = (status?: string) => {
    const u = String(status || 'ACTIVE').toUpperCase();
    if (u === 'ACTIVE') {
      return (
        <span className="border border-emerald-400 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          ACTIVE
        </span>
      );
    }
    if (u.includes('UNLOCKED') || u.includes('DRAFT')) {
      return (
        <span className="border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          {u}
        </span>
      );
    }
    return (
      <span className="bg-[#002855] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:bg-slate-700">
        {u}
      </span>
    );
  };

  const tabs: Array<{ key: DomainTab; label: string }> = [
    { key: 'maps', label: 'Curriculum Maps' },
    { key: 'so', label: 'SO' },
    { key: 'peo', label: 'PEO' },
    { key: 'ga', label: 'GA' },
    { key: 'mvv', label: 'MVV' },
    { key: 'batches', label: 'Batches' },
    { key: 'archive', label: 'Archive' },
  ];

  return (
    <section id="view-versioning-history" className="space-y-4">
      {/* Top Bar (1:1 Legacy Match) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#131923]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Versions Archive
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPdOrUp && (
            <>
              <button
                type="button"
                onClick={() =>
                  openModal('createDomainVersion', {
                    defaultDomain: tab === 'maps' ? 'CM' : tab.toUpperCase(),
                  })
                }
                className="cursor-pointer bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#003875]"
              >
                + New Version
              </button>
              <button
                type="button"
                onClick={() =>
                  pushToast(`Captured point-in-time registry snapshot for ${activeProgramCode}.`, 'success')
                }
                className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Snapshot
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportArchive}
            className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Export
          </button>
        </div>
      </div>

      {/* Domain Tabs (1:1 Legacy Match) */}
      <div className="flex items-center gap-5 overflow-x-auto border-b border-slate-200 px-1 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setInspectedItem(null);
            }}
            className={cn(
              'cursor-pointer whitespace-nowrap border-b-2 pb-2.5 text-xs font-bold transition',
              tab === t.key
                ? 'border-[#E5A823] text-[#002855] dark:text-[#E5A823]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Inline Inspector Panel when Inspect is clicked */}
      {inspectedItem && (
        <div className="space-y-3 border border-[#002855] bg-white p-4 shadow-sm dark:border-[#E5A823] dark:bg-[#131923]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-black text-[#002855] dark:text-[#E5A823]">
                {inspectedItem.title}
              </h3>
              <p className="text-xs text-slate-500">{inspectedItem.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedItem(null)}
              className="cursor-pointer border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {inspectedItem.details.map((d) => (
              <div
                key={d.label}
                className="border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900/50"
              >
                <div className="font-mono text-[10px] font-bold uppercase text-slate-400">
                  {d.label}
                </div>
                <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                  {d.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: CURRICULUM MAPS */}
      {tab === 'maps' && (
        <div className="space-y-3 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
              CURRICULUM MAPS
            </h3>
            <span className="font-mono text-xs text-slate-500">{maps.length} Versions</span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Version</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5">Domain Versions</th>
                  <th className="px-3 py-2.5 text-center">Courses</th>
                  <th className="px-3 py-2.5 text-center">Effective</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {maps.map((m) => {
                  const isDraft = String(m.status || '').toUpperCase().includes('DRAFT');
                  return (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-black text-[#002855] dark:text-[#E5A823]">
                          {m.id}
                        </div>
                        <div className="text-[11px] text-slate-500">{m.name}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center">{renderStatusPill(m.status)}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {m.curriculumVersion} &bull; {m.gaVersion} &bull; {m.peoVersion} &bull;{' '}
                        {m.soVersion} &bull; {m.mvvVersion || 'MVV 2025'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-900 dark:text-white">
                        {m.courseCount}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-[11px] text-slate-500">
                        {m.effective || `${m.mapYear}-01-15`}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/${progSlug}/obe?curriculum=${encodeURIComponent(m.editionCode)}`)
                            }
                            className="cursor-pointer bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#003875]"
                          >
                            Inspect
                          </button>
                          {isDraft && isPdOrUp && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/${progSlug}/spreadsheet?edition=${encodeURIComponent(m.editionCode)}`,
                                )
                              }
                              className="cursor-pointer bg-[#E5A823] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                            >
                              Edit Draft
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TABS: SO / PEO / GA / MVV */}
      {(tab === 'so' || tab === 'peo' || tab === 'ga' || tab === 'mvv') && (
        <div className="space-y-3 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
              {tab.toUpperCase()} VERSIONS
            </h3>
            <span className="font-mono text-xs text-slate-500">{domainRows.length} Versions</span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Version ID</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5">Effective</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {domainRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono font-black text-[#002855] dark:text-[#E5A823]">
                      {r.id}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {r.name || r.title || r.id}
                    </td>
                    <td className="px-3 py-2.5 text-center">{renderStatusPill(r.status)}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {r.effective || r.versionYear || '—'}
                    </td>
                    <td className="max-w-md truncate px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                      {r.notes || r.standard || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedItem({
                            title: `${r.id} — ${r.name || r.title || ''}`,
                            subtitle: r.notes || r.standard || 'Registered institutional version',
                            details: [
                              { label: 'Domain', value: tab.toUpperCase() },
                              { label: 'Status', value: String(r.status || 'Active') },
                              { label: 'Effective', value: String(r.effective || r.versionYear || '—') },
                              { label: 'Items', value: String(r.count ?? r.items?.length ?? '—') },
                            ],
                          })
                        }
                        className="cursor-pointer bg-[#002855] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#003875]"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: BATCHES */}
      {tab === 'batches' && (
        <div className="space-y-3 border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
              CURRICULUM EDITIONS &amp; BATCHES
            </h3>
            <span className="font-mono text-xs text-slate-500">{batchRows.length} Editions</span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Edition Code</th>
                  <th className="px-3 py-2.5">Program</th>
                  <th className="px-3 py-2.5 text-center">Year</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {batchRows.map((ed) => (
                  <tr key={ed.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono font-black text-[#002855] dark:text-[#E5A823]">
                      {ed.code}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {ed.programCode || ed.program_code || activeProgramCode}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-500">
                      {ed.versionYear || '2026'}
                    </td>
                    <td className="px-3 py-2.5 text-center">{renderStatusPill(ed.status)}</td>
                    <td className="max-w-md truncate px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                      {(ed as unknown as { notes?: string }).notes || ed.title || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: ARCHIVE (1:1 with 16_cpe_past_legacy.png) */}
      {tab === 'archive' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {archiveItems.map((item) => (
            <div
              key={item.code}
              className={cn(
                'flex flex-col justify-between border border-slate-200 border-t-4 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-[#131923]',
                item.bannerBorder,
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-[#002855] px-2 py-0.5 font-mono text-[10px] font-black text-white">
                      {item.badge}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {item.academicYears}
                    </span>
                  </div>
                  <span className="border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                    Archived
                  </span>
                </div>
                <h3 className="mt-3 text-base font-black uppercase tracking-tight text-slate-900 dark:text-white">
                  {item.editionTitle}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {item.generation}
                </p>

                <div className="mt-4 grid grid-cols-3 border-y border-slate-100 py-3 text-center dark:border-slate-800">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">TERMS</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalTerms} Trimester
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">UNITS</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalUnits}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase text-slate-400">COURSES</div>
                    <div className="mt-0.5 text-xs font-black text-slate-900 dark:text-white">
                      {item.totalCourses}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/past-flowchart?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer bg-[#002855] px-3 py-2 text-xs font-bold text-white hover:bg-[#003875]"
                >
                  Flowchart
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/spreadsheet?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Spreadsheet
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/${progSlug}/documents?edition=${encodeURIComponent(item.code)}`)
                  }
                  className="cursor-pointer border border-[#E5A823] bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  Official Docs
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
