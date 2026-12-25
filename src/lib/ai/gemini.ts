import { geminiFastModel, geminiGenerationConfig, geminiModel, geminiText, geminiUrl } from '@/lib/ai/models';

/** One LLM text completion. Injected into generateReply so tests use a fake. */
export type LlmFn = (args: { system: string; history: Array<{ sender_type: string; content: string }>; timeoutMs?: number }) => Promise<string>;

const TIMEOUT_MS = 25_000;
/** A customer waits this long for the main model before the fast one is asked as well. */
const HELP_AFTER_MS = 3_500;

async function callModel(model: string, { system, history }: Parameters<LlmFn>[0], signal: AbortSignal): Promise<string> {
  const res = await fetch(geminiUrl(model), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: history.map((m) => ({ role: m.sender_type === 'customer' ? 'user' : 'model', parts: [{ text: m.content }] })),
      generationConfig: geminiGenerationConfig({}, model),
    }),
  });
  if (!res.ok) throw new Error(`llm http ${res.status}`);
  const text = geminiText(await res.json());
  if (!text) throw new Error('llm empty');
  return text;
}

/** The first good answer wins; the fast model joins when the main one is slow or fails. */
export const geminiComplete: LlmFn = async (args) => {
  if (!process.env.GEMINI_API_KEY) throw new Error('llm not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('llm timeout')), args.timeoutMs ?? TIMEOUT_MS);
  let help: ReturnType<typeof setTimeout> | undefined;
  try {
    const main = callModel(geminiModel(), args, controller.signal);
    const waited = new Promise<void>((resolve) => { help = setTimeout(resolve, HELP_AFTER_MS); });
    const backup = Promise.race([waited, main.then(() => new Promise<void>(() => {}), () => {})])
      .then(() => callModel(geminiFastModel(), args, controller.signal));
    return await Promise.any([main, backup]);
  } catch (e) {
    throw e instanceof AggregateError ? e.errors[0] : e;
  } finally {
    clearTimeout(timer);
    clearTimeout(help);
    controller.abort();
  }
};
