import Link from "next/link";
import { OrderPadDemo } from "@/components/OrderPadDemo";
import { PublicShell, Questions } from "@/components/PublicShell";

const STEPS = [
  { t: "اكتب منتجاتك أو خدماتك", d: "الاسم والسعر والتفاصيل. المساعد بيقول الأسعار اللي انت كاتبها بس." },
  { t: "خد رابط الشات بتاعك", d: "حطه في البايو أو ابعته لعملائك. بيفتح على الموبايل من غير تحميل حاجة." },
  { t: "تابع المحادثات", d: "كلها في مكان واحد. لما ترد بنفسك المساعد بيسكت ويسيبلك العميل." },
];

const DOES = [
  ["بيرد بالعامية", "وانت اللي بتختار أسلوبه: ودود، أو رسمي، أو راقي."],
  ["بيجمع بيانات العميل", "الاسم والطلب والمعاد أو العنوان، حسب مجالك."],
  ["بينادي عليك", "لو سؤال مش عارفه، بيسلّم المحادثة ليك بدل ما يألّف."],
  ["بيسيبلك القرار", "تأكيد الطلب أو الحجز بيفضل في إيدك انت."],
];

const FAQS = [
  { q: "ينفع لمجالي؟", a: "أيوه، لو بتبيع منتج أو بتقدم خدمة. بتكتب مجالك بكلامك، وتضيف أسعارك، والمساعد بيرد منها. وفي الأسئلة الطبية أو القانونية بيحوّل العميل ليك." },
  { q: "المساعد ممكن يغلط؟", a: "ممكن، زي أي ذكاء اصطناعي. عشان كده بيعتمد على الأسعار والمعلومات اللي انت كاتبها، وبيحوّل ليك لما ما يعرفش، وانت تقدر تراجع كل محادثة." },
  { q: "محتاج مبرمج؟", a: "لأ. تكتب بيانات محلك ومنتجاتك، وتاخد رابط الشات." },
  { q: "بيشتغل على واتساب وإنستجرام؟", a: "أيوه. بتربط واتساب وماسنجر وإنستجرام من صفحة «الربط»، والمساعد بيرد جوه نفس المحادثة. ميتا ممكن تطلب مراجعة قبل ما تفتح ماسنجر وإنستجرام لكل الناس. ومعاك كمان رابط شات شغال من أول يوم." },
  { q: "بيأكد الطلبات والحجوزات لوحده؟", a: "لأ. بيجمع البيانات ويلخصها، والتأكيد بيفضل في إيدك." },
];

export default function LandingClient() {
  return (
    <PublicShell>
      <section className="border-b border-line bg-desk">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-20">
          <div>
            <h1 className="text-5xl leading-[1.2] sm:text-6xl lg:text-7xl">عميلك بيسأل، ومحلك بيرد</h1>
            <p className="mt-5 max-w-md text-lg">
              رابط شات لمحلك. المساعد بيرد على العملاء بأسعارك ويجمع بياناتهم، وانت تكمّل البيعة.
            </p>
            <Link href="/login" className="btn btn-pen btn-lg mt-8 w-full sm:w-auto">جرّب 3 أيام مجانًا</Link>
            <p className="mt-3 text-muted">من غير فيزا، وبتبدأ بإيميلك بس.</p>
          </div>
          <OrderPadDemo />
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 py-16 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-24">
        <h2 className="text-4xl lg:text-5xl">تجهزه في 3 خطوات</h2>
        <ol className="border-t-2 border-ink">
          {STEPS.map((s, i) => (
            <li key={s.t} className="grid grid-cols-[2.5rem_1fr] border-b border-line py-5">
              <span className="font-sign text-3xl leading-none text-pen">{i + 1}</span>
              <div>
                <h3 className="text-lg">{s.t}</h3>
                <p className="text-muted">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-pen text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 lg:py-24">
          <h2 className="max-w-xl text-4xl lg:text-5xl">زي موظف استقبال حافظ قايمة الأسعار</h2>
          <dl className="mt-10 grid gap-x-16 gap-y-8 sm:grid-cols-2">
            {DOES.map(([t, d]) => (
              <div key={t}>
                <dt className="text-xl font-bold">{t}</dt>
                <dd className="mt-1">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 py-16 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-24">
        <div>
          <h2 className="text-4xl lg:text-5xl">قبل ما تبدأ</h2>
          <p className="mt-3 text-muted">سؤالك مش هنا؟ <Link href="/contact" className="font-semibold text-pen underline underline-offset-4">كلمنا</Link></p>
        </div>
        <Questions items={FAQS} />
      </section>

      <section className="border-t border-line bg-carbon">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-12 md:flex-row md:items-center">
          <h2 className="text-3xl lg:text-4xl">جهّز رابط الشات بتاع محلك</h2>
          <Link href="/login" className="btn btn-pen btn-lg w-full md:w-auto">جرّب 3 أيام مجانًا</Link>
        </div>
      </section>
    </PublicShell>
  );
}
