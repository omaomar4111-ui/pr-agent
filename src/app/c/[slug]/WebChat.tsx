'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_MESSAGE_LENGTH } from '@/lib/web/limits';
import type { WebMessage } from '@/lib/web/messages';

const POLL_MS = 4_000;
const IDLE_POLL_MS = 20_000;
const IDLE_AFTER_MS = 5 * 60_000;

const LABEL = { bot: 'المساعد الآلي', staff: 'فريق المتجر' } as const;

const newClientId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Full-screen overlay: a visitor must not see the app's own navigation. */
export function WebChat({ slug }: { slug: string }) {
  const url = `/api/public/chat/${encodeURIComponent(slug)}`;
  const [store, setStore] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [messages, setMessages] = useState<WebMessage[]>([]);
  const [pending, setPending] = useState<{ clientId: string; text: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const cursor = useRef('');
  const lastActivity = useRef(0);
  const retry = useRef<{ clientId: string; text: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(cursor.current ? `${url}?after=${encodeURIComponent(cursor.current)}` : url, { cache: 'no-store' });
    if (res.status === 404) { setMissing(true); return; }
    if (!res.ok) return;
    const data = (await res.json()) as { store: { name: string }; messages: WebMessage[] };
    setStore(data.store.name);
    if (data.messages.length === 0) return;
    const newest = data.messages[data.messages.length - 1].createdAt;
    if (newest > cursor.current) cursor.current = newest;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = data.messages.filter((m) => !seen.has(m.id));
      if (fresh.length === 0) return prev;
      lastActivity.current = Date.now();
      return [...prev, ...fresh].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
  }, [url]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    lastActivity.current = Date.now();
    const tick = async () => {
      if (document.visibilityState === 'visible') await load().catch(() => {});
      if (!stopped) timer = setTimeout(tick, Date.now() - lastActivity.current > IDLE_AFTER_MS ? IDLE_POLL_MS : POLL_MS);
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [load]);

  const waiting = pending && !messages.some((m) => m.clientId === pending.clientId);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages.length, waiting]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    // Re-sending the same text after a failure keeps its id, so it is stored once.
    const clientId = retry.current?.text === text ? retry.current.clientId : newClientId();
    retry.current = { clientId, text };
    lastActivity.current = Date.now();
    setPending({ clientId, text });
    setDraft('');
    setError('');
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, clientId }) });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error);
      }
      retry.current = null;
      await load().catch(() => {});
    } catch (err) {
      setError((err instanceof Error && /[\u0600-\u06FF]/.test(err.message) && err.message) || 'مفيش اتصال، جرب تاني.');
      setDraft(text);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-center bg-[#0B0F17] text-white" dir="rtl">
      {missing ? (
        <p className="self-center px-6 text-center text-gray-300">المتجر ده مش موجود أو المحادثة مقفولة.</p>
      ) : (
        <main className="flex h-dvh w-full max-w-xl flex-col">
          <header className="border-b border-white/10 px-4 py-3">
            <h1 className="truncate text-lg font-bold">{store ?? '...'}</h1>
            <p className="text-xs text-gray-400">مساعد آلي بيرد عليك تلقائيًا، وممكن حد من الفريق يكمل معاك.</p>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {store && messages.length === 0 && !pending && (
              <p className="pt-8 text-center text-sm text-gray-400">اكتب سؤالك وهنرد عليك.</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.from === 'visitor' ? 'items-start' : 'items-end'}`}>
                {m.from !== 'visitor' && <span className="mb-1 text-[11px] text-gray-400">{LABEL[m.from]}</span>}
                <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm leading-6 ${m.from === 'visitor' ? 'bg-violet-600' : 'bg-white/10'}`} dir="auto">
                  {m.text}
                </p>
              </div>
            ))}
            {pending && (
              <>
                {waiting && (
                  <div className="flex justify-start">
                    <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-violet-600/60 px-4 py-2 text-sm leading-6" dir="auto">{pending.text}</p>
                  </div>
                )}
                <p className="text-end text-xs text-gray-400">المساعد الآلي بيكتب...</p>
              </>
            )}
            <div ref={bottom} />
          </div>

          {error && <p role="alert" className="px-4 pb-1 text-sm text-red-400">{error}</p>}
          <form onSubmit={send} className="flex gap-2 border-t border-white/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder="اكتب رسالتك"
              aria-label="اكتب رسالتك"
              enterKeyHint="send"
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-4 py-3 text-base outline-none focus:border-violet-500"
            />
            <button type="submit" disabled={!draft.trim() || !!pending || !store} className="rounded-full bg-violet-600 px-5 text-sm font-bold disabled:opacity-40">
              ابعت
            </button>
          </form>
        </main>
      )}
    </div>
  );
}
