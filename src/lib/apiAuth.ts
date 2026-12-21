import { NextResponse } from 'next/server';
import { requireTenant } from '@/lib/auth/requireTenant';
import type { TenantContext } from '@/lib/auth/getTenantContext';

export const unauthorized = () => NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });
export const forbidden = () => NextResponse.json({ success: false, error: 'forbidden' }, { status: 403 });
export const notImplemented = (what: string) =>
  NextResponse.json({ success: false, error: 'not_implemented', feature: what }, { status: 501 });

/** Tenant from the session only (never from body/query). Null means: answer 401. */
export async function sessionTenant(): Promise<TenantContext | null> {
  return requireTenant();
}
