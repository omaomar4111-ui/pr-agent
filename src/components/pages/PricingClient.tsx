"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Logo } from "@/components/Logo";

const PLANS = [
  {
    name: "التجربة", monthly: 0, yearly: 0, cta: "ابدأ مجانًا", href: "/login",
    features: ["3 أيام", "لحد 100 عميل", "500 رد من المساعد", "من غير فيزا"],
  },
  {
    name: "النمو", monthly: 690, yearly: 552, cta: "كلمنا نفعّلها", href: "/contact",
    features: ["لحد 3,000 عميل في الشهر", "15,000 رد من المساعد في الشهر", "رابط شات خاص بمحلك", "كل المحادثات في مكان واحد"],
  },
  {
    name: "التوسع", monthly: 1450, yearly: 1160, cta: "كلمنا نفعّلها", href: "/contact",
    features: ["لحد 10,000 عميل في الشهر", "60,000 رد من المساعد في الشهر", "رابط شات خاص بمحلك", "كل المحادثات في مكان واحد"],
  },
];

const FAQS = [
  { q: "يعني إيه عميل؟", a: "أي شخص بعتلك رسالة خلال الشهر. مهما بعت رسايل، بيتحسب مرة واحدة." },
  { q: "يعني إيه رد؟", a: "كل رد بيكتبه المساعد بيخصم 1 من رصيدك. ردودك انت مش بتخصم حاجة." },
  { q: "لو الرصيد خلص؟", a: "المساعد بيقف عن الرد، والمحادثات بتفضل عندك وتقدر ترد بنفسك لحد ما تجدد." },
  { q: "بدفع إزاي؟", a: "ابعتلنا من صفحة التواصل، وهنقولك طريقة التحويل ونفعّل الباقة بعد ما يوصل." },
];

export default function PricingClient() {
  const [yearly, setYearly] = useState(false);

  return (
    <div className="min-h-screen bg-[#07040D] text-white font-sans" dir="rtl">
      <header className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
        <Logo size="sm" />
        <Link href="/login" className="rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-5 py-2.5 text-sm font-bold">دخول</Link>
      </header>
      <main className="max-w-5xl mx-auto px-5 py-10 space-y-12">
        <div className="text-center space-y-5">
          <h1 className="text-3xl md:text-5xl font-extrabold">الأسعار</h1>
          <p className="text-slate-300">جرّب الأول، وبعدين اختار اللي يناسبك.</p>
          <div className="inline-flex p-1 rounded-xl bg-white/5 border border-white/10 text-sm" role="group" aria-label="مدة الدفع">
            {[false, true].map((y) => (
              <button key={String(y)} onClick={() => setYearly(y)} aria-pressed={yearly === y}
                className={`min-h-11 px-5 rounded-lg font-semibold ${yearly === y ? "bg-purple-600" : "text-slate-300"}`}>
                {y ? "سنوي (خصم 20%)" : "شهري"}
              </button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {PLANS.map((p) => (
            <section key={p.name} className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 flex flex-col gap-5">
              <h2 className="text-lg font-bold">{p.name}</h2>
              <div>
                <span className="text-4xl font-black">{(yearly ? p.yearly : p.monthly).toLocaleString("en-US")}</span>
                <span className="text-sm text-slate-400"> ج.م{p.monthly > 0 && " في الشهر"}</span>
              </div>
              <ul className="space-y-3 text-sm text-slate-200 flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5"><Check size={17} className="text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" /> {f}</li>
                ))}
              </ul>
              <Link href={p.href} className="min-h-12 rounded-xl bg-purple-600 hover:bg-purple-500 font-bold text-sm flex items-center justify-center">{p.cta}</Link>
            </section>
          ))}
        </div>

        <section className="space-y-3 pb-10">
          <h2 className="text-2xl font-bold mb-5">أسئلة شائعة</h2>
          {FAQS.map((f) => (
            <details key={f.q} className="rounded-2xl bg-white/[0.03] border border-white/10 p-5">
              <summary className="cursor-pointer font-semibold">{f.q}</summary>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">{f.a}</p>
            </details>
          ))}
        </section>
      </main>
    </div>
  );
}
