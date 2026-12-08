import { useEffect, useState, type FormEvent } from 'react';
import { useBootstrapQuery } from '@/api';
import { ENV } from '@/config/env';
import { useModalStore, useNavigationStore } from '@/store';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
}

export function PersonalAiAgentDrawer() {
  const { data: bootstrap } = useBootstrapQuery();
  const activeProgramCode = useNavigationStore((s) => s.activeProgramCode);
  const closeModal = useModalStore((s) => s.closeModal);

  const [janOnline, setJanOnline] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `APC Curriculum Copilot ready for ${activeProgramCode}. Ask about prerequisites, total units, course placement, or CHED CMO minimums.`,
    },
  ]);

  useEffect(() => {
    fetch(`${ENV.janAiEndpoint}/models`, { signal: AbortSignal.timeout(1200) })
      .then((r) => setJanOnline(r.ok))
      .catch(() => setJanOnline(false));
  }, []);

  const answerLocally = (prompt: string): string => {
    const q = prompt.toLowerCase();
    const courses = bootstrap?.courses2026 ?? [];
    const totalUnits = courses.reduce((s, c) => s + (Number(c.units) || 0), 0);

    const matchedCourse = courses.find(
      (c) => q.includes(c.code.toLowerCase()) || q.includes(c.title.toLowerCase()),
    );
    if (matchedCourse) {
      return `${matchedCourse.code} — ${matchedCourse.title}: placed in Year ${matchedCourse.year} Term ${matchedCourse.term}, ${matchedCourse.units} units (Lec ${matchedCourse.lec ?? 0} / Lab ${matchedCourse.lab ?? 0}), Category: ${matchedCourse.category || 'Core'}, Prerequisites: ${matchedCourse.prereq || 'None'}.`;
    }
    if (q.includes('unit') || q.includes('total') || q.includes('how many')) {
      return `${activeProgramCode} currently has ${courses.length} baseline courses totaling ${totalUnits.toFixed(1)} credit units across 4 academic years.`;
    }
    return `Local Jan.ai model is offline, so I checked the live ${activeProgramCode} dataset (${courses.length} courses, ${totalUnits.toFixed(1)} units). Mention a specific course code (e.g. "${courses[0]?.code || 'CPE101'}") to inspect its prerequisites and credit load.`;
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);

    try {
      if (janOnline) {
        const res = await fetch(`${ENV.janAiEndpoint}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'llama-3.2-3b-instruct',
            messages: [
              {
                role: 'system',
                content: `You are the APC Academic Management System curriculum assistant for ${activeProgramCode}.`,
              },
              { role: 'user', content: trimmed },
            ],
          }),
        });
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const reply = data?.choices?.[0]?.message?.content || answerLocally(trimmed);
        setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: reply }]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', text: answerLocally(trimmed) },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: answerLocally(trimmed) },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      id="personalAgentBackdrop"
      onClick={closeModal}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="APC Curriculum AI Copilot"
    >
      <aside
        id="personalAiAgentDrawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l-2 border-[#E5A823] bg-white shadow-2xl dark:bg-[#111722]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#E5A823] bg-[#002855] px-4 py-3 text-white">
          <div>
            <div className="text-xs font-black uppercase tracking-wider">
              APC Curriculum AI Copilot
            </div>
            <div className="font-mono text-[10px] text-slate-300">
              {janOnline ? 'Jan.ai Local LLM Connected (127.0.0.1:1337)' : 'Built-in Curriculum Dataset Mode'}
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="cursor-pointer bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Feed */}
        <div id="agentChatFeed" className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[90%] border p-3 leading-relaxed ${
                m.role === 'user'
                  ? 'ml-auto border-[#002855] bg-[#002855] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="flex shrink-0 gap-2 border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a course code, units, or prereqs..."
            className="flex-1 border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="cursor-pointer bg-[#002855] px-4 py-2 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
