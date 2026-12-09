import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useBootstrapQuery } from '@/api';
import { chatWithAi, fetchAiHealth, type AiHealthResponse } from '@/api/aiBackend';
import { computeProgramCompliance, type ChedBenchmarkRecord, type ChedCmoRecord } from '@/features/ched/chedParser';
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

  const [health, setHealth] = useState<AiHealthResponse | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const feedRef = useRef<HTMLDivElement>(null);

  const llmOnline = Boolean(health?.ok && health?.llm?.online);

  const compliance = useMemo(
    () =>
      computeProgramCompliance(
        activeProgramCode,
        bootstrap?.courses2026 ?? [],
        (bootstrap?.chedCmoRegistry ?? []) as unknown as ChedCmoRecord[],
        (bootstrap?.chedBenchmarks ?? []) as unknown as ChedBenchmarkRecord[],
      ),
    [activeProgramCode, bootstrap?.chedBenchmarks, bootstrap?.chedCmoRegistry, bootstrap?.courses2026],
  );

  const checkHealth = () => {
    void fetchAiHealth(1500).then(setHealth);
  };

  useEffect(() => {
    checkHealth();
  }, []);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages, busy]);

  const answerLocally = (prompt: string): string => {
    const q = prompt.toLowerCase();
    const courses = bootstrap?.courses2026 ?? [];
    const totalUnits = courses.reduce((s, c) => s + (Number(c.units) || 0), 0);

    const matchedCourse = courses.find(
      (c) => q.includes(c.code.toLowerCase()) || q.includes(c.title.toLowerCase()),
    );
    if (matchedCourse) {
      return `${matchedCourse.code} — ${matchedCourse.title}: Year ${matchedCourse.year} Term ${matchedCourse.term}, ${matchedCourse.units} units (Lec ${matchedCourse.lec ?? 0} / Lab ${matchedCourse.lab ?? 0}), ${matchedCourse.category || 'Core'}, Prerequisites: ${matchedCourse.prereq || 'None'}.`;
    }
    if (q.includes('unit') || q.includes('total') || q.includes('how many')) {
      return `${activeProgramCode}: ${courses.length} courses, ${totalUnits.toFixed(1)} total units. Active CMO minimum: ${compliance.totalMinUnits.toFixed(1)} units.`;
    }
    return `AI backend offline. ${activeProgramCode} has ${courses.length} courses (${totalUnits.toFixed(1)} units). Enter a course code to inspect prerequisites and units.`;
  };

  const buildSystemPrompt = (userPrompt: string): string => {
    const courses = bootstrap?.courses2026 ?? [];
    const totalUnits = courses.reduce((s, c) => s + (Number(c.units) || 0), 0);
    const q = userPrompt.toLowerCase();
    const relevant = courses
      .filter((c) => q.includes(c.code.toLowerCase()) || q.includes(c.title.toLowerCase()))
      .slice(0, 6)
      .map(
        (c) =>
          `${c.code} (${c.title}, Y${c.year}T${c.term}, ${c.units}u, prereq: ${c.prereq || 'none'})`,
      )
      .join('; ');

    const catSummary = compliance.categories
      .map((c) => `${c.label}: ${c.actualUnits.toFixed(1)}/${c.minUnits.toFixed(1)}u`)
      .join(', ');

    return [
      `You are the APC Academic Management System curriculum assistant for ${activeProgramCode}.`,
      `Program state: ${courses.length} courses, ${totalUnits.toFixed(1)} total units.`,
      compliance.activeCmo
        ? `Active CMO: ${compliance.activeCmo.cmoReference} (min ${compliance.totalMinUnits.toFixed(1)}u). Categories: ${catSummary}.`
        : '',
      relevant ? `Matching courses: ${relevant}.` : '',
      'Answer concisely using only the provided program data when asked about courses or unit counts.',
    ]
      .filter(Boolean)
      .join(' ');
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);

    try {
      let reply: string | null = null;
      if (llmOnline) {
        reply = await chatWithAi([
          { role: 'system', content: buildSystemPrompt(trimmed) },
          ...nextHistory.slice(-8).map((m) => ({ role: m.role, content: m.text })),
        ]);
      }
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: reply || answerLocally(trimmed) },
      ]);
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
      aria-label="Curriculum AI Assistant"
    >
      <aside
        id="personalAiAgentDrawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l-2 border-[#E5A823] bg-white shadow-2xl dark:bg-[#111722]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#E5A823] bg-[#002855] px-4 py-3 text-white">
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold uppercase tracking-wider">
              {activeProgramCode} AI Assistant
            </div>
            <div className="truncate font-mono text-[10px] text-slate-300">
              {llmOnline
                ? `${health?.model}${health?.loraLoaded ? ' (LoRA)' : ''}`
                : 'Offline'}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!llmOnline && (
              <button
                type="button"
                onClick={checkHealth}
                className="cursor-pointer bg-white/10 px-2 py-1 text-[11px] font-bold hover:bg-white/20"
              >
                Reconnect
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="cursor-pointer bg-white/10 px-2 py-1 text-[11px] font-bold hover:bg-white/20"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Feed */}
        <div ref={feedRef} id="agentChatFeed" className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {messages.length === 0 && (
            <div className="border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Ask about {activeProgramCode} courses, prerequisites, unit totals, or CHED minimums.
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[90%] whitespace-pre-wrap border p-3 leading-relaxed ${
                m.role === 'user'
                  ? 'ml-auto border-[#002855] bg-[#002855] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy && (
            <div className="max-w-[70%] border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Generating...
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="flex shrink-0 gap-2 border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="cursor-pointer bg-[#002855] px-4 py-2 text-xs font-bold text-[#E5A823] hover:bg-[#003875] disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
