"use client";

import React, { useState } from "react";
import Link from "next/link";

export default function ContactClient() {
  const [submitted, setSubmitted] = useState(false);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), contact: data.get("contact"), message: data.get("message") }),
      });
      if (res.ok) return setSubmitted(true);
      const j = await res.json().catch(() => ({}));
      setError(j.error || "رسالتك ما وصلتش، جرب تاني بعد شوية.");
    } catch {
      setError("رسالتك ما وصلتش، اتأكد من النت وجرب تاني.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#000000] text-white font-sans selection:bg-[#8052ff] selection:text-white pb-20">
      {/* Header */}
      <header className="border-b border-[#171717] px-6 py-6 max-w-[1280px] mx-auto flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-5 h-5">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <polygon points="12 2 22 22 2 22" fill="#8052ff" />
            </svg>
          </div>
          <span className="text-[16px] font-normal tracking-tight text-white">PR Agent</span>
        </Link>
        <div className="flex items-center gap-6 text-[14px]">
          <Link href="/about" className="text-[#9a9a9a] hover:text-white transition-colors">عن المنصة</Link>
          <Link href="/pricing" className="text-[#9a9a9a] hover:text-white transition-colors">الأسعار</Link>
          <Link href="/login" className="bg-[#8052ff] text-white px-5 py-2 rounded-[24px]">دخول المنصة</Link>
        </div>
      </header>

      {/* Main Form */}
      <main className="max-w-[650px] mx-auto px-6 py-16 text-right">
        <span className="text-[#8052ff] text-[13px] font-semibold tracking-wider uppercase block mb-3">
          ✦ تواصل معنا
        </span>
        <h1 className="text-[40px] font-normal tracking-tight text-white mb-4">
          نساعدك في إيه؟
        </h1>
        <p className="text-[16px] font-extralight text-[#9a9a9a] mb-10 leading-relaxed">
          عندك سؤال، أو عايز تشترك في باقة؟ ابعتلنا وهنرد عليك.
        </p>

        {submitted ? (
          <div className="p-8 rounded-[24px] bg-[#070707] border border-[#15846e]/40 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#15846e]/20 text-[#15846e] text-[24px] mx-auto flex items-center justify-center">
              ✓
            </div>
            <h3 className="text-[20px] font-normal text-white">رسالتك وصلت</h3>
            <p className="text-[14px] font-extralight text-[#9a9a9a]">
              هنرد عليك على الرقم أو الإيميل اللي كتبته.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && <p role="alert" className="text-[14px] text-red-300">{error}</p>}
            <div>
              <label className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">اسمك أو اسم المتجر</label>
              <input
                required
                name="name"
                aria-label="اسمك أو اسم المتجر"
                maxLength={100}
                type="text"
                placeholder="مثال: متجر لافندر"
                className="w-full bg-[#0a0a0a] border border-[#222222] rounded-[18px] px-5 py-3.5 text-white placeholder-[#555] focus:outline-none focus:border-[#8052ff]"
              />
            </div>

            <div>
              <label className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">رقم الواتساب أو الإيميل</label>
              <input
                required
                name="contact"
                aria-label="رقم الواتساب أو الإيميل"
                maxLength={100}
                type="text"
                dir="ltr"
                placeholder="010XXXXXXXX"
                className="w-full bg-[#0a0a0a] border border-[#222222] rounded-[18px] px-5 py-3.5 text-white placeholder-[#555] focus:outline-none focus:border-[#8052ff]"
              />
            </div>

            <div>
              <label className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">رسالتك أو استفسارك</label>
              <textarea
                name="message"
                aria-label="رسالتك"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                placeholder="اكتب سؤالك، أو الباقة اللي عايز تشترك فيها"
                className="w-full bg-[#0a0a0a] border border-[#222222] rounded-[18px] px-5 py-3.5 text-white placeholder-[#555] focus:outline-none focus:border-[#8052ff]"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full bg-[#8052ff] hover:bg-[#7042f0] text-white text-[15px] font-medium py-4 rounded-[22px] transition-all hover:scale-[1.01]"
            >
              {sending ? "بنبعت..." : "إرسال"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
