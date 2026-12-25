import { describe, it, expect, vi } from 'vitest';

let industry: string | null = null;
vi.mock('@/lib/supabaseClient', () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === 'tenant_settings'
            ? { maybeSingle: async () => ({ data: { industry }, error: null }) }
            : Promise.resolve({ data: [], error: null }),
      }),
    }),
  },
}));

import { buildSystemPrompt } from '@/lib/ai/buildSystemPrompt';
import { INDUSTRY_KEYS, INDUSTRY_PACKS, industryValue, readIndustry, resolveIndustry } from '@/lib/ai/industryPacks';

const prompt = async (value: string | null) => {
  industry = value;
  return buildSystemPrompt('t1');
};

const common = (p: string) => {
  expect(p).toContain('العامية المصرية');
  expect(p).toContain('رد آلي');
  expect(p).toContain('[HANDOVER]');
  expect(p).toMatch(/لا تخترع/);
};

describe('industry packs', () => {
  it('offers exactly the supported keys, each with an Arabic label', () => {
    expect([...INDUSTRY_KEYS]).toEqual(['pvc', 'medical', 'restaurant', 'gym', 'real_estate', 'general']);
    for (const k of INDUSTRY_KEYS) expect(INDUSTRY_PACKS[k].label).toMatch(/[\u0600-\u06FF]/);
  });

  it('pvc: site visit or quote, no price without measurements', async () => {
    const p = await prompt('pvc');
    common(p);
    expect(p).toContain('معاينة');
    expect(p).toContain('المقاسات');
    expect(p).toContain('المكان');
    expect(p).toContain('لا تعطِ سعرًا نهائيًا');
  });

  it('medical: booking only, no diagnosis, advice, history or selling', async () => {
    const p = await prompt('medical');
    common(p);
    expect(p).toContain('حجز موعد فقط');
    expect(p).toContain('لا تشخّص');
    expect(p).toContain('لا تنصح بأي علاج أو دواء');
    expect(p).toContain('لا تسأل عن التاريخ المرضي');
    expect(p).toContain('لا تبع أدوية');
  });

  it('restaurant: order or reservation from the listed menu only', async () => {
    const p = await prompt('restaurant');
    common(p);
    expect(p).toContain('دليفري');
    expect(p).toContain('حجز ترابيزة');
    expect(p).toContain('المنيو');
  });

  it('gym: membership or trial, no promises or supplements', async () => {
    const p = await prompt('gym');
    common(p);
    expect(p).toContain('حصة تجريبية');
    expect(p).toContain('لا تعد بنتائج');
    expect(p).toContain('لا تبع مكملات');
  });

  it('real_estate: qualifies the lead, no unlisted prices or returns', async () => {
    const p = await prompt('real_estate');
    common(p);
    for (const w of ['الميزانية', 'المنطقة', 'المساحة', 'التوقيت']) expect(p).toContain(w);
    expect(p).toContain('لا تعد بعائد');
  });

  it('general fallback for empty or unknown industry, keeping the free text', async () => {
    common(await prompt(null));
    const p = await prompt('ملابس وأزياء');
    common(p);
    expect(p).toContain('ملابس وأزياء');
  });

  it('maps old free-text values to packs without false matches', () => {
    expect(resolveIndustry('food')).toBe('restaurant');
    expect(resolveIndustry('مطاعم وكافيهات')).toBe('restaurant');
    expect(resolveIndustry('عيادات وأسنان')).toBe('medical');
    expect(resolveIndustry('جيم')).toBe('gym');
    expect(resolveIndustry('Real Estate')).toBe('real_estate');
    expect(resolveIndustry('ستائر PVC')).toBe('pvc');
    expect(resolveIndustry('منتجات طبيعية')).toBe('general');
    expect(resolveIndustry('beauty')).toBe('general');
    expect(resolveIndustry(undefined)).toBe('general');
  });
});

describe('any other trade', () => {
  it('keeps the words the merchant typed and never guesses a pack from them', async () => {
    const saved = industryValue('general', '  دكتور   موبايلات\nوصيانة ');
    expect(readIndustry(saved)).toEqual({ key: 'general', custom: 'دكتور موبايلات وصيانة' });
    const p = await prompt(saved);
    common(p);
    expect(p).toContain('مجال المتجر: دكتور موبايلات وصيانة\n');
    expect(p).not.toContain('حجز موعد فقط');
  });

  it('serves goods and services alike, and stays careful with health questions', async () => {
    const p = await prompt(industryValue('general', 'صيدلية بيطرية'));
    for (const w of ['لو منتج', 'لو خدمة أو حجز', 'لا تشخّص']) expect(p).toContain(w);
  });

  it('ignores typed words once a listed trade is picked', () => {
    expect(industryValue('gym', 'أي كلام')).toBe('gym');
    expect(industryValue('general', '')).toBe('general');
    expect(readIndustry('ملابس')).toEqual({ key: 'general', custom: 'ملابس' });
    expect(readIndustry('general')).toEqual({ key: 'general', custom: '' });
    expect(readIndustry(null)).toEqual({ key: 'general', custom: '' });
  });
});
