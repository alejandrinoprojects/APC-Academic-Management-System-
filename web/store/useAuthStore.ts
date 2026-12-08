import { create } from 'zustand';
import { setApiSessionToken } from '@/api/client';
import { authApi } from '@/api/endpoints';
import { normalizeRole } from '@/config/roles';
import type { AuthUser, UserRole } from '@/types/auth';

const SESSION_STORAGE_KEY = 'apc_ams_session_v1';

interface StoredSession {
  user: AuthUser;
  sessionToken: string | null;
}

function loadStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed && parsed.user && parsed.user.email) {
      setApiSessionToken(parsed.sessionToken ?? null);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function persistSession(session: StoredSession | null) {
  if (typeof window === 'undefined') return;
  try {
    if (session) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function buildFallbackUser(roleId: UserRole, email?: string): AuthUser {
  const defaults: Record<UserRole, Omit<AuthUser, 'id' | 'roleId'>> = {
    admin: {
      email: email || 'admin@apc.edu.ph',
      fullName: 'System Administrator',
      avatarInitials: 'SA',
      roleName: 'System Administrator',
      accessScope: 'Institutional',
      defaultHome: '/',
    },
    exd: {
      email: email || 'exd.soe@apc.edu.ph',
      fullName: 'Executive Director (SoE)',
      avatarInitials: 'ED',
      roleName: 'Executive Director',
      accessScope: 'School',
      schoolId: 'soe',
      schoolShortCode: 'SOE',
      schoolName: 'School of Engineering',
      defaultHome: '/soe',
    },
    pd: {
      email: email || 'pd.cpe@apc.edu.ph',
      fullName: 'Program Director (BSCpE)',
      avatarInitials: 'PD',
      roleName: 'Program Director',
      accessScope: 'Program',
      schoolId: 'soe',
      schoolShortCode: 'SOE',
      programCode: 'BSCpE',
      defaultHome: '/cpe/workbench',
    },
    faculty: {
      email: email || 'faculty@apc.edu.ph',
      fullName: 'Faculty Member',
      avatarInitials: 'FM',
      roleName: 'Faculty Member',
      accessScope: 'Program',
      schoolId: 'soe',
      programCode: 'BSCpE',
      defaultHome: '/cpe/workbench',
    },
    student: {
      email: email || 'student@student.apc.edu.ph',
      fullName: 'APC Student',
      avatarInitials: 'ST',
      roleName: 'Student Viewer',
      accessScope: 'Viewer',
      schoolId: 'soe',
      programCode: 'BSCpE',
      defaultHome: '/cpe/curriculum-home',
    },
  };

  return {
    id: `fallback-${roleId}`,
    roleId,
    ...defaults[roleId],
  };
}

interface AuthState {
  user: AuthUser | null;
  sessionToken: string | null;
  isAuthenticated: boolean;
  setSession: (user: AuthUser, sessionToken?: string | null) => void;
  switchAccount: (target: AuthUser) => Promise<AuthUser>;
  logout: () => Promise<void>;
  canAccessSchool: (schoolId: string) => boolean;
  canAccessProgram: (programCode: string) => boolean;
}

const initial = loadStoredSession();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initial?.user ?? null,
  sessionToken: initial?.sessionToken ?? null,
  isAuthenticated: Boolean(initial?.user),

  setSession: (rawUser, sessionToken = null) => {
    const user: AuthUser = {
      ...rawUser,
      roleId: normalizeRole(rawUser.roleId),
      fullName: rawUser.fullName || rawUser.roleName || 'APC User',
      avatarInitials: rawUser.avatarInitials || 'U',
    };
    setApiSessionToken(sessionToken);
    persistSession({ user, sessionToken });
    set({ user, sessionToken, isAuthenticated: true });
  },

  switchAccount: async (target) => {
    try {
      const res = await authApi.switchUser({
        userId: target.id && !target.id.startsWith('fallback-') ? target.id : undefined,
        email: target.email,
      });
      if (res?.user) {
        get().setSession(res.user, res.sessionToken ?? null);
        return res.user;
      }
    } catch {
      // Offline / API disconnected fallback
    }
    get().setSession(target, null);
    return target;
  },

  logout: async () => {
    const token = get().sessionToken;
    try {
      if (token) {
        await authApi.logout(token);
      }
    } catch {
      // ignore network error on sign out
    }
    setApiSessionToken(null);
    persistSession(null);
    set({ user: null, sessionToken: null, isAuthenticated: false });
  },

  canAccessSchool: (schoolId) => {
    const user = get().user;
    if (!user) return false;
    if (user.roleId === 'admin') return true;
    const target = schoolId.toLowerCase();
    if (user.schoolId && user.schoolId.toLowerCase() === target) return true;
    if (user.assignedSchoolIds?.some((s) => s.toLowerCase() === target)) return true;
    return false;
  },

  canAccessProgram: (programCode) => {
    const user = get().user;
    if (!user) return false;
    if (user.roleId === 'admin' || user.roleId === 'exd') return true;
    const target = programCode.toLowerCase();
    if (user.programCode && user.programCode.toLowerCase() === target) return true;
    if (user.assignedPrograms?.some((p) => p.toLowerCase() === target)) return true;
    return false;
  },
}));
