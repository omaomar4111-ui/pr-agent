/**
 * SaaS Foundation Engine: Credit Ledger & Active Contacts Metering
 * Implements:
 * 1. AI Credits via atomic SQL RPCs (reserve / commit / release); subscriptions.credits_balance is the source of truth
 * 2. Trial Expiry & Balance Checks (active contacts live in src/lib/saas/contacts.ts)
 */

import { supabaseAdmin, isSupabaseConfigured } from './supabaseClient';

export type CreditAction = 'ai_reply' | 'vision_ocr_verify' | 'proactive_trigger';
export type CreditError = 'no_subscription' | 'insufficient_credits' | 'trial_expired';

export interface ReserveResult {
  ok: boolean;
  balance: number;
  error?: CreditError;
}

function requireDb() {
  // Credits are money: fail closed. No in-memory fallback, no default balance.
  if (!isSupabaseConfigured() || !supabaseAdmin) {
    throw new Error('credits unavailable: Supabase is not configured');
  }
  return supabaseAdmin;
}

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T) ?? null;
  return (data as T) ?? null;
}

/**
 * Atomically holds `amount` credits (SQL reserve_credits, row-locked, idempotent on reservationId).
 */
export async function reserveCredits(
  tenantId: string,
  amount: number,
  action: CreditAction,
  reservationId: string,
): Promise<ReserveResult> {
  if (!Number.isInteger(amount) || amount <= 0) {
    return { ok: false, balance: 0, error: 'insufficient_credits' };
  }
  const db = requireDb();
  const { data, error } = await db.rpc('reserve_credits', {
    p_tenant_id: tenantId,
    p_amount: amount,
    p_action: action,
    p_reservation_id: reservationId,
  });
  if (error) throw new Error(`reserve_credits failed: ${error.message}`);
  const row = firstRow<{ success: boolean; new_balance: number; error: CreditError | null }>(data);
  if (!row) throw new Error('reserve_credits returned no row');
  return {
    ok: !!row.success,
    balance: row.new_balance ?? 0,
    ...(row.error ? { error: row.error } : {}),
  };
}

/** Finalizes a held reservation (writes the permanent ledger row). Safe to call twice. */
export async function commitCredits(reservationId: string): Promise<void> {
  const db = requireDb();
  const { error } = await db.rpc('commit_credits', { p_reservation_id: reservationId });
  if (error) throw new Error(`commit_credits failed: ${error.message}`);
}

/** Refunds a held reservation. No-op if it was already committed or released. */
export async function releaseCredits(reservationId: string, reason: string): Promise<void> {
  const db = requireDb();
  const { error } = await db.rpc('release_credits', { p_reservation_id: reservationId, p_reason: reason });
  if (error) throw new Error(`release_credits failed: ${error.message}`);
}
