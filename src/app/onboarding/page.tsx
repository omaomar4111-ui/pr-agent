'use client';

import { INDUSTRY_KEYS, INDUSTRY_PACKS, MAX_CUSTOM_INDUSTRY, type IndustryKey } from '@/lib/ai/industryPacks';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { TONE_KEYS, TONES, type Tone } from '@/lib/ai/tone';
import { CheckIcon } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { toast } from '@/components/ui/Toast';

type Step = 1 | 2 | 3 | 4;

const STEPS = ['محلك', 'الدفع والتوصيل', 'أسلوب الكلام'];
const PAYMENTS = [['cod', 'كاش عند الاستلام'], ['instapay', 'إنستاباي'], ['vodafone_cash', 'فودافون كاش أو محفظة']] as const;

/** A big tappable row around a real radio or checkbox, so keyboards and screen readers work as usual. */
function Choice({ type, name, checked, onChange, label, hint }: { type: 'radio' | 'checkbox'; name: string; checked: boolean; onChange: () => void; label: string; hint?: string }) {
  return (
    <label className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-md border-2 px-4 py-2 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen ${checked ? 'border-pen bg-pen-soft' : 'border-line hover:border-muted'}`}>
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span className="flex-1">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      {checked && <CheckIcon className="shrink-0 text-pen" />}
    </label>
  );
}

export default function MerchantOnboardingWizard() {
  const router = useRouter();

  // A returning merchant must not overwrite their saved settings with the form defaults.
  useEffect(() => {
    fetch('/api/merchant/onboarding')
      .then((r) => r.json())
      .then((d) => { if (d?.done) router.replace('/dashboard'); })
      .catch(() => {});
  }, [router]);
  const [step, setStep] = useState<Step>(1);
  const [isLoading, setIsLoading] = useState(false);

  // Step 1: Store & Industry
  const [storeName, setStoreName] = useState('');
  const [industry, setIndustry] = useState<IndustryKey>('general');
  const [customIndustry, setCustomIndustry] = useState('');

  // Step 2: Shipping & Payment Rules
  const [defaultShippingCost, setDefaultShippingCost] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [instapayAddress, setInstapayAddress] = useState('');

  // Step 3: AI Brand Tone & Rules
  const [aiTone, setAiTone] = useState<Tone>('friendly_egyptian');

  // Step 4: Final Connect State
  const [completedProfile, setCompletedProfile] = useState<{ storeName: string; tenantId?: string; industry: string; instapayAddress: string } | null>(null);

  const togglePayment = (method: string) => {
    setPaymentMethods(prev => 
      prev.includes(method) ? prev.filter(m => m !== method) : [...prev, method]
    );
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();

    if (step === 1) {
      if (!storeName.trim()) {
        toast('error', 'اكتب اسم المحل الأول');
        return;
      }
      if (industry === 'general' && !customIndustry.trim()) {
        toast('error', 'اكتب محلك بيبيع أو بيقدم إيه');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    } else if (step === 3) {
      handleSubmitOnboarding();
    }
  };

  const handleSubmitOnboarding = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/merchant/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName,
          industry,
          customIndustry,
          defaultShippingCost:
            INDUSTRY_PACKS[industry].hasShipping && defaultShippingCost !== '' ? Number(defaultShippingCost) : undefined,
          paymentMethods,
          instapayAddress,
          aiTone
        })
      });

      const data = await res.json();
      if (data.success) {
        setCompletedProfile(data.profile);
        setStep(4);
      } else {
        if (res.status === 401) {
          toast('error', 'لازم تسجل دخول الأول');
          router.replace('/login');
          return;
        }
        toast('error', res.status === 400 ? 'راجع البيانات، فيه حاجة ناقصة أو مش مظبوطة' : 'معرفناش نحفظ، جرب تاني');
      }
    } catch {
      toast('error', 'معرفناش نحفظ، راجع النت وجرب تاني');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-desk">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-4"><Logo /></div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8 md:py-12">
        {step < 4 && (
          <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="خطوات الإعداد">
            {STEPS.map((title, i) => (
              <li key={title} aria-current={step === i + 1 ? 'step' : undefined} className={`border-t-4 pt-2 text-sm font-semibold ${step > i ? 'border-pen' : 'border-line text-muted'}`}>
                {i + 1}. {title}
              </li>
            ))}
          </ol>
        )}

        <div className="sheet p-5 md:p-8">
          {step === 1 && (
            <form onSubmit={handleNextStep} noValidate className="space-y-6">
              <h1 className="text-3xl md:text-4xl">محلك اسمه إيه وبيعمل إيه؟</h1>
              <label className="field-label">
                اسم المحل
                <input type="text" required autoFocus maxLength={100} value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="مثال: مطعم البيت، عيادة النور" className="field" />
              </label>
              <fieldset>
                <legend className="mb-2 font-semibold">مجالك</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {INDUSTRY_KEYS.map((key) => (
                    <Choice key={key} type="radio" name="industry" checked={industry === key} onChange={() => setIndustry(key)} label={INDUSTRY_PACKS[key].label} />
                  ))}
                </div>
              </fieldset>
              {industry === 'general' && (
                <label className="field-label">
                  محلك بيبيع أو بيقدم إيه؟
                  <input type="text" name="customIndustry" required maxLength={MAX_CUSTOM_INDUSTRY} value={customIndustry} onChange={(e) => setCustomIndustry(e.target.value)} placeholder="مثال: محل ورد، صيانة تكييفات، مكتب محاسبة" className="field" />
                </label>
              )}
              <p className="note">شغل المساعد عندك: {INDUSTRY_PACKS[industry].goal}</p>
              <button type="submit" className="btn btn-pen btn-lg w-full">كمّل</button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleNextStep} className="space-y-6">
              <div>
                <h1 className="text-3xl md:text-4xl">العميل بيدفعلك إزاي؟</h1>
                <p className="text-muted">المساعد هيقول الكلام ده لعملائك، وتقدر تغيره بعدين من الإعدادات.</p>
              </div>
              <fieldset>
                <legend className="mb-2 font-semibold">طرق الدفع</legend>
                <div className="grid gap-2">
                  {PAYMENTS.map(([id, label]) => (
                    <Choice key={id} type="checkbox" name="payment" checked={paymentMethods.includes(id)} onChange={() => togglePayment(id)} label={label} />
                  ))}
                </div>
              </fieldset>
              {paymentMethods.includes('instapay') && (
                <label className="field-label">
                  عنوان إنستاباي بتاعك
                  <input type="text" dir="ltr" value={instapayAddress} onChange={(e) => setInstapayAddress(e.target.value)} placeholder="username@instapay" className="field" />
                  <span className="mt-1.5 block text-sm font-normal text-muted">راجع التحويل بنفسك قبل ما تأكد أي طلب.</span>
                </label>
              )}
              {INDUSTRY_PACKS[industry].hasShipping && (
                <label className="field-label">
                  سعر التوصيل بالجنيه (اختياري)
                  <input type="number" inputMode="decimal" min="0" value={defaultShippingCost} onChange={(e) => setDefaultShippingCost(e.target.value)} className="field" />
                </label>
              )}
              <div className="flex gap-3">
                <button type="submit" className="btn btn-pen btn-lg flex-1">كمّل</button>
                <button type="button" onClick={() => setStep(1)} className="btn btn-line btn-lg">رجوع</button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleNextStep} className="space-y-6">
              <h1 className="text-3xl md:text-4xl">المساعد يكلم عملاءك إزاي؟</h1>
              <fieldset>
                <legend className="sr-only">أسلوب الكلام</legend>
                <div className="grid gap-2">
                  {TONE_KEYS.map((id) => (
                    <Choice key={id} type="radio" name="tone" checked={aiTone === id} onChange={() => setAiTone(id)} label={TONES[id].label} hint={TONES[id].hint} />
                  ))}
                </div>
              </fieldset>
              <div className="flex gap-3">
                <button type="submit" disabled={isLoading} className="btn btn-pen btn-lg flex-1">{isLoading ? 'بنحفظ...' : 'احفظ وابدأ'}</button>
                <button type="button" onClick={() => setStep(2)} className="btn btn-line btn-lg">رجوع</button>
              </div>
            </form>
          )}

          {step === 4 && completedProfile && (
            <div className="space-y-6">
              <div>
                <h1 className="text-3xl md:text-4xl">مساعد {completedProfile.storeName} اتجهز</h1>
                <p className="mt-2 text-muted">فاضل يعرف أسعارك. ضيف منتجاتك أو خدماتك، وبعدها ابعت رابط الشات لعملائك.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Link href="/catalog" className="btn btn-pen btn-lg">ضيف منتجاتك وأسعارك</Link>
                <Link href="/dashboard" className="btn btn-line btn-lg">بعدين، وديني للرئيسية</Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
