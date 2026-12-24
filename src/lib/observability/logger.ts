// M3-T01: minimal error tracking in our own Postgres (table app_errors). No vendor, no cost.
// logError never throws. No PII: only a truncated message plus primitive meta values.

export interface AppErrorRow {
  kind: string;
  route: string | null;
  message: string;
  tenant_id: string | null;
  meta: Record<string, string | number | boolean>;
  created_at?: string;
}

export interface ErrorStore {
  insert(row: AppErrorRow): Promise<void>;
  listSince(sinceIso: string): Promise<Pick<AppErrorRow, 'kind' | 'created_at'>[]>;
}

export interface LogContext {
  route?: string;
  tenantId?: string | null;
  meta?: Record<string, unknown>;
}

const MAX_MESSAGE = 500;

function messageOf(err: unknown): string {
  const m = err instanceof Error ? err.message : typeof err === 'string' ? err : 'non-error thrown';
  return m.slice(0, MAX_MESSAGE);
}

function cleanMeta(meta?: Record<string, unknown>): AppErrorRow['meta'] {
  const out: AppErrorRow['meta'] = {};
  for (const [k, v] of Object.entries(meta ?? {})) {
    if (typeof v === 'string') out[k] = v.slice(0, 200);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

export function memoryStore(): ErrorStore & { rows: AppErrorRow[] } {
  const rows: AppErrorRow[] = [];
  return {
    rows,
    async insert(row) { rows.push({ ...row, created_at: row.created_at ?? new Date().toISOString() }); },
    async listSince(sinceIso) { return rows.filter((r) => (r.created_at ?? '') >= sinceIso); },
  };
}

export function supabaseStore(): ErrorStore {
  return {
    async insert(row) {
      const { supabaseAdmin } = await import('@/lib/supabaseClient');
      const r = await supabaseAdmin.from('app_errors').insert(row);
      if (r.error) throw new Error('app_errors insert failed');
    },
    async listSince(sinceIso) {
      const { supabaseAdmin } = await import('@/lib/supabaseClient');
      const r = await supabaseAdmin.from('app_errors').select('kind, created_at').gte('created_at', sinceIso).limit(10000);
      if (r.error) throw new Error('app_errors read failed');
      return (r.data ?? []) as { kind: string; created_at: string }[];
    },
  };
}

export function createLogger(store: ErrorStore) {
  return {
    async logError(kind: string, err: unknown, ctx: LogContext = {}): Promise<void> {
      try {
        await store.insert({
          kind: kind.slice(0, 64),
          route: ctx.route ? ctx.route.slice(0, 200) : null,
          message: messageOf(err),
          tenant_id: ctx.tenantId ?? null,
          meta: cleanMeta(ctx.meta),
        });
      } catch {
        // Never throw from the logger. Production has no in-memory fallback: console only.
        console.error('logError failed', { kind });
      }
    },
  };
}

export interface ErrorReport { since: string; total: number; byKind: Record<string, number> }

export async function buildErrorReport(store: ErrorStore, now: Date): Promise<ErrorReport> {
  const since = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const rows = await store.listSince(since);
  const byKind: Record<string, number> = {};
  for (const r of rows) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
  return { since, total: rows.length, byKind };
}

// Default logger: Supabase in production; in dev/test falls back to memory when Supabase is not configured.
let fallback: ReturnType<typeof memoryStore> | null = null;
function defaultStore(): ErrorStore {
  if (process.env.NODE_ENV !== 'production' && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return (fallback ??= memoryStore());
  }
  return supabaseStore();
}

export function logError(kind: string, err: unknown, ctx: LogContext = {}): Promise<void> {
  return createLogger(defaultStore()).logError(kind, err, ctx);
}

export function defaultErrorStore(): ErrorStore { return defaultStore(); }
