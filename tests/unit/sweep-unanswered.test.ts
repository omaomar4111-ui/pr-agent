import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sweepUnanswered } from '@/lib/inbound/sweepUnanswered';
import { cloudApiProvider } from '@/lib/channels/cloudApi';
import { parseMeta } from '@/lib/channels/meta';

const h = vi.hoisted(() => ({ rpc: vi.fn(), enqueue: vi.fn(async () => {}), drain: vi.fn(async () => ({ sent: 0, retried: 0, dead: 0 })) }));
vi.mock('@/lib/supabaseClient', () => ({ isSupabaseConfigured: () => true, supabaseAdmin: { rpc: h.rpc } }));
vi.mock('@/lib/inbound/processInbound', () => ({ defaultEnqueueReply: h.enqueue }));
vi.mock('@/lib/outbox/drain', () => ({ drainOutbox: h.drain }));

const row = (n: number) => ({ message_id: `m${n}`, conversation_id: `c${n}`, tenant_id: `t${n}` });
beforeEach(() => { vi.clearAllMocks(); h.rpc.mockResolvedValue({ data: [], error: null }); });

describe('sweepUnanswered', () => {
  it('claims the forgotten messages and answers each one', async () => {
    h.rpc.mockResolvedValue({ data: [row(1), row(2)], error: null });
    await sweepUnanswered();
    expect(h.rpc).toHaveBeenCalledWith('claim_unanswered', { p_limit: 5 });
    expect(h.enqueue.mock.calls).toEqual([
      [{ tenantId: 't1', conversationId: 'c1', messageId: 'm1' }],
      [{ tenantId: 't2', conversationId: 'c2', messageId: 'm2' }],
    ]);
  });

  it('never throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.rpc.mockResolvedValueOnce({ data: null, error: { code: 'X' } });
    await expect(sweepUnanswered()).resolves.toBeUndefined();
    h.rpc.mockRejectedValueOnce(new Error('down'));
    await expect(sweepUnanswered()).resolves.toBeUndefined();
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it('runs before the cron drains the outbox', async () => {
    process.env.CRON_SECRET = 's';
    const { POST } = await import('@/app/api/cron/outbox/route');
    await POST(new Request('http://x', { method: 'POST', headers: { authorization: 'Bearer s' } }));
    expect(h.rpc.mock.invocationCallOrder[0]).toBeLessThan(h.drain.mock.invocationCallOrder[0]);
  });
});

describe('WhatsApp message types', () => {
  const wa = (m: object) => cloudApiProvider.parseInbound({ entry: [{ changes: [{ value: { metadata: { phone_number_id: 'P' }, messages: [{ id: 'a', from: '20', ...m }] } }] }] });

  it('skips notices that are not a customer message', () => {
    for (const type of ['reaction', 'system', 'unsupported', 'ephemeral', 'request_welcome']) expect(wa({ type })).toEqual([]);
  });

  it('reads the words of a pressed button or list choice', () => {
    expect(wa({ type: 'button', button: { text: 'أيوه' } })[0]).toMatchObject({ kind: 'text', text: 'أيوه' });
    expect(wa({ type: 'interactive', interactive: { button_reply: { title: 'تأكيد' } } })[0]).toMatchObject({ kind: 'text', text: 'تأكيد' });
    expect(wa({ type: 'interactive', interactive: { list_reply: { title: 'المقاس الكبير' } } })[0]).toMatchObject({ kind: 'text', text: 'المقاس الكبير' });
  });

  it('describes a file', () => {
    const m = parseMeta({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: { metadata: {}, messages: [{ id: 'a', from: '20', type: 'document' }] } }] }] })!.messages[0];
    expect(m.text).toBe('(ملف)');
  });
});

describe('unanswered migration', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase', 'migrations', '20270105_unanswered.sql'), 'utf8');

  it('claims once, only the last message, and takes back stuck sends', () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS answer_tried_at TIMESTAMPTZ/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS/i);
    expect(sql).toMatch(/FOR UPDATE OF m SKIP LOCKED/i);
    expect(sql).toMatch(/reply_to_message_id = m\.id/i);
    expect(sql).toMatch(/o\.status = 'sending' AND o\.updated_at < now\(\) - interval '5 minutes'/i);
  });

  it('keeps both functions for the server only', () => {
    for (const f of ['claim_unanswered', 'claim_outbox_batch']) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION ${f}(INT) FROM PUBLIC, anon, authenticated;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION ${f}(INT) TO service_role;`);
    }
  });
});
