/**
 * Single source of truth for LLM model ids and request options.
 * Override with GEMINI_MODEL / GROQ_MODEL. Defaults checked against
 * ai.google.dev/gemini-api/docs/deprecations and console.groq.com/docs/deprecations (Dec 2026).
 */
export const geminiModel = (): string => process.env.GEMINI_MODEL || 'gemini-3.8-flash';
/** Answers when the main model is slow or out of quota. */
export const geminiFastModel = (): string => process.env.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite';
export const claudeModel = (): string => process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
export const groqModel = (): string => process.env.GROQ_MODEL || 'openai/gpt-oss-20b';

export const geminiUrl = (model: string = geminiModel()): string =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

/**
 * maxOutputTokens counts thinking tokens too, so a small limit returns empty text.
 * Reply length is controlled by the prompt. temperature/top_p/top_k are deprecated on current models.
 */
export function geminiGenerationConfig(extra: { responseMimeType?: string } = {}, model: string = geminiModel()): Record<string, unknown> {
  return {
    maxOutputTokens: 4096,
    // thinkingLevel exists from Gemini 3 on; older models reject it.
    ...(/^gemini-([3-9]|\d\d)/.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
    ...extra,
  };
}

export function groqModelParams(model: string = groqModel()): Record<string, unknown> {
  return {
    model,
    max_completion_tokens: 1024,
    ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low', include_reasoning: false } : {}),
  };
}

/** Visible text of a generateContent response ('' when there is none). */
export function geminiText(data: unknown): string {
  const parts = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: boolean }> } }> })
    ?.candidates?.[0]?.content?.parts;
  return (parts ?? []).map((p) => (!p.thought && typeof p.text === 'string' ? p.text : '')).join('');
}
