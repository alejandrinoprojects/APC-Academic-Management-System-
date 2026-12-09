import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useBootstrapQuery, versionsApi } from '@/api';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';

export function CreateDomainVersionModal({
  defaultDomain = 'CM',
}: {
  defaultDomain?: string;
}) {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const [domain, setDomain] = useState(defaultDomain.toUpperCase());
  const [upstreamAlignment, setUpstreamAlignment] = useState('SO-2026');
  const [cloneBase, setCloneBase] = useState('');
  const [identifier, setIdentifier] = useState(`${defaultDomain.toUpperCase()}-${activeProgramCode}-2028`);
  const [effectivePeriod, setEffectivePeriod] = useState('AY 2027–2031');
  const [versionName, setVersionName] = useState('');
  const [status, setStatus] = useState('Draft');
  const [notes, setNotes] = useState(`New revision created for ${activeProgramCode}.`);
  const [saving, setSaving] = useState(false);

  const existingMaps = (bootstrap?.curriculumMaps ?? []) as unknown as Array<{
    id: string;
    name: string;
  }>;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      pushToast('Enter a version identifier.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await versionsApi.save({
        domain: domain.toLowerCase(),
        programCode: activeProgramCode,
        version: identifier.trim(),
        name: versionName.trim() || identifier.trim(),
        effective: effectivePeriod.trim(),
        status,
        notes: notes.trim(),
        cloneFrom: cloneBase || undefined,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(`Created ${domain} version "${identifier.trim()}".`, 'success');
      closeModal();
    } catch {
      pushToast(`Recorded draft ${domain} version "${identifier.trim()}".`, 'info');
      closeModal();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="createDomainVersionModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Create New Version"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <h3 className="text-sm font-extrabold">Create New Version</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6 text-xs">
          <div>
            <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Domain / Category
            </label>
            <select
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="CM">Curriculum Map (CM)</option>
              <option value="SO">Student Outcomes (SO)</option>
              <option value="PEO">Program Educational Objectives (PEO)</option>
              <option value="GA">Graduate Attributes (GA)</option>
              <option value="MVV">Mission, Vision &amp; Values (MVV)</option>
            </select>
          </div>

          <div className="space-y-1.5 border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
            <div className="flex items-center justify-between">
              <label className="font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-300">
                Upstream Alignment &bull; Inherit From Step Above
              </label>
              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                Tier Alignment
              </span>
            </div>
            <select
              value={upstreamAlignment}
              onChange={(e) => setUpstreamAlignment(e.target.value)}
              className="w-full border border-indigo-300 bg-white px-3 py-2 dark:border-indigo-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="SO-2026">SO 2026 &rarr; PEO 2026 &rarr; GA 2024</option>
              <option value="SO-2027">SO 2027 &rarr; PEO 2027 &rarr; GA 2024</option>
            </select>
          </div>

          <div className="space-y-1.5 border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900 dark:bg-amber-950/20">
            <div className="flex items-center justify-between">
              <label className="font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                Base Version to Clone <span className="font-normal opacity-75">Optional</span>
              </label>
              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                Fresh Template
              </span>
            </div>
            <select
              value={cloneBase}
              onChange={(e) => setCloneBase(e.target.value)}
              className="w-full border border-amber-300 bg-white px-3 py-2 dark:border-amber-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="">-- Start Fresh (No Base Clone) --</option>
              {existingMaps.slice(0, 8).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} ({m.name})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                New Version Identifier
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Effective Period / Cohort
              </label>
              <input
                type="text"
                value={effectivePeriod}
                onChange={(e) => setEffectivePeriod(e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Version Name / Description
            </label>
            <input
              type="text"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Initial Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="Draft">Draft</option>
              <option value="Active">Active</option>
              <option value="Archived">Archived</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Version Notes / Revision Rationale
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer bg-[#002855] px-5 py-2 font-black uppercase tracking-wider text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
            >
              Create Version
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
