import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { logError } = vi.hoisted(() => ({ logError: vi.fn(async () => {}) }));
vi.mock('@/lib/observability/logger', () => ({ logError }));
import { complete } from '@/lib/ai/complete';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const claude = (text: string, stop_reason = 'end_turn') => json({ stop_reason, content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text }] });
const gemini = (text: string) => json({ candidates: [{ content: { parts: [{ text }] } }] });
const history = [
  { sender_type: 'agent', content: 'أهلا' },
  { sender_type: 'customer', content: 'بكام؟' },
];
const fetchMock = vi.fn();
const urls = () => fetchMock.mock.calls.map((c) => new URL(c[0]).hostname);

beforeEach(() => {
  fetchMock.mockReset();
  logError.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('ANTHROPIC_API_KEY', 'a');
  vi.stubEnv('GEMINI_API_KEY', 'g');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('who answers the customer', () => {
  it('Claude first, with the conversation starting at the customer', async () => {
    fetchMock.mockResolvedValue(claude('بـ 300 جنيه'));
    expect(await complete({ system: 's', history })).toBe('بـ 300 جنيه');
    expect(urls()).toEqual(['api.anthropic.com']);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: 'claude-haiku-5-5', system: [{ text: 's' }], messages: [{ role: 'user', content: 'بكام؟' }] });
    expect(body).not.toHaveProperty('temperature');
  });

  it.each([
    ['an error', () => json({}, 529)],
    ['a refusal', () => claude('', 'refusal')],
    ['a cut reply', () => claude('السعر هو', 'max_tokens')],
  ])('Gemini takes over after %s, and the failure is recorded', async (_n, bad) => {
    fetchMock.mockImplementation(async (u: string) => (u.includes('anthropic') ? bad() : gemini('تمام')));
    expect(await complete({ system: 's', history })).toBe('تمام');
    expect(logError).toHaveBeenCalledWith('llm_failed', expect.any(Error), { meta: { provider: 'claude' } });
  });

  it('works on Gemini alone when there is no Claude key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    fetchMock.mockResolvedValue(gemini('تمام'));
    expect(await complete({ system: 's', history })).toBe('تمام');
    expect(urls()).toEqual(['generativelanguage.googleapis.com']);
    expect(logError).not.toHaveBeenCalled();
  });

  it('throws when both fail, so the caller hands over to a person', async () => {
    fetchMock.mockImplementation(async () => json({}, 500));
    await expect(complete({ system: 's', history })).rejects.toThrow();
    expect(logError).toHaveBeenCalledTimes(2);
  });
});
