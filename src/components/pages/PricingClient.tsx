import Link from "next/link";
import { PublicShell, btnPrimary, btnQuiet } from "@/components/public/PublicShell";

const PLANS = [
  {
    id: "trial",
    name: "تجربة",
    price: "مجاناً",
    unit: "3 أيام، من غير فيزا",
    limits: ["100 عميل نشط", "500 كريديت"],
    note: "كل الميزات مفتوحة عشان تجرّب على عملاءك الحقيقيين.",
    cta: "ابدأ التجربة",
    primary: false,
  },
  {
    id: "growth",
    name: "النمو",
    price: "690",
    unit: "ج.م في الشهر",
    yearly: "552 ج.م في الشهر لو دفعت سنوي (خصم 20%)",
    limits: ["حتى 3,000 عميل نشط", "15,000 كريديت"],
    note: "للمتاجر اللي شغالة كل يوم على واتساب.",
    cta: "ابدأ بالتجربة",
    primary: true,
  },
  {
    id: "scale",
    name: "التوسّع",
    price: "1,450",
    unit: "ج.م في الشهر",
    yearly: "1,160 ج.م في الشهر لو دفعت سنوي (خصم 20%)",
    limits: ["حتى 10,000 عميل نشط", "60,000 كريديت"],
    note: "للمتاجر والشركات اللي عندها محادثات كتير.",
    cta: "ابدأ بالتجربة",
    primary: false,
  },
];

const FAQS = [
  {
    q: "يعني إيه عميل نشط؟",
    a: "أي شخص يراسلك أو يعلّق عندك خلال الشهر. مهما بعت رسايل كتير في الشهر، بيتحسب عميل واحد بس.",
  },
  {
    q: "الكريديت بيتصرف على إيه؟",
    a: "الرد الواحد من PR Agent بكريديت واحد، وفحص إيصال إنستاباي بكريديتين.",
  },
  {
    q: "لو الكريديت خلص؟",
    a: "الرسايل بتفضل توصلك، وبننبّهك تشحن. الكريديت الإضافي 50 ج.م لكل 1,000.",
  },
  {
    q: "محتاج أحط فيزا للتجربة؟",
    a: "لأ. التجربة 3 أيام من غير فيزا.",
  },
];

export default function PricingClient() {
  return (
    <PublicShell>
      <section className="mx-auto max-w-5xl px-5 pb-10 pt-14 sm:pt-20">
        <h1 className="max-w-xl text-[2rem] leading-[1.35] tracking-tight sm:text-5xl sm:leading-[1.3]">
          الأسعار حسب عدد العملاء النشطين
        </h1>
        <p className="mt-5 max-w-lg text-lg text-pub-muted">
          جرّب 3 أيام مجاناً، وبعدها اختار الباقة اللي تناسب حجم محادثاتك.
        </p>
      </section>

      <section aria-label="الباقات" className="mx-auto max-w-5xl px-5 pb-16">
        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map((p) => (
            <article
              key={p.id}
              className={`flex flex-col rounded-pub border bg-pub-surface p-6 shadow-pub ${p.primary ? "border-pub-accent" : "border-pub-line"}`}
            >
              <h2 className="text-lg">{p.name}</h2>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-tight">{p.price}</span>
                <span className="text-sm text-pub-muted">{p.unit}</span>
              </p>
              {p.yearly && <p className="mt-1 text-sm text-pub-muted">{p.yearly}</p>}
              <ul className="mt-5 space-y-1.5 border-t border-pub-line pt-5">
                {p.limits.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p className="mt-4 flex-1 text-sm text-pub-muted">{p.note}</p>
              <Link href="/onboarding" className={`mt-6 ${p.primary ? btnPrimary : btnQuiet}`}>
                {p.cta}
              </Link>
            </article>
          ))}
        </div>
        <p className="mt-6 text-sm text-pub-muted">
          كل الباقات فيها الرد بالعامية المصرية وتسجيل الأوردرات وفحص إيصالات إنستاباي.
        </p>
      </section>

      <section className="border-t border-pub-line" aria-labelledby="faq">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 id="faq" className="text-2xl sm:text-3xl">أسئلة عن الأسعار</h2>
          <div className="mt-8 divide-y divide-pub-line border-y border-pub-line">
            {FAQS.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-pub-muted transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="pb-2 pt-2 text-pub-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
