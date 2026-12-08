import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { obeApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useToastStore } from '@/store';

type ObeTab = 'hierarchy' | 'peo-ga' | 'so-peo';

interface ObeItem {
  id: string;
  code: string;
  title?: string;
  description?: string;
  text?: string;
}

export function ObeMatrixPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [tab, setTab] = useState<ObeTab>('hierarchy');

  const gas = useMemo<ObeItem[]>(
    () =>
      ((bootstrap?.flowGas ?? []) as Array<Record<string, unknown>>).map((g, i) => ({
        id: String(g.id ?? `ga-${i + 1}`),
        code: String(g.code ?? `GA${i + 1}`),
        title: String(g.title ?? ''),
        description: String(g.description ?? g.text ?? ''),
      })),
    [bootstrap?.flowGas],
  );

  const peos = useMemo<ObeItem[]>(
    () =>
      ((bootstrap?.flowPeos ?? []) as Array<Record<string, unknown>>).map((p, i) => ({
        id: String(p.id ?? `peo-${i + 1}`),
        code: String(p.code ?? `PEO${i + 1}`),
        title: String(p.title ?? ''),
        description: String(p.description ?? p.text ?? ''),
      })),
    [bootstrap?.flowPeos],
  );

  const sos = useMemo<ObeItem[]>(
    () =>
      ((bootstrap?.flowSos ?? []) as Array<Record<string, unknown>>).map((s, i) => ({
        id: String(s.id ?? `so-${i + 1}`),
        code: String(s.code ?? `SO-${String.fromCharCode(65 + i)}`),
        title: String(s.title ?? ''),
        description: String(s.description ?? s.text ?? ''),
      })),
    [bootstrap?.flowSos],
  );

  const [peoGaLinks, setPeoGaLinks] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    ((bootstrap?.peoGaMappings ?? []) as Array<Record<string, unknown>>).forEach((m) => {
      const k = `${m.peoId ?? m.peo_id ?? m.peo}:${m.gaId ?? m.ga_id ?? m.ga}`;
      map[k] = true;
    });
    return map;
  });

  const [soPeoLinks, setSoPeoLinks] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    ((bootstrap?.soPeoMappings ?? []) as Array<Record<string, unknown>>).forEach((m) => {
      const k = `${m.soId ?? m.so_id ?? m.so}:${m.peoId ?? m.peo_id ?? m.peo}`;
      map[k] = true;
    });
    return map;
  });

  const [saving, setSaving] = useState(false);

  const toggleLink = (setter: typeof setPeoGaLinks, key: string) => {
    if (!isPdOrUp) return;
    setter((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveLinks = async () => {
    setSaving(true);
    try {
      await obeApi.save({
        action: 'save_mappings',
        programCode: activeProgramCode,
        peoGaLinks,
        soPeoLinks,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast('OBE outcome alignment mappings saved.', 'success');
    } catch {
      pushToast('OBE mappings updated locally.', 'info');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="view-obe" className="space-y-4">
      <div className="space-y-5 border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              &larr; Back
            </button>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Outcomes-Based Education (OBE) Architecture — {activeProgramCode}
              </h2>
              <p className="font-mono text-[11px] text-slate-500">
                {gas.length} Graduate Attributes &bull; {peos.length} PEOs &bull; {sos.length} Student Outcomes
              </p>
            </div>
          </div>

          {isPdOrUp && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLinks()}
              className="cursor-pointer border border-[#E5A823] bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] hover:bg-[#003875]"
            >
              Save OBE Mappings
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-4 border-b border-slate-200 dark:border-slate-800">
          {(
            [
              ['hierarchy', 'Outcomes Hierarchy (GA → PEO → SO)'],
              ['peo-ga', 'PEO × GA Alignment Matrix'],
              ['so-peo', 'SO × PEO Alignment Matrix'],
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

        {/* TAB 1: HIERARCHY */}
        {tab === 'hierarchy' && (
          <div className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-3">
            {[
              { title: 'Graduate Attributes (GA)', items: gas, border: 'border-t-purple-600' },
              { title: 'Program Educational Objectives (PEO)', items: peos, border: 'border-t-[#002855] dark:border-t-[#E5A823]' },
              { title: 'Student Outcomes (SO)', items: sos, border: 'border-t-emerald-600' },
            ].map((col) => (
              <div
                key={col.title}
                className={`space-y-2 border border-slate-200 border-t-4 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50 ${col.border}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                    {col.title}
                  </h3>
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    {col.items.length}
                  </span>
                </div>
                <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                  {col.items.length === 0 ? (
                    <div className="py-4 text-center italic text-slate-400">No items defined</div>
                  ) : (
                    col.items.map((item) => (
                      <div
                        key={item.id}
                        className="border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-[#181D26]"
                      >
                        <div className="font-mono font-black text-[#002855] dark:text-[#E5A823]">
                          {item.code} {item.title ? `— ${item.title}` : ''}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.description}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 2: PEO × GA MATRIX */}
        {tab === 'peo-ga' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="px-3 py-2">PEO</th>
                  {gas.map((g) => (
                    <th key={g.id} title={g.description} className="px-2 py-2 text-center font-mono">
                      {g.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {peos.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                      {p.code}
                    </td>
                    {gas.map((g) => {
                      const k = `${p.id}:${g.id}`;
                      const checked = Boolean(peoGaLinks[k] || peoGaLinks[`${p.code}:${g.code}`]);
                      return (
                        <td key={g.id} className="border-l border-slate-100 p-1 text-center dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => toggleLink(setPeoGaLinks, k)}
                            className={`h-7 w-9 cursor-pointer font-mono text-xs font-black ${
                              checked
                                ? 'bg-[#002855] text-[#E5A823]'
                                : 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-600'
                            }`}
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
        )}

        {/* TAB 3: SO × PEO MATRIX */}
        {tab === 'so-peo' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-300 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="px-3 py-2">Student Outcome (SO)</th>
                  {peos.map((p) => (
                    <th key={p.id} title={p.description} className="px-2 py-2 text-center font-mono">
                      {p.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sos.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {s.code}
                    </td>
                    {peos.map((p) => {
                      const k = `${s.id}:${p.id}`;
                      const checked = Boolean(soPeoLinks[k] || soPeoLinks[`${s.code}:${p.code}`]);
                      return (
                        <td key={p.id} className="border-l border-slate-100 p-1 text-center dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => toggleLink(setSoPeoLinks, k)}
                            className={`h-7 w-9 cursor-pointer font-mono text-xs font-black ${
                              checked
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-600'
                            }`}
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
        )}
      </div>
    </section>
  );
}
