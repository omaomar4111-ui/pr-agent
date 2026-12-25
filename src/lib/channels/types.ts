export type ProviderKind = 'cloud_api' | 'evolution' | 'web' | 'messenger' | 'instagram' | 'tiktok';

export interface ChannelConnection {
  id: string;
  tenantId: string;
  provider: ProviderKind;
  externalId: string;
  credentials: Record<string, string>;
  status: 'pending' | 'active' | 'disconnected';
}

export interface InboundMessage {
  providerMessageId: string;
  externalUserId: string;
  externalUserName?: string;
  kind: 'text' | 'image' | 'audio' | 'other';
  text?: string;
  mediaRef?: string;
  receivedAt: Date;
  channelExternalId: string;
}

export interface OutboundMessage {
  to: string;
  text: string;
  idempotencyKey: string;
}

export interface SendResult {
  ok: boolean;
  providerMessageId?: string;
  retryable: boolean;
  errorCode?: 'window_closed' | 'rate_limited' | 'invalid_recipient' | 'provider_down' | 'unauthorized';
  error?: string;
}

export interface ChannelProvider {
  kind: ProviderKind;
  verifyWebhook(headers: Headers, rawBody: string): boolean;
  parseInbound(body: unknown): InboundMessage[];
  send(conn: ChannelConnection, msg: OutboundMessage): Promise<SendResult>;
}
