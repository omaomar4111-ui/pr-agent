'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { SendIcon } from '@/components/icons';
import { MAX_MESSAGE_LENGTH } from '@/lib/web/limits';
import type { WebMessage } from '@/lib/web/messages';

const POLL_MS = 4_000;
/** While an answer is expected. */
const FAST_POLL_MS = 1_500;
/** "بيكتب" is not shown forever: after this the visitor just sees their message. */
const TYPING_MS = 40_000;
const IDLE_POLL_MS = 20_000;
const IDLE_AFTER_MS = 5 * 60_000;

const LABEL = { bot: 'المساعد الآلي', staff: 'فريق المحل' } as const;

const newClientId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Full-screen overlay: a visitor must not see the app's own navigation. */
export function WebChat({ slug }: { slug: string }) {
  const url = `/api/public/chat/${encodeURIComponent(slug)}`;
  const [store, setStore] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [messages, setMessages] = useState<WebMessage[]>([]);
  const [pending, setPending] = useState<Array<{ clientId: string; text: string; failed?: boolean }>>([]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const cursor = useRef('');
  const lastActivity = useRef(0);
  const expecting = useRef(0);
  const seen = useRef(new Set<string>());
  const wake = useRef<() => void>(() => {});
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(cursor.current ? `${url}?after=${encodeURIComponent(cursor.current)}` : url, { cache: 'no-store' });
    if (res.status === 404) { setMissing(true); return; }
    if (!res.ok) return;
    const data = (await res.json()) as { store: { name: string }; messages: WebMessage[] };
    setStore(data.store.name);
    if (data.messages.length === 0) return;
    // The server repeats a few seconds of messages, so only one not seen before counts as the answer.
    if (data.messages.some((m) => m.from !== 'visitor' && !seen.current.has(m.id))) { expecting.current = 0; setTyping(false); }
    data.messages.forEach((m) => seen.current.add(m.id));
    const newest = data.messages[data.messages.length - 1].createdAt;
    if (newest > cursor.current) cursor.current = newest;
    setMessages((prev) => {
      const shown = new Set(prev.map((m) => m.id));
      const fresh = data.messages.filter((m) => !shown.has(m.id));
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
      if (stopped) return;
      const waiting = Date.now() - expecting.current < TYPING_MS;
      if (!waiting) setTyping(false);
      timer = setTimeout(tick, waiting ? FAST_POLL_MS : Date.now() - lastActivity.current > IDLE_AFTER_MS ? IDLE_POLL_MS : POLL_MS);
    };
    wake.current = () => { clearTimeout(timer); timer = setTimeout(tick, FAST_POLL_MS); };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [load]);

  const unsent = pending.filter((p) => !messages.some((m) => m.clientId === p.clientId));
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages.length, unsent.length, typing]);

  const deliver = useCallback(async (item: { clientId: string; text: string }) => {
    setError('');
    lastActivity.current = expecting.current = Date.now();
    setTyping(true);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: item.text, clientId: item.clientId }) });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error);
      }
      wake.current();
    } catch (err) {
      expecting.current = 0;
      setTyping(false);
      setError((err instanceof Error && /[\u0600-\u06FF]/.test(err.message) && err.message) || 'مفيش اتصال، جرب تاني.');
      setPending((p) => p.map((x) => (x.clientId === item.clientId ? { ...x, failed: true } : x)));
    }
  }, [url]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const item = { clientId: newClientId(), text };
    setPending((p) => [...p, item]);
    setDraft('');
    void deliver(item);
  };

  /** The same id is sent again, so the message is stored once. */
  const resend = (item: { clientId: string; text: string }) => {
    setPending((p) => p.map((x) => (x.clientId === item.clientId ? { ...x, failed: false } : x)));
    void deliver(item);
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-center bg-desk">
      {missing ? (
        <p className="self-center px-6 text-center text-lg">المحل ده مش موجود، أو قفل الشات دلوقتي.</p>
      ) : (
        <main className="flex h-dvh w-full max-w-xl flex-col border-line bg-paper sm:border-x">
          <header className="border-b border-line px-4 py-3">
            <h1 className="truncate text-2xl">{store ?? '...'}</h1>
            <p className="text-sm text-muted">بيرد عليك مساعد آلي، وممكن حد من المحل يكمّل معاك.</p>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto bg-desk px-4 py-4" aria-live="polite">
            {store && messages.length === 0 && pending.length === 0 && (
              <p className="note">أهلًا بيك في {store}. اكتب سؤالك تحت وهنرد عليك.</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.from === 'visitor' ? 'items-start' : 'items-end'}`}>
                {m.from !== 'visitor' && <span className="mb-1 text-xs text-muted">{LABEL[m.from]}</span>}
                <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-4 py-2 ${m.from === 'visitor' ? 'bg-pen text-white' : 'border border-line bg-paper'}`} dir="auto">
                  {m.text}
                </p>
              </div>
            ))}
            {unsent.map((p) => (
              <div key={p.clientId}>
                <p className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-pen px-4 py-2 text-white ${p.failed ? 'opacity-60' : ''}`} dir="auto">{p.text}</p>
                {p.failed && <button type="button" onClick={() => resend(p)} className="btn btn-stamp -ms-3">ما اتبعتتش، ابعتها تاني</button>}
              </div>
            ))}
            {typing && <p className="text-end text-sm text-muted">المساعد بيكتب...</p>}
            <div ref={bottom} />
          </div>

          {error && <p role="alert" className="note-error">{error}</p>}
          <form onSubmit={send} className="flex gap-2 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder="اكتب رسالتك"
              aria-label="اكتب رسالتك"
              enterKeyHint="send"
              className="field min-w-0 flex-1"
            />
            <button type="submit" disabled={!draft.trim() || !store} className="btn btn-pen">
              ابعت <SendIcon size={18} className="[--color-carbon:transparent]" />
            </button>
          </form>
        </main>
      )}
    </div>
  );
}
