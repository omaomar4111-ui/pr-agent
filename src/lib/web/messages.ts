import { supabaseAdmin } from '@/lib/supabaseClient';

export interface WebMessage {
  id: string;
  from: 'visitor' | 'bot' | 'staff';
  text: string;
  createdAt: string;
  /** Set on the visitor's own messages so the page can match its optimistic bubble. */
  clientId?: string;
}

const PAGE = 100;
/** Re-read a few seconds before the cursor so a row committed late is not skipped (the page dedupes by id). */
export const CURSOR_OVERLAP_MS = 10_000;

interface Row {
  id: string;
  sender_type: string;
  direction?: string | null;
  content: string;
  status?: string | null;
  created_at: string;
  provider_message_id?: string | null;
}

export async function findVisitor(tenantId: string, visitorId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('customers').select('id')
    .eq('tenant_id', tenantId).eq('platform', 'web').eq('platform_id', visitorId)
    .maybeSingle();
  if (error) throw new Error('visitor lookup failed');
  return data?.id ?? null;
}

/** Only this visitor's own conversations in this store. Internal rows and failed sends are not shown. */
export async function listVisitorMessages(tenantId: string, visitorId: string, after: Date | null): Promise<WebMessage[]> {
  const customerId = await findVisitor(tenantId, visitorId);
  if (!customerId) return [];
  const convs = await supabaseAdmin
    .from('conversations').select('id').eq('tenant_id', tenantId).eq('customer_id', customerId);
  if (convs.error) throw new Error('conversation lookup failed');
  const ids = ((convs.data ?? []) as Array<{ id: string }>).map((c) => c.id);
  if (ids.length === 0) return [];

  let q = supabaseAdmin
    .from('messages')
    .select('id, sender_type, direction, content, status, created_at, provider_message_id')
    .in('conversation_id', ids);
  if (after) q = q.gte('created_at', new Date(after.getTime() - CURSOR_OVERLAP_MS).toISOString());
  // First load: the latest page. With a cursor: oldest first from the cursor.
  const res = await q.order('created_at', { ascending: !!after }).limit(PAGE);
  if (res.error) throw new Error('message lookup failed');
  const rows = [...((res.data ?? []) as Row[])];
  if (!after) rows.reverse();

  const out: WebMessage[] = [];
  for (const r of rows) {
    const base = { id: r.id, text: r.content, createdAt: r.created_at };
    if (r.sender_type === 'customer') {
      out.push({ ...base, from: 'visitor', clientId: r.provider_message_id?.split(':')[1] });
    } else if ((r.sender_type === 'agent' || r.direction === 'outbound') && r.status !== 'failed') {
      out.push({ ...base, from: r.sender_type === 'agent' ? 'bot' : 'staff' });
    }
  }
  return out;
}
