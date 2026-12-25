import type { SessionUser } from '@/lib/admin/platformOwner';

/**
 * Owner pilot metrics (M4-T02). Window = last 7 days, UTC days.
 * Equivalent plain SQL: docs/pilot-metrics-sql.md (compare against the panel).
 */
export const WINDOW_DAYS = 7;

export interface MessageRow { created_at: string; sender_type: string; tenant_id: string | null }
export interface OutboxRow { status: string; updated_at: string }
export interface LedgerRow { amount: number; created_at: string }
export interface OrderRow { created_at: string }
export interface ErrorRow { kind: string; created_at: string }

export interface MetricsInput {
  messages: MessageRow[];
  outbox: OutboxRow[];
  ledger: LedgerRow[];
  orders: OrderRow[];
  errors: ErrorRow[];
}

export interface Metrics {
  windowDays: number;
  since: string;
  activeTenants: number;
  messagesPerDay: { day: string; count: number }[];
  messagesTotal: number;
  replySent: number;
  replyDead: number;
  /** sent / (sent + dead) as 0..1; 0 when there is no data. */
  replySuccessRate: number;
  creditsConsumed: number;
  orders: number;
  incidentsTotal: number;
  incidentsByKind: { kind: string; count: number }[];
}

const DAY_MS = 86_400_000;

export function windowStart(now: Date): Date {
  return new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
}

/** Pure aggregation over rows already limited to the window (re-checked here defensively). */
export function aggregateMetrics(input: MetricsInput, now: Date = new Date()): Metrics {
  const sinceMs = windowStart(now).getTime();
  const inWin = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= sinceMs && t <= now.getTime();
  };

  // Inbound = customer messages. One bucket per UTC day, oldest first, zero-filled.
  const perDay = new Map<string, number>();
  for (let i = WINDOW_DAYS - 1; i >= 0; i--) {
    perDay.set(new Date(now.getTime() - i * DAY_MS).toISOString().slice(0, 10), 0);
  }
  const tenants = new Set<string>();
  let messagesTotal = 0;
  for (const m of input.messages) {
    if (m.sender_type !== 'customer' || !inWin(m.created_at)) continue;
    const day = m.created_at.length >= 10 ? new Date(m.created_at).toISOString().slice(0, 10) : '';
    if (perDay.has(day)) perDay.set(day, (perDay.get(day) ?? 0) + 1);
    messagesTotal += 1;
    if (m.tenant_id) tenants.add(m.tenant_id);
  }

  let replySent = 0;
  let replyDead = 0;
  for (const o of input.outbox) {
    if (!inWin(o.updated_at)) continue;
    if (o.status === 'sent') replySent += 1;
    else if (o.status === 'dead') replyDead += 1;
  }
  const denom = replySent + replyDead;

  let credits = 0;
  for (const l of input.ledger) {
    if (inWin(l.created_at) && Number(l.amount) < 0) credits += -Number(l.amount);
  }

  const byKind = new Map<string, number>();
  let incidentsTotal = 0;
  for (const e of input.errors) {
    if (!inWin(e.created_at)) continue;
    incidentsTotal += 1;
    byKind.set(e.kind, (byKind.get(e.kind) ?? 0) + 1);
  }

  return {
    windowDays: WINDOW_DAYS,
    since: new Date(sinceMs).toISOString(),
    activeTenants: tenants.size,
    messagesPerDay: [...perDay].map(([day, count]) => ({ day, count })),
    messagesTotal,
    replySent,
    replyDead,
    replySuccessRate: denom === 0 ? 0 : replySent / denom,
    creditsConsumed: credits,
    orders: input.orders.filter((o) => inWin(o.created_at)).length,
    incidentsTotal,
    incidentsByKind: [...byKind].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind)),
  };
}

export interface MetricsDeps {
  getUser: () => Promise<SessionUser | null>;
  isOwner: (email: string) => boolean;
  /** Only called after the owner check passes. */
  load: (sinceIso: string) => Promise<MetricsInput>;
  now?: () => Date;
}

export function createAdminMetricsHandlers(deps: MetricsDeps) {
  return {
    async GET(): Promise<Response> {
      const user = await deps.getUser();
      if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
      if (!deps.isOwner(user.email)) return Response.json({ error: 'forbidden' }, { status: 403 });
      try {
        const now = deps.now ? deps.now() : new Date();
        const input = await deps.load(windowStart(now).toISOString());
        return Response.json({ metrics: aggregateMetrics(input, now) });
      } catch {
        return Response.json({ error: 'server_error' }, { status: 500 });
      }
    },
  };
}
