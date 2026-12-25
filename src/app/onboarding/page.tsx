'use client';

import { INDUSTRY_KEYS, INDUSTRY_PACKS, type IndustryKey } from '@/lib/ai/industryPacks';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Sparkles, 
  Store, 
  CheckCircle2, 
  ArrowLeft, 
  ArrowRight,
  ShieldCheck, 
  Layers, 
  Bot, 
  QrCode, 
  Upload, 
  Check, 
  RefreshCw,
  Truck
} from 'lucide-react';
import { TONE_KEYS, TONES, type Tone } from '@/lib/ai/tone';
import { Logo } from '@/components/Logo';
import { soundFX } from '@/lib/soundFX';
import { toast } from '@/components/ui/Toast';

type Step = 1 | 2 | 3 | 4;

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

  // Step 2: Shipping & Payment Rules
  const [defaultShippingCost, setDefaultShippingCost] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [instapayAddress, setInstapayAddress] = useState('');

  // Step 3: AI Brand Tone & Rules
  const [aiTone, setAiTone] = useState<Tone>('friendly_egyptian');

  // Step 4: Final Connect State
  const [completedProfile, setCompletedProfile] = useState<{ storeName: string; tenantId?: string; industry: string; instapayAddress: string } | null>(null);

  const togglePayment = (method: string) => {
    soundFX.playPop();
    setPaymentMethods(prev => 
      prev.includes(method) ? prev.filter(m => m !== method) : [...prev, method]
    );
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    soundFX.playPop();

    if (step === 1) {
      if (!storeName.trim()) {
        toast('error', 'يرجى إدخال اسم المتجر للمتابعة');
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
          defaultShippingCost:
            INDUSTRY_PACKS[industry].hasShipping && defaultShippingCost !== '' ? Number(defaultShippingCost) : undefined,
          paymentMethods,
          instapayAddress,
          aiTone
        })
      });

      const data = await res.json();
      if (data.success) {
        soundFX.playSuccess();
        setCompletedProfile(data.profile);
        setStep(4);
        toast('success', 'اتحفظت بيانات متجرك');
      } else {
        if (res.status === 401) {
          toast('error', 'لازم تسجل دخول الأول');
          router.replace('/login');
          return;
        }
        toast('error', res.status === 400 ? 'راجع البيانات، فيه حاجة ناقصة أو مش مظبوطة' : 'معرفناش نحفظ، جرب تاني');
      }
    } catch (e) {
      toast('error', 'حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07040D] text-white selection:bg-[#7c3aed] selection:text-white font-sans flex flex-col justify-between p-6" dir="rtl">
      
      {/* Header */}
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between pb-8 border-b border-white/5">
        <Logo size="sm" />
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs text-gray-400">إعداد المتجر:</span>
          <span className="px-3 py-1 rounded-full bg-purple-600/20 border border-purple-500/30 text-purple-300 text-xs font-bold whitespace-nowrap">
            الخطوة {step} من 4
          </span>
        </div>
      </header>

      {/* Main Wizard Card */}
      <main className="max-w-3xl w-full mx-auto my-8">
        
        {/* Step Progress Bar */}
        <div className="flex items-center justify-between mb-8 relative">
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-white/10 -translate-y-1/2 -z-10" />
          {[
            { num: 1, title: 'هوية المتجر والمجال' },
            { num: 2, title: 'الشحن وطرق الدفع' },
            { num: 3, title: 'أسلوب الكلام' },
            { num: 4, title: 'جاهز' }
          ].map((s) => (
            <div key={s.num} className="flex flex-col items-center gap-1.5 bg-[#07040D] px-2">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                step >= s.num 
                  ? 'bg-gradient-to-r from-purple-600 to-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)]'
                  : 'bg-white/5 text-gray-500 border border-white/10'
              }`}>
                {step > s.num ? <Check size={14} /> : s.num}
              </div>
              <span className={`text-[11px] font-medium hidden sm:block ${
                step >= s.num ? 'text-gray-200' : 'text-gray-500'
              }`}>
                {s.title}
              </span>
            </div>
          ))}
        </div>

        {/* Wizard Box */}
        <div className="p-8 sm:p-10 rounded-3xl bg-[#110c22] border border-purple-500/20 shadow-2xl relative overflow-hidden">
          
          {/* STEP 1: Store & Industry */}
          {step === 1 && (
            <form onSubmit={handleNextStep} className="space-y-6 animate-fade-in">
              <div className="space-y-2">
                <span className="text-xs font-bold text-emerald-400 tracking-wide uppercase">✦ البداية السريعة</span>
                <h2 className="text-2xl sm:text-3xl font-black text-white">عرّفنا على متجرك ومجالك</h2>
                <p className="text-sm text-gray-400">المساعد هيرد على عملائك حسب مجالك.</p>
              </div>

              <div className="space-y-4 pt-2">
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-2">اسم البراند / المتجر *</label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="مثال: مطعم البيت، عيادة النور"
                    className="w-full h-12 rounded-xl bg-black/40 border border-white/10 px-4 text-sm text-white focus:outline-none focus:border-purple-500 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-2">مجال النشاط التجاري (Industry) *</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {INDUSTRY_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setIndustry(key);
                          soundFX.playPop();
                        }}
                        className={`p-3 rounded-xl border text-right transition-all ${
                          industry === key
                            ? 'bg-purple-600/30 border-purple-500 text-white shadow-lg shadow-purple-600/20 ring-1 ring-purple-400'
                            : 'bg-white/5 border-white/5 text-gray-400 hover:text-white'
                        }`}
                      >
                        <span className="text-xs font-bold">{INDUSTRY_PACKS[key].label}</span>
                      </button>
                    ))}
                  </div>

                  <p className="mt-3 text-xs text-emerald-300">هدف المساعد: {INDUSTRY_PACKS[industry].goal}</p>
                </div>
              </div>

              <div className="pt-4 flex justify-end">
                <button
                  type="submit"
                  className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-sm transition-all shadow-[0_0_20px_rgba(139,92,246,0.4)] flex items-center gap-2"
                >
                  <span>التالي: الشحن والدفع</span>
                  <ArrowLeft size={16} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Shipping & Payment Rules */}
          {step === 2 && (
            <form onSubmit={handleNextStep} className="space-y-6 animate-fade-in">
              <div className="space-y-2">
                <span className="text-xs font-bold text-emerald-400 tracking-wide uppercase">✦ القواعد المالية واللوجستية</span>
                <h2 className="text-2xl sm:text-3xl font-black text-white">كيف تستلم أموالك وتشحن بضاعتك؟</h2>
                <p className="text-sm text-gray-400">المساعد هيقول الكلام ده لعملائك، وتقدر تغيره بعدين من الإعدادات.</p>
              </div>

              <div className="space-y-5 pt-2">
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-2">طرق الدفع المدعومة في متجرك</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'instapay', label: 'إنستاباي', badge: 'تحويل' },
                      { id: 'cod', label: 'الدفع عند الاستلام (COD)', badge: 'شائع' },
                      { id: 'vodafone_cash', label: 'فودافون كاش ومحافظ', badge: 'كاش' }
                    ].map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => togglePayment(pm.id)}
                        className={`p-3.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                          paymentMethods.includes(pm.id)
                            ? 'bg-emerald-950/40 border-emerald-500/60 text-white ring-1 ring-emerald-500/30'
                            : 'bg-white/5 border-white/5 text-gray-400'
                        }`}
                      >
                        <span className="text-xs font-bold text-white mb-1">{pm.label}</span>
                        <span className="text-[10px] text-emerald-400 font-mono font-medium">{pm.badge}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethods.includes('instapay') && (
                  <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                    <label className="text-xs font-bold text-emerald-300 block">عنوان إنستاباي (IPA / Phone) الخاص بك *</label>
                    <input
                      type="text"
                      value={instapayAddress}
                      onChange={(e) => setInstapayAddress(e.target.value)}
                      placeholder="username@instapay أو 010xxxxxxxx"
                      className="w-full h-11 rounded-xl bg-black/50 border border-emerald-500/40 px-4 text-sm text-white focus:outline-none font-mono"
                    />
                    <span className="text-[11px] text-gray-400 block">
                      المساعد هيقوله للعميل لما يسأل عن الدفع. راجع التحويل بنفسك قبل ما تأكد الطلب.
                    </span>
                  </div>
                )}

                {INDUSTRY_PACKS[industry].hasShipping && (
                  <div>
                    <label className="text-xs font-bold text-gray-300 block mb-2">سعر الشحن / التوصيل (ج.م) - اختياري</label>
                    <input
                      type="number"
                      value={defaultShippingCost}
                      onChange={(e) => setDefaultShippingCost(e.target.value)}
                      className="w-full h-12 rounded-xl bg-black/40 border border-white/10 px-4 text-sm text-white focus:outline-none focus:border-purple-500 font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold transition-all"
                >
                  الرجوع
                </button>
                <button
                  type="submit"
                  className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-sm transition-all shadow-[0_0_20px_rgba(139,92,246,0.4)] flex items-center gap-2"
                >
                  <span>التالي: أسلوب الكلام</span>
                  <ArrowLeft size={16} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: AI Brand Tone & Knowledge */}
          {step === 3 && (
            <form onSubmit={handleNextStep} className="space-y-6 animate-fade-in">
              <div className="space-y-2">
                <span className="text-xs font-bold text-emerald-400 tracking-wide uppercase">✦ أسلوب الكلام</span>
                <h2 className="text-2xl sm:text-3xl font-black text-white">المساعد يكلم عملاءك إزاي؟</h2>
                <p className="text-sm text-gray-400">اختار أسلوب الكلام. تقدر تغيره بعدين من الإعدادات.</p>
              </div>

              <div className="space-y-5 pt-2">
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-2">نبرة الحديث (Tone of Voice)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {TONE_KEYS.map((id) => ({ id, label: TONES[id].label, desc: TONES[id].hint })).map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => {
                          setAiTone(tone.id);
                          soundFX.playPop();
                        }}
                        className={`p-4 rounded-xl border text-right transition-all flex flex-col justify-between ${
                          aiTone === tone.id
                            ? 'bg-purple-950/60 border-purple-500 text-white ring-1 ring-purple-400'
                            : 'bg-white/5 border-white/5 text-gray-400 hover:text-white'
                        }`}
                      >
                        <span className="text-xs font-bold text-white mb-1">{tone.label}</span>
                        <span className="text-[11px] text-gray-400 leading-relaxed">{tone.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold transition-all"
                >
                  الرجوع
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-black font-extrabold text-sm transition-all shadow-[0_0_25px_rgba(16,185,129,0.4)] flex items-center gap-2 disabled:opacity-50"
                >
                  {isLoading ? (
                    <RefreshCw size={16} className="animate-spin text-black" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  <span>حفظ</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: Success & Live Channel Connect */}
          {step === 4 && completedProfile && (
            <div className="space-y-6 text-center animate-fade-in py-4">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mx-auto text-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.5)]">
                <CheckCircle2 size={36} />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <h2 className="text-2xl sm:text-3xl font-black text-white">
                  مبروك! مساعد <span className="text-emerald-400">{completedProfile.storeName}</span> جاهز
                </h2>
                <p className="text-xs text-gray-300 leading-relaxed">
                  ضيف منتجاتك أو خدماتك بأسعارها، وبعدين ابعت رابط الشات لعملائك. هتلاقي الرابط في صفحة القنوات.
                </p>
              </div>

              {/* Profile Summary Card */}
              <div className="p-4 rounded-2xl bg-black/40 border border-white/10 text-right text-xs space-y-2 max-w-md mx-auto">
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-gray-400">مجال المتجر:</span>
                  <span className="text-white font-medium">{INDUSTRY_PACKS[industry].label}</span>
                </div>
                {completedProfile.instapayAddress && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-400">حساب إنستاباي:</span>
                    <span className="font-mono text-emerald-400 font-bold break-all">{completedProfile.instapayAddress}</span>
                  </div>
                )}
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
                <Link
                  href="/catalog"
                  className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-black font-extrabold text-sm flex items-center gap-2"
                >
                  <span>ضيف منتجاتك وأسعارك</span>
                  <ArrowLeft size={16} />
                </Link>
                <Link
                  href="/inbox"
                  className="px-6 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-sm transition-all flex items-center gap-2"
                >
                  <span>الدخول لصندوق المحادثات</span>
                  <ArrowLeft size={16} />
                </Link>
              </div>
            </div>
          )}

        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-gray-500 pt-8">
        PR Agent
      </footer>
    </div>
  );
}
