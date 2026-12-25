/** Same key for the usual Arabic spelling variants. */
export const normKey = (s: string): string =>
  s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().slice(0, 200);
