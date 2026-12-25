'use client';

import { useEffect, useState } from 'react';
import { INDUSTRY_KEYS, INDUSTRY_PACKS, MAX_CUSTOM_INDUSTRY, type IndustryKey } from '@/lib/ai/industryPacks';
import { TONE_KEYS, TONES, type Tone } from '@/lib/ai/tone';
import { toast } from '@/components/ui/Toast';

interface Assistant {
  industry: IndustryKey;
  customIndustry: string;
  tone: Tone;
  instructions: string;
  shippingPolicy: string;
  paymentPolicy: string;
  webChatEnabled: boolean;
}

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

  if (failed) return <p role="alert" className="note-error">مقدرناش نحمّل إعدادات المساعد، حدّث الصفحة وجرب تاني.</p>;
  if (!data) return <p className="text-muted">بنحمّل...</p>;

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
    <form onSubmit={save} className="sheet space-y-6 p-5 md:p-6">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={data.webChatEnabled} onChange={(e) => setData({ ...data, webChatEnabled: e.target.checked })} className="mt-1 size-5 shrink-0" />
        <span>
          <span className="block font-bold">رابط الشات شغال</span>
          <span className="text-[0.9375rem] text-muted">لو قفلته، العملاء مش هيقدروا يبعتوا رسايل لحد ما تفتحه تاني.</span>
        </span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="field-label">
          مجالك
          <select value={data.industry} onChange={(e) => setData({ ...data, industry: e.target.value as IndustryKey })} className="field">
            {INDUSTRY_KEYS.map((k) => <option key={k} value={k}>{INDUSTRY_PACKS[k].label}</option>)}
          </select>
        </label>
        <label className="field-label">
          أسلوب الكلام
          <select value={data.tone} onChange={(e) => setData({ ...data, tone: e.target.value as Tone })} className="field">
            {TONE_KEYS.map((k) => <option key={k} value={k}>{TONES[k].label}</option>)}
          </select>
        </label>
        {data.industry === 'general' && (
          <label className="field-label sm:col-span-2">
            محلك بيبيع أو بيقدم إيه؟
            <input required maxLength={MAX_CUSTOM_INDUSTRY} value={data.customIndustry} onChange={(e) => setData({ ...data, customIndustry: e.target.value })} placeholder="مثال: محل ورد، صيانة تكييفات، مكتب محاسبة" className="field" />
          </label>
        )}
      </div>
      {([
        ['instructions', 'تعليمات للمساعد', 'مثال: مواعيدنا من 10 الصبح لـ 10 بالليل. العنوان: ...'],
        ['shippingPolicy', 'الشحن والتوصيل', 'مثال: التوصيل جوه القاهرة 50 جنيه'],
        ['paymentPolicy', 'طرق الدفع', 'مثال: كاش أو إنستاباي'],
      ] as const).map(([k, label, hint]) => (
        <label key={k} className="field-label">
          {label}
          <textarea rows={k === 'instructions' ? 5 : 2} maxLength={2000} value={data[k]} onChange={(e) => setData({ ...data, [k]: e.target.value })} placeholder={hint} className="field" />
        </label>
      ))}
      <button type="submit" disabled={saving} className="btn btn-pen w-full sm:w-auto">{saving ? 'بنحفظ...' : 'حفظ'}</button>
    </form>
  );
}
