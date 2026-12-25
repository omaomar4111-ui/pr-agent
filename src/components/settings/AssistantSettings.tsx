'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { INDUSTRY_KEYS, INDUSTRY_PACKS, type IndustryKey } from '@/lib/ai/industryPacks';
import { TONE_KEYS, TONES, type Tone } from '@/lib/ai/tone';
import { toast } from '@/components/ui/Toast';

interface Assistant {
  industry: IndustryKey;
  tone: Tone;
  instructions: string;
  shippingPolicy: string;
  paymentPolicy: string;
  webChatEnabled: boolean;
}

const field = 'w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-base md:text-sm focus:outline-none focus:border-indigo-500';

export function AssistantSettings() {
  const [data, setData] = useState<Assistant | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/settings/assistant')
      .then((r) => r.json())
      .then((d) => (d.success ? setData(d.assistant) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-sm text-red-300">مقدرناش نحمّل إعدادات المساعد، حدّث الصفحة وجرب تاني.</p>;
  if (!data) return <p className="text-sm text-gray-400">بنحمّل...</p>;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/settings/assistant', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.status === 403) toast('error', 'صاحب الحساب أو المدير بس يقدر يعدّل');
      else if (!res.ok) toast('error', 'معرفناش نحفظ، جرب تاني');
      else toast('success', 'اتحفظ');
    } catch {
      toast('error', 'معرفناش نحفظ، اتأكد من النت');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 space-y-5 text-xs font-semibold text-gray-300">
      <label className="flex items-start gap-3 p-4 rounded-xl bg-black/30 border border-white/10">
        <input type="checkbox" checked={data.webChatEnabled} onChange={(e) => setData({ ...data, webChatEnabled: e.target.checked })} className="w-5 h-5 mt-0.5 accent-indigo-600" />
        <span className="space-y-1">
          <span className="block text-sm text-white">رابط الشات شغال</span>
          <span className="block font-normal text-gray-400">لو قفلته، العملاء مش هيقدروا يبعتوا رسايل لحد ما تفتحه تاني.</span>
        </span>
      </label>
      <label className="block space-y-2">
        <span>مجال النشاط</span>
        <select value={data.industry} onChange={(e) => setData({ ...data, industry: e.target.value as IndustryKey })} className={field}>
          {INDUSTRY_KEYS.map((k) => <option key={k} value={k} className="bg-[#07040D]">{INDUSTRY_PACKS[k].label}</option>)}
        </select>
      </label>
      <label className="block space-y-2">
        <span>أسلوب الكلام</span>
        <select value={data.tone} onChange={(e) => setData({ ...data, tone: e.target.value as Tone })} className={field}>
          {TONE_KEYS.map((k) => <option key={k} value={k} className="bg-[#07040D]">{TONES[k].label}</option>)}
        </select>
      </label>
      {([
        ['instructions', 'تعليمات للمساعد', 'مثال: مواعيدنا من 10 الصبح لـ 10 بالليل. العنوان: ...'],
        ['shippingPolicy', 'الشحن والتوصيل', 'مثال: التوصيل جوه القاهرة 50 جنيه'],
        ['paymentPolicy', 'طرق الدفع', 'مثال: كاش أو إنستاباي'],
      ] as const).map(([k, label, hint]) => (
        <label key={k} className="block space-y-2">
          <span>{label}</span>
          <textarea rows={k === 'instructions' ? 5 : 2} maxLength={2000} value={data[k]} onChange={(e) => setData({ ...data, [k]: e.target.value })} placeholder={hint} className={field} />
        </label>
      ))}
      <button type="submit" disabled={saving} className="w-full sm:w-auto min-h-11 bg-indigo-600 hover:bg-indigo-500 px-6 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-50">
        <Save size={16} /> {saving ? 'بنحفظ...' : 'حفظ'}
      </button>
    </form>
  );
}
