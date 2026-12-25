import Link from "next/link";
import { ArrowLeft, Bot, CheckCircle2, ClipboardList, Hand, MessageSquare } from "lucide-react";
import { Logo } from "@/components/Logo";

const STEPS = [
  { t: "اكتب منتجاتك أو خدماتك", d: "الاسم والسعر والتفاصيل. المساعد بيقول الأسعار اللي انت كاتبها بس." },
  { t: "خد رابط الشات بتاعك", d: "حطه في البايو أو ابعته لعملائك. بيفتح على الموبايل من غير تحميل حاجة." },
  { t: "تابع من مكان واحد", d: "كل المحادثات قدامك. ترد بنفسك وقت ما تحب، والمساعد بيسكت لما تدخل." },
];

const FEATURES = [
  { icon: Bot, t: "بيرد بالعامية المصرية", d: "تختار أسلوبه: ودود، أو رسمي، أو راقي." },
  { icon: ClipboardList, t: "بيجمع بيانات العميل", d: "الاسم والطلب والمعاد أو العنوان، حسب مجالك." },
  { icon: Hand, t: "بيحوّل لموظف", d: "لو مش عارف الإجابة، بيسلّم المحادثة ليك." },
  { icon: MessageSquare, t: "رسايلك محفوظة", d: "كل محادثة بتفضل عندك ترجعلها في أي وقت." },
];

const INDUSTRIES = ["PVC وستائر", "عيادات", "مطاعم وكافيهات", "جيم", "عقارات", "ومحلات تانية"];

const FAQS = [
  { q: "المساعد ممكن يغلط؟", a: "ممكن، زي أي ذكاء اصطناعي. عشان كده بيعتمد على الأسعار والمعلومات اللي انت كاتبها، وبيحوّل للموظف لما ما يعرفش، وانت تقدر تراجع كل محادثة." },
  { q: "محتاج مبرمج؟", a: "لأ. تكتب بيانات محلك ومنتجاتك، وتاخد رابط الشات." },
  { q: "بيشتغل على واتساب وإنستجرام؟", a: "دلوقتي بيشتغل من رابط شات خاص بيك، تقدر تحطه في أي مكان. ربط واتساب لسه بنجهزه." },
  { q: "بيأكد الطلبات والحجوزات لوحده؟", a: "لأ. بيجمع البيانات ويلخصها، والتأكيد بيفضل في إيدك." },
];

const cta = "inline-flex items-center justify-center gap-2 min-h-12 px-7 rounded-xl bg-[#d3fd50] hover:bg-[#c4ee3e] text-[#0f1011] font-black text-sm transition";
const card = "rounded-2xl bg-[#1a1b1e] border border-white/10";

export default function LandingClient() {
  return (
    <div className="min-h-screen bg-[#0f1011] text-white selection:bg-[#d3fd50] selection:text-[#0f1011] font-sans antialiased" dir="rtl">
      <header className="border-b border-white/5 bg-[#0f1011]/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-3">
          <Logo size="sm" />
          <nav className="flex items-center gap-1 sm:gap-4 text-sm">
            <Link href="/pricing" className="hidden sm:block text-[#b6bcc6] hover:text-white px-3 py-2">الأسعار</Link>
            <Link href="/login" className="rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-5 py-2.5 font-bold">دخول</Link>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5">
        <section className="py-14 lg:py-24 grid lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <h1 className="text-4xl lg:text-6xl font-black leading-[1.25]">
              مساعد بيرد على عملائك <span className="text-[#d3fd50]">وانت مشغول</span>
            </h1>
            <p className="text-lg text-[#b6bcc6] leading-relaxed">
              رابط شات واحد لمحلك. العميل يسأل، والمساعد يرد بأسعارك ويجمع بياناته، وانت تكمّل البيعة.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/login" className={cta}>جرّب 3 أيام مجانًا <ArrowLeft size={18} /></Link>
              <span className="text-sm text-[#b6bcc6]">من غير فيزا</span>
            </div>
          </div>

          <div className={`${card} p-5 space-y-3 text-sm`} aria-label="مثال على محادثة">
            <p className="text-xs text-[#b6bcc6]">مثال توضيحي: مطعم</p>
            <p className="p-3.5 rounded-2xl rounded-tr-sm bg-[#0f1011] w-fit max-w-[85%]">بكام البيتزا المارجريتا؟ وبتوصلوا المعادي؟</p>
            <p className="p-3.5 rounded-2xl rounded-tl-sm bg-[#8b5cf6]/20 border border-[#8b5cf6]/30 w-fit max-w-[85%] mr-auto">
              أهلًا بيك، معاك المساعد الآلي. المارجريتا بـ 120 جنيه، والتوصيل للمعادي 30 جنيه. تحب أسجل طلبك؟ محتاج الاسم والعنوان ورقم الموبايل.
            </p>
            <p className="p-3.5 rounded-2xl rounded-tr-sm bg-[#0f1011] w-fit max-w-[85%]">أيوه، واحدة كبيرة</p>
          </div>
        </section>

        <section className="py-14 border-t border-white/5">
          <h2 className="text-2xl lg:text-4xl font-black mb-8">بتبدأ إزاي؟</h2>
          <ol className="grid md:grid-cols-3 gap-4">
            {STEPS.map((s, i) => (
              <li key={s.t} className={`${card} p-6 space-y-2`}>
                <span className="text-[#d3fd50] font-black text-2xl">{i + 1}</span>
                <h3 className="font-bold">{s.t}</h3>
                <p className="text-sm text-[#b6bcc6] leading-relaxed">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="py-14 border-t border-white/5">
          <h2 className="text-2xl lg:text-4xl font-black mb-8">بيعمل إيه؟</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {FEATURES.map(({ icon: Icon, t, d }) => (
              <div key={t} className={`${card} p-6 flex gap-4`}>
                <Icon size={22} className="text-[#d3fd50] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="font-bold">{t}</h3>
                  <p className="text-sm text-[#b6bcc6] leading-relaxed">{d}</p>
                </div>
              </div>
            ))}
          </div>
          <h3 className="font-bold mt-10 mb-4">لمين؟</h3>
          <ul className="flex flex-wrap gap-3 text-sm">
            {INDUSTRIES.map((x) => (
              <li key={x} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10">
                <CheckCircle2 size={15} className="text-[#d3fd50]" aria-hidden="true" /> {x}
              </li>
            ))}
          </ul>
        </section>

        <section className="py-14 border-t border-white/5">
          <h2 className="text-2xl lg:text-4xl font-black mb-8">أسئلة شائعة</h2>
          <div className="space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className={`${card} p-5`}>
                <summary className="cursor-pointer font-bold">{f.q}</summary>
                <p className="mt-3 text-sm text-[#b6bcc6] leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="py-16 text-center border-t border-white/5 space-y-6">
          <h2 className="text-2xl lg:text-4xl font-black">جهّز رابط الشات بتاع محلك</h2>
          <Link href="/login" className={cta}>ابدأ دلوقتي <ArrowLeft size={18} /></Link>
        </section>
      </main>

      <footer className="border-t border-white/5 py-8 text-sm text-[#b6bcc6]">
        <div className="max-w-6xl mx-auto px-5 flex flex-wrap items-center justify-between gap-4">
          <span>© 2026 PR Agent</span>
          <nav className="flex flex-wrap gap-5">
            <Link href="/pricing" className="hover:text-white">الأسعار</Link>
            <Link href="/help" className="hover:text-white">المساعدة</Link>
            <Link href="/contact" className="hover:text-white">تواصل معنا</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
