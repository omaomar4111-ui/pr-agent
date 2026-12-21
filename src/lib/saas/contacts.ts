import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabaseClient';

export type ContactStatus = 'ok' | 'limit_reached' | 'no_subscription';

export interface ActiveContactResult {
  status: ContactStatus;
  /** True only the first time this customer is seen in the current month. */
  isNew: boolean;
  activeCount: number;
  maxContacts: number;
  /** True when usage is at or above 80% of the plan limit. */
  usageWarning: boolean;
}

export type RecordActiveContact = (tenantId: string, customerId: string) => Promise<ActiveContactResult>;

/**
 * Counts a customer once per calendar month via the atomic SQL function record_active_contact.
 * No in-memory state: if the database is unavailable this throws (fail closed).
 */
export function createRecordActiveContact(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
): RecordActiveContact {
  return async (tenantId, customerId) => {
    if (!client) throw new Error('active contacts unavailable: Supabase is not configured');
    const { data, error } = await client.rpc('record_active_contact', {
      p_tenant_id: tenantId,
      p_customer_id: customerId,
    });
    if (error) throw new Error(`record_active_contact failed: ${error.message}`);
    const row = (Array.isArray(data) ? data[0] : data) as
      | { status: ContactStatus; is_new: boolean; active_count: number; max_contacts: number; usage_warning: boolean }
      | null;
    if (!row) throw new Error('record_active_contact returned no row');
    return {
      status: row.status,
      isNew: !!row.is_new,
      activeCount: row.active_count,
      maxContacts: row.max_contacts,
      usageWarning: !!row.usage_warning,
    };
  };
}

/** Default instance bound to the service-role client. */
export const recordActiveContact: RecordActiveContact = (tenantId, customerId) => {
  if (!isSupabaseConfigured() || !supabaseAdmin) {
    return Promise.reject(new Error('active contacts unavailable: Supabase is not configured'));
  }
  return createRecordActiveContact(supabaseAdmin)(tenantId, customerId);
};
