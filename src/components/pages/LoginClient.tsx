'use client';

import { useState } from 'react';
import { PublicShell } from '@/components/PublicShell';

export default function LoginClient() {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [demoCode, setDemoCode] = useState('');

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg(email.includes('@') ? 'الإيميل مش مظبوط، راجعه تاني. مثال: name@gmail.com' : 'الإيميل ناقص علامة @. مثال: name@gmail.com');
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
        setErrorMsg(data.error || 'الكود ما اتبعتش، جرب تاني');
        return;
      }
      if (data.fallbackCode) {
        setDemoCode(data.fallbackCode);
      }
      setStep('otp');
    } catch {
      setErrorMsg('مفيش اتصال دلوقتي، راجع النت وجرب تاني');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    value = value.replace(/\D/g, '');
    // Pasted or autofilled code: fill every box.
    if (value.length >= 6) {
      setOtp(value.slice(0, 6).split(''));
      document.getElementById('otp-input-5')?.focus();
      return;
    }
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
      setErrorMsg('الكود 6 أرقام، كمّله الأول');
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
        window.location.href = data.next === '/join' ? '/join' : '/onboarding';
        return;
      }
      setErrorMsg(data.error || 'الكود غلط، راجعه في الإيميل');
    } catch {
      setErrorMsg('مفيش اتصال دلوقتي، راجع النت وجرب تاني');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-12 sm:py-20">
        <h1 className="text-4xl sm:text-5xl">{step === 'email' ? 'ادخل بإيميلك' : 'اكتب الكود'}</h1>
        <p className="mt-2 text-muted">
          {step === 'email' ? (
            'هنبعتلك كود من 6 أرقام. من غير كلمة سر، ولو أول مرة بنفتحلك حساب.'
          ) : (
            <>بعتناه على <bdi dir="ltr" className="font-semibold text-ink">{email}</bdi>. لو مش لاقيه بص في الـ Spam.</>
          )}
        </p>

        {errorMsg && <p role="alert" id="login-error" className="note-error mt-6">{errorMsg}</p>}
        {demoCode && step === 'otp' && <p className="note mt-6">كود التجربة: <strong>{demoCode}</strong></p>}

        {step === 'email' ? (
          <form onSubmit={handleSendOtp} noValidate className="mt-6 space-y-4">
            <label className="field-label">
              الإيميل
              <input
                type="email"
                autoComplete="email"
                dir="ltr"
                placeholder="name@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errorMsg}
                aria-describedby={errorMsg ? 'login-error' : undefined}
                className="field"
              />
            </label>
            <button type="submit" disabled={isLoading} className="btn btn-pen btn-lg w-full">
              {isLoading ? 'بنبعت الكود...' : 'ابعتلي الكود'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyLogin} className="mt-6 space-y-4">
            <div className="flex justify-between gap-2" dir="ltr">
              {otp.map((digit, idx) => (
                <input
                  key={idx}
                  id={`otp-input-${idx}`}
                  type="text"
                  inputMode="numeric"
                  autoFocus={idx === 0}
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  aria-label={`رقم ${idx + 1} من الكود`}
                  value={digit}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => handleOtpChange(idx, e.target.value)}
                  className="field h-14 min-w-0 !px-0 text-center text-2xl font-bold"
                />
              ))}
            </div>
            <button type="submit" disabled={isLoading} className="btn btn-pen btn-lg w-full">
              {isLoading ? 'بنراجع الكود...' : 'دخول'}
            </button>
            <button type="button" onClick={() => { setStep('email'); setErrorMsg(''); }} className="btn btn-plain w-full">
              غيّر الإيميل أو ابعت كود جديد
            </button>
          </form>
        )}
      </div>
    </PublicShell>
  );
}
