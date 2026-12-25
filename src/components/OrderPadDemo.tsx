"use client";

import { useState } from "react";

const SHOPS = [
  {
    name: "مطعم",
    chat: ["بكام المارجريتا الكبيرة؟ وبتوصلوا المعادي؟", "المارجريتا الكبيرة بـ 120 جنيه، والتوصيل للمعادي 30. تحب أسجل طلبك؟", "أيوه، واحدة. أنا سارة، شارع 9"],
    slip: [["الاسم", "سارة"], ["الطلب", "مارجريتا كبيرة × 1"], ["العنوان", "المعادي، شارع 9"], ["الحساب", "150 جنيه"]],
  },
  {
    name: "عيادة",
    chat: ["كشف الأسنان بكام؟ وفي معاد الخميس؟", "الكشف بـ 300 جنيه، والعيادة شغالة الخميس من 5 لـ 10. أسجل طلب حجز باسم مين؟", "كريم، ياريت بعد 7"],
    slip: [["الاسم", "كريم"], ["الخدمة", "كشف أسنان"], ["المعاد المطلوب", "الخميس بعد 7"], ["السعر", "300 جنيه"]],
  },
  {
    name: "PVC وستائر",
    chat: ["عندكم ستاير PVC لباب محل؟ المتر بكام؟", "عندنا، المتر المربع بـ 450 جنيه. قولي عرض الباب وارتفاعه وأحسبهالك.", "متر ونص في 2 متر، في فيصل"],
    slip: [["الصنف", "ستارة PVC شفافة"], ["المقاس", "1.5 × 2 متر"], ["المكان", "فيصل"], ["الحساب", "1,350 جنيه"]],
  },
  {
    name: "جيم",
    chat: ["الاشتراك بكام؟ وفي وقت للسيدات؟", "الشهر بـ 600 جنيه، ومواعيد السيدات من 10 الصبح لـ 2. تحبي تجربي حصة الأول؟", "ياريت، اسمي منة، يوم الأحد"],
    slip: [["الاسم", "منة"], ["الاشتراك", "شهر سيدات"], ["حصة تجربة", "الأحد 10 الصبح"], ["السعر", "600 جنيه"]],
  },
  {
    name: "عقارات",
    chat: ["في شقة 3 أوض في الشيخ زايد؟", "عندنا شقة 145 متر، 3 أوض، بـ 4.2 مليون. أسجل طلب معاينة؟", "أه، السبت العصر. أحمد"],
    slip: [["الاسم", "أحمد"], ["الوحدة", "شقة 145 متر، الشيخ زايد"], ["المعاينة", "السبت العصر"], ["السعر", "4.2 مليون جنيه"]],
  },
  {
    name: "ملابس",
    chat: ["القميص الأبيض موجود لارج؟ وبكام؟", "موجود لارج، بـ 380 جنيه. تحب أسجله؟ محتاج اسمك وعنوانك.", "أه، يوسف، 12 شارع الهرم"],
    slip: [["الاسم", "يوسف"], ["الطلب", "قميص أبيض لارج × 1"], ["العنوان", "12 شارع الهرم"], ["السعر", "380 جنيه"]],
  },
  {
    name: "صيانة",
    chat: ["بتصلحوا تكييفات؟ الكشف بكام؟", "أيوه، الكشف بـ 200 جنيه. قولي نوع التكييف والمنطقة والمعاد المناسب.", "شارب 1.5 حصان، الدقي، بكرة العصر. هاني"],
    slip: [["الاسم", "هاني"], ["الجهاز", "تكييف شارب 1.5 حصان"], ["المعاد المطلوب", "بكرة العصر، الدقي"], ["الكشف", "200 جنيه"]],
  },
];

/** Pick a trade: the same conversation and the same slip, filled in for that shop. */
export function OrderPadDemo() {
  const [shop, setShop] = useState(0);
  const { chat, slip } = SHOPS[shop];

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="اختار نوع المحل">
        {SHOPS.map((s, i) => (
          <button
            key={s.name}
            onClick={() => setShop(i)}
            aria-pressed={i === shop}
            className={`min-h-11 rounded-md border-2 px-4 font-semibold transition-colors ${
              i === shop ? "border-pen bg-pen text-white" : "border-line bg-paper hover:border-pen hover:text-pen"
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>
      <p className="mt-3">مجالك مش هنا؟ <span className="bg-carbon px-1 font-semibold">بيشتغل مع أي مجال.</span> بتكتبه انت وانت بتجهز محلك.</p>

      <div className="mt-6 grid items-start gap-8 sm:grid-cols-[1fr_15rem]">
        <div className="space-y-3" aria-live="polite">
          {chat.map((line, i) => (
            <p key={line} className={`w-fit max-w-[90%] rounded-lg px-4 py-3 ${i === 1 ? "ms-auto bg-pen text-white" : "border border-line bg-paper"}`}>
              {line}
            </p>
          ))}
        </div>
        <div className="relative mx-auto w-full max-w-72 sm:mt-6">
          <div className="absolute inset-0 translate-x-2.5 translate-y-2.5 rotate-2 bg-carbon" aria-hidden="true" />
          <div className="slip relative">
            <p className="flex justify-between border-b-2 border-ink pb-2 font-sign text-xl">
              طلب جديد <span className="text-stamp" dir="ltr">{String(shop + 41).padStart(4, "0")}</span>
            </p>
            <dl>
              {slip.map(([k, v]) => (
                <div key={k} className="slip-row">
                  <dt className="shrink-0 text-sm text-muted">{k}</dt>
                  <dd className="font-semibold text-pen">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
      <p className="mt-8 text-sm text-muted">أمثلة للتوضيح. المساعد عندك هيرد بأسعارك ومواعيدك انت.</p>
    </div>
  );
}
