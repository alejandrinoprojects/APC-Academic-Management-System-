import { Outlet } from 'react-router-dom';
import { ModalHost } from '@/components/modals';
import { ToastContainer } from '@/components/ui';
import { useProgramContext } from '@/hooks';
import { useModalStore } from '@/store';
import { Sidebar } from './Sidebar';
import { TopBarNav } from './TopBarNav';

export function AppShell() {
  useProgramContext();
  const openModal = useModalStore((s) => s.openModal);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-100 text-slate-900 dark:bg-[#0D1117] dark:text-slate-100">
      <Sidebar />
      <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <TopBarNav />
        <main className="relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-slate-100 dark:bg-[#0D1117]">
          <div className="mx-auto w-full max-w-full space-y-5 p-5">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Floating AI Copilot Action Button (1-to-1 with index.html #btnOpenPersonalAgent) */}
      <button
        id="btnOpenPersonalAgent"
        type="button"
        onClick={() => openModal('personalAiAgent')}
        className="apc-sparkle-btn fixed bottom-6 right-6 z-40 flex h-10 w-10 cursor-pointer select-none items-center justify-center border border-[#E5A823]/50 bg-[#002855] text-[#E5A823] shadow-md transition-colors hover:bg-[#001f42] no-print"
        title="Open Curriculum Assistant"
        aria-label="Open Curriculum Assistant"
      >
        <svg
          aria-hidden="true"
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      </button>

      <ModalHost />
      <ToastContainer />
    </div>
  );
}
