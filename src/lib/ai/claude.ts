import type { LlmFn } from '@/lib/ai/gemini';
import { claudeModel } from '@/lib/ai/models';

const TIMEOUT_MS = 12_000;

/** Claude Messages API. Paid per token from the platform's own API account, not from a Claude subscription. */
export const claudeComplete: LlmFn = async ({ system, history, timeoutMs }) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('claude not configured');
  const messages = history.map((m) => ({ role: m.sender_type === 'customer' ? 'user' : 'assistant', content: m.content }));
  // A conversation must open and close with the customer.
  while (messages.length && messages[0].role !== 'user') messages.shift();
  while (messages.length && messages[messages.length - 1].role !== 'user') messages.pop();
  if (!messages.length) throw new Error('claude no customer message');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    signal: AbortSignal.timeout(timeoutMs ?? TIMEOUT_MS),
    body: JSON.stringify({
      model: claudeModel(),
      max_tokens: 4096,
      output_config: { effort: 'low' },
      // The shop's catalogue repeats with every message, so cached reads cut the cost.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages,
    }),
  });
  if (!res.ok) throw new Error(`claude http ${res.status}`);
  const data = (await res.json()) as { stop_reason?: string; content?: Array<{ type: string; text?: string }> };
  if (data.stop_reason !== 'end_turn') throw new Error(`claude stopped: ${data.stop_reason}`);
  const text = (data.content ?? []).map((b) => (b.type === 'text' ? b.text ?? '' : '')).join('');
  if (!text) throw new Error('claude empty');
  return text;
};
