import { useModalStore } from '@/store';
import type { AuditLogRecord } from './types';

export function AuditDiffModal({ record }: { record: AuditLogRecord }) {
  const closeModal = useModalStore((s) => s.closeModal);

  const diffs = record.diff ?? record.diffs ?? [];
  const actor =
    record.userName && record.userName !== record.role
      ? `${record.userName} (${record.role})`
      : record.role;

  return (
    <div
      id="auditDiffModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      onClick={closeModal}
      role="dialog"
      aria-modal="true"
      aria-label="Field Modifications"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-none border-2 border-[#002855] bg-white shadow-2xl dark:border-[#E5A823] dark:bg-[#181D26]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-center gap-2.5">
            <h3 id="diffModalTitle" className="text-sm font-bold text-slate-900 dark:text-white">
              Modifications for: {record.entity}
            </h3>
            <span id="diffModalRecordId" className="font-mono text-xs font-bold text-slate-500">
              {record.hash || record.id}
            </span>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <div
            id="diffModalMeta"
            className="space-y-1 border border-slate-200 bg-slate-50 p-2.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1 dark:border-slate-700">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Author:</span>{' '}
                {actor}
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Module:</span>{' '}
                {record.systemTypeCode || 'CMS'} &bull;{' '}
                <span className="font-bold">Status:</span>{' '}
                {record.verificationStatus || 'Verified'}
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Timestamp:</span>{' '}
                {record.ts}
              </div>
            </div>
            <div className="pt-1 font-medium text-slate-700 dark:text-slate-300">
              {record.summary}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-100 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <tr>
                  <th className="w-1/4 px-3 py-2">Field / Property</th>
                  <th className="w-3/8 bg-rose-50/50 px-3 py-2 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
                    Previous Value
                  </th>
                  <th className="w-3/8 bg-emerald-50/50 px-3 py-2 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">
                    New Value
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {diffs.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center italic text-slate-400">
                      No field-level diff recorded for this entry.
                    </td>
                  </tr>
                ) : (
                  diffs.map((d, idx) => {
                    const oldTxt = d.old ?? d.oldVal ?? '(empty)';
                    const newTxt = d.new ?? d.newVal ?? '(empty)';
                    return (
                      <tr
                        key={`${d.field}-${idx}`}
                        className="transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <td className="px-3 py-2.5 align-top font-mono font-bold text-slate-900 dark:text-white">
                          {d.field}
                        </td>
                        <td className="break-words bg-rose-50/40 px-3 py-2.5 align-top font-mono text-xs text-rose-800 dark:bg-rose-950/20 dark:text-rose-300">
                          {String(oldTxt)}
                        </td>
                        <td className="break-words bg-emerald-50/40 px-3 py-2.5 align-top font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300">
                          {String(newTxt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-slate-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
          >
            Close Inspection
          </button>
        </div>
      </div>
    </div>
  );
}
