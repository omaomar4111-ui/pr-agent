/** Gemini text completion (the only LLM caller for inbound replies). Injected into generateReply so tests use a fake. */
export type LlmFn = (args: { system: string; history: Array<{ sender_type: string; content: string }> }) => Promise<string>;

const MODEL = 'gemini-1.5-flash';
const TIMEOUT_MS = 8000;

export const geminiComplete: LlmFn = async ({ system, history }) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('llm not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: history.map((m) => ({
          role: m.sender_type === 'customer' ? 'user' : 'model',
          parts: [{ text: m.content }],
        })),
        generationConfig: { temperature: 0.6, maxOutputTokens: 200 },
      }),
    });
    if (!res.ok) throw new Error(`llm http ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string') throw new Error('llm empty');
    return text;
  } finally {
    clearTimeout(timer);
  }
};
