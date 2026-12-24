import type { ChannelProvider } from './types';

/**
 * Web chat link. There is no external service: the reply is already stored in `messages` and the
 * visitor's page reads it from there, so sending always succeeds. There is no webhook either.
 */
export const webProvider: ChannelProvider = {
  kind: 'web',
  verifyWebhook: () => false,
  parseInbound: () => [],
  async send(_conn, msg) {
    return { ok: true, providerMessageId: `web:${msg.idempotencyKey}`, retryable: false };
  },
};
