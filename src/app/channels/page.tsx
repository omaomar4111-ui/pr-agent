'use client';

import { useEffect, useState } from 'react';
import { ChatLinkCard } from '@/components/ChatLinkCard';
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
  ['واتساب بيزنس', 'حطه في الرد التلقائي ورسالة الترحيب، وفي خانة الموقع في ملف نشاطك.'],
] as const;

export default function ChannelsPage() {
  const [data, setData] = useState<DashboardChannels | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((r) => r.json())
      .then((d: DashboardChannels) => (d.success ? setData(d) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  return (
    <Page narrow title="رابط الشات" hint="من هنا عملاؤك بيكلموك. حطه في البايو، أو على الفاتورة، أو ابعته في رسالة.">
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
