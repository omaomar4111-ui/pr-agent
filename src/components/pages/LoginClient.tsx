'use client';

import { useState } from 'react';
import { PublicShell, btnPrimary, inputCls } from '@/components/public/PublicShell';

export default function LoginClient() {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [demoCode, setDemoCode] = useState('');

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setErrorMsg('يرجى إدخال بريد إلكتروني صحيح');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'تعذر إرسال الكود');
        return;
      }
      if (data.fallbackCode) {
        setDemoCode(data.fallbackCode);
      }
      setStep('otp');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم، حاول مرة أخرى');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    if (value.length > 1) value = value.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Auto-focus next input
    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-input-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleVerifyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const enteredCode = otp.join('');
    if (enteredCode.length < 6) {
      setErrorMsg('يرجى إدخال كود التأكيد المكون من 6 أرقام');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: enteredCode })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        window.location.href = '/onboarding';
        return;
      }
      setErrorMsg(data.error || 'الكود غير صحيح');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم، حاول مرة أخرى');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-sm px-5 pb-20 pt-14 sm:pt-20">
        <h1 className="text-[1.75rem] leading-[1.4] tracking-tight sm:text-4xl">
          {step === 'email' ? 'تسجيل الدخول' : 'اكتب كود التأكيد'}
        </h1>
        <p className="mt-3 text-pub-muted">
          {step === 'email'
            ? 'هنبعتلك كود على إيميلك. مفيش كلمة سر.'
            : `بعتنا كود من 6 أرقام على ${email}`}
        </p>

        {errorMsg && (
          <p role="alert" className="mt-6 rounded-pub border border-pub-err px-4 py-3 text-sm text-pub-err">
            {errorMsg}
          </p>
        )}

        {demoCode && step === 'otp' && (
          <p className="mt-6 rounded-pub border border-pub-line bg-pub-surface px-4 py-3 text-sm text-pub-muted">
            كود التجربة: <strong dir="ltr">{demoCode}</strong>
          </p>
        )}

        {step === 'email' ? (
          <form onSubmit={handleSendOtp} className="mt-8 space-y-5">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold">الإيميل</label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@store.com"
                dir="ltr"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className={`${inputCls} text-right`}
              />
            </div>
            <button type="submit" disabled={isLoading} className={`${btnPrimary} w-full`}>
              {isLoading ? 'بنبعت الكود...' : 'ابعتلي الكود'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyLogin} className="mt-8 space-y-5">
            <div className="flex justify-between gap-2" dir="ltr" role="group" aria-label="كود التأكيد">
              {otp.map((digit, idx) => (
                <input
                  key={idx}
                  id={`otp-input-${idx}`}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  aria-label={`الرقم ${idx + 1}`}
                  maxLength={1}
                  value={digit}
                  onChange={e => handleOtpChange(idx, e.target.value)}
                  className="h-14 w-full min-w-0 rounded-pub border border-pub-line bg-pub-surface text-center text-xl focus:border-pub-accent focus:outline-none"
                />
              ))}
            </div>
            <button type="submit" disabled={isLoading} className={`${btnPrimary} w-full`}>
              {isLoading ? 'بنراجع الكود...' : 'دخول'}
            </button>
            <button
              type="button"
              onClick={() => setStep('email')}
              className="min-h-11 text-sm text-pub-muted underline underline-offset-4 hover:text-pub-ink"
            >
              غيّر الإيميل
            </button>
          </form>
        )}
      </div>
    </PublicShell>
  );
}
