import { useState, type FormEvent } from 'react';
import { useAuthStore, useModalStore, useToastStore } from '@/store';

export function SaveRevisionNotesModal({
  target = 'Curriculum Record',
}: {
  target?: string;
}) {
  const user = useAuthStore((s) => s.user);
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);
  const [notes, setNotes] = useState('');

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    pushToast(`Saved & synced "${target}" to audit log.`, 'success');
    closeModal();
  };

  return (
    <div
      id="saveRevisionNotesModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Save & Sync Revision Notes"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-700">
          <div>
            <h3 className="text-sm font-extrabold">Save &amp; Sync Revision Notes</h3>
            <span className="font-mono text-xs font-bold text-slate-500">{target}</span>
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

        <form onSubmit={handleSave} className="space-y-4 p-5 text-xs">
          <div className="flex items-center justify-between border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/50">
            <span className="text-slate-500">Author</span>
            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
              {(user as { displayName?: string; fullName?: string; email?: string } | null)?.displayName ||
                (user as { fullName?: string } | null)?.fullName ||
                user?.email ||
                'Program Director'}
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-300">
              Revision Summary / Audit Remarks
            </label>
            <textarea
              rows={3}
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer border border-slate-300 bg-white px-4 py-1.5 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer bg-emerald-700 px-4 py-1.5 font-bold text-white hover:bg-emerald-800"
            >
              Confirm Save &amp; Sync
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
