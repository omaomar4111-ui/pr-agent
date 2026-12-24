/**
 * Storage for one-time login codes.
 * Production uses Postgres (atomic SQL functions, shared by all instances).
 * The in-memory store is used only when NODE_ENV !== 'production' (dev/test).
 * Callers pass keyed hashes only.
 */
import { supabaseAdmin } from '@/lib/supabaseClient';

export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_SENDS = 5;
export const OTP_SEND_WINDOW_SECONDS = 60 * 60;
export const OTP_MIGRATION = 'supabase/migrations/20261230_otp_store.sql';

export type OtpStatus =
  | 'ok'
  | 'not_found'
  | 'expired'
  | 'mismatch'
  | 'cooldown'
  | 'cooldown_started'
  | 'locked'
  | 'lock_started';

export interface OtpCheck {
  status: OtpStatus;
  attempts: number;
  retryAfterSeconds: number;
}

export interface OtpStore {
  issue(identifierHash: string, codeHash: string): Promise<'ok' | 'throttled'>;
  consume(identifierHash: string, codeHash: string): Promise<OtpCheck>;
}

export class OtpStoreError extends Error {}

function unavailable(detail: string): never {
  throw new OtpStoreError(`OTP store unavailable (${detail}). Check that ${OTP_MIGRATION} is applied.`);
}

export const postgresOtpStore: OtpStore = {
  async issue(identifierHash, codeHash) {
    const { data, error } = await supabaseAdmin.rpc('otp_issue', {
      p_identifier_hash: identifierHash,
      p_code_hash: codeHash,
      p_ttl_seconds: OTP_TTL_SECONDS,
      p_max_sends: OTP_MAX_SENDS,
      p_window_seconds: OTP_SEND_WINDOW_SECONDS,
    });
    if (error) unavailable(error.message);
    if (data !== 'ok' && data !== 'throttled') unavailable('unexpected otp_issue result');
    return data;
  },
  async consume(identifierHash, codeHash) {
    const { data, error } = await supabaseAdmin.rpc('otp_consume', {
      p_identifier_hash: identifierHash,
      p_code_hash: codeHash,
    });
    if (error) unavailable(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.status) unavailable('unexpected otp_consume result');
    return {
      status: row.status as OtpStatus,
      attempts: Number(row.attempts),
      retryAfterSeconds: Number(row.retry_after_seconds),
    };
  },
};

interface Entry {
  codeHash: string | null;
  expiresAt: number;
  attempts: number;
  cooldownUntil: number;
  lockedUntil: number;
  lastFailedAt: number;
  windowStart: number;
  sends: number;
}

/** Mirrors the SQL functions in OTP_MIGRATION. */
export function createMemoryOtpStore(now: () => number = Date.now): OtpStore {
  const entries = new Map<string, Entry>();
  const result = (status: OtpStatus, attempts = 0, ms = 0): OtpCheck => ({
    status,
    attempts,
    retryAfterSeconds: Math.ceil(ms / 1000),
  });
  return {
    async issue(id, codeHash) {
      const t = now();
      const e = entries.get(id) ?? {
        codeHash: null, expiresAt: 0, attempts: 0, cooldownUntil: 0, lockedUntil: 0, lastFailedAt: 0, windowStart: t, sends: 0,
      };
      if (e.windowStart <= t - OTP_SEND_WINDOW_SECONDS * 1000) {
        e.windowStart = t;
        e.sends = 0;
      }
      if (e.sends >= OTP_MAX_SENDS) return 'throttled';
      if (e.lastFailedAt <= t - 3_600_000) e.attempts = 0;
      e.codeHash = codeHash;
      e.expiresAt = t + OTP_TTL_SECONDS * 1000;
      e.sends += 1;
      entries.set(id, e);
      return 'ok';
    },
    async consume(id, codeHash) {
      const t = now();
      const e = entries.get(id);
      if (!e || e.codeHash === null) return result('not_found');
      if (e.lockedUntil > t) return result('locked', e.attempts, e.lockedUntil - t);
      if (e.cooldownUntil > t) return result('cooldown', e.attempts, e.cooldownUntil - t);
      if (e.expiresAt <= t) {
        e.codeHash = null;
        return result('expired', e.attempts);
      }
      if (e.codeHash === codeHash) {
        Object.assign(e, { codeHash: null, attempts: 0, cooldownUntil: 0, lockedUntil: 0, lastFailedAt: 0 });
        return result('ok');
      }
      e.attempts += 1;
      e.lastFailedAt = t;
      if (e.attempts >= 5) {
        e.lockedUntil = t + 30 * 60_000;
        return result('lock_started', e.attempts, 30 * 60_000);
      }
      if (e.attempts >= 3) {
        e.cooldownUntil = t + 15 * 60_000;
        return result('cooldown_started', e.attempts, 15 * 60_000);
      }
      return result('mismatch', e.attempts);
    },
  };
}

const devOtpStore = createMemoryOtpStore();

export function otpStore(): OtpStore {
  return process.env.NODE_ENV === 'production' ? postgresOtpStore : devOtpStore;
}
