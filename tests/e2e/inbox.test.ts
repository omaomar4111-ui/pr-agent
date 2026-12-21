import { describe, it, expect } from 'vitest';
import { sendStatus, SEND_STATUS_LABEL, upsertMessage, applyOutbox, statusOf, type InboxMessage } from '@/lib/inbox/messageStatus';

describe('inbox send status (Arabic)', () => {
  it('maps outbox/message states to labels', () => {
    expect(SEND_STATUS_LABEL[sendStatus('queued', 'pending')]).toBe('في الانتظار');
    expect(SEND_STATUS_LABEL[sendStatus('queued', 'retry')]).toBe('في الانتظار');
    expect(SEND_STATUS_LABEL[sendStatus('sent', 'sent')]).toBe('اتبعتت');
    expect(SEND_STATUS_LABEL[sendStatus('failed', 'dead')]).toBe('فشلت');
    expect(SEND_STATUS_LABEL[sendStatus('failed')]).toBe('فشلت');
  });
});

describe('inbox realtime merging', () => {
  it('incoming message appears without refresh', () => {
    const list = upsertMessage([], { id: 'm1', conversation_id: 'c1', sender_type: 'customer', direction: 'inbound', content: 'السلام عليكم', created_at: '2026-01-01T10:00:00Z' });
    expect(list).toHaveLength(1);
    expect(statusOf(list[0])).toBeNull();
  });
  it('failed outbound shows فشلت after outbox goes dead', () => {
    let list: InboxMessage[] = upsertMessage([], { id: 'm2', conversation_id: 'c1', sender_type: 'agent', direction: 'outbound', content: 'أهلا', status: 'queued', created_at: '2026-01-01T10:01:00Z' });
    expect(SEND_STATUS_LABEL[statusOf(list[0])!]).toBe('في الانتظار');
    list = applyOutbox(list, { id: 'o1', message_id: 'm2', status: 'dead' });
    expect(SEND_STATUS_LABEL[statusOf(list[0])!]).toBe('فشلت');
    list = upsertMessage(list, { id: 'm2', conversation_id: 'c1', sender_type: 'agent', direction: 'outbound', content: 'أهلا', status: 'failed' });
    expect(list[0].outboxId).toBe('o1');
    list = applyOutbox(list, { id: 'o1', message_id: 'm2', status: 'retry' });
    expect(SEND_STATUS_LABEL[statusOf(list[0])!]).toBe('في الانتظار');
  });
});
