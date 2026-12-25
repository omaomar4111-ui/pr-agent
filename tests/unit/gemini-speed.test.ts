import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { geminiComplete } from '@/lib/ai/gemini';

const ok = (t: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }));
const args = { system: 's', history: [{ sender_type: 'customer', content: 'x' }] };
const f = vi.fn();
const models = () => f.mock.calls.map((c) => /models\/([^:]+)/.exec(String(c[0]))![1]);
beforeEach(() => { vi.useFakeTimers(); f.mockReset(); vi.stubGlobal('fetch', f); vi.stubEnv('GEMINI_API_KEY', 'k'); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('a slow or busy model', () => {
  it('is not doubled when it answers in time', async () => {
    f.mockResolvedValue(ok('سريع'));
    expect(await geminiComplete(args)).toBe('سريع');
    expect(models()).toHaveLength(1);
  });
  it('gets help from the fast model after a few seconds', async () => {
    f.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(ok('من السريع'));
    const p = geminiComplete(args);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await p).toBe('من السريع');
    expect(new Set(models()).size).toBe(2);
  });
  it('is replaced at once when it fails', async () => {
    f.mockResolvedValueOnce(new Response('{}', { status: 429 })).mockResolvedValueOnce(ok('بديل'));
    expect(await geminiComplete(args)).toBe('بديل');
  });
  it('fails clearly when both fail', async () => {
    f.mockImplementation(async () => new Response('{}', { status: 503 }));
    await expect(geminiComplete(args)).rejects.toThrow('503');
  });
});
