export interface AuditDiffEntry {
  field: string;
  old?: unknown;
  oldVal?: unknown;
  new?: unknown;
  newVal?: unknown;
}

export interface AuditLogRecord {
  id?: string | number;
  ts: string;
  role: string;
  userName?: string;
  action: string;
  entity: string;
  targetType?: string;
  recordId?: string | number;
  summary: string;
  hash: string;
  systemTypeCode?: string;
  verificationStatus?: string;
  diff?: AuditDiffEntry[] | null;
  diffs?: AuditDiffEntry[] | null;
}

export const AUDIT_ACTION_COLORS: Record<string, string> = {
  CURRICULUM_CREATE: 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-black',
  DOCUMENT_EDIT: 'bg-purple-50 text-purple-700 border border-purple-200 font-bold',
  COURSE_CREATE: 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-black',
  COURSE_EDIT: 'bg-amber-50 text-amber-800 border border-amber-300 font-bold',
  CURRICULUM_APPROVE: 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-black',
  SYLLABUS_UPDATE: 'bg-sky-50 text-sky-800 border border-sky-300 font-bold',
  SHEET_SAVE: 'bg-blue-50 text-blue-700 border border-blue-200',
  SO_UPDATE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  GA_UPDATE: 'bg-purple-50 text-purple-700 border border-purple-200',
  VISION_UPDATE: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  TASK_DELEGATE: 'bg-amber-50 text-amber-700 border border-amber-200',
  DELEGATION_UPDATE: 'bg-teal-50 text-teal-700 border border-teal-200',
  DELEGATION_REVOKE: 'bg-rose-50 text-rose-700 border border-rose-200',
  INGEST_FLOWCHART: 'bg-blue-50 text-blue-700 border border-blue-200',
  IMPORT_FLOWCHART: 'bg-blue-50 text-blue-700 border border-blue-200',
  VALIDATE_DAG: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  VERIFY_PREREQS: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  VERSION_CREATE: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  VERSION_STATE_CHANGE: 'bg-cyan-50 text-cyan-700 border border-cyan-200',
  SCHOOL_UPDATE: 'bg-purple-50 text-purple-700 border border-purple-200',
};
