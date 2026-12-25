'use client';

import { useEffect, useMemo, useState } from 'react';
import { SuggestInput } from '@/components/SuggestInput';
import { INDUSTRY_KEYS, INDUSTRY_PACKS, MAX_CUSTOM_INDUSTRY, type IndustryKey } from '@/lib/ai/industryPacks';
import { normKey } from '@/lib/catalog/normKey';
import { COMMON_TRADES } from '@/lib/catalog/trades';

export interface Trade { industry: IndustryKey; customIndustry: string }
const READY = INDUSTRY_KEYS.filter((k) => k !== 'general');

/** One box for every trade: ready ones, common ones, and the ones other merchants added. */
export function TradePicker({ value, onChange }: { value: Trade; onChange: (t: Trade) => void }) {
  const [learned, setLearned] = useState<string[]>([]);
  useEffect(() => {
    fetch('/api/catalog/trades').then((r) => r.json()).then((d) => { if (d?.success) setLearned(d.trades); }).catch(() => {});
  }, []);
  const options = useMemo(() => {
    const seen = new Set<string>();
    return [...READY.map((k) => INDUSTRY_PACKS[k].label), ...COMMON_TRADES, ...learned].filter((o) => !seen.has(normKey(o)) && !!seen.add(normKey(o)));
  }, [learned]);

  const set = (typed: string) => {
    const ready = READY.find((k) => normKey(INDUSTRY_PACKS[k].label) === normKey(typed));
    onChange(ready ? { industry: ready, customIndustry: '' } : { industry: 'general', customIndustry: typed });
  };

  return (
    <SuggestInput
      label="مجالك"
      name="trade"
      hint="اكتب بتبيع أو بتقدم إيه، واختار من الاقتراحات. لو مش موجود، كمّل كتابته عادي."
      placeholder="مثال: سوشيال ميديا وتسويق"
      value={value.industry === 'general' ? value.customIndustry : INDUSTRY_PACKS[value.industry].label}
      options={options}
      onChange={set}
      maxLength={MAX_CUSTOM_INDUSTRY}
    />
  );
}
