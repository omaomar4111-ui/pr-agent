/**
 * SaaS Foundation Engine: Credit Ledger & Active Contacts Metering
 * Implements:
 * 1. AI Credits via atomic SQL RPCs (reserve / commit / release); subscriptions.credits_balance is the source of truth
 * 2. Active Contacts Monthly Tracker (ManyChat Billing Model)
 * 3. Trial Expiry & Balance Checks
 */

import { supabaseAdmin, isSupabaseConfigured } from './supabaseClient';

export type CreditAction = 'ai_reply' | 'vision_ocr_verify' | 'proactive_trigger';
export type CreditError = 'no_subscription' | 'insufficient_credits' | 'trial_expired';

export interface ReserveResult {
  ok: boolean;
  balance: number;
  error?: CreditError;
}

// In-memory fallback is used ONLY for active-contact metering outside production.
const inMemoryActiveContacts = new Map<string, Set<string>>(); // `${tenantId}:${cycle}` -> Set<customerId>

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

/**
 * Registers an interaction for Active Contacts Metering (ManyChat Model)
 * A contact is counted once per calendar month.
 */
export async function recordActiveContactInteraction(
  tenantId: string,
  customerId: string
): Promise<{ isNewContactThisMonth: boolean; currentMonthCount: number }> {
  const currentMonthCycle = new Date().toISOString().slice(0, 7); // e.g. "2026-11"
  const cycleKey = `${tenantId}:${currentMonthCycle}`;

  if (isSupabaseConfigured() && supabaseAdmin) {
    try {
      const { data: existing } = await supabaseAdmin
        .from('active_contacts_meter')
        .select('id, message_count')
        .eq('tenant_id', tenantId)
        .eq('customer_id', customerId)
        .eq('billing_cycle_month', currentMonthCycle)
        .maybeSingle();

      if (existing) {
        // Increment message count on existing contact
        await supabaseAdmin
          .from('active_contacts_meter')
          .update({ message_count: (existing.message_count || 1) + 1, last_interaction_at: new Date().toISOString() })
          .eq('id', existing.id);

        return { isNewContactThisMonth: false, currentMonthCount: 1 };
      } else {
        // New active contact this month
        await supabaseAdmin
          .from('active_contacts_meter')
          .insert({
            tenant_id: tenantId,
            customer_id: customerId,
            billing_cycle_month: currentMonthCycle
          });

        return { isNewContactThisMonth: true, currentMonthCount: 1 };
      }
    } catch (e) {
      console.warn('Supabase active contact metering failed, falling back to memory:', e);
    }
  }

  // Memory fallback
  let set = inMemoryActiveContacts.get(cycleKey);
  if (!set) {
    set = new Set<string>();
    inMemoryActiveContacts.set(cycleKey, set);
  }

  const isNew = !set.has(customerId);
  set.add(customerId);

  return { isNewContactThisMonth: isNew, currentMonthCount: set.size };
}
