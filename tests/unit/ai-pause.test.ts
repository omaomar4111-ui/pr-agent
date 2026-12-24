import { describe, it, expect, vi } from 'vitest';
import { createGenerateReply } from '@/lib/ai/generateReply';

describe('AI stays quiet after a human steps in', () => {
  it('skips a conversation waiting for a human', async () => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { id: 'c', tenant_id: 't', ai_enabled: true, needs_human: true }, error: null }) };
    const llm = vi.fn();
    const run = createGenerateReply({ client: { from: () => chain }, llm } as never);
    expect(await run('c', 'm')).toEqual({ status: 'skipped' });
    expect(llm).not.toHaveBeenCalled();
  });
});
