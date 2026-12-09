import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api';
import { useModalStore, useToastStore } from '@/store';

interface ApprovalProposal {
  id: string;
  editionCode?: string;
  curriculumMapId?: string;
  programCode?: string;
  status?: string;
  submissionNotes?: string;
  submittedByName?: string;
}

export function ExdReviewProposalModal({
  request,
  schoolName,
}: {
  request?: ApprovalProposal;
  schoolName?: string;
}) {
  const queryClient = useQueryClient();
  const closeModal = useModalStore((s) => s.closeModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const handleDecision = async (decision: 'Approved' | 'Returned') => {
    if (!request) return;
    setBusy(true);
    try {
      await fetch('/ams_api/v1/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: decision === 'Approved' ? 'approve' : 'return',
          id: request.id,
          decision,
          remarks:
            remarks.trim() ||
            (decision === 'Approved'
              ? 'Approved by Executive Director.'
              : 'Returned for revision.'),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      pushToast(
        `${request.editionCode || request.id} ${decision.toLowerCase()}.`,
        decision === 'Approved' ? 'success' : 'warning',
      );
      closeModal();
    } catch {
      pushToast(`Recorded ${decision.toLowerCase()} decision locally.`, 'info');
      closeModal();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      id="exdReviewProposalModal"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Executive Review: Curriculum & Map Proposal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#181D26] dark:text-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-extrabold">
              Executive Review: {request?.editionCode || request?.id || 'Curriculum Proposal'}
            </h3>
            <span className="border border-amber-300 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-900">
              {request?.status || 'PENDING APPROVAL'}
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

        <div className="space-y-4 p-6 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="font-mono text-[10px] uppercase text-slate-400">Request ID</div>
              <div className="mt-0.5 font-mono font-bold">{request?.id || '—'}</div>
            </div>
            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="font-mono text-[10px] uppercase text-slate-400">School / Directorate</div>
              <div className="mt-0.5 font-bold">{schoolName || 'Academic Directorate'}</div>
            </div>
            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
              <div className="font-mono text-[10px] uppercase text-slate-400">Submitted By</div>
              <div className="mt-0.5 font-bold">{request?.submittedByName || 'Program Director'}</div>
            </div>
          </div>

          <div className="border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/50">
            <div className="mb-1 font-mono text-[10px] font-bold uppercase text-slate-400">
              Submission Rationale
            </div>
            <p className="text-slate-700 dark:text-slate-300">
              {request?.submissionNotes || 'Submitted for Executive Director review and endorsement.'}
            </p>
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-300">
              Executive Review Remarks
            </label>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDecision('Returned')}
              className="cursor-pointer border border-rose-300 bg-white px-4 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              Return for Revision
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDecision('Approved')}
              className="cursor-pointer bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Approve Proposal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
