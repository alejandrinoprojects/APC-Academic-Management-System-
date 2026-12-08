import { normalizeRole } from '@/config/roles';
import { PROGRAM_TO_SLUG } from '@/router/slugs';
import type { AuthUser } from '@/types/auth';

export function resolveDefaultLandingPath(user: AuthUser): string {
  const role = normalizeRole(user.roleId);
  if (role === 'admin' || role === 'exd') return '/';
  const progSlug = user.programCode
    ? PROGRAM_TO_SLUG[user.programCode] ?? user.programCode.toLowerCase()
    : 'cpe';
  if (role === 'student') return `/${progSlug}/curriculum-home`;
  return `/${progSlug}/workbench`;
}
