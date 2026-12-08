import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch, useBootstrapQuery } from '@/api';
import { PROGRAM_TO_SCHOOL, PROGRAM_TO_SLUG } from '@/router/slugs';
import { useAuthStore, useNavigationStore, useThemeStore, useToastStore } from '@/store';

interface SubsystemDefinition {
  id: string;
  code: string;
  name: string;
  routeView?: string;
  tablePrefix?: string | null;
  baseUrl?: string | null;
  launchMode?: string;
}

interface SidebarActionItem {
  id: string;
  label: string;
}

export function SubsystemHostPage() {
  const { subsystemId } = useParams<{ subsystemId: string }>();
  const navigate = useNavigate();
  const { data: bootstrap } = useBootstrapQuery();
  const user = useAuthStore((s) => s.user);
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const activeSchoolId = useNavigationStore((s) => s.activeSchoolId);
  const theme = useThemeStore((s) => s.theme);
  const pushToast = useToastStore((s) => s.pushToast);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [injectedItems, setInjectedItems] = useState<SidebarActionItem[]>([]);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  const subsystem = useMemo<SubsystemDefinition>(() => {
    const key = (subsystemId ?? 'demo').trim().toLowerCase();
    const list = (bootstrap?.systemTypes ?? []) as unknown as SubsystemDefinition[];
    const match = list.find(
      (st) =>
        String(st.routeView ?? '').toLowerCase() === key ||
        String(st.code ?? '').toLowerCase() === key ||
        String(st.id ?? '').toLowerCase() === key,
    );
    if (match && match.baseUrl) return match;
    return {
      id: key,
      code: key.toUpperCase(),
      name: key === 'demo' ? 'APC Demo Subsystem' : `${key.toUpperCase()} Subsystem`,
      routeView: key,
      baseUrl: '/subsystems/demo/index.html',
      launchMode: 'iframe',
    };
  }, [bootstrap?.systemTypes, subsystemId]);

  const postContext = useCallback(async () => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;

    const schoolId = PROGRAM_TO_SCHOOL[activeProgramCode] ?? activeSchoolId ?? 'soe';
    const editionCode =
      activeProgramCode.toUpperCase() === 'BSCPE' ? 'CPE2026' : `${activeProgramCode}2026`;

    let handoffToken: string | null = null;
    try {
      const res = await apiFetch<{ token?: string }>('/handoff', {
        method: 'POST',
        body: JSON.stringify({
          userId: user?.id || 'usr-pd-bscpe',
          role: user?.roleId || 'pd',
          schoolId,
          programCode: activeProgramCode,
          editionCode,
          targetSubsystem: subsystem.code,
        }),
      });
      handoffToken = res?.token ?? null;
      setHandoffError(null);
    } catch {
      setHandoffError('Handoff token unavailable (running in local preview mode).');
    }

    frame.contentWindow.postMessage(
      {
        type: 'apc:context',
        subsystem: {
          id: subsystem.id,
          code: subsystem.code,
          name: subsystem.name,
          tablePrefix: subsystem.tablePrefix ?? null,
        },
        schoolId,
        schoolShort: schoolId.toUpperCase(),
        programCode: activeProgramCode,
        programName: activeProgramCode,
        editionCode,
        role: user?.roleId || 'pd',
        user: {
          id: user?.id ?? null,
          email: user?.email ?? null,
          name: user?.fullName ?? null,
        },
        theme,
        apiBase: '/ams_api/v1',
        handoffToken,
      },
      window.location.origin,
    );
  }, [activeProgramCode, activeSchoolId, subsystem, theme, user]);

  // Re-post context whenever theme or program changes
  useEffect(() => {
    void postContext();
  }, [postContext]);

  // Listen to origin-verified postMessage events from embedded iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      if (!msg.type.startsWith('apc:')) return;

      if (msg.type === 'apc:ready') {
        void postContext();
      } else if (msg.type === 'apc:setSidebarItems' && Array.isArray(msg.items)) {
        const clean = msg.items
          .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
          .map((i) => ({
            id: String(i.id ?? ''),
            label: String(i.label ?? i.id ?? ''),
          }));
        setInjectedItems(clean);
      } else if (msg.type === 'apc:toast' && typeof msg.message === 'string') {
        pushToast(msg.message, 'info');
      } else if (msg.type === 'apc:navigate' && typeof msg.view === 'string') {
        const targetProg = String(msg.programCode ?? activeProgramCode);
        const slug = PROGRAM_TO_SLUG[targetProg] ?? targetProg.toLowerCase();
        navigate(`/${slug}/${msg.view}`);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeProgramCode, navigate, postContext, pushToast]);

  const sendSidebarAction = (id: string) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'apc:sidebarAction', id },
      window.location.origin,
    );
  };

  return (
    <section id="view-subsystem-host" className="space-y-3 font-sans">
      {injectedItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border border-slate-200 bg-white px-4 py-2 text-xs dark:border-slate-800 dark:bg-[#111722]">
          <span className="font-bold uppercase tracking-wider text-slate-500">
            {subsystem.name} Actions:
          </span>
          {injectedItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => sendSidebarAction(item.id)}
              className="cursor-pointer border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:border-[#002855] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {handoffError && (
        <div className="border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {handoffError}
        </div>
      )}

      <div
        className="w-full overflow-hidden border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D131F]"
        style={{ height: 'calc(100vh - 120px)', minHeight: '620px' }}
      >
        <iframe
          ref={iframeRef}
          className="apc-subsystem-frame h-full w-full border-0"
          data-subsystem-code={subsystem.code}
          src={subsystem.baseUrl || '/subsystems/demo/index.html'}
          title={subsystem.name}
          onLoad={() => void postContext()}
        />
      </div>
    </section>
  );
}
