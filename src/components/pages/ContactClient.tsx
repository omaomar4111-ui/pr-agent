"use client";

import React, { useState } from "react";
import { PublicShell, btnPrimary, inputCls } from "@/components/public/PublicShell";

const labelCls = "mb-1.5 block text-sm font-semibold";

export default function ContactClient() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-xl px-5 pb-20 pt-14 sm:pt-20">
        <h1 className="text-[2rem] leading-[1.35] tracking-tight sm:text-5xl sm:leading-[1.3]">
          كلّمنا
        </h1>
        <p className="mt-5 text-lg text-pub-muted">
          عندك سؤال عن الربط أو الباقات؟ سيب بياناتك ورقم واتساب وهنكلمك.
        </p>

        {submitted ? (
          <div role="status" className="mt-10 rounded-pub border border-pub-ok bg-pub-surface p-6">
            <h2 className="text-lg text-pub-ok">وصلتنا رسالتك</h2>
            <p className="mt-2 text-pub-muted">هنتواصل معاك على واتساب.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-10 space-y-5">
            <div>
              <label htmlFor="c-name" className={labelCls}>اسمك أو اسم المتجر</label>
              <input id="c-name" name="name" required type="text" autoComplete="name" className={inputCls} />
            </div>
            <div>
              <label htmlFor="c-phone" className={labelCls}>رقم واتساب</label>
              <input id="c-phone" name="phone" required type="tel" inputMode="tel" autoComplete="tel" placeholder="010XXXXXXXX" dir="ltr" className={`${inputCls} text-right`} />
            </div>
            <div>
              <label htmlFor="c-volume" className={labelCls}>عدد العملاء اللي بيكلموك في الشهر تقريباً</label>
              <select id="c-volume" name="volume" className={inputCls}>
                <option value="lt1000">أقل من 1,000</option>
                <option value="1000-5000">من 1,000 لـ 5,000</option>
                <option value="gt5000">أكتر من 5,000</option>
              </select>
            </div>
            <div>
              <label htmlFor="c-msg" className={labelCls}>رسالتك (اختياري)</label>
              <textarea id="c-msg" name="message" rows={4} className={inputCls} />
            </div>
            <button type="submit" className={`${btnPrimary} w-full`}>ابعت</button>
          </form>
        )}
      </div>
    </PublicShell>
  );
}
