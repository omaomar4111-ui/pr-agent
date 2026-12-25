'use client';

import { useEffect, useState } from 'react';
import { ChatLinkCard } from '@/components/ChatLinkCard';
import { LinkChannels } from '@/components/LinkChannels';
import { MetaConnect } from '@/components/MetaConnect';
import { Page } from '@/components/Page';

interface DashboardChannels {
  success?: boolean;
  slug?: string | null;
  channels?: { name: string; active: boolean }[];
}

const PLACES = [
  ['تيك توك', 'افتح بروفايلك، تعديل الملف الشخصي، وحط الرابط في خانة «الموقع الإلكتروني». لو الخانة مش ظاهرة، اكتبه في رد مثبّت على فيديوهاتك.'],
  ['إنستجرام', 'تعديل الملف الشخصي، روابط، إضافة رابط خارجي. وحطه كمان في الستوري بملصق «رابط».'],
  ['فيسبوك', 'من صفحتك: تعديل، وخلي زرار الصفحة الأساسي يفتح الرابط ده.'],
] as const;

export default function ChannelsPage() {
  const [data, setData] = useState<DashboardChannels | null>(null);
  const [failed, setFailed] = useState(false);
  const [oneTap, setOneTap] = useState<boolean | null>(null);
  useEffect(() => { fetch('/api/channels/link').then((r) => r.json()).then((d) => setOneTap(!!d.enabled)).catch(() => setOneTap(false)); }, []);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((r) => r.json())
      .then((d: DashboardChannels) => (d.success ? setData(d) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  return (
    <Page narrow title="اربط قنواتك" hint="العميل يبعتلك على واتساب أو ماسنجر أو إنستجرام، والمساعد يرد عليه هناك على طول.">
      {oneTap === null ? <p className="text-muted">بنحمّل...</p> : oneTap ? <LinkChannels /> : <MetaConnect />}
      {oneTap === false && <section className="sheet px-5 py-4">
        <p className="flex items-center justify-between gap-3"><b className="text-lg">تيك توك</b><span className="text-muted">محتاج موافقة تيك توك</span></p>
        <p className="text-muted">تيك توك مابيسمحش لأي برنامج يرد على رسايلك غير لما يوافق عليه الأول. لحد ما يوافقوا، شغّل رسالة الترحيب من تيك توك وحط فيها رابط الشات اللي تحت.</p>
      </section>}
      <h2 className="text-2xl">ورابط شات لأي مكان تاني</h2>
      {failed && <p role="alert" className="note-error">مقدرناش نحمّل الرابط، حدّث الصفحة وجرب تاني.</p>}
      <ChatLinkCard slug={data?.slug} />
      <section>
        <h2 className="mb-3 text-2xl">تحطه فين؟</h2>
        <dl className="sheet divide-y divide-line">
          {PLACES.map(([where, how]) => (
            <div key={where} className="px-5 py-4">
              <dt className="font-bold">{where}</dt>
              <dd className="text-muted">{how}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Page>
  );
}
