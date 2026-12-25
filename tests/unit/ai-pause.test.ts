import { describe, it, expect, vi } from 'vitest';
import { createGenerateReply, HANDOFF_TEXT, RETRY_TEXT } from '@/lib/ai/generateReply';

type Conv = { ai_enabled: boolean; needs_human: boolean };
function setup(conv: Conv, llm: () => Promise<string>, latest: () => string = () => 'm') {
  const sent: Array<{ p_content: string; p_kind: string }> = [];
  const from = (table: string) => {
    let customersOnly = false;
    const b: Record<string, unknown> = {
      select: () => b, order: () => b, limit: () => b,
      eq: (k: string, v: unknown) => { if (k === 'sender_type' && v === 'customer') customersOnly = true; return b; },
      maybeSingle: async () => ({ data: table === 'conversations' ? { id: 'c', tenant_id: 't', ...conv } : customersOnly ? { id: latest() } : null, error: null }),
      then: (r: (v: unknown) => unknown) => r({ data: [{ sender_type: 'customer', content: 'س' }], error: null }),
    };
    return b;
  };
  const notify = vi.fn(async () => {});
  const release = vi.fn(async () => {});
  const run = createGenerateReply({
    client: { from, rpc: async (_n: string, a: { p_content: string; p_kind: string }) => { sent.push(a); return { data: [{ created: true }], error: null }; } },
    reserveCredits: async () => ({ ok: true }), releaseCredits: release, buildSystemPrompt: async () => 's', llm, notify,
  } as never);
  return { run, sent, notify, release };
}

describe('who answers', () => {
  it('the assistant is quiet only after staff took the conversation', async () => {
    const llm = vi.fn(async () => 'x');
    expect(await setup({ ai_enabled: false, needs_human: true }, llm).run('c', 'm')).toEqual({ status: 'skipped' });
    expect(llm).not.toHaveBeenCalled();
  });
  it('it keeps answering while the team was only asked for help', async () => {
    const s = setup({ ai_enabled: true, needs_human: true }, async () => 'أهلا');
    expect(await s.run('c', 'm')).toEqual({ status: 'queued' });
    expect(s.sent[0].p_content).toBe('أهلا');
  });
  it('a technical failure asks the customer to try again and tells the merchant once', async () => {
    const boom = async () => { throw new Error('x'); };
    const s = setup({ ai_enabled: true, needs_human: false }, boom);
    await s.run('c', 'm');
    expect(s.sent[0].p_content).toBe(RETRY_TEXT);
    expect(s.notify).toHaveBeenCalledTimes(1);
    const again = setup({ ai_enabled: true, needs_human: true }, boom);
    await again.run('c', 'm');
    expect(again.notify).not.toHaveBeenCalled();
  });
  it('asking the team keeps the sentence the assistant wrote, without the marker', async () => {
    const s = setup({ ai_enabled: true, needs_human: false }, async () => 'هسأل الفريق وأرجعلك. [HANDOVER]');
    await s.run('c', 'm');
    expect(s.sent[0]).toMatchObject({ p_content: 'هسأل الفريق وأرجعلك.', p_kind: 'handoff' });
    const bare = setup({ ai_enabled: true, needs_human: false }, async () => '[HANDOVER]');
    await bare.run('c', 'm');
    expect(bare.sent[0].p_content).toBe(HANDOFF_TEXT);
  });
  it('several quick messages get one answer, to the last one', async () => {
    const llm = vi.fn(async () => 'x');
    const old = setup({ ai_enabled: true, needs_human: false }, llm, () => 'newer');
    expect(await old.run('c', 'm')).toEqual({ status: 'skipped' });
    expect(llm).not.toHaveBeenCalled();
    let latest = 'm';
    const during = setup({ ai_enabled: true, needs_human: false }, async () => { latest = 'newer'; return 'x'; }, () => latest);
    expect(await during.run('c', 'm')).toEqual({ status: 'skipped' });
    expect(during.sent).toHaveLength(0);
    expect(during.release).toHaveBeenCalled();
  });
});
