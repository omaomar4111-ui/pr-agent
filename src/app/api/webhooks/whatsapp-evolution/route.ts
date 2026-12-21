import { evolutionProvider } from '@/lib/channels/evolution';
import { handleInbound, defaultDeps } from '@/lib/channels/whatsappWebhook';
import { processInbound } from '@/lib/inbound/processInbound';

export async function GET() {
  return Response.json({ status: 'ok' });
}

export async function POST(req: Request) {
  // Secret may arrive as header (preferred) or ?secret= query; normalise to header.
  const q = new URL(req.url).searchParams.get('secret');
  let request = req;
  if (q && !req.headers.has('x-webhook-secret')) {
    const headers = new Headers(req.headers);
    headers.set('x-webhook-secret', q);
    request = new Request(req.url, { method: 'POST', headers, body: await req.text() });
  }
  return handleInbound(request, { ...defaultDeps(processInbound), provider: evolutionProvider });
}
