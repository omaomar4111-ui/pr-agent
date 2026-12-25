import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";

export default function AboutClient() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-6xl px-5 py-12 lg:py-20">
        <h1 className="text-5xl">عن PR Agent</h1>
        <div className="mt-8 max-w-2xl space-y-5 text-lg">
          <p>PR Agent مساعد آلي بيرد على عملاء المحلات والشركات الصغيرة في مصر، بالعامية، ومن غير ما صاحب المحل يفضل ماسك الموبايل.</p>
          <p>التاجر بيكتب منتجاته أو خدماته بأسعارها، وياخد رابط شات يبعته لعملائه. المساعد بيرد من المعلومات دي، ويجمع بيانات العميل، ويسلّم المحادثة لموظف لما ما يعرفش.</p>
          <p>المساعد بيقول للعميل إنه رد آلي. وتأكيد الطلب أو الحجز بيفضل في إيد صاحب المحل.</p>
        </div>
        <Link href="/login" className="btn btn-pen btn-lg mt-8">جرّب 3 أيام مجانًا</Link>
      </div>
    </PublicShell>
  );
}
