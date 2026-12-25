'use client';

import { useEffect, useState } from 'react';
import { ChatLinkCard } from '@/components/ChatLinkCard';
import { Page } from '@/components/Page';

interface DashboardChannels {
  success?: boolean;
  slug?: string | null;
  channels?: { name: string; active: boolean }[];
}

export default function ChannelsPage() {
  const [data, setData] = useState<DashboardChannels | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((r) => r.json())
      .then((d: DashboardChannels) => (d.success ? setData(d) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  const whatsappConnected = data?.channels?.some((c) => c.name !== 'web' && c.active) ?? false;

  return (
    <Page narrow title="رابط الشات" hint="من هنا عملاؤك بيكلموك. حطه في البايو، أو على الفاتورة، أو ابعته في رسالة.">
      {failed && <p role="alert" className="note-error">مقدرناش نحمّل الرابط، حدّث الصفحة وجرب تاني.</p>}
      <ChatLinkCard slug={data?.slug} />
      {data && (
        <section className="note">
          <h2 className="font-sans text-base font-bold">{whatsappConnected ? 'واتساب متوصل' : 'واتساب لسه بنجهزه'}</h2>
          <p>
            {whatsappConnected ? 'رسايل رقمك بتوصل لصفحة المحادثات.' : 'لحد ما يتفتح، ابعت لعملائك الرابط اللي فوق.'}
          </p>
        </section>
      )}
    </Page>
  );
}
