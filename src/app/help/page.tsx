"use client";

import React, { useState } from "react";
import Link from "next/link";

const FAQ: { q: string; a: string }[] = [
  {
    q: "أبدأ منين؟",
    a: "اعمل حساب، وبعدين اربط رقم واتساب بتاعك من الإعدادات، وضيف منتجاتك وأسعارها. بعد كده المساعد الآلي بيرد على عملاءك لوحده، وأنت بتتابع المحادثات من صندوق الوارد.",
  },
  {
    q: "إزاي أربط واتساب؟",
    a: "من الإعدادات اختار «ربط واتساب» واتبع الخطوات (واتساب للأعمال الرسمي). لو الربط اتفصل هتلاقي تنبيه فوق الصفحة، وتقدر تعيد الربط من نفس المكان.",
  },
  {
    q: "الرصيد (الكريديت) بيشتغل إزاي؟",
    a: "كل رد آلي بيخصم من رصيدك. لو الرد ماتبعتش لأي سبب، الرصيد بيرجعلك. لما الرصيد يقرّب يخلص هنبعتلك تنبيه، ولو خلص الرد الآلي بيقف لحد ما تشحن.",
  },
  {
    q: "إزاي أدفع بإنستاباي؟",
    a: "حوّل مبلغ الباقة على حساب إنستاباي المعروض في صفحة الأسعار، وارفع صورة إيصال التحويل. بنراجع الإيصال أوتوماتيك، ولو محتاج مراجعة هتلاقي الحالة «الدفع محتاج مراجعة» ونكمّل معاك.",
  },
  {
    q: "يعني إيه نافذة الـ 24 ساعة؟",
    a: "واتساب بيسمح بالرد على العميل لمدة 24 ساعة بس من آخر رسالة بعتها هو. بعد كده الرسالة مش بتتبعت لحد ما العميل يكلمك تاني، وده قيد من واتساب مش من عندنا.",
  },
];

const STATUS_GUIDE: [string, string][] = [
  ["القناة مفصولة", "أعد ربط واتساب من الإعدادات."],
  ["رصيدك قرّب يخلص أو خلص", "اشحن رصيد من صفحة الأسعار."],
  ["الفترة التجريبية خلصت", "اشترك في باقة عشان الرد الآلي يرجع."],
  ["الرسالة ماتبعتتش", "غالباً عدّت نافذة الـ 24 ساعة، استنى العميل يكلمك."],
  ["الدفع محتاج مراجعة", "افتح الطلب وراجع الإيصال بنفسك."],
];

type Status = "idle" | "sending" | "done" | "error";

export default function HelpPage() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          contact: data.get("contact"),
          message: data.get("message"),
        }),
      });
      if (res.ok) {
        setStatus("done");
        return;
      }
      const j = await res.json().catch(() => ({}));
      setError(j.error || "حصلت مشكلة، جرب تاني بعد شوية.");
      setStatus("error");
    } catch {
      setError("حصلت مشكلة في الاتصال، جرب تاني بعد شوية.");
      setStatus("error");
    }
  };

  const input = "w-full bg-[#0a0a0a] border border-[#222222] rounded-[18px] px-5 py-3.5 text-white placeholder-[#555] focus:outline-none focus:border-[#8052ff]";

  return (
    <div dir="rtl" className="min-h-screen bg-[#000000] text-white font-sans selection:bg-[#8052ff] selection:text-white pb-20">
      <header className="border-b border-[#171717] px-6 py-6 max-w-[1280px] mx-auto flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polygon points="12 2 22 22 2 22" fill="#8052ff" />
          </svg>
          <span className="text-[16px] font-normal tracking-tight text-white">PR Agent</span>
        </Link>
        <div className="flex items-center gap-6 text-[14px]">
          <Link href="/pricing" className="text-[#9a9a9a] hover:text-white transition-colors">الأسعار</Link>
          <Link href="/inbox" className="bg-[#8052ff] text-white px-5 py-2 rounded-[24px]">دخول المنصة</Link>
        </div>
      </header>

      <main className="max-w-[650px] mx-auto px-6 py-16 text-right space-y-14">
        <section>
          <span className="text-[#8052ff] text-[13px] font-semibold tracking-wider block mb-3">✦ مركز المساعدة</span>
          <h1 className="text-[40px] font-normal tracking-tight text-white mb-4">محتاج مساعدة؟</h1>
          <p className="text-[16px] font-extralight text-[#9a9a9a] leading-relaxed">
            هنا إجابات على أكتر الأسئلة، ولو ملقيتش اللي بتدور عليه ابعتلنا من النموذج تحت.
          </p>
        </section>

        <section aria-labelledby="faq">
          <h2 id="faq" className="text-[24px] font-normal mb-6">الأسئلة الشائعة</h2>
          <div className="space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group p-5 rounded-[24px] bg-[#070707] border border-[#171717]">
                <summary className="cursor-pointer text-[16px] text-white">{f.q}</summary>
                <p className="mt-3 text-[14px] font-extralight text-[#9a9a9a] leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="status">
          <h2 id="status" className="text-[24px] font-normal mb-6">لو ظهرتلك رسالة تنبيه</h2>
          <ul className="space-y-3">
            {STATUS_GUIDE.map(([t, a]) => (
              <li key={t} className="p-5 rounded-[24px] bg-[#070707] border border-[#171717]">
                <div className="text-[15px] text-white">{t}</div>
                <div className="text-[14px] font-extralight text-[#9a9a9a] mt-1">{a}</div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="contact">
          <h2 id="contact" className="text-[24px] font-normal mb-6">كلمنا</h2>
          {status === "done" ? (
            <div className="p-8 rounded-[24px] bg-[#070707] border border-[#15846e]/40 text-center space-y-4" role="status">
              <div className="w-12 h-12 rounded-full bg-[#15846e]/20 text-[#15846e] text-[24px] mx-auto flex items-center justify-center">✓</div>
              <h3 className="text-[20px] font-normal text-white">وصلتنا رسالتك</h3>
              <p className="text-[14px] font-extralight text-[#9a9a9a]">هنرد عليك في أقرب وقت على وسيلة التواصل اللي كتبتها.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label htmlFor="name" className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">اسمك أو اسم المتجر</label>
                <input id="name" name="name" required maxLength={100} type="text" className={input} />
              </div>
              <div>
                <label htmlFor="contact" className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">رقم واتساب أو إيميل للتواصل</label>
                <input id="contact" name="contact" required maxLength={100} type="text" dir="ltr" placeholder="010XXXXXXXX" className={input} />
              </div>
              <div>
                <label htmlFor="message" className="block text-[13px] text-[#9a9a9a] mb-2 font-extralight">مشكلتك أو سؤالك</label>
                <textarea id="message" name="message" required minLength={10} maxLength={2000} rows={5} className={input} />
                <p className="text-[12px] text-[#555] mt-2">متكتبش كلمات سر أو بيانات كروت هنا.</p>
              </div>
              {status === "error" && <p role="alert" className="text-[14px] text-red-400">{error}</p>}
              <button
                type="submit"
                disabled={status === "sending"}
                className="w-full bg-[#8052ff] hover:bg-[#7042f0] disabled:opacity-60 text-white text-[15px] font-medium py-4 rounded-[22px] transition-all"
              >
                {status === "sending" ? "جاري الإرسال..." : "إرسال"}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
