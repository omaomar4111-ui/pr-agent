import Link from "next/link";
import { PublicShell, btnPrimary } from "@/components/public/PublicShell";

export default function AboutClient() {
  return (
    <PublicShell>
      <article className="mx-auto max-w-2xl px-5 pb-20 pt-14 sm:pt-20">
        <h1 className="text-[2rem] leading-[1.35] tracking-tight sm:text-5xl sm:leading-[1.3]">
          عن PR Agent
        </h1>
        <div className="mt-8 space-y-5 text-lg">
          <p>
            PR Agent اتعمل لأصحاب المتاجر في مصر اللي بيبيعوا على واتساب. المشكلة المعروفة: رسايل كتير، وناس بتسأل نفس الأسئلة، وأوردرات بتضيع لما الرد يتأخر.
          </p>
          <p>
            الأداة بترد على العملاء بالعامية المصرية من كتالوج منتجاتك، وبتسجّل الأوردر. ولو السؤال برّه الكتالوج، بتحوّل المحادثة ليك بدل ما تخمّن.
          </p>
          <p>
            كل المحادثات والأوردرات قدامك في لوحة تحكم واحدة، وإنت اللي بتتابعها.
          </p>
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href="/onboarding" className={btnPrimary}>ابدأ تجربة مجانية 3 أيام</Link>
          <Link href="/contact" className="text-sm font-semibold underline underline-offset-4">كلّمنا</Link>
        </div>
      </article>
    </PublicShell>
  );
}
