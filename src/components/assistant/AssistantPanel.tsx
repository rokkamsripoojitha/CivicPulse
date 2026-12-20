import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { generateAssistantReply, getSuggestedPrompts } from '@/services/assistantService';
import type { AssistantMessage } from '@/types/ai';
import { EASE_PREMIUM } from '@/lib/animations';
import { cn } from '@/lib/utils';

export const AssistantPanel: React.FC = () => {
  const { user } = useAuth();
  const { complaints, departments } = useData();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (user && messages.length === 0) {
      const roleTitle =
        user.role === 'citizen'
          ? 'Citizen Assistant'
          : user.role === 'worker'
            ? 'Field Crew Assistant'
            : 'Municipal Ops Assistant';
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: `Hello **${user.full_name.split(' ')[0]}**! I'm your **CivicPulse ${roleTitle}**. Ask me about ${
            user.role === 'citizen'
              ? 'your complaints, nearby issues, or how resolution works.'
              : user.role === 'worker'
                ? 'priority tasks or after-repair photo tips.'
                : 'critical complaints, recurring hotspots, or department workload.'
          }`,
          timestamp: new Date().toISOString(),
          suggestions: getSuggestedPrompts(user.role),
          disclaimer: 'Scoped strictly to your role permissions.',
        },
      ]);
    }
  }, [user, messages.length]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, typing, open]);

  if (!user) return null;

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || typing) return;
    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setTyping(true);
    setTimeout(() => {
      const reply = generateAssistantReply(trimmed, {
        user,
        complaints,
        departments,
        language,
      });
      setMessages((prev) => [...prev, reply]);
      setTyping(false);
    }, 520);
  };

  // Minimal safe bold markdown rendering
  const renderFormatted = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((p, i) =>
      p.startsWith('**') && p.endsWith('**') ? (
        <strong key={i} className="font-semibold text-slate-900 dark:text-white">
          {p.slice(2, -2)}
        </strong>
      ) : (
        <span key={i}>{p}</span>
      )
    );
  };

  return (
    <>
      {/* Floating launcher */}
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.94 }}
        aria-label={open ? 'Close AI Assistant' : 'Open CivicPulse AI Assistant'}
        className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex h-13 w-13 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xl shadow-indigo-600/30 hover:bg-indigo-700 transition-colors cursor-pointer"
      >
        {open ? <X className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
      </motion.button>

      {/* Expandable Panel */}
      <AnimatePresence>
        {open && (
          <motion.aside
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.94 }}
            transition={{ duration: 0.24, ease: EASE_PREMIUM }}
            aria-label="CivicPulse AI Assistant"
            className="fixed bottom-36 right-4 lg:bottom-22 lg:right-6 z-40 flex h-[480px] max-h-[72vh] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-[#0F2547] px-4 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/30 ring-1 ring-white/20">
                  <Bot className="w-4 h-4 text-indigo-200" />
                </div>
                <div>
                  <p className="text-sm font-semibold leading-tight">CivicPulse AI</p>
                  <p className="text-[11px] text-indigo-200/90 capitalize">
                    {user.role.replace('_', ' ')} context
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="rounded-lg p-1 text-indigo-200 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/60 dark:bg-slate-950/50">
              {messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={cn('flex flex-col gap-1', m.role === 'user' ? 'items-end' : 'items-start')}
                >
                  <div
                    className={cn(
                      'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line',
                      m.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-sm'
                        : 'bg-white border border-slate-200 text-slate-700 rounded-bl-sm dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300'
                    )}
                  >
                    {m.role === 'user' ? m.content : renderFormatted(m.content)}
                  </div>
                  {m.disclaimer && (
                    <span className="px-1 text-[10px] text-slate-400">{m.disclaimer}</span>
                  )}
                  {m.suggestions && m.id === messages[messages.length - 1]?.id && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {m.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => send(s)}
                          className="rounded-full border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 transition-colors dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300 cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              ))}
              {typing && (
                <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
                      className="h-1.5 w-1.5 rounded-full bg-indigo-500"
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask CivicPulse AI..."
                aria-label="Message AI assistant"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={!input.trim() || typing}
                aria-label="Send message"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
};
