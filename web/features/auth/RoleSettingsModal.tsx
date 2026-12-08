import { useNavigate } from 'react-router-dom';
import { useBootstrapQuery } from '@/api';
import {
  buildFallbackUser,
  useAuthStore,
  useModalStore,
  useThemeStore,
  useToastStore,
} from '@/store';
import type { AuthUser, UserRole } from '@/types/auth';
import { resolveDefaultLandingPath } from './landing';

function roleAvatarStyle(roleId: UserRole | string): string {
  switch (roleId) {
    case 'admin':
      return 'bg-rose-900/10 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300';
    case 'exd':
      return 'bg-emerald-900/10 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300';
    case 'pd':
      return 'bg-blue-900/10 dark:bg-blue-950 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300';
    case 'faculty':
      return 'bg-purple-900/10 dark:bg-purple-950 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300';
    default:
      return 'bg-sky-900/10 dark:bg-sky-950 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300';
  }
}

export function RoleSettingsModal() {
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const user = useAuthStore((s) => s.user);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const logout = useAuthStore((s) => s.logout);
  const closeModal = useModalStore((s) => s.closeModal);
  const { theme, toggleTheme } = useThemeStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const activeUser = user ?? buildFallbackUser('admin');
  const dbUsers = (bootstrap?.users ?? []).filter(
    (u) => String(u.roleId) !== 'system' && u.isActive !== false,
  );

  const handleSwitch = async (target: AuthUser) => {
    const switched = await switchAccount(target);
    closeModal();
    pushToast(`Switched active role to ${switched.fullName} (${switched.roleName})`, 'success');
    navigate(resolveDefaultLandingPath(switched));
  };

  const handleSignOut = async () => {
    closeModal();
    await logout();
    pushToast('Signed out of APC RAMS Curriculum Suite.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <div
      id="loginModal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs no-print"
      onClick={closeModal}
      role="dialog"
      aria-modal="true"
      aria-label="System Settings & Role"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-none border-2 border-[#002855] bg-white shadow-2xl dark:border-[#E5A823] dark:bg-[#111722]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#E5A823] bg-[#002855] px-6 py-4 text-white">
          <h3 className="text-sm font-bold tracking-tight">System Settings &amp; Role</h3>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer p-1 text-xl font-bold leading-none text-slate-400 hover:text-white"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Active Session Card */}
          <div className="relative border border-slate-300 bg-slate-50 p-4 dark:border-[#222F42] dark:bg-[#131B28]">
            <div className="absolute right-0 top-0 bg-emerald-600 px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-white">
              Active
            </div>
            <div className="flex items-center space-x-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-none border-2 border-[#E5A823] bg-[#002855] text-base font-black text-[#E5A823] shadow-xs">
                <span id="loginModalAvatar">{activeUser.avatarInitials}</span>
              </div>
              <div className="leading-tight">
                <h4
                  id="loginModalName"
                  className="text-sm font-extrabold text-slate-900 dark:text-white"
                >
                  {activeUser.fullName}
                </h4>
                <p
                  id="loginModalEmail"
                  className="font-mono text-xs text-slate-600 dark:text-slate-400"
                >
                  {activeUser.email}
                </p>
                <div className="mt-1.5 flex items-center space-x-2">
                  <span
                    id="loginModalRole"
                    className="bg-[#002855] px-2 py-0.5 font-mono text-[11px] font-bold text-[#E5A823]"
                  >
                    {activeUser.roleName}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Display Theme Mode Preference */}
          <div className="flex items-center justify-between border border-slate-300 bg-slate-50 p-3.5 dark:border-[#222F42] dark:bg-[#131B28]">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              Display Theme
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="theme-toggle-btn flex cursor-pointer items-center gap-2 border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-900 shadow-xs transition hover:bg-slate-50 dark:border-[#E5A823] dark:bg-[#002855] dark:text-[#E5A823] dark:hover:bg-[#003875]"
            >
              <span className="theme-text">
                {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </span>
            </button>
          </div>

          {/* Role / Account Switcher */}
          <div>
            <label className="mb-2.5 block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-400">
              Switch Account Role
            </label>
            <div id="loginModalUsersGrid" className="grid grid-cols-1 gap-2.5">
              {dbUsers.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  Database disconnected — showing quick fallback roles below.
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {(['admin', 'exd', 'pd', 'faculty', 'student'] as UserRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => void handleSwitch(buildFallbackUser(role))}
                        className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold uppercase text-slate-700 hover:border-[#002855] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                dbUsers.map((u) => {
                  const scope =
                    u.schoolName ||
                    (u.programCode ? `${u.programCode} Workbench` : 'All Academic Schools');
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => void handleSwitch(u)}
                      className="group flex w-full cursor-pointer items-center justify-between border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-[#002855] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:hover:border-[#E5A823] dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center space-x-3.5">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-none border text-sm font-black ${roleAvatarStyle(u.roleId)}`}
                        >
                          {u.avatarInitials || 'U'}
                        </span>
                        <span>
                          <span className="flex items-center gap-2">
                            <span className="text-xs font-black text-slate-900 transition group-hover:text-[#002855] dark:text-white dark:group-hover:text-[#E5A823]">
                              {u.fullName}
                            </span>
                            {u.roleId === 'student' ? (
                              <span className="border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300">
                                Viewer Only
                              </span>
                            ) : (
                              <span className="border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {u.schoolShortCode || u.programCode || u.accessScope || u.roleId}
                              </span>
                            )}
                          </span>
                          <span className="block font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {u.email}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] text-slate-600 dark:text-slate-400">
                            {u.roleName} &bull; {scope}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="flex items-center gap-1.5 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs transition group-hover:bg-[#002855] group-hover:text-[#E5A823] dark:bg-slate-700 dark:text-slate-200">
                          <span>Enter</span>
                          <span>&rarr;</span>
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-100 px-6 py-3.5 dark:border-slate-700 dark:bg-slate-800/70">
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="cursor-pointer border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-900/50"
          >
            Sign Out
          </button>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-slate-200 px-4 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
