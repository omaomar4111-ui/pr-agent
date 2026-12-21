const WORDS = new Set(['stop', 'ايقاف', 'الغاء الاشتراك']);

/** True only when the whole message is a stop word (not a sentence containing one). */
export function isOptOutText(text: string): boolean {
  const n = text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[.!؟?،,\s]+$/g, '')
    .replace(/\s+/g, ' ');
  return WORDS.has(n);
}

/** Marks the customer opted out and kills their not-yet-sent outbox rows (releasing held credits). */
export async function applyOptOut(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  customerId: string,
  releaseCredits: (reservationId: string, reason: string) => Promise<void>,
): Promise<void> {
  const upd = await client.from('customers').update({ opted_out: true }).eq('id', customerId);
  if (upd.error) throw new Error('opt-out update failed');
  const convs = await client.from('conversations').select('id').eq('customer_id', customerId);
  if (convs.error) throw new Error('opt-out lookup failed');
  const ids = ((convs.data ?? []) as Array<{ id: string }>).map((c) => c.id);
  if (ids.length === 0) return;
  const pending = await client.from('outbox').select('id, idempotency_key, status').in('conversation_id', ids).in('status', ['pending', 'retry']);
  if (pending.error) throw new Error('opt-out outbox lookup failed');
  const rows = (pending.data ?? []) as Array<{ id: string; idempotency_key: string }>;
  if (rows.length === 0) return;
  const kill = await client.from('outbox').update({ status: 'dead', last_error: 'opted_out' }).in('conversation_id', ids).in('status', ['pending', 'retry']);
  if (kill.error) throw new Error('opt-out cancel failed');
  for (const r of rows) {
    if (!r.idempotency_key.startsWith('reply:')) continue;
    try { await releaseCredits(r.idempotency_key, 'opted_out'); } catch { console.error('release failed', { outboxId: r.id }); }
  }
}
