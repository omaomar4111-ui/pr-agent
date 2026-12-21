import type { InboundMessage, ProviderKind } from '@/lib/channels/types';

export type ProcessInboundResult = { accepted: number; duplicates: number; dropped: number };
export type ProcessInboundFn = (
  provider: ProviderKind,
  messages: InboundMessage[],
) => Promise<ProcessInboundResult>;

/** STUB until M1-T04 replaces it. Callers must inject a real implementation. */
export const processInbound: ProcessInboundFn = async () => {
  throw new Error('not implemented');
};
