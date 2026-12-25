import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, cleanText, invalidRequest, readJson } from '@/lib/apiAuth';

export interface ProductItem {
  id: string;
  name: string;
  price: number;
  category: string;
  inStock: boolean;
  sizes: string[];
  colors: string[];
  description: string;
}

type Row = {
  id: string;
  name: string;
  price: number | string;
  category: string | null;
  in_stock: boolean | null;
  sizes: unknown;
  colors: unknown;
  description: string | null;
};

const toItem = (r: Row): ProductItem => ({
  id: r.id,
  name: r.name,
  price: Number(r.price) || 0,
  category: r.category || 'عام',
  inStock: r.in_stock !== false,
  sizes: Array.isArray(r.sizes) ? (r.sizes as string[]) : [],
  colors: Array.isArray(r.colors) ? (r.colors as string[]) : [],
  description: r.description || '',
});

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('id, name, price, category, in_stock, sizes, colors, description')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    return NextResponse.json({ success: true, products: ((data ?? []) as Row[]).map(toItem) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role === 'viewer') return forbidden();

    const body = await readJson(request);
    if (!body) return invalidRequest();
    const { category, sizes = [], colors = [], description = '' } = body;
    const name = cleanText(body.name, 200);
    const price = Number(body.price);
    // numeric(10,2) in the database
    if (!name || !(price > 0 && price < 100_000_000) || typeof description !== 'string' || description.length > 5000
      || (category && !cleanText(category, 100))) return invalidRequest();
    const { data, error } = await supabaseAdmin
      .from('products')
      .insert({
        tenant_id: ctx.tenantId,
        name,
        price,
        category: category || 'عام',
        sizes: Array.isArray(sizes) ? sizes : [sizes],
        colors: Array.isArray(colors) ? colors : [colors],
        description,
        in_stock: true,
      })
      .select('id, name, price, category, in_stock, sizes, colors, description')
      .single();
    if (error || !data) return NextResponse.json({ success: false, error: 'insert_failed' }, { status: 500 });
    return NextResponse.json({ success: true, product: toItem(data as Row) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}
