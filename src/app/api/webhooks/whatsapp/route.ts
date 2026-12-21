import { handleInbound, handleVerify, defaultDeps } from '@/lib/channels/whatsappWebhook';
import { processInbound } from '@/lib/inbound/processInbound';

export async function GET(req: Request) {
  return handleVerify(req, defaultDeps(processInbound));
}

export async function POST(req: Request) {
  return handleInbound(req, defaultDeps(processInbound));
}
