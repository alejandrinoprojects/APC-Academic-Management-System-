import { useBootstrapQuery } from '@/api';
import { useAuthStore } from '@/store';

export function usePermissions() {
  const user = useAuthStore((s) => s.user);
  const { data } = useBootstrapQuery();

  const role = user?.roleId ?? 'student';
  const permissions = user?.permissions ?? data?.rolePermissions?.[role] ?? [];

  const can = (permission: string) => {
    if (role === 'admin') return true;
    return permissions.includes(permission);
  };

  const isAdmin = role === 'admin';
  const isExdOrUp = role === 'admin' || role === 'exd';
  const isPdOrUp = role === 'admin' || role === 'exd' || role === 'pd';
  const isStudent = role === 'student';

  return { role, permissions, can, isAdmin, isExdOrUp, isPdOrUp, isStudent };
}
