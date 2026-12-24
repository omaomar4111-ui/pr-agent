import { getSupportMessage, type SupportMessage } from '@/lib/support/messages';

// Pure helpers for the inbox: outbound send status (Arabic) and realtime row merging.
// No I/O here so it is unit-testable. The AI never sends; only the outbox drain does.

export type SendStatus = 'pending' | 'sent' | 'failed';

export const SEND_STATUS_LABEL: Record<SendStatus, string> = {
  pending: 'في الانتظار',
  sent: 'اتبعتت',
  failed: 'فشلت',
};

/** Combine messages.status and outbox.status. The outbox row is the source of truth when present. */
export function sendStatus(messageStatus: string | null | undefined, outboxStatus?: string | null): SendStatus {
  if (outboxStatus === 'dead') return 'failed';
  if (outboxStatus === 'sent') return 'sent';
  if (outboxStatus === 'pending' || outboxStatus === 'sending' || outboxStatus === 'retry') return 'pending';
  if (messageStatus === 'failed') return 'failed';
  if (messageStatus === 'sent' || messageStatus === 'delivered' || messageStatus === 'read') return 'sent';
  return 'pending';
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_type: string;
  direction?: string | null;
  content: string;
  status?: string | null;
  reply_kind?: string | null;
  created_at?: string | null;
}

export interface OutboxRow {
  id: string;
  message_id: string | null;
  conversation_id?: string | null;
  status: string;
}

export interface InboxMessage {
  id: string;
  conversationId: string;
  senderType: 'customer' | 'human' | 'bot';
  outbound: boolean;
  content: string;
  createdAt: string;
  outboxId?: string;
  outboxStatus?: string;
  messageStatus?: string | null;
}

export function toInboxMessage(row: MessageRow, outbox?: { id: string; status: string }): InboxMessage {
  const outbound = row.direction === 'outbound' || row.sender_type === 'agent';
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderType: row.sender_type === 'customer' ? 'customer' : row.sender_type === 'agent' && row.reply_kind !== 'manual' ? 'bot' : 'human',
    outbound: row.sender_type !== 'customer' && (outbound || row.sender_type !== 'customer'),
    content: row.content,
    createdAt: row.created_at ?? new Date(0).toISOString(),
    outboxId: outbox?.id,
    outboxStatus: outbox?.status,
    messageStatus: row.status ?? null,
  };
}

export function statusOf(m: InboxMessage): SendStatus | null {
  return m.outbound ? sendStatus(m.messageStatus, m.outboxStatus) : null;
}

/** Insert or update a message (realtime INSERT/UPDATE on `messages`). Keeps outbox info already known. */
export function upsertMessage(list: InboxMessage[], row: MessageRow): InboxMessage[] {
  const i = list.findIndex((m) => m.id === row.id);
  if (i >= 0) {
    const next = list.slice();
    next[i] = toInboxMessage(row, list[i].outboxId ? { id: list[i].outboxId!, status: list[i].outboxStatus ?? '' } : undefined);
    return next;
  }
  return [...list, toInboxMessage(row)].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Apply a realtime change on `outbox` to the message it belongs to. */
export function applyOutbox(list: InboxMessage[], row: OutboxRow): InboxMessage[] {
  if (!row.message_id) return list;
  return list.map((m) => (m.id === row.message_id ? { ...m, outboxId: row.id, outboxStatus: row.status } : m));
}

/** Arabic notice for the inbox banner/failed-send hint, from channel/credit state. Null when all is fine. */
export function inboxNotice(state: { channelDisconnected?: boolean; credits?: number | null; failedSend?: boolean }): SupportMessage | null {
  if (state.failedSend) return getSupportMessage('send_failed');
  if (state.channelDisconnected) return getSupportMessage('channel_disconnected');
  if (state.credits != null && state.credits <= 0) return getSupportMessage('no_credits');
  if (state.credits != null && state.credits < 20) return getSupportMessage('low_credits');
  return null;
}
