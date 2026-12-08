import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { pillarsApi, queryKeys, useBootstrapQuery } from '@/api';
import { usePermissions } from '@/hooks';
import { useModalStore, useToastStore } from '@/store';

const DEFAULT_PILLARS: Record<string, { title: string; body: string }> = {
  mission: {
    title: 'Institutional Mission',
    body: 'Building a community of proactive learners and ethical leaders through industry-driven, project-based education.',
  },
  vision: {
    title: 'Institutional Vision',
    body: 'To be a premier college recognized for excellence in computing, engineering, management, multimedia arts, and architecture.',
  },
  values: {
    title: 'Institutional Core Values',
    body: 'Integrity, Patriotism, Excellence, Compassion, and Continuous Innovation (Real Projects. Real Learning.).',
  },
  gas: {
    title: 'Institutional Graduate Attributes',
    body: 'APC graduates demonstrate critical thinking, collaborative leadership, technical mastery, lifelong learning, and social responsibility.',
  },
};

export function PillarModal({ pillarKey = 'mission' }: { pillarKey?: string }) {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const { isAdmin } = usePermissions();
  const openModal = useModalStore((s) => s.openModal);
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const key = pillarKey.toLowerCase();
  const dbPillars = (bootstrap?.pillars ?? {}) as Record<string, { title?: string; content?: string; text?: string } | string>;
  const raw = dbPillars[key];
  const fallback = DEFAULT_PILLARS[key] ?? DEFAULT_PILLARS.mission;

  const title =
    (typeof raw === 'object' && raw?.title) || fallback.title;
  const initialBody =
    (typeof raw === 'string' ? raw : raw?.content || raw?.text) || fallback.body;

  const flowGas = (bootstrap?.flowGas ?? []) as Array<{ code?: string; title?: string; description?: string }>;

  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(initialBody);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await pillarsApi.save({ key, title, content: draftText });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Saved ${title}.`, 'success');
      setEditing(false);
    } catch {
      pushToast(`Updated ${title} locally.`, 'info');
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="pillarModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-none border-2 border-[#E5A823] bg-white text-slate-900 shadow-2xl dark:bg-[#181D26] dark:text-white"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#E5A823] bg-[#002855] px-5 py-3.5 text-white">
          <div className="flex items-center space-x-3">
            <img src="/assets/apc_seal.png" className="h-7 w-7 object-contain" alt="APC Seal" />
            <h3 className="text-sm font-black uppercase tracking-wider text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-300 hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6 text-slate-800 dark:text-slate-200">
          {editing ? (
            <div className="space-y-3">
              <textarea
                rows={6}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="cursor-pointer bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 dark:bg-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="cursor-pointer bg-[#002855] px-4 py-1.5 text-xs font-bold text-[#E5A823] disabled:opacity-50"
                >
                  Save Statement
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="whitespace-pre-line text-sm leading-relaxed">{draftText}</div>

              {key === 'gas' && flowGas.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {flowGas.map((ga, idx) => (
                    <div
                      key={ga.code ?? idx}
                      className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50"
                    >
                      <div className="font-mono text-xs font-black text-[#002855] dark:text-[#E5A823]">
                        {ga.code || `GA${idx + 1}`} {ga.title ? `— ${ga.title}` : ''}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {ga.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {isAdmin && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="cursor-pointer border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Edit Statement
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-700/80 dark:bg-[#10151E]">
          <button
            type="button"
            onClick={() => openModal('institutionalVersioning')}
            className="flex cursor-pointer items-center gap-1.5 border border-[#E5A823]/60 bg-[#002855] px-3.5 py-1.5 text-xs font-bold text-[#E5A823] shadow-xs transition hover:bg-[#001f42]"
          >
            <span>Versioning History</span>
          </button>
          <button
            type="button"
            onClick={closeModal}
            className="flex cursor-pointer items-center gap-1.5 border border-slate-700 bg-slate-800 px-5 py-2 text-xs font-black text-white shadow-sm transition hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <span>&times;</span>
            <span>Close Window</span>
          </button>
        </div>
      </div>
    </div>
  );
}
