import { supabaseAdmin } from '@/lib/supabaseClient';
import { logError } from '@/lib/observability/logger';
import { commitCredits, releaseCredits } from '@/lib/creditLedger';
import { getChannelConnectionById } from '@/lib/channels/resolveTenant';
import { cloudApiProvider } from '@/lib/channels/cloudApi';
import { evolutionProvider } from '@/lib/channels/evolution';
import { instagramProvider, messengerProvider } from '@/lib/channels/meta';
import { viaZernio } from '@/lib/channels/zernio';
import { webProvider } from '@/lib/channels/web';
import type { ChannelConnection, ChannelProvider, ProviderKind, SendResult } from '@/lib/channels/types';

export type DrainResult = { sent: number; retried: number; dead: number };
export type DrainFn = (opts: { limit: number }) => Promise<DrainResult>;

/** Delay before attempt 2,3,4,5 (attempts is already incremented by the claim). */
export const BACKOFF_MS = [30_000, 120_000, 600_000, 3_600_000];
export const MAX_ATTEMPTS = 5;
const DEAD_NOW = new Set(['window_closed', 'invalid_recipient']);

interface OutboxRow {
  id: string;
  connection_id: string | null;
  conversation_id: string | null;
  message_id: string | null;
  payload: { to?: string; text?: string; kind?: string };
  attempts: number;
  idempotency_key: string;
}

export interface DrainDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  getConnection: (id: string) => Promise<ChannelConnection | null>;
  providers: Record<ProviderKind, Pick<ChannelProvider, 'send'>>;
  commitCredits: (reservationId: string) => Promise<void>;
  releaseCredits: (reservationId: string, reason: string) => Promise<void>;
  now?: () => Date;
}

export function createDrainOutbox(deps: DrainDeps): DrainFn {
  const now = deps.now ?? (() => new Date());

  return async ({ limit }) => {
    const result: DrainResult = { sent: 0, retried: 0, dead: 0 };
    const claimed = await deps.client.rpc('claim_outbox_batch', { p_limit: limit });
    if (claimed.error) throw new Error('claim_outbox_batch failed');
    const rows = (claimed.data ?? []) as OutboxRow[];

    const setOutbox = async (id: string, patch: Record<string, unknown>) => {
      const r = await deps.client.from('outbox').update({ ...patch, updated_at: now().toISOString() }).eq('id', id);
      if (r.error) throw new Error('outbox update failed');
    };
    const setMessage = async (row: OutboxRow, status: 'sent' | 'failed') => {
      if (!row.message_id) return;
      const r = await deps.client.from('messages').update({ status }).eq('id', row.message_id);
      if (r.error) throw new Error('message update failed');
    };
    // Only 'reply' rows hold a credit reservation (reply:<trigger id>); handoff rows have none.
    const reservationOf = (row: OutboxRow) => (row.idempotency_key.startsWith('reply:') ? row.idempotency_key : null);

    const dead = async (row: OutboxRow, reason: string) => {
      await setOutbox(row.id, { status: 'dead', last_error: reason });
      await setMessage(row, 'failed');
      const res = reservationOf(row);
      if (res) {
        try { await deps.releaseCredits(res, reason); } catch { console.error('release failed', { outboxId: row.id }); }
      }
      result.dead++;
    };

    for (const row of rows) {
      try {
        // Opt-out is re-checked at send time (the customer may have written "stop" after enqueue).
        let optedOut = false;
        if (row.conversation_id) {
          const conv = await deps.client.from('conversations').select('customer_id').eq('id', row.conversation_id).maybeSingle();
          if (conv.data?.customer_id) {
            const cu = await deps.client.from('customers').select('opted_out').eq('id', conv.data.customer_id).maybeSingle();
            optedOut = cu.data?.opted_out === true;
          }
        }
        if (optedOut) { await dead(row, 'opted_out'); continue; }

        const conn = row.connection_id ? await deps.getConnection(row.connection_id) : null;
        if (!conn || conn.status === 'disconnected') { await dead(row, 'no_connection'); continue; }

        let res: SendResult;
        try {
          res = await deps.providers[conn.provider].send(conn, {
            to: row.payload.to ?? '',
            text: row.payload.text ?? '',
            idempotencyKey: row.idempotency_key,
          });
        } catch {
          res = { ok: false, retryable: true, errorCode: 'provider_down', error: 'send threw' };
        }

        if (res.ok) {
          await setOutbox(row.id, { status: 'sent', last_error: null });
          await setMessage(row, 'sent');
          const reservation = reservationOf(row);
          if (reservation) {
            try { await deps.commitCredits(reservation); } catch { console.error('commit failed', { outboxId: row.id }); }
          }
          result.sent++;
          continue;
        }

        const code = res.errorCode ?? 'send_failed';
        if ((res.errorCode && DEAD_NOW.has(res.errorCode)) || !res.retryable || row.attempts >= MAX_ATTEMPTS) {
          await dead(row, code);
          continue;
        }
        const delay = BACKOFF_MS[Math.min(Math.max(row.attempts, 1), BACKOFF_MS.length) - 1];
        await setOutbox(row.id, { status: 'retry', last_error: code, next_attempt_at: new Date(now().getTime() + delay).toISOString() });
        result.retried++;
      } catch {
        // Unexpected failure (e.g. DB hiccup): leave the row for the next run via retry; ids only in the log.
        console.error('outbox row failed', { outboxId: row.id });
        void logError('outbox', 'row failed', { route: 'outbox/drain', meta: { outboxId: row.id } });
        try { await setOutbox(row.id, { status: 'retry', last_error: 'internal', next_attempt_at: new Date(now().getTime() + BACKOFF_MS[0]).toISOString() }); } catch { /* next claim will not see it; stale 'sending' is surfaced by M3 monitoring */ }
        result.retried++;
      }
    }
    return result;
  };
}

export const drainOutbox: DrainFn = (opts) =>
  createDrainOutbox({
    client: supabaseAdmin,
    getConnection: getChannelConnectionById,
    providers: {
      cloud_api: viaZernio(cloudApiProvider), messenger: viaZernio(messengerProvider), instagram: viaZernio(instagramProvider), tiktok: viaZernio(null),
      evolution: evolutionProvider, web: webProvider,
    },
    commitCredits,
    releaseCredits,
  })(opts);
