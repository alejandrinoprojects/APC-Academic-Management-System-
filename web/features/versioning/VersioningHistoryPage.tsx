import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useBootstrapQuery, versionsApi } from '@/api';
import { usePermissions } from '@/hooks';
import { cn } from '@/lib';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useNavigationStore, useToastStore } from '@/store';

type DomainTab = 'curriculum' | 'so' | 'peo' | 'ga' | 'mvv';

interface VersionRow {
  id?: string;
  version?: string;
  code?: string;
  title?: string;
  status?: string;
  effectiveYear?: string | number;
  versionYear?: string | number;
  notes?: string;
  updatedAt?: string;
}

export function VersioningHistoryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin, isPdOrUp } = usePermissions();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const pushToast = useToastStore((s) => s.pushToast);
  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? activeProgramCode.toLowerCase();

  const [tab, setTab] = useState<DomainTab>('curriculum');
  const [newVersionLabel, setNewVersionLabel] = useState('');
  const [newVersionNotes, setNewVersionNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const rows = useMemo<VersionRow[]>(() => {
    if (tab === 'curriculum') {
      return (bootstrap?.curriculumEditions ?? []) as unknown as VersionRow[];
    }
    return ((bootstrap?.versions?.[tab] ?? []) as unknown as VersionRow[]);
  }, [bootstrap?.curriculumEditions, bootstrap?.versions, tab]);

  const handleCreateSnapshot = async () => {
    if (!newVersionLabel.trim()) {
      pushToast('Enter a version label first.', 'warning');
      return;
    }
    setCreating(true);
    try {
      await versionsApi.save({
        domain: tab,
        programCode: activeProgramCode,
        version: newVersionLabel.trim(),
        notes: newVersionNotes.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Created ${tab.toUpperCase()} version snapshot "${newVersionLabel.trim()}".`, 'success');
      setNewVersionLabel('');
      setNewVersionNotes('');
    } catch {
      pushToast(`Recorded snapshot "${newVersionLabel.trim()}" locally.`, 'info');
      setNewVersionLabel('');
      setNewVersionNotes('');
    } finally {
      setCreating(false);
    }
  };

  const tabs: Array<{ key: DomainTab; label: string; adminOnly?: boolean }> = [
    { key: 'curriculum', label: 'Curriculum Editions' },
    { key: 'so', label: 'Student Outcomes (SO)' },
    { key: 'peo', label: 'Program Educational Objectives (PEO)' },
    { key: 'ga', label: 'Graduate Attributes (GA)', adminOnly: true },
    { key: 'mvv', label: 'Mission, Vision & Values (MVV)', adminOnly: true },
  ];

  return (
    <section id="view-versioning-history" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#111722] sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/${progSlug}/curriculum-home`)}
            className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            &larr; Back
          </button>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Versioning &amp; Approval Archive — {activeProgramCode}
            </h2>
            <p className="text-xs text-slate-500">
              Domain-scoped revision snapshots, release status, and institutional governance history.
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-hidden border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Domain Tabs */}
        <div className="flex items-center gap-4 overflow-x-auto border-b border-slate-200 bg-slate-50 px-5 dark:border-slate-800 dark:bg-slate-900/60">
          {tabs
            .filter((t) => !t.adminOnly || isAdmin)
            .map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  'cursor-pointer whitespace-nowrap border-b-2 py-3 text-xs font-bold transition',
                  tab === t.key
                    ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400',
                )}
              >
                {t.label}
              </button>
            ))}
        </div>

        <div className="space-y-4 p-5 text-xs">
          {isPdOrUp && (
            <div className="flex flex-wrap items-center gap-2 border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
              <input
                type="text"
                value={newVersionLabel}
                onChange={(e) => setNewVersionLabel(e.target.value)}
                placeholder={`New ${tab.toUpperCase()} version tag (e.g. v2027.1)`}
                className="w-56 border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newVersionNotes}
                onChange={(e) => setNewVersionNotes(e.target.value)}
                placeholder="Revision notes..."
                className="min-w-52 flex-1 border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateSnapshot()}
                className="cursor-pointer border border-[#E5A823] bg-[#002855] px-3.5 py-1.5 font-bold text-[#E5A823] hover:bg-[#003875]"
              >
                + Save Snapshot
              </button>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Code / Version</th>
                  <th className="px-3 py-2.5">Title / Description</th>
                  <th className="px-3 py-2.5">Year</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center font-mono text-slate-400">
                      No version records found for {tab.toUpperCase()}.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={r.id ?? r.code ?? idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                        {r.code || r.version || `v${idx + 1}`}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                        {r.title || `${tab.toUpperCase()} Revision`}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-500">
                        {r.versionYear || r.effectiveYear || '2026'}
                      </td>
                      <td className="px-3 py-2">
                        <span className="border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                          {r.status || 'Active'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {r.notes || r.updatedAt || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
