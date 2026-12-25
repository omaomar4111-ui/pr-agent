import { NextResponse } from 'next/server';
import { requireTenant } from '@/lib/auth/requireTenant';
import type { TenantContext } from '@/lib/auth/getTenantContext';

export const unauthorized = () => NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });
export const forbidden = () => NextResponse.json({ success: false, error: 'forbidden' }, { status: 403 });
export const notImplemented = (what: string) =>
  NextResponse.json({ success: false, error: 'not_implemented', feature: what }, { status: 501 });

export const invalidRequest = () => NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** Trimmed text of 1..max characters, or null. */
export const cleanText = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : null;
};

/** JSON parse without NUL characters, which Postgres text rejects. */
export const parseJson = (raw: string): unknown =>
  JSON.parse(raw, (_k, v) => (typeof v === 'string' ? v.replace(/\u0000/g, '') : v));

/** The request's JSON object, or null when it is missing or broken. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJson(req: Request): Promise<Record<string, any> | null> {
  try {
    const body = parseJson(await req.text());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, any>) : null;
  } catch {
    return null;
  }
}

/** Tenant from the session only (never from body/query). Null means: answer 401. */
export async function sessionTenant(): Promise<TenantContext | null> {
  return requireTenant();
}

/** Roles that may change things or talk to customers. */
export const canWrite = (ctx: TenantContext): boolean => ctx.role === 'owner' || ctx.role === 'admin' || ctx.role === 'agent';
/** Roles that may judge the assistant's replies. */
export const canReview = (ctx: TenantContext): boolean => canWrite(ctx) || ctx.role === 'reviewer';
