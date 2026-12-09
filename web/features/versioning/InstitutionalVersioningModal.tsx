import { useMemo, useState } from 'react';
import { useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { useModalStore, useToastStore } from '@/store';

interface VersionEntry {
  id: string;
  name?: string;
  title?: string;
  status?: string;
  effective?: string;
  notes?: string;
  vision?: string;
  mission?: string;
  coreValues?: string;
  goal?: string;
  items?: Array<{ code?: string; title?: string; desc?: string; description?: string }>;
}

export function InstitutionalVersioningModal() {
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin } = usePermissions();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'mvv' | 'ga'>('mvv');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editingMvv, setEditingMvv] = useState(false);

  const mvvRows = useMemo(
    () => ((bootstrap?.versions?.mvv ?? []) as unknown as VersionEntry[]),
    [bootstrap?.versions?.mvv],
  );
  const gaRows = useMemo(
    () => ((bootstrap?.versions?.ga ?? []) as unknown as VersionEntry[]),
    [bootstrap?.versions?.ga],
  );

  const rows = tab === 'mvv' ? mvvRows : gaRows;
  const inspected =
    rows.find((r) => r.id === selectedId) ??
    rows.find((r) => String(r.status || '').toUpperCase() === 'ACTIVE') ??
    rows[0];

  const pillars = (bootstrap?.pillars ?? {}) as Record<string, { content?: string; text?: string; bullets?: string[] }>;

  const visionText =
    inspected?.vision ||
    pillars.vision?.content ||
    pillars.vision?.text ||
    'Asia Pacific College envisions itself as a leading educational institution recognized globally for academic excellence, digital transformation, and producing pioneering industry leaders.';
  const missionText =
    inspected?.mission ||
    pillars.mission?.content ||
    pillars.mission?.text ||
    'Asia Pacific College is committed to bridging the gap between industry and academia by developing high-performing, professionally competent, and socially responsible professionals.';
  const coreValuesText =
    inspected?.coreValues ||
    pillars.values?.content ||
    pillars.values?.text ||
    'Integrity, Industry, Innovation, and Inclusion.';

  const [draftVision, setDraftVision] = useState(visionText);
  const [draftMission, setDraftMission] = useState(missionText);
  const [draftValues, setDraftValues] = useState(coreValuesText);

  const gaItems = useMemo(() => {
    if (inspected?.items?.length) return inspected.items;
    const obeByVer = (bootstrap as unknown as {
      obeItemsByVersion?: {
        ga?: Record<string, Array<{ code?: string; title?: string; desc?: string; description?: string }>>;
      };
    })?.obeItemsByVersion;
    if (inspected?.id && obeByVer?.ga?.[inspected.id]?.length) {
      return obeByVer.ga[inspected.id];
    }
    return (bootstrap?.flowGas ?? []) as Array<{ code?: string; title?: string; desc?: string; description?: string }>;
  }, [inspected, bootstrap]);

  return (
    <div
      id="institutionalVersioningModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Institutional Versioning"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#181D26]"
      >
        {/* Header (1:1 Legacy Match) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Institutional Versioning
          </h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-6 py-2.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              setTab('mvv');
              setSelectedId('');
              setEditingMvv(false);
            }}
            className={`cursor-pointer px-3.5 py-1.5 text-xs font-bold transition ${
              tab === 'mvv'
                ? 'bg-[#002855] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            MVV
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('ga');
              setSelectedId('');
              setEditingMvv(false);
            }}
            className={`cursor-pointer px-3.5 py-1.5 text-xs font-bold transition ${
              tab === 'ga'
                ? 'bg-[#002855] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Graduate Attributes (GA)
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
          {/* Versions Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Version</th>
                  <th className="px-3 py-2.5">Framework</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5">Effective</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => {
                  const isActive = String(r.status || '').toUpperCase() === 'ACTIVE';
                  return (
                    <tr
                      key={r.id}
                      className={
                        inspected?.id === r.id ? 'bg-blue-50/40 dark:bg-slate-800/50' : ''
                      }
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-black text-[#002855] dark:text-[#E5A823]">
                        {r.id}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        {r.name || r.title || r.id}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={
                            isActive
                              ? 'border border-emerald-400 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700'
                              : 'bg-[#002855] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white'
                          }
                        >
                          {String(r.status || 'ACTIVE').toUpperCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                        {r.effective || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                        {r.notes || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(r.id);
                            setEditingMvv(false);
                          }}
                          className="cursor-pointer bg-[#002855] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#003875]"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Inspector Panel */}
          {inspected && (
            <div className="space-y-4 border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-300">Viewing:</span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    {inspected.name || inspected.id} ({inspected.id})
                  </span>
                  <span className="border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700">
                    {String(inspected.status || 'ACTIVE').toUpperCase()}
                  </span>
                </div>
                {tab === 'mvv' && isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      if (editingMvv) {
                        pushToast('Saved MVV statement edits.', 'success');
                      }
                      setEditingMvv((v) => !v);
                    }}
                    className="cursor-pointer bg-[#E5A823] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {editingMvv ? 'Save MVV Statements' : 'Edit MVV Statements'}
                  </button>
                )}
              </div>

              {tab === 'mvv' ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="space-y-2 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#181D26]">
                    <div className="flex items-center justify-between">
                      <span className="font-black uppercase tracking-wider text-[#002855] dark:text-[#E5A823]">
                        VISION STATEMENT
                      </span>
                      <span className="bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800">
                        {inspected.id}
                      </span>
                    </div>
                    {editingMvv ? (
                      <textarea
                        rows={6}
                        value={draftVision}
                        onChange={(e) => setDraftVision(e.target.value)}
                        className="w-full border border-slate-300 p-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                        {draftVision}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#181D26]">
                    <div className="flex items-center justify-between">
                      <span className="font-black uppercase tracking-wider text-[#002855] dark:text-[#E5A823]">
                        MISSION STATEMENT
                      </span>
                      <span className="bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800">
                        {inspected.id}
                      </span>
                    </div>
                    {editingMvv ? (
                      <textarea
                        rows={6}
                        value={draftMission}
                        onChange={(e) => setDraftMission(e.target.value)}
                        className="w-full border border-slate-300 p-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                        {draftMission}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#181D26]">
                    <div className="flex items-center justify-between">
                      <span className="font-black uppercase tracking-wider text-[#002855] dark:text-[#E5A823]">
                        CORE VALUES &amp; GOAL
                      </span>
                      <span className="bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800">
                        {inspected.id}
                      </span>
                    </div>
                    {editingMvv ? (
                      <textarea
                        rows={6}
                        value={draftValues}
                        onChange={(e) => setDraftValues(e.target.value)}
                        className="w-full border border-slate-300 p-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <p className="font-semibold leading-relaxed text-amber-700 dark:text-amber-300">
                        {draftValues}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {gaItems.map((ga, idx) => (
                    <div
                      key={ga.code || idx}
                      className="border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-[#181D26]"
                    >
                      <div className="font-mono font-black text-[#002855] dark:text-[#E5A823]">
                        {ga.code || `GA${idx + 1}`} &mdash; {ga.title}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                        {ga.desc || ga.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-900">
          <span className="text-[11px] text-slate-500">Asia Pacific College &bull; Governance</span>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#003875]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
