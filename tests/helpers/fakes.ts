/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared in-memory fakes (DB + credit ledger) for the core-loop e2e and the load harness.
export type Row = Record<string, any>;
const UNIQUE: Record<string, string[]> = {
  messages: ['connection_id', 'provider_message_id'],
  payments: ['tenant_id', 'transaction_reference'],
};

/** In-memory Postgres stand-in: filters, unique indexes (23505), upsert, and the RPCs mirroring the SQL. */
export function createFakeDb() {
  const t: Record<string, Row[]> = { customers: [], conversations: [], messages: [], audit_logs: [], outbox: [], orders: [], payments: [], tenants: [], channel_connections: [] };
  let seq = 0;
  const from = (table: string) => {
    let op: 'select' | 'insert' | 'upsert' | 'update' = 'select';
    let payload: any = null, conflict: string[] = [], returning = false, desc = false, lim: number | null = null;
    const f: Array<[string, unknown]> = [];
    const ins: Array<[string, unknown[]]> = [];
    const min: Array<[string, string]> = [];
    const match = (r: Row) => f.every(([c, v]) => r[c] === v) && ins.every(([c, vs]) => vs.includes(r[c])) && min.every(([c, v]) => r[c] >= v);
    const add = (row: Row) => {
      const cols = UNIQUE[table];
      if (cols && cols.every((c) => row[c] != null) && t[table].some((r) => cols.every((c) => r[c] === row[c]))) return { code: '23505' };
      const defaults: Row = table === 'conversations' ? { needs_human: false, ai_enabled: true } : table === 'customers' ? { opted_out: false } : {};
      const full = { ...defaults, id: `${table}-${++seq}`, seq, created_at: new Date().toISOString(), ...row };
      t[table].push(full);
      return full;
    };
    const exec = (): { data: any; error: any } => {
      if (op === 'update') { t[table].filter(match).forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
      if (op === 'insert' || op === 'upsert') {
        const out: Row[] = [];
        for (const row of [].concat(payload)) {
          if (op === 'upsert') {
            const hit = t[table].find((r) => conflict.every((c) => r[c] === (row as Row)[c]));
            if (hit) { out.push(hit); continue; }
          }
          const r = add(row as Row);
          if ((r as Row).code) return { data: null, error: r };
          out.push(r as Row);
        }
        return { data: returning ? out : null, error: null };
      }
      let rows = t[table].filter(match);
      if (desc) rows = [...rows].reverse();
      return { data: lim == null ? rows : rows.slice(0, lim), error: null };
    };
    const first = (r: { data: any; error: any }) => (r.error ? r : { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null });
    const b: any = {
      select: () => { if (op !== 'select') returning = true; return b; },
      eq: (c: string, v: unknown) => { f.push([c, v]); return b; },
      in: (c: string, vs: unknown[]) => { ins.push([c, vs]); return b; },
      gte: (c: string, v: string) => { min.push([c, v]); return b; },
      order: (_c: string, o?: { ascending?: boolean }) => { desc = o?.ascending === false; return b; },
      limit: (n: number) => { lim = n; return b; },
      insert: (p: any) => { op = 'insert'; payload = p; return b; },
      upsert: (p: any, o: { onConflict: string }) => { op = 'upsert'; payload = p; conflict = o.onConflict.split(','); return b; },
      update: (p: Row) => { op = 'update'; payload = p; return b; },
      maybeSingle: async () => first(exec()),
      single: async () => { const r = first(exec()); return r.data || r.error ? r : { data: null, error: { message: 'no row' } }; },
      then: (res: any, rej?: any) => Promise.resolve(exec()).then(res, rej),
    };
    return b;
  };
  const rpc = async (name: string, a: Row) => {
    if (name === 'enqueue_reply') {
      const key = `${a.p_kind}:${a.p_trigger_message_id}`;
      if (t.outbox.some((o) => o.idempotency_key === key)) return { data: [{ message_id: null, created: false }], error: null };
      const trig = t.messages.find((m) => m.id === a.p_trigger_message_id)!;
      const conv = t.conversations.find((c) => c.id === a.p_conversation_id)!;
      const cust = t.customers.find((c) => c.id === conv.customer_id)!;
      const msg = { id: `messages-${++seq}`, seq, conversation_id: conv.id, sender_type: 'agent', direction: 'outbound', content: a.p_content, status: 'queued', created_at: new Date().toISOString(), reply_to_message_id: trig.id };
      t.messages.push(msg);
      t.outbox.push({
        id: `outbox-${++seq}`, tenant_id: a.p_tenant_id, connection_id: trig.connection_id, conversation_id: conv.id, message_id: msg.id,
        payload: { to: cust.platform_id, text: a.p_content, kind: a.p_kind }, status: 'pending', attempts: 0,
        next_attempt_at: new Date(0).toISOString(), idempotency_key: key,
      });
      if (a.p_kind === 'handoff') conv.needs_human = true;
      return { data: [{ message_id: msg.id, created: true }], error: null };
    }
    if (name === 'open_conversation') {
      const open = t.conversations.find((c) => c.customer_id === a.p_customer_id && c.status === 'open');
      if (open) return { data: open.id, error: null };
      const conv = { id: `conversations-${++seq}`, seq, tenant_id: a.p_tenant_id, customer_id: a.p_customer_id, channel: a.p_channel, status: 'open', needs_human: false, ai_enabled: true, created_at: new Date().toISOString() };
      t.conversations.push(conv);
      return { data: conv.id, error: null };
    }
    if (name === 'claim_outbox_batch') {
      const stale = Date.now() - 5 * 60_000;
      const due = t.outbox.filter((o) => (['pending', 'retry'].includes(o.status) && new Date(o.next_attempt_at) <= new Date())
        || (o.status === 'sending' && Date.parse(o.updated_at) < stale)).slice(0, a.p_limit);
      due.forEach((o) => { o.status = 'sending'; o.attempts += 1; o.updated_at = new Date().toISOString(); });
      return { data: due.map((o) => ({ ...o })), error: null };
    }
    if (name === 'claim_unanswered') {
      const due = t.messages.filter((m) => {
        const age = Date.now() - Date.parse(m.created_at);
        const conv = t.conversations.find((c) => c.id === m.conversation_id);
        return m.sender_type === 'customer' && !m.answer_tried_at && !!m.content && age >= 90_000 && age <= 30 * 60_000
          && conv?.status === 'open' && conv.ai_enabled === true
          && t.customers.find((c) => c.id === conv.customer_id)?.opted_out === false
          && !t.messages.some((l) => (l.conversation_id === m.conversation_id && l.seq > m.seq) || l.reply_to_message_id === m.id);
      }).slice(0, a.p_limit);
      due.forEach((m) => { m.answer_tried_at = new Date().toISOString(); });
      return { data: due.map((m) => ({ message_id: m.id, conversation_id: m.conversation_id, tenant_id: t.conversations.find((c) => c.id === m.conversation_id)!.tenant_id })), error: null };
    }
    return { data: null, error: { message: 'unknown rpc' } };
  };
  return { client: { from, rpc } as any, t };
}

/** Fake credit ledger with reserve/commit/release semantics (idempotent per reservation id). */
export function createCredits(balance: number) {
  const state = new Map<string, { amount: number; status: 'held' | 'committed' | 'released' }>();
  const s = {
    balance,
    count: (st: string) => [...state.values()].filter((v) => v.status === st).length,
    reserve: async (_t: string, amount: number, _a: string, id: string) => {
      if (state.has(id)) return { ok: true, balance: s.balance };
      if (s.balance < amount) return { ok: false, balance: s.balance, error: 'insufficient_credits' as const };
      s.balance -= amount; state.set(id, { amount, status: 'held' });
      return { ok: true, balance: s.balance };
    },
    commit: async (id: string) => { const r = state.get(id); if (r?.status === 'held') r.status = 'committed'; },
    release: async (id: string) => { const r = state.get(id); if (r?.status === 'held') { r.status = 'released'; s.balance += r.amount; } },
  };
  return s;
}

