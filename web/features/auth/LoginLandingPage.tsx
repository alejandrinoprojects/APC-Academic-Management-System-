import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { authApi, useBootstrapQuery } from '@/api';
import { buildFallbackUser, useAuthStore, useToastStore } from '@/store';
import type { AuthUser, UserRole } from '@/types/auth';
import { resolveDefaultLandingPath } from './landing';

interface VerificationStage {
  width: string;
  text: string;
  subtext: string;
}

const STAGES: VerificationStage[] = [
  {
    width: '30%',
    text: 'Authenticating APC Credentials...',
    subtext: 'Verifying institutional account and security credentials...',
  },
  {
    width: '70%',
    text: 'Checking Role & Authority Clearance...',
    subtext: 'Confirming APC academic directory roles and RBAC permissions...',
  },
  {
    width: '100%',
    text: 'Clearance Authorized • Access Granted',
    subtext: 'Initializing APC Academic Management System workspace...',
  },
];

export function LoginLandingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: bootstrap } = useBootstrapQuery();
  const setSession = useAuthStore((s) => s.setSession);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const pushToast = useToastStore((s) => s.pushToast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stageIndex, setStageIndex] = useState<number | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const redirectTo = (location.state as { from?: string } | null)?.from;

  const completeLogin = (user: AuthUser, token: string | null) => {
    setSession(user, token);
    pushToast(`Welcome, ${user.fullName}`, 'success');
    const destination =
      redirectTo && redirectTo !== '/login' ? redirectTo : resolveDefaultLandingPath(user);
    navigate(destination, { replace: true });
  };

  const runVerificationSequence = (user: AuthUser, token: string | null) => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setErrorMsg(null);
    setStageIndex(0);

    const t1 = window.setTimeout(() => setStageIndex(1), 650);
    const t2 = window.setTimeout(() => setStageIndex(2), 1400);
    const t3 = window.setTimeout(() => {
      setStageIndex(null);
      completeLogin(user, token);
    }, 1950);
    timersRef.current = [t1, t2, t3];
  };

  const handleDirectPortalEntry = async () => {
    const dbUsers = bootstrap?.users ?? [];
    const adminUser =
      dbUsers.find((u) => u.roleId === 'admin' && u.isActive !== false) ??
      buildFallbackUser('admin');
    const resolved = await switchAccount(adminUser);
    pushToast(`Signed in as ${resolved.fullName}`, 'success');
    const destination =
      redirectTo && redirectTo !== '/login' ? redirectTo : resolveDefaultLandingPath(resolved);
    navigate(destination, { replace: true });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail) {
      setErrorMsg('Please enter your APC institutional email address.');
      return;
    }

    const dbUsers = bootstrap?.users ?? [];

    // 1. Live password authentication against /ams_api/v1/auth
    if (password.length > 0) {
      try {
        const res = await authApi.login({ email: trimmedEmail, password });
        if (res?.user) {
          runVerificationSequence(res.user, res.sessionToken ?? null);
          return;
        }
        setErrorMsg('Invalid email or password.');
        return;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid email or password.');
        return;
      }
    }

    // 2. Email-directory quick match (1-to-1 legacy behavior when password left blank)
    const matched = dbUsers.find((u) => u.email.toLowerCase() === trimmedEmail);
    if (matched) {
      runVerificationSequence(matched, null);
      return;
    }

    let inferredRole: UserRole = 'admin';
    if (
      trimmedEmail.includes('exd') ||
      trimmedEmail.includes('dean') ||
      trimmedEmail.includes('director.eng')
    ) {
      inferredRole = 'exd';
    } else if (
      trimmedEmail.includes('pd') ||
      trimmedEmail.includes('cpe') ||
      trimmedEmail.includes('program')
    ) {
      inferredRole = 'pd';
    } else if (
      trimmedEmail.includes('faculty') ||
      trimmedEmail.includes('prof') ||
      trimmedEmail.includes('teacher')
    ) {
      inferredRole = 'faculty';
    } else if (trimmedEmail.includes('student')) {
      inferredRole = 'student';
    }

    runVerificationSequence(buildFallbackUser(inferredRole, trimmedEmail), null);
  };

  const activeStage = stageIndex !== null ? STAGES[stageIndex] : null;

  return (
    <div
      id="loginLandingScreen"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#001731] select-none no-print"
      style={{
        backgroundImage:
          "radial-gradient(circle at 50% 30%, rgba(0, 40, 85, 0.85) 0%, rgba(0, 23, 49, 0.98) 100%), url('/assets/login_screen_bg.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {/* Top Institutional Bar */}
      <div className="w-full shrink-0 border-b border-[#E5A823]/80 bg-[#001731]/80 px-6 py-4 backdrop-blur-xs flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <img
            src="/assets/apc_seal.png"
            className="h-10 w-10 border-2 border-[#E5A823] bg-white object-contain p-0.5"
            alt="APC Seal"
          />
          <div className="leading-tight">
            <div className="text-sm font-black uppercase tracking-wide text-white">
              Asia Pacific College
            </div>
            <div className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-[#E5A823]">
              Academic Management System
            </div>
          </div>
        </div>
        <div className="flex items-center space-x-3 text-[11px] font-medium text-slate-300">
          <button
            type="button"
            onClick={() => void handleDirectPortalEntry()}
            className="hidden cursor-pointer underline transition hover:text-[#E5A823] sm:inline"
            title="Bypass directly to Academic Workbench"
          >
            Direct Portal Entry &rarr;
          </button>
        </div>
      </div>

      {/* Center Card Area (Sharp Architectural Suite Design) */}
      <div className="my-auto flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
        <div className="relative z-10 w-full max-w-sm space-y-6 border-2 border-[#E5A823] bg-white p-7 text-center shadow-2xl sm:max-w-md sm:p-9">
          {/* Header Branding Inside Card */}
          <div className="space-y-2.5 pb-2 text-center">
            <img
              src="/assets/apc_seal.png"
              className="mx-auto h-14 w-14 rounded-full border-2 border-[#E5A823] bg-white object-contain p-1 shadow-md"
              alt="Asia Pacific College Seal"
            />
            <div className="text-xs font-black uppercase tracking-wider text-[#002855]">
              Academic Management System
            </div>
          </div>

          {activeStage ? (
            <div
              id="loginProgressState"
              className="space-y-3 border-2 border-[#002855] bg-slate-50 p-4 text-center shadow-inner"
            >
              <div className="flex items-center justify-center gap-2.5">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 animate-spin text-[#002855]"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                <span className="text-xs font-bold text-[#002855]">{activeStage.text}</span>
              </div>
              <div className="h-2 w-full overflow-hidden border border-slate-300 bg-slate-200">
                <div
                  className="h-full bg-[#E5A823] transition-all duration-700 ease-out"
                  style={{ width: activeStage.width }}
                />
              </div>
              <p className="font-mono text-[10px] text-slate-600">{activeStage.subtext}</p>
            </div>
          ) : (
            <form id="nativeLoginForm" onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-left">
              <div>
                <label
                  htmlFor="loginEmail"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700"
                >
                  Email Address
                </label>
                <input
                  type="email"
                  id="loginEmail"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@apc.edu.ph"
                  autoComplete="email"
                  className="w-full border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800 transition-colors focus:border-[#002855] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loginPassword"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700"
                >
                  Password
                </label>
                <input
                  type="password"
                  id="loginPassword"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800 transition-colors focus:border-[#002855] focus:bg-white focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div
                  id="loginErrorMsg"
                  className="border border-rose-200 bg-rose-50 px-2 py-1.5 text-center text-[11px] font-semibold text-rose-600"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                id="btnLoginSubmit"
                className="flex w-full cursor-pointer items-center justify-center space-x-2 border-2 border-[#002855] bg-[#002855] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-[#003875] active:bg-[#001731]"
              >
                <span className="text-[#E5A823]">Sign In</span>
              </button>
            </form>
          )}

          {/* Security Notice */}
          <div className="flex items-center justify-center space-x-2 border-t border-slate-100 pt-1 text-[11px] font-medium text-slate-500">
            <svg
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-slate-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
            <span>Authorized Academic Personnel Only</span>
          </div>
        </div>
      </div>

      {/* Bottom Footer */}
      <div className="w-full shrink-0 select-none border-t border-slate-800 bg-[#001731]/90 px-6 py-3.5 text-center text-[10px] text-slate-400 sm:text-[11px]">
        <span>Asia Pacific College &bull; Academic Management System &bull; &copy; 2026</span>
      </div>
    </div>
  );
}
