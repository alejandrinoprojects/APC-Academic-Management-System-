import { useState } from 'react';
import { useBootstrapQuery } from '@/api';
import { useModalStore } from '@/store';

export function InstitutionalVersioningModal() {
  const { data: bootstrap } = useBootstrapQuery();
  const closeModal = useModalStore((s) => s.closeModal);
  const [tab, setTab] = useState<'mvv' | 'ga'>('mvv');

  const rows = (bootstrap?.versions?.[tab] ?? []) as Array<Record<string, unknown>>;

  return (
    <div
      id="institutionalVersioningModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Institutional Versioning History"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden border-2 border-[#E5A823] bg-white shadow-2xl dark:bg-[#181D26]"
      >
        <div className="flex items-center justify-between border-b-2 border-[#E5A823] bg-[#002855] px-5 py-3.5 text-white">
          <h3 className="text-sm font-black uppercase tracking-wider">
            Institutional Versioning History (MVV &amp; GA)
          </h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-300 hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="flex gap-4 border-b border-slate-200 bg-slate-50 px-5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('mvv')}
            className={`cursor-pointer border-b-2 py-2.5 text-xs font-bold ${
              tab === 'mvv'
                ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                : 'border-transparent text-slate-500'
            }`}
          >
            Mission, Vision &amp; Values
          </button>
          <button
            type="button"
            onClick={() => setTab('ga')}
            className={`cursor-pointer border-b-2 py-2.5 text-xs font-bold ${
              tab === 'ga'
                ? 'border-[#002855] text-[#002855] dark:border-[#E5A823] dark:text-[#E5A823]'
                : 'border-transparent text-slate-500'
            }`}
          >
            Graduate Attributes
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {rows.length === 0 ? (
            <div className="border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
              No archived institutional revisions recorded for {tab.toUpperCase()} yet.
            </div>
          ) : (
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase dark:border-slate-700 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">Version</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r, i) => (
                  <tr key={String(r.id ?? i)}>
                    <td className="px-3 py-2 font-mono font-bold text-[#002855] dark:text-[#E5A823]">
                      {String(r.version ?? r.code ?? `v${i + 1}`)}
                    </td>
                    <td className="px-3 py-2 font-mono">{String(r.status ?? 'Active')}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {String(r.notes ?? r.title ?? '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-slate-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
