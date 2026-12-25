"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon } from "@/components/icons";
import { PublicShell, Questions } from "@/components/PublicShell";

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
    <PublicShell>
      <div className="mx-auto max-w-6xl px-5 py-12 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-5xl lg:text-6xl">الأسعار</h1>
            <p className="mt-2 text-lg text-muted">جرّب الأول، وبعدين اختار اللي يناسبك.</p>
          </div>
          <div className="inline-flex rounded-md border-2 border-line" role="group" aria-label="مدة الدفع">
            {[false, true].map((y) => (
              <button key={String(y)} onClick={() => setYearly(y)} aria-pressed={yearly === y}
                className={`min-h-11 px-4 font-semibold transition-colors ${yearly === y ? "bg-ink text-white" : "hover:text-pen"}`}>
                {y ? "سنوي (خصم 20%)" : "شهري"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 border-t-2 border-ink">
          {PLANS.map((p) => (
            <section key={p.name} className="grid gap-5 border-b border-line py-8 md:grid-cols-[14rem_1fr_12rem] md:items-center md:gap-10">
              <div>
                <h2 className="text-2xl">{p.name}</h2>
                <p>
                  <span className="text-4xl font-bold">{(yearly ? p.yearly : p.monthly).toLocaleString("en-US")}</span>
                  <span className="text-muted"> جنيه{p.monthly > 0 && " في الشهر"}</span>
                </p>
              </div>
              <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5"><CheckIcon size={18} className="mt-1 shrink-0 text-pen" /> {f}</li>
                ))}
              </ul>
              <Link href={p.href} className={`btn ${p.monthly === 0 ? "btn-pen" : "btn-line"}`}>{p.cta}</Link>
            </section>
          ))}
        </div>

        <div className="mt-16 grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <h2 className="text-4xl">إزاي بنحسبها؟</h2>
          <Questions items={FAQS} />
        </div>
      </div>
    </PublicShell>
  );
}
