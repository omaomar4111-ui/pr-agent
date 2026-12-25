import { ContactForm } from "@/components/ContactForm";
import { PublicShell, Questions } from "@/components/PublicShell";

const FAQ: { q: string; a: string }[] = [
  { q: "أبدأ منين؟", a: "سجّل دخول بإيميلك، واكتب بيانات محلك، وضيف منتجاتك أو خدماتك بأسعارها. بعدها انسخ رابط الشات من صفحة «الرابط» وابعته لعملائك." },
  { q: "كود الدخول ما وصلش؟", a: "دوّر في الرسايل غير المرغوبة (Spam)، واتأكد إن الإيميل مكتوب صح. لو لسه، استنى شوية وجرب تاني." },
  { q: "أغيّر كلام المساعد إزاي؟", a: "من الإعدادات، افتح «المساعد». هناك تغيّر الأسلوب والتعليمات والشحن والدفع، أو تقفل رابط الشات خالص." },
  { q: "لو رديت بنفسي؟", a: "المساعد بيسكت في المحادثة دي، عشان ما تتكلموش انتوا الاتنين." },
  { q: "الرصيد بيشتغل إزاي؟", a: "كل رد من المساعد بيخصم 1. لو الرد ما اتبعتش، الرصيد بيرجعلك. لو الرصيد خلص، المساعد بيقف وتقدر ترد بنفسك." },
  { q: "أدفع إزاي؟", a: "ابعتلنا من النموذج تحت، وهنقولك طريقة التحويل ونفعّل الباقة بعد ما يوصل." },
  { q: "واتساب شغال؟", a: "لسه بنجهزه. دلوقتي استخدم رابط الشات." },
];

const STATUS_GUIDE: [string, string][] = [
  ["رصيدك قرّب يخلص أو خلص", "ابعتلنا عشان نجدد الباقة. لحد ساعتها رد بنفسك من صفحة المحادثات."],
  ["الفترة التجريبية خلصت", "اختار باقة من صفحة الأسعار وابعتلنا نفعّلها."],
  ["الرسالة ماتبعتتش", "دوس «حاول تاني» جنب الرسالة."],
];

export default function HelpPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl space-y-14 px-5 py-12 lg:py-20">
        <section>
          <h1 className="mb-6 text-5xl">محتاج مساعدة؟</h1>
          <Questions items={FAQ} />
        </section>
        <section>
          <h2 className="mb-4 text-3xl">لو ظهرتلك رسالة تنبيه</h2>
          <dl className="space-y-4">
            {STATUS_GUIDE.map(([t, a]) => (
              <div key={t}>
                <dt className="font-bold">{t}</dt>
                <dd className="text-muted">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2 className="mb-5 text-3xl">كلمنا</h2>
          <ContactForm />
        </section>
      </div>
    </PublicShell>
  );
}
