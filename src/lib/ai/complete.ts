import { claudeComplete } from '@/lib/ai/claude';
import { geminiComplete, type LlmFn } from '@/lib/ai/gemini';
import { logError } from '@/lib/observability/logger';

/** Claude answers when ANTHROPIC_API_KEY is set, Gemini is the backup. Every failure is recorded in app_errors. */
export const complete: LlmFn = async (args) => {
  const providers: Array<[string, LlmFn]> = [['gemini', geminiComplete]];
  if (process.env.ANTHROPIC_API_KEY) providers.unshift(['claude', claudeComplete]);
  let last: unknown;
  for (const [provider, run] of providers) {
    try {
      return await run(args);
    } catch (e) {
      last = e;
      await logError('llm_failed', e, { meta: { provider } });
    }
  }
  throw last;
};
