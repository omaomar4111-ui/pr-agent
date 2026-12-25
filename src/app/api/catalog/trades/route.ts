import { NextResponse } from 'next/server';
import { sessionTenant, unauthorized } from '@/lib/apiAuth';
import { learnedTrades } from '@/lib/catalog/store';

export async function GET() {
  if (!(await sessionTenant())) return unauthorized();
  const trades = await learnedTrades().catch(() => []);
  return NextResponse.json({ success: true, trades });
}
