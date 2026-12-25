/** How the assistant talks. Stored as the first line of tenant_settings.rules, before the merchant's own instructions. */
export const TONES = {
  friendly_egyptian: { label: 'عامية مصرية ودودة', hint: 'لأغلب المحلات والمطاعم والجيم', style: 'رد بالعامية المصرية بأسلوب ودود' },
  formal_arabic: { label: 'عربية فصحى مهنية', hint: 'للعيادات والشركات', style: 'رد بالعربية الفصحى المبسطة بأسلوب مهني' },
  luxury_concierge: { label: 'أسلوب راقي', hint: 'للبراندات الفاخرة', style: 'رد بالعامية المصرية بأسلوب راقي وهادئ' },
} as const;
export type Tone = keyof typeof TONES;
export const TONE_KEYS = Object.keys(TONES) as Tone[];
export const isTone = (v: unknown): v is Tone => typeof v === 'string' && Object.hasOwn(TONES, v);

const PREFIX = 'نبرة الرد: ';

export const composeRules = (tone: Tone, instructions: string): string => `${PREFIX}${tone}\n${instructions}`.trim();

export function parseRules(rules: string | null | undefined): { tone: Tone; instructions: string } {
  const text = rules ?? '';
  const [first, ...rest] = text.split('\n');
  const tone = first.startsWith(PREFIX) ? first.slice(PREFIX.length).trim() : null;
  if (isTone(tone)) return { tone, instructions: rest.join('\n').trim() };
  return { tone: 'friendly_egyptian', instructions: text.trim() };
}
