"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { PersonIcon, RobotIcon, SearchIcon, SendIcon } from "@/components/icons";
import { CHANNEL_NAME } from "@/lib/channels/names";
import { ReplyReview, type Review } from "@/components/ReplyReview";
import { toast } from "@/components/ui/Toast";
import { supabase } from "@/lib/supabase";
import {
  SEND_STATUS_LABEL,
  inboxNotice,
  statusOf,
  toInboxMessage,
  upsertMessage,
  applyOutbox,
  type InboxMessage,
  type MessageRow,
  type OutboxRow,
} from "@/lib/inbox/messageStatus";

interface ConversationItem {
  id: string;
  customerName: string;
  phone: string;
  channel: string;
  lastMessage: string;
  time: string;
  unread: boolean;
  status: "open" | "pending" | "resolved";
  assignedTo: "ai_bot" | "human_agent";
  needsHuman: boolean;
  cartTotal?: number;
  items?: string;
  tags?: string[];
}

interface CannedResponse {
  id: string;
  shortCode: string;
  content: string;
}

interface Macro {
  id: string;
  name: string;
  description: string;
  actions: { sendReply?: string; changeStatus?: ConversationItem["status"]; addTag?: string };
}

const FILTERS = [["all", "الكل"], ["open", "مفتوحة"], ["pending", "معلقة"], ["resolved", "خلصانة"]] as const;
const nameOf = (c: ConversationItem) => c.customerName || "عميل من غير اسم";

export default function InboxPage() {
  const [filterTab, setFilterTab] = useState<"all" | "open" | "pending" | "resolved">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [inputText, setInputText] = useState("");
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [macrosOpen, setMacrosOpen] = useState(false);
  const [cannedList, setCannedList] = useState<CannedResponse[]>([]);
  const [macrosList, setMacrosList] = useState<Macro[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConvIdRef = useRef("");

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [messages, setMessages] = useState<Record<string, InboxMessage[]>>({});
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [may, setMay] = useState({ review: false, write: true });
  const [activeConvId, setActiveConvId] = useState("");
  // Phones show one panel at a time: the list, or the open chat.
  const [threadOpen, setThreadOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [channelDisconnected, setChannelDisconnected] = useState(false);
  const [retrying, setRetrying] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState(false);
  // Same id while the same text is retried, so the server never queues it twice.
  const pendingSendRef = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const currentMessages = messages[activeConvId] || [];

  // Load Canned Responses and Macros from Backend APIs
  useEffect(() => {
    fetch("/api/canned-responses")
      .then((r) => r.json())
      .then((d) => {
        if (d?.cannedResponses) setCannedList(d.cannedResponses);
      })
      .catch(() => {});

    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.channels)) setChannelDisconnected(d.channels.some((c: { name: string }) => c.name !== "web") && !d.channels.some((c: { name: string; active: boolean }) => c.name !== "web" && c.active));
      })
      .catch(() => {});

    fetch("/api/macros")
      .then((r) => r.json())
      .then((d) => {
        if (d?.macros) setMacrosList(d.macros);
      })
      .catch(() => {});
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const r = await fetch("/api/conversations");
      const d = await r.json();
      if (!d?.success) throw new Error("load_failed");
      setConversations(d.conversations as ConversationItem[]);
      setLoadError(false);
      setActiveConvId((cur) => cur || (d.conversations[0]?.id ?? ""));
    } catch {
      setLoadError(true);
    }
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const r = await fetch(`/api/conversations/${convId}/messages`);
      const d = await r.json();
      if (!d?.success) return;
      setReviews((prev) => ({ ...prev, ...Object.fromEntries((d.reviews as Review[] ?? []).map((r) => [r.message_id, r])) }));
      setMay({ review: !!d.canReview, write: d.canWrite !== false });
      const ob = new Map<string, { id: string; status: string }>();
      for (const o of d.outbox as OutboxRow[]) if (o.message_id) ob.set(o.message_id, { id: o.id, status: o.status });
      setMessages((prev) => ({
        ...prev,
        [convId]: (d.messages as MessageRow[]).map((m) => toInboxMessage(m, ob.get(m.id))),
      }));
    } catch {
      /* realtime + next load will catch up */
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(loadConversations, 0);
    return () => clearTimeout(t);
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvId) return;
    const t = setTimeout(() => loadMessages(activeConvId), 0);
    return () => clearTimeout(t);
  }, [activeConvId, loadMessages]);

  // Polling: the browser has no Supabase session (cookies are HttpOnly), so realtime alone sends nothing.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      loadConversations();
      if (activeConvIdRef.current) loadMessages(activeConvIdRef.current);
    }, 5000);
    return () => clearInterval(id);
  }, [loadConversations, loadMessages]);

  // Realtime: RLS (M2-T02) limits events to the signed-in user's tenant; we never pass a tenant id.
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) supabase.realtime.setAuth(data.session.access_token);
      } catch {
        /* no session: RLS returns no events */
      }
      if (cancelled) return;
      channel = supabase
        .channel("inbox-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (payload) => {
          const row = payload.new as MessageRow;
          if (!row?.id || !row.conversation_id) return;
          setMessages((prev) => {
            if (!prev[row.conversation_id] && row.conversation_id !== activeConvIdRef.current) return prev;
            return { ...prev, [row.conversation_id]: upsertMessage(prev[row.conversation_id] ?? [], row) };
          });
          if (payload.eventType === "INSERT") {
            loadConversations();
          }
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "outbox" }, (payload) => {
          const row = payload.new as OutboxRow;
          if (!row?.message_id || !row.conversation_id) return;
          setMessages((prev) =>
            prev[row.conversation_id!] ? { ...prev, [row.conversation_id!]: applyOutbox(prev[row.conversation_id!], row) } : prev
          );
        })
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [loadConversations]);

  const retryMessage = async (m: InboxMessage) => {
    if (!m.outboxId || retrying[m.id]) return;
    setRetrying((p) => ({ ...p, [m.id]: true }));
    try {
      const r = await fetch(`/api/outbox/${m.outboxId}/retry`, { method: "POST" });
      if (!r.ok) throw new Error("retry_failed");
      toast("success", "تمام، هنحاول نبعت الرسالة تاني");
    } catch {
      toast("error", "معرفناش نعيد المحاولة دلوقتي، جرب تاني بعد شوية");
    } finally {
      setRetrying((p) => ({ ...p, [m.id]: false }));
    }
  };

  // Only when a message arrives: polling every 5 seconds must not pull a reader back down.
  const messageCount = currentMessages.length;
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [activeConvId, messageCount]);

  // Toggle Human Handoff vs AI Bot (pauses / resumes the AI for this conversation)
  const toggleHandoff = async () => {
    if (!activeConv) return;
    const isAi = activeConv.assignedTo === "ai_bot";
    const nextAssignment = isAi ? "human_agent" : "ai_bot";
    try {
      const r = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeConv.id, assignedTo: nextAssignment }),
      });
      if (!r.ok) throw new Error("update_failed");
    } catch {
      toast("error", "معرفناش نغيّر حالة المحادثة، جرب تاني");
      return;
    }
    setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, assignedTo: nextAssignment, needsHuman: false } : c)));
    toast(
      isAi ? "info" : "success",
      isAi ? "وقفنا الرد الآلي في المحادثة دي، إنت اللي بترد دلوقتي" : "رجّعنا المحادثة للرد الآلي"
    );
  };

  // Run a merchant-defined macro
  const executeMacro = async (macro: Macro) => {
    setMacrosOpen(false);

    try {
      await fetch("/api/macros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ macroId: macro.id, conversationId: activeConvId })
      });

      if (macro.actions.sendReply) {
        handleSendMessage(macro.actions.sendReply);
      }

      const newStatus = macro.actions.changeStatus;
      if (newStatus) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConvId ? { ...c, status: newStatus } : c))
        );
      }

      const newTag = macro.actions.addTag;
      if (newTag) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConvId
              ? { ...c, tags: Array.from(new Set([...(c.tags || []), newTag])) }
              : c
          )
        );
      }

      toast("success", `اتنفذ: ${macro.name}`);
    } catch {
      toast("error", "معرفناش ننفذ الإجراء، جرب تاني");
    }
  };

  // Manual staff reply: queued through the outbox; status updates arrive via realtime.
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    const convId = activeConvId;
    if (!text || !convId || sending) return;
    const key = `${convId}:${text}`;
    if (pendingSendRef.current?.key !== key) pendingSendRef.current = { key, id: crypto.randomUUID() };
    setSending(true);
    try {
      const r = await fetch(`/api/conversations/${convId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, clientId: pendingSendRef.current.id }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        toast(
          "error",
          d?.error === "opted_out"
            ? "العميل طلب مانبعتلوش رسايل، فالرسالة ماتبعتتش"
            : d?.error === "no_channel"
              ? "مفيش قناة متوصلة للمحادثة دي، الرسالة ماتبعتتش"
              : d?.error === "forbidden"
                ? "حسابك للمشاهدة بس، مش هتقدر ترد"
                : "الرسالة ماتبعتتش، جرب تاني"
        );
        return;
      }
      pendingSendRef.current = null;
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, assignedTo: "human_agent", needsHuman: false } : c)));
      setInputText((cur) => (cur.trim() === text ? "" : cur));
      await loadMessages(convId);
    } catch {
      toast("error", "الرسالة ماتبعتتش، اتأكد من النت وجرب تاني");
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = conversations.filter((c) => {
    const matchesFilter = filterTab === "all" || c.status === filterTab;
    const matchesSearch =
      c.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery) ||
      c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const isHuman = activeConv?.assignedTo === "human_agent";
  const notice = inboxNotice({ channelDisconnected });

  return (
    <main className="mx-auto flex h-[calc(100dvh-3.5rem-1px-4rem-env(safe-area-inset-bottom))] max-w-6xl border-line bg-paper md:h-[calc(100dvh-4rem-1px)] md:border-x">
      <h1 className="sr-only">المحادثات</h1>
      <section className={`${threadOpen ? "hidden" : "flex"} w-full shrink-0 flex-col border-l border-line md:flex md:w-80 lg:w-96`} aria-label="قايمة المحادثات">
        <div className="space-y-3 border-b border-line p-3">
          <label className="relative block">
            <SearchIcon size={18} className="absolute right-3 top-3.5 text-muted" />
            <input
              type="search"
              placeholder="دوّر باسم العميل أو رقمه"
              aria-label="دوّر في المحادثات"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="field !pr-10"
            />
          </label>
          <div className="grid grid-cols-4" role="group" aria-label="حالة المحادثة">
            {FILTERS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFilterTab(id)}
                aria-pressed={filterTab === id}
                className={`min-h-11 rounded-md text-[0.9375rem] font-semibold ${filterTab === id ? "bg-pen-soft text-pen" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <ul className="flex-1 divide-y divide-line overflow-y-auto">
          {loadError && <li role="alert" className="note-error">مقدرناش نحمّل المحادثات، حدّث الصفحة وجرب تاني.</li>}
          {!loadError && filteredConversations.length === 0 && (
            <li className="p-5 text-muted">
              {conversations.length ? "مفيش محادثات بالبحث ده." : "لسه محدش كلمك. ابعت رابط الشات لعملائك وأول رسالة هتظهر هنا."}
            </li>
          )}
          {filteredConversations.map((c) => {
            const active = c.id === activeConvId;
            const human = c.assignedTo === "human_agent";
            return (
              <li key={c.id}>
                <button
                  onClick={() => { setActiveConvId(c.id); setThreadOpen(true); }}
                  aria-current={active ? "true" : undefined}
                  className={`w-full border-r-4 px-4 py-3 text-start ${active ? "border-pen bg-pen-soft" : "border-transparent hover:bg-desk"}`}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-bold">{nameOf(c)}</span>
                    <span className="shrink-0 text-sm text-muted">{c.channel !== "web" && CHANNEL_NAME[c.channel] ? `${CHANNEL_NAME[c.channel]}، ` : ""}{c.time}</span>
                  </span>
                  <span className={`block truncate text-[0.9375rem] ${c.unread ? "font-semibold" : "text-muted"}`}>{c.lastMessage}</span>
                  {c.needsHuman && <span className="mt-1 inline-block rounded-sm bg-carbon px-2 text-sm font-semibold">محتاجك</span>}
                  {human && <span className="mt-1 inline-block rounded-sm bg-pen-soft px-2 text-sm font-semibold text-pen">انت بترد</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`${threadOpen ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`} aria-label="المحادثة">
        {!activeConv ? (
          <p className="m-auto p-6 text-muted">اختار محادثة من القايمة.</p>
        ) : (
          <>
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" onClick={() => setThreadOpen(false)} className="btn btn-plain -ms-3 md:hidden">رجوع</button>
                <div className="min-w-0">
                  <h2 className="truncate font-sans text-lg font-bold">{nameOf(activeConv)}</h2>
                  {CHANNEL_NAME[activeConv.channel] && <p className="text-sm text-muted">{CHANNEL_NAME[activeConv.channel]}</p>}
                  {activeConv.phone && <bdi dir="ltr" className="block text-sm text-muted">{activeConv.phone}</bdi>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {macrosList.length > 0 && (
                  <div className="relative">
                    <button onClick={() => setMacrosOpen(!macrosOpen)} aria-expanded={macrosOpen} className="btn btn-plain">إجراءات</button>
                    {macrosOpen && (
                      <ul className="sheet absolute left-0 z-20 mt-1 w-64 p-1">
                        {macrosList.map((m) => (
                          <li key={m.id}>
                            <button onClick={() => executeMacro(m)} className="w-full rounded-md p-3 text-start hover:bg-pen-soft">
                              <span className="block font-semibold">{m.name}</span>
                              <span className="block text-sm text-muted">{m.description}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {may.write && <button onClick={toggleHandoff} className="btn btn-line">
                  {isHuman ? <RobotIcon /> : <PersonIcon />}
                  {isHuman ? "رجّع المساعد" : "هرد بنفسي"}
                </button>}
              </div>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto bg-desk p-4 md:p-6">
              {currentMessages.map((msg) => {
                const isCustomer = msg.senderType === "customer";
                const isBot = msg.senderType === "bot";
                const st = statusOf(msg);
                return (
                  <div key={msg.id} className={`flex flex-col ${isCustomer ? "items-start" : "items-end"}`}>
                    <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-4 py-2 md:max-w-md ${isCustomer ? "border border-line bg-paper" : isBot ? "bg-pen-soft" : "bg-pen text-white"}`} dir="auto">
                      {msg.content}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                      {!isCustomer && <span>{isBot ? "المساعد" : "انت"}</span>}
                      <span>{new Date(msg.createdAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</span>
                      {st && <span data-testid="send-status" className={st === "failed" ? "font-semibold text-stamp" : ""}>{SEND_STATUS_LABEL[st]}</span>}
                      {st === "failed" && msg.outboxId && (
                        <button onClick={() => retryMessage(msg)} disabled={retrying[msg.id]} className="btn btn-stamp">
                          {retrying[msg.id] ? "بنحاول..." : "حاول تاني"}
                        </button>
                      )}
                      {st === "failed" && <span className="text-stamp">{inboxNotice({ failedSend: true })?.action}</span>}
                    </div>
                    {isBot && may.review && <ReplyReview messageId={msg.id} review={reviews[msg.id]} onSaved={(r) => setReviews((p) => ({ ...p, [msg.id]: r }))} />}
                  </div>
                );
              })}
              {notice && <p data-testid="inbox-notice" className="note"><b>{notice.title}.</b> {notice.action}</p>}
              <div ref={messagesEndRef} />
            </div>

            {!may.write ? (
              <p className="border-t border-line p-4 text-muted">{may.review ? "انت هنا بتراجع جودة الردود. قيّم رد المساعد من تحته." : "حسابك للمشاهدة بس."}</p>
            ) : <div className="border-t border-line p-3">
              {cannedList.length > 0 && (
                <button type="button" onClick={() => setQuickRepliesOpen(!quickRepliesOpen)} aria-expanded={quickRepliesOpen} className="btn btn-plain">
                  ردود جاهزة ({cannedList.length})
                </button>
              )}
              {quickRepliesOpen && (
                <ul className="mb-2 max-h-40 divide-y divide-line overflow-y-auto border-y border-line">
                  {cannedList.map((qr) => (
                    <li key={qr.id}>
                      <button onClick={() => { setInputText(qr.content); setQuickRepliesOpen(false); }} className="min-h-11 w-full px-2 py-2 text-start hover:bg-pen-soft">{qr.content}</button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} className="flex gap-2">
                <input
                  type="text"
                  placeholder={isHuman ? "اكتب ردك" : "لو رديت، المساعد هيسكت هنا"}
                  aria-label="اكتب ردك"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="field min-w-0 flex-1"
                />
                <button type="submit" disabled={sending || !inputText.trim()} className="btn btn-pen">
                  {sending ? "بنبعت..." : "ابعت"} <SendIcon size={18} className="[--color-carbon:transparent]" />
                </button>
              </form>
            </div>}
          </>
        )}
      </section>
    </main>
  );
}
