import { describe, it, expect, vi, afterEach } from 'vitest';
import { geminiModel, groqModel, geminiGenerationConfig, groqModelParams, geminiText } from '@/lib/ai/models';

afterEach(() => vi.unstubAllEnvs());

describe('AI model config', () => {
  it('has current defaults and reads env overrides', () => {
    vi.stubEnv('GEMINI_MODEL', '');
    vi.stubEnv('GROQ_MODEL', '');
    expect(geminiModel()).toBe('gemini-3.8-flash');
    expect(groqModel()).toBe('openai/gpt-oss-20b');
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
    vi.stubEnv('GROQ_MODEL', 'x/y');
    expect(geminiModel()).toBe('gemini-3.5-flash-lite');
    expect(groqModel()).toBe('x/y');
  });

  it('leaves room for thinking tokens and sends thinkingLevel only to Gemini 3+', () => {
    vi.stubEnv('GEMINI_MODEL', '');
    const c = geminiGenerationConfig();
    expect(c.maxOutputTokens).toBeGreaterThanOrEqual(2048);
    expect(c.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(c).not.toHaveProperty('temperature');
    vi.stubEnv('GEMINI_MODEL', 'gemini-2.5-flash-lite');
    expect(geminiGenerationConfig()).not.toHaveProperty('thinkingConfig');
  });

  it('adds reasoning options only for gpt-oss on Groq', () => {
    expect(groqModelParams('openai/gpt-oss-20b')).toMatchObject({ reasoning_effort: 'low', include_reasoning: false });
    expect(groqModelParams('other/model')).not.toHaveProperty('reasoning_effort');
  });

  it('joins text parts and skips thoughts', () => {
    const data = { candidates: [{ content: { parts: [{ text: 'fikr', thought: true }, { text: 'أهلا ' }, { text: 'بيك' }] } }] };
    expect(geminiText(data)).toBe('أهلا بيك');
    expect(geminiText({ candidates: [{ finishReason: 'MAX_TOKENS' }] })).toBe('');
  });
});
