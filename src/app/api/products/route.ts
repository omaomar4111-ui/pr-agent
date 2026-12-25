import { NextResponse } from 'next/server';
import { answersText, cleanDetails, type Details } from '@/lib/catalog/details';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, cleanText, invalidRequest, isUuid, readJson, canWrite } from '@/lib/apiAuth';

export interface ProductItem {
  id: string;
  name: string;
  price: number;
  category: string;
  inStock: boolean;
  sizes: string[];
  colors: string[];
  description: string;
  details: Details;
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
  details?: unknown;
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
  details: cleanDetails(r.details),
});

const notFound = () => NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

const words = (v: unknown): string[] | null => {
  const list = Array.isArray(v) ? v : v == null || v === '' ? [] : [v];
  if (list.length > 50 || list.some((x) => typeof x !== 'string' || x.length > 100)) return null;
  return list.map((x) => (x as string).trim()).filter(Boolean);
};

/** Column values for a product sent by the merchant, or null when something is not valid. */
function parseProduct(body: Record<string, unknown>) {
  const name = cleanText(body.name, 200);
  const price = Number(body.price);
  const description = body.description ?? '';
  const category = body.category ? cleanText(body.category, 100) : 'عام';
  const sizes = words(body.sizes);
  const colors = words(body.colors);
  const details = cleanDetails(body.details);
  // "حسب الطلب" has no number; everything else needs one.
  const priced = details.unit === 'quote' ? price === 0 : price > 0;
  // price is numeric(10,2) in the database
  if (!name || !priced || !(price < 100_000_000) || !category || !sizes || !colors
    || typeof description !== 'string' || description.length > 5000) return null;
  return { name, price, category, sizes, colors, description: description.trim() || answersText(details.answers), details, in_stock: body.inStock !== false };
}

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('id, name, price, category, in_stock, sizes, colors, description, details')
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
    if (!canWrite(ctx)) return forbidden();

    const body = await readJson(request);
    if (!body) return invalidRequest();
    const fields = parseProduct(body);
    if (!fields) return invalidRequest();
    const { data, error } = await supabaseAdmin
      .from('products')
      .insert({
        tenant_id: ctx.tenantId,
        ...fields,
      })
      .select('id, name, price, category, in_stock, sizes, colors, description, details')
      .single();
    if (error || !data) return NextResponse.json({ success: false, error: 'insert_failed' }, { status: 500 });
    return NextResponse.json({ success: true, product: toItem(data as Row) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();
    const body = await readJson(request);
    const fields = body && parseProduct(body);
    if (!body || !fields || !isUuid(body.id)) return invalidRequest();
    const { data, error } = await supabaseAdmin
      .from('products')
      .update(fields)
      .eq('id', body.id)
      .eq('tenant_id', ctx.tenantId)
      .select('id, name, price, category, in_stock, sizes, colors, description, details')
      .maybeSingle();
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    return data ? NextResponse.json({ success: true, product: toItem(data as Row) }) : notFound();
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();
    const id = new URL(request.url).searchParams.get('id');
    if (!isUuid(id)) return invalidRequest();
    const { data, error } = await supabaseAdmin
      .from('products').delete().eq('id', id).eq('tenant_id', ctx.tenantId).select('id').maybeSingle();
    if (error) return NextResponse.json({ success: false, error: 'delete_failed' }, { status: 500 });
    return data ? NextResponse.json({ success: true }) : notFound();
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}
