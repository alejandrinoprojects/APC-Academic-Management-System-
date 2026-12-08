import type { UserRole } from '@/types/auth';

export const ROLE_META: Record<
  UserRole,
  { code: string; label: string; shortCode: string; badgeClass: string }
> = {
  admin: {
    code: 'admin',
    label: 'System Administrator',
    shortCode: 'a',
    badgeClass: 'bg-apc-blue text-white',
  },
  exd: {
    code: 'exd',
    label: 'Executive Director',
    shortCode: 'x',
    badgeClass: 'bg-indigo-700 text-white',
  },
  pd: {
    code: 'pd',
    label: 'Program Director',
    shortCode: 'p',
    badgeClass: 'bg-emerald-700 text-white',
  },
  faculty: {
    code: 'faculty',
    label: 'Faculty Member',
    shortCode: 'f',
    badgeClass: 'bg-amber-600 text-white',
  },
  student: {
    code: 'student',
    label: 'Student',
    shortCode: 's',
    badgeClass: 'bg-slate-600 text-white',
  },
};

export function normalizeRole(raw?: string | null): UserRole {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'a' || val === 'admin') return 'admin';
  if (val === 'x' || val === 'exd') return 'exd';
  if (val === 'p' || val === 'pd') return 'pd';
  if (val === 'f' || val === 'faculty') return 'faculty';
  return 'student';
}
