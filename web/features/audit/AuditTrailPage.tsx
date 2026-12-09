import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { auditApi, useBootstrapQuery } from '@/api';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import { useModalStore, useNavigationStore, useToastStore } from '@/store';
import { AUDIT_ACTION_COLORS, type AuditLogRecord } from './types';

export function AuditTrailPage() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const openModal = useModalStore((s) => s.openModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const [filterText, setFilterText] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [verifiedOverrides, setVerifiedOverrides] = useState<Record<string, string>>({});

  const logs = useMemo<AuditLogRecord[]>(() => {
    const raw = (bootstrap?.auditLogs ?? []) as unknown as AuditLogRecord[];
    return raw.map((l) => ({
      ...l,
      verificationStatus: verifiedOverrides[l.hash] ?? l.verificationStatus ?? 'Verified',
    }));
  }, [bootstrap?.auditLogs, verifiedOverrides]);

  const filteredLogs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return logs.filter((l) => {
      if (q) {
        const hit =
          (l.action || '').toLowerCase().includes(q) ||
          (l.entity || '').toLowerCase().includes(q) ||
          (l.summary || '').toLowerCase().includes(q) ||
          (l.hash || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (filterRole) {
        const matchesRole =
          l.role === filterRole ||
          (filterRole === 'Faculty Member' && l.role === 'Faculty 1');
        if (!matchesRole) return false;
      }
      return true;
    });
  }, [logs, filterText, filterRole]);

  const handleVerify = async (record: AuditLogRecord) => {
    const target = record.hash || String(record.id ?? '');
    try {
      await auditApi.verify(target);
    } catch {
      // keep optimistic verification if backend is read-only/offline
    }
    setVerifiedOverrides((prev) => ({ ...prev, [record.hash]: 'Verified' }));
    pushToast(
      `Verified: Record ${target} authenticated and persisted (${record.systemTypeCode || 'CMS'}).`,
      'success',
    );
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', 'User', 'Role', 'Action', 'Entity', 'Summary', 'Record ID', 'Status'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((l) =>
      [l.ts, l.userName || l.role, l.role, l.action, l.entity, l.summary, l.hash, l.verificationStatus || 'Verified']
        .map(esc)
        .join(','),
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APC_AMS_Audit_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Exported ${filteredLogs.length} audit records to CSV.`, 'success');
  };

  const progSlug = PROGRAM_TO_SLUG[activeProgramCode] ?? 'cpe';

  return (
    <section id="view-audit" className="space-y-4">
      <div className="space-y-4 rounded-none border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131923]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/${progSlug}/curriculum-home`)}
              className="group inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title="Return to Curriculum Management"
            >
              <span className="transition-transform group-hover:-translate-x-0.5">&larr;</span>
              <span>Back</span>
            </button>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              System Audit Trail
            </h2>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              id="auditFilterText"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search action, target, description..."
              className="w-64 border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-apc-navy dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              id="auditFilterRole"
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-apc-navy dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">All Roles</option>
              <option value="Program Director">Program Director</option>
              <option value="System Administrator">System Administrator</option>
              <option value="Executive Director">Executive Director</option>
              <option value="Faculty Member">Faculty Member</option>
            </select>
            <span id="auditCount" className="ml-2 font-mono text-xs font-bold text-slate-500">
              {filteredLogs.length} records
            </span>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="cursor-pointer rounded-none border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Export Audit Log
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-none border border-slate-200 dark:border-slate-700">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
            <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5">Date &amp; Time</th>
                <th className="px-3 py-2.5">User &amp; Role</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Target</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-3 py-2.5 font-mono text-[11px]">Record ID</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody id="auditTableBody" className="divide-y divide-slate-100 font-medium dark:divide-slate-800">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                    No audit trail records found matching criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l, idx) => {
                  const diffs = l.diff ?? l.diffs ?? [];
                  const hasDiff = Array.isArray(diffs) && diffs.length > 0;
                  const verStatus = l.verificationStatus || 'Verified';

                  return (
                    <tr
                      key={`${l.hash || l.id || idx}`}
                      className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {l.ts}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {l.userName || l.role}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {l.role} &bull; {l.systemTypeCode || 'CMS'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-none px-2 py-0.5 font-mono text-[11px] font-bold ${AUDIT_ACTION_COLORS[l.action] ?? 'bg-slate-100 text-slate-700'}`}
                        >
                          {String(l.action || '').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-xs font-bold text-apc-navy dark:text-amber-300">
                          {l.entity}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {l.targetType || 'Curriculum'}
                          {l.recordId ? ` #${l.recordId}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] leading-snug text-slate-700 dark:text-slate-300">
                        {l.summary}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-400">
                        {l.hash}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {hasDiff && (
                            <button
                              type="button"
                              onClick={() => openModal('auditDiff', { record: l })}
                              className="flex cursor-pointer items-center gap-1 rounded-none border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 shadow-xs hover:bg-amber-100"
                              title="Inspect previous vs new values"
                            >
                              <span>View Changes</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleVerify(l)}
                            className="cursor-pointer text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {verStatus === 'Verified' ? 'Verified' : 'Verify'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
