/** Structured part of a product or service, shared by the form, the API and the assistant's prompt. */
export const UNITS = {
  fixed: 'سعر ثابت',
  from: 'يبدأ من',
  month: 'في الشهر',
  session: 'للجلسة',
  hour: 'في الساعة',
  meter: 'للمتر',
  quote: 'حسب الطلب',
} as const;
export type Unit = keyof typeof UNITS;
export const UNIT_KEYS = Object.keys(UNITS) as Unit[];

export interface Answer { q: string; a: string[] }
export interface Details { kind: 'product' | 'service'; unit: Unit; answers: Answer[] }

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function cleanDetails(v: unknown): Details {
  const d = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const answers = (Array.isArray(d.answers) ? d.answers : []).slice(0, 12)
    .map((x) => ({ q: text(x?.q, 150), a: (Array.isArray(x?.a) ? x.a : []).slice(0, 15).map((s: unknown) => text(s, 200)).filter(Boolean) as string[] }))
    .filter((x) => x.q && x.a.length);
  return {
    kind: d.kind === 'service' ? 'service' : 'product',
    unit: typeof d.unit === 'string' && Object.hasOwn(UNITS, d.unit) ? (d.unit as Unit) : 'fixed',
    answers,
  };
}

export function priceText(price: number, unit: Unit = 'fixed'): string {
  if (unit === 'quote') return 'السعر حسب الطلب';
  const amount = `${price.toLocaleString('en-US')} جنيه`;
  return unit === 'from' ? `يبدأ من ${amount}` : unit === 'fixed' ? amount : `${amount} ${UNITS[unit]}`;
}

/** What the assistant reads when the merchant answered the questions but wrote no description. */
export const answersText = (answers: Answer[]): string => answers.map((x) => `${x.q.replace(/[؟?]\s*$/, '')}: ${x.a.join('، ')}`).join('. ');
