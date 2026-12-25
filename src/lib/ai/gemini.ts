import { geminiGenerationConfig, geminiText, geminiUrl } from '@/lib/ai/models';

/** Gemini text completion (the only LLM caller for inbound replies). Injected into generateReply so tests use a fake. */
export type LlmFn = (args: { system: string; history: Array<{ sender_type: string; content: string }>; timeoutMs?: number }) => Promise<string>;

const TIMEOUT_MS = 8000;

export const geminiComplete: LlmFn = async ({ system, history, timeoutMs }) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('llm not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs ?? TIMEOUT_MS);
  try {
    const res = await fetch(geminiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: history.map((m) => ({
          role: m.sender_type === 'customer' ? 'user' : 'model',
          parts: [{ text: m.content }],
        })),
        generationConfig: geminiGenerationConfig(),
      }),
    });
    if (!res.ok) throw new Error(`llm http ${res.status}`);
    const data = await res.json();
    const text = geminiText(data);
    if (!text) throw new Error('llm empty');
    return text;
  } finally {
    clearTimeout(timer);
  }
};
