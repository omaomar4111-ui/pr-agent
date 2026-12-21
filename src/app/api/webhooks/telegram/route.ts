import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { logError } from '@/lib/observability/logger';

// Telegram Webhook Handler
export async function POST(req: NextRequest) {
  try {
    // Unsigned public route: fail open if the limiter store is down.
    const limited = await rateLimit(req, { route: 'webhook.telegram', max: 60, windowSeconds: 60, failMode: 'open' });
    if (limited) return limited;
    const update = await req.json();
    console.log('[Telegram Update Received]:', update);

    if (update.message) {
      const chatId = update.message.chat?.id;
      const userText = update.message.text || '';
      const senderName = update.message.from?.first_name || 'عميل';

      console.log(`[Telegram Msg] ChatId: ${chatId} | From: ${senderName} | Text: "${userText}"`);

      // If Bot Token is configured, we can reply directly
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (botToken && chatId) {
        const replyText = `أهلاً يا فندم! شكراً لتواصلك مع PR Agent. جاري معالجة طلبك بخصوص "${userText}" بواسطة إيجنت المبيعات المخصص.`;

        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: replyText
          })
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    console.error('[Telegram Webhook Error]:', error);
    await logError('webhook', error, { route: '/api/webhooks/telegram' });
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
