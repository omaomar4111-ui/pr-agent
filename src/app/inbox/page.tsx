"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { 
  Bot, 
  Send, 
  Sparkles, 
  User, 
  Search, 
  CheckCheck, 
  Headphones,
  Zap,
  Clock,
  ShieldAlert,
  PlayCircle,
  ChevronDown
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/ui/Toast";
import { soundFX } from "@/lib/soundFX";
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
  channel: "instagram" | "whatsapp" | "web";
  lastMessage: string;
  time: string;
  unread: boolean;
  status: "open" | "pending" | "resolved";
  assignedTo: "ai_bot" | "human_agent";
  agentName: string;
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

export default function SeniorOmnichannelInbox() {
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
            if (row.sender_type === "customer") soundFX.playPop();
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

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [currentMessages]);

  // Toggle Human Handoff vs AI Bot (pauses / resumes the AI for this conversation)
  const toggleHandoff = async () => {
    if (!activeConv) return;
    const isAi = activeConv.assignedTo === "ai_bot";
    const nextAssignment = isAi ? "human_agent" : "ai_bot";
    soundFX.playPop();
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
    setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, assignedTo: nextAssignment } : c)));
    toast(
      isAi ? "info" : "success",
      isAi ? "وقفنا الرد الآلي في المحادثة دي، إنت اللي بترد دلوقتي" : "رجّعنا المحادثة للرد الآلي"
    );
  };

  // Execute Intercom-grade Macro
  const executeMacro = async (macro: Macro) => {
    soundFX.playSuccess();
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

      toast("success", `تم تنفيذ الماكرو: "${macro.name}"`);
    } catch (e) {
      toast("error", "فشل تنفيذ الماكرو");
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
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, assignedTo: "human_agent" } : c)));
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

  return (
    <div className="h-[calc(100dvh-65px-4rem)] md:h-[calc(100vh-65px)] bg-[#07040D] text-white flex flex-col font-sans selection:bg-purple-600 selection:text-white" dir="rtl">
      {/* 3-Panel Main Viewport */}
      <div className="flex-1 flex overflow-hidden">
        {/* Panel 1: Conversation Roster */}
        <div className={`${threadOpen ? "hidden" : "flex"} md:flex w-full md:w-96 border-l border-white/5 bg-[#0a0714] flex-col shrink-0`}>
          <div className="p-4 border-b border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span>صندوق المحادثات</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-mono">
                  Live Omnichannel
                </span>
              </h2>
            </div>

            <div className="relative">
              <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="بحث في المحادثات أو الهواتف..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/[0.03] border border-white/10 rounded-xl pr-9 pl-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50"
              />
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 p-1 bg-white/[0.02] rounded-xl border border-white/5 text-[11px]">
              {(["all", "open", "pending", "resolved"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilterTab(tab)}
                  className={`flex-1 py-1 rounded-lg font-medium transition ${
                    filterTab === tab ? "bg-purple-600 text-white shadow-sm" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab === "all" ? "الكل" : tab === "open" ? "مفتوح" : tab === "pending" ? "معلق" : "منتهي"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/5">
            {filteredConversations.length === 0 ? (
              <EmptyState
                icon={Search}
                title="لا توجد محادثات"
                description="لم يتم العثور على محادثات تطابق معايير البحث الحالية."
              />
            ) : (
              filteredConversations.map((c) => {
                const isActive = c.id === activeConvId;
                const isHuman = c.assignedTo === "human_agent";
                return (
                  <div
                    key={c.id}
                    onClick={() => { setActiveConvId(c.id); setThreadOpen(true); }}
                    className={`p-3.5 cursor-pointer transition ${
                      isActive ? "bg-purple-950/20 border-r-2 border-purple-500" : "hover:bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs text-slate-100">{c.customerName}</span>
                      <span className="text-[10px] text-slate-500 font-mono">{c.time}</span>
                    </div>
                    <p className="text-xs text-slate-400 truncate line-clamp-1">{c.lastMessage}</p>

                    <div className="flex items-center justify-between mt-2 pt-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-white/5 text-slate-400 uppercase font-mono">
                        {c.channel}
                      </span>
                      <span className={`flex items-center gap-1 font-medium ${isHuman ? "text-amber-400" : "text-purple-400"}`}>
                        {isHuman ? <User size={10} /> : <Bot size={10} />}
                        {isHuman ? "وكيل بشري" : "AI Copilot"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Panel 2: Live Conversation Thread & Handoff Controls */}
        <div className={`${threadOpen ? "flex" : "hidden"} md:flex flex-1 min-w-0 flex-col bg-[#07040D] overflow-hidden`}>
          {/* Header with Human Handoff & Macros */}
          <div className="p-4 border-b border-white/5 flex flex-wrap gap-3 items-center justify-between bg-[#0a0714]">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setThreadOpen(false)} className="md:hidden min-h-11 px-3 rounded-xl bg-white/5 text-xs">
                كل المحادثات
              </button>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center font-bold text-xs shadow-md">
                {activeConv?.customerName.slice(0, 2) || "PR"}
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-100">{activeConv?.customerName}</h3>
                <span className="text-[11px] text-slate-400 font-mono" dir="ltr">{activeConv?.phone}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Macros Dropdown (Intercom feature) */}
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMacrosOpen(!macrosOpen)}
                  className="text-xs flex items-center gap-1.5"
                >
                  <PlayCircle size={14} className="text-purple-400" />
                  <span>تنفيذ ماكرو (Macros)</span>
                  <ChevronDown size={12} />
                </Button>

                {macrosOpen && (
                  <div className="absolute left-0 mt-2 w-64 bg-[#0e081c] border border-white/10 rounded-2xl shadow-2xl p-2 z-50 text-right animate-slide-down">
                    <span className="text-[10px] text-slate-500 px-2 py-1 block font-mono">
                      إجراءات الأتمتة المجمعة:
                    </span>
                    {macrosList.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => executeMacro(m)}
                        className="w-full text-right p-2.5 rounded-xl hover:bg-white/5 text-xs text-slate-200 transition block space-y-0.5"
                      >
                        <div className="font-bold text-purple-300">{m.name}</div>
                        <div className="text-[10px] text-slate-400 leading-tight">{m.description}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Seamless Human Handoff Action */}
              <Button
                variant={activeConv?.assignedTo === "human_agent" ? "danger" : "secondary"}
                size="sm"
                onClick={toggleHandoff}
                className="text-xs flex items-center gap-1.5"
              >
                {activeConv?.assignedTo === "human_agent" ? (
                  <>
                    <Bot size={14} className="text-purple-400" />
                    <span>إعادة التشغيل الآلي للـ AI</span>
                  </>
                ) : (
                  <>
                    <Headphones size={14} className="text-amber-400" />
                    <span>تدخل بشري مباشر (Handoff)</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
            <div className="text-center my-1">
              <span className="text-[10px] font-mono text-slate-500 bg-white/5 px-3 py-1 rounded-full">
                اليوم
              </span>
            </div>

            {currentMessages.map((msg) => {
              const isCustomer = msg.senderType === "customer";
              const st = statusOf(msg);
              const isBot = msg.senderType === "bot";
              const isHuman = msg.senderType === "human";

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isCustomer ? "items-start" : "items-end"}`}
                >
                  <div
                    className={`max-w-md p-3.5 rounded-2xl text-xs leading-relaxed ${
                      isCustomer
                        ? "bg-white/[0.05] border border-white/10 text-slate-200 rounded-tr-none"
                        : isBot
                        ? "bg-[#1d1238] border border-purple-500/30 text-purple-100 rounded-tl-none shadow-[0_0_15px_rgba(168,85,247,0.15)]"
                        : "bg-purple-600 text-white rounded-tl-none"
                    }`}
                  >
                    {isBot && (
                      <div className="text-[10px] font-mono text-purple-300 font-bold mb-1 flex items-center gap-1">
                        <Sparkles size={11} /> PR Agent (رد آلي)
                      </div>
                    )}
                    {isHuman && (
                      <div className="text-[10px] font-mono text-amber-200 font-bold mb-1 flex items-center gap-1">
                        <User size={11} /> رد فريق العمل البشري
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 font-mono mt-1 px-1">
                    <span>{new Date(msg.createdAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</span>
                    {st && (
                      <span
                        data-testid="send-status"
                        className={`flex items-center gap-1 font-sans ${st === "failed" ? "text-red-400" : st === "sent" ? "text-purple-400" : "text-slate-400"}`}
                      >
                        {st === "sent" ? <CheckCheck size={12} /> : st === "pending" ? <Clock size={12} /> : <ShieldAlert size={12} />}
                        {SEND_STATUS_LABEL[st]}
                      </span>
                    )}
                    {st === "failed" && msg.outboxId && (
                      <button
                        onClick={() => retryMessage(msg)}
                        disabled={retrying[msg.id]}
                        className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 font-sans disabled:opacity-50"
                      >
                        {retrying[msg.id] ? "بنحاول..." : "حاول تاني"}
                      </button>
                    )}
                    {st === "failed" && (
                      <span className="text-red-300/80 font-sans">{inboxNotice({ failedSend: true })?.action}</span>
                    )}
                  </div>
                </div>
              );
            })}

            {(() => {
              const n = inboxNotice({ channelDisconnected });
              return n ? (
                <div data-testid="inbox-notice" className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                  <b>{n.title}</b> — {n.action}
                </div>
              ) : null;
            })()}

            {loadError && (
              <div className="text-center text-xs text-red-300 py-4">مقدرناش نحمّل المحادثات، حدّث الصفحة وجرب تاني</div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Canned Replies Bar (Intercom / Chatwoot) */}
          {quickRepliesOpen && (
            <div className="px-4 py-2 border-t border-white/5 bg-[#0a0714] flex flex-wrap gap-2 animate-slide-up">
              {cannedList.map((qr) => (
                <button
                  key={qr.id}
                  onClick={() => setInputText(qr.content)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 transition flex items-center gap-1.5"
                >
                  <span className="font-mono text-purple-400 font-bold">{qr.shortCode}</span>
                  <span className="truncate max-w-[200px]">{qr.content}</span>
                </button>
              ))}
            </div>
          )}

          {/* Input Box */}
          <div className="p-3 border-t border-white/5 bg-[#0a0714] space-y-2">
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
              <button
                type="button"
                onClick={() => setQuickRepliesOpen(!quickRepliesOpen)}
                className="flex items-center gap-1 hover:text-purple-300 transition"
              >
                <Zap size={12} className="text-purple-400" />
                <span>الردود الجاهزة السريعة ({cannedList.length} متوفرة)</span>
              </button>
              <span>اضغط Enter للإرسال السريع</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                placeholder={
                  activeConv?.assignedTo === "human_agent"
                    ? "اكتب رداً كوكيل بشري مباشر..."
                    : "اكتب رداً أو دع الوكيل يكمل آلياً..."
                }
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                className="flex-1 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50"
              />

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={sending}
                className="text-xs px-4"
              >
                <Send size={14} />
              </Button>
            </form>
          </div>
        </div>

        {/* Panel 3: Senior Customer Dossier & Instant Dispatch */}
        <div className="w-80 border-r border-white/5 bg-[#0a0714] p-5 hidden lg:flex flex-col space-y-6 overflow-y-auto">
          <div>
            <h4 className="text-xs font-bold text-slate-100 pb-2 border-b border-white/5">ملف العميل وسجل الطلبات</h4>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">الاسم:</span>
                <span className="font-bold text-slate-200">{activeConv?.customerName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">الهاتف:</span>
                <span className="font-mono text-slate-200" dir="ltr">{activeConv?.phone}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">القناة:</span>
                <span className="font-mono text-purple-400 uppercase">{activeConv?.channel}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">حالة الإسناد:</span>
                <span className="font-mono text-emerald-400 font-bold">
                  {activeConv?.assignedTo === "human_agent" ? "بشري مباشر" : "AI Autonomous"}
                </span>
              </div>

              {activeConv?.tags && activeConv.tags.length > 0 && (
                <div className="pt-2">
                  <span className="text-slate-400 text-xs block mb-1.5">الوسوم (Tags):</span>
                  <div className="flex flex-wrap gap-1">
                    {activeConv.tags.map((t, idx) => (
                      <span key={idx} className="px-2 py-0.5 rounded-full bg-white/5 text-[10px] text-purple-300 font-mono">
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
