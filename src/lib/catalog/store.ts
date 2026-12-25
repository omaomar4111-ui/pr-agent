import { complete } from '@/lib/ai/complete';
import { INDUSTRY_PACKS, readIndustry } from '@/lib/ai/industryPacks';
import { createAssist, type AssistDeps, type TradeProfile } from '@/lib/catalog/assist';
import { supabaseAdmin } from '@/lib/supabaseClient';

const cache: AssistDeps['cache'] = {
  async get(kind, key) {
    const { data } = await supabaseAdmin.from('catalog_ai_cache').select('value').eq('kind', kind).eq('key', key).maybeSingle();
    return data?.value ?? null;
  },
  async set(kind, key, value) {
    await supabaseAdmin.from('catalog_ai_cache').upsert({ kind, key, value }, { onConflict: 'kind,key' });
  },
};

export const assist = createAssist({ llm: complete, cache });

/** The merchant's trade in words, from their saved settings. */
export async function tenantTrade(tenantId: string): Promise<string> {
  const { data } = await supabaseAdmin.from('tenant_settings').select('industry').eq('tenant_id', tenantId).maybeSingle();
  const { key, custom } = readIndustry(data?.industry);
  return custom || INDUSTRY_PACKS[key].label;
}

/** Trades learned from merchants, cleaned by the AI, for everyone's list. */
export async function learnedTrades(): Promise<string[]> {
  const { data } = await supabaseAdmin.from('catalog_ai_cache').select('value').eq('kind', 'trade').eq('value->>listed', 'true').limit(1000);
  return [...new Set(((data ?? []) as Array<{ value: TradeProfile }>).map((r) => r.value.label))];
}
