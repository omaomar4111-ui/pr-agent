import Link from "next/link";
import { PublicShell, btnPrimary } from "@/components/public/PublicShell";

const STEPS = [
  {
    title: "اربط رقم واتساب بتاعك",
    body: "بتربطه من لوحة التحكم، ومش محتاج مبرمج.",
  },
  {
    title: "ضيف منتجاتك وأسعارك",
    body: "الاسم والسعر والمقاسات والمخزون. الرد بيطلع من الكتالوج ده بس، ومش بيألّف.",
  },
  {
    title: "سيبه يرد، وراجع الأوردرات",
    body: "كل أوردر بيتسجّل في لوحة واحدة. ولو العميل سأل عن حاجة مش في الكتالوج، المحادثة بتتحوّل ليك.",
  },
];

const FAQS = [
  {
    q: "لو سأل عن حاجة مش موجودة عنده؟",
    a: "مش بيخمّن. بيحوّل المحادثة لإنسان عندك وبيعلّمها محتاجة رد.",
  },
  {
    q: "بيفهم العامية المصرية؟",
    a: "أيوه، الردود مكتوبة بالمصري، وبيفهم رسايل العملاء المكتوبة بالعامية والفرانكو.",
  },
  {
    q: "بيراجع إيصالات إنستاباي؟",
    a: "بيقرأ الإيصال اللي العميل يبعته (المبلغ ورقم العملية والتاريخ) ويقارنه بالأوردر. القرار الأخير ليك.",
  },
  {
    q: "محتاج خبرة تقنية؟",
    a: "لأ. الربط ورفع المنتجات من لوحة التحكم.",
  },
  {
    q: "التجربة بتكلف؟",
    a: "3 أيام مجاناً من غير فيزا. بعدها الباقات في صفحة الأسعار.",
  },
];

export default function LandingClient() {
  return (
    <PublicShell>
      <section className="mx-auto max-w-5xl px-5 pb-16 pt-14 sm:pt-24">
        <div className="grid gap-12 md:grid-cols-[1.1fr_0.9fr] md:items-center">
          <div>
            <h1 className="text-[2rem] leading-[1.35] tracking-tight sm:text-5xl sm:leading-[1.3]">
              عملاءك بيسألوا على واتساب. PR Agent بيرد عليهم ويسجّل الأوردر.
            </h1>
            <p className="mt-5 max-w-md text-lg text-pub-muted">
              بيرد من كتالوج منتجاتك بالعامية المصرية، وأي حاجة محتاجة إنسان بيحوّلها ليك.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/onboarding" className={btnPrimary}>
                ابدأ تجربة مجانية 3 أيام
              </Link>
              <Link href="/pricing" className="text-sm font-semibold underline underline-offset-4">
                شوف الأسعار
              </Link>
            </div>
            <p className="mt-3 text-sm text-pub-muted">من غير فيزا.</p>
          </div>

          <figure className="rounded-pub border border-pub-line bg-pub-surface p-5 shadow-pub" aria-label="مثال على محادثة">
            <figcaption className="mb-4 text-sm text-pub-muted">مثال توضيحي لمحادثة</figcaption>
            <div className="space-y-3 text-[15px]">
              <p className="max-w-[85%] rounded-pub bg-pub-bg px-4 py-2.5">
                الفستان البيج متاح مقاس M؟
              </p>
              <p className="mr-auto max-w-[85%] rounded-pub bg-pub-accent px-4 py-2.5 text-pub-on-accent">
                أهلاً بحضرتك. أيوه متاح مقاس M. تحبي أسجّل لك الأوردر؟
              </p>
              <p className="max-w-[85%] rounded-pub bg-pub-bg px-4 py-2.5">
                ينفع أرجّعه لو مقاسه ضيق؟
              </p>
              <p className="mr-auto max-w-[85%] rounded-pub border border-pub-line px-4 py-2.5 text-pub-muted">
                سؤال عن سياسة الاسترجاع. اتحوّل لصاحب المتجر.
              </p>
            </div>
          </figure>
        </div>
      </section>

      <section className="border-t border-pub-line" aria-labelledby="how">
        <div className="mx-auto max-w-5xl px-5 py-16">
          <h2 id="how" className="text-2xl sm:text-3xl">إزاي بيشتغل</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="text-sm text-pub-muted">الخطوة {i + 1}</span>
                <h3 className="mt-1 text-lg">{s.title}</h3>
                <p className="mt-2 text-pub-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-pub-line" aria-labelledby="price">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-16 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="price" className="text-2xl sm:text-3xl">الأسعار</h2>
            <p className="mt-3 max-w-md text-pub-muted">
              الباقة بتتحدد بعدد العملاء النشطين في الشهر. الباقات المدفوعة بتبدأ من 690 ج.م في الشهر.
            </p>
          </div>
          <Link href="/pricing" className="text-sm font-semibold underline underline-offset-4">
            تفاصيل الباقات
          </Link>
        </div>
      </section>

      <section className="border-t border-pub-line" aria-labelledby="faq">
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h2 id="faq" className="text-2xl sm:text-3xl">أسئلة بتتكرر</h2>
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
          <div className="mt-10">
            <Link href="/onboarding" className={btnPrimary}>ابدأ تجربة مجانية 3 أيام</Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
