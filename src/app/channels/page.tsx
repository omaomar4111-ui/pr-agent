'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Smartphone } from 'lucide-react';
import { ChatLinkCard } from '@/components/ChatLinkCard';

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
    <div className="min-h-screen bg-[#07040D] text-white p-6 md:p-10 font-sans pb-24" dir="rtl">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold">قنوات التواصل</h1>
          <p className="text-sm text-slate-400 mt-1">من هنا عملاؤك بيكلموك.</p>
        </div>

        {failed && <p className="text-sm text-red-300">مقدرناش نحمّل القنوات، حدّث الصفحة وجرب تاني.</p>}

        <ChatLinkCard slug={data?.slug} />

        <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-5 flex items-start gap-3">
          <Smartphone size={20} className="text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold flex items-center gap-2">
              واتساب
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300">
                {!data ? '…' : whatsappConnected ? 'متوصل' : 'قريباً'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {whatsappConnected
                ? 'رقم الواتساب بتاعك متوصل ورسايله بتوصل لصندوق المحادثات.'
                : 'ربط واتساب لسه مش متاح من هنا. لحد ما يتفتح، ابعت لعملائك رابط الشات اللي فوق.'}
            </p>
          </div>
        </div>

        <Link href="/inbox" className="inline-flex items-center gap-2 text-xs text-purple-300 hover:text-white">
          <MessageSquare size={14} /> افتح صندوق المحادثات
        </Link>
      </div>
    </div>
  );
}
