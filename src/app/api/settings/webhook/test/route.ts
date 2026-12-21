import { NextResponse } from 'next/server';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';

export async function POST(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const { webhookUrl, event } = await request.json();
    if (typeof webhookUrl !== 'string' || !/^https:\/\//i.test(webhookUrl)) {
      return NextResponse.json({ success: false, error: 'https_url_required' }, { status: 400 });
    }
    const testEvent = { event: event || 'test.ping', timestamp: new Date().toISOString(), source: 'PR Agent' };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'PR-Agent-Webhook-Tester/1.0' },
        body: JSON.stringify(testEvent),
        signal: controller.signal,
        redirect: 'manual',
      });
      clearTimeout(timeoutId);
      return NextResponse.json({ success: res.ok, status: res.ok ? 'delivered' : 'failed_http', httpStatus: res.status });
    } catch {
      return NextResponse.json({ success: false, status: 'network_error', httpStatus: 502 });
    }
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}
