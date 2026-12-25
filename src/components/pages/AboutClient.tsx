"use client";

import React from "react";
import Link from "next/link";

export default function AboutClient() {
  return (
    <div dir="rtl" className="min-h-screen bg-[#000000] text-white font-sans selection:bg-[#8052ff] selection:text-white">
      {/* Header */}
      <header className="border-b border-[#171717] px-6 py-6 max-w-[1280px] mx-auto flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-5 h-5">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <polygon points="12 2 22 22 2 22" fill="#8052ff" />
            </svg>
          </div>
          <span className="text-[16px] font-normal tracking-tight text-white">PR Agent</span>
        </Link>
        <div className="flex items-center gap-6 text-[14px]">
          <Link href="/pricing" className="text-[#9a9a9a] hover:text-white transition-colors">الأسعار</Link>
          <Link href="/contact" className="text-[#9a9a9a] hover:text-white transition-colors">تواصل معنا</Link>
          <Link href="/login" className="bg-[#8052ff] text-white px-5 py-2 rounded-[24px]">دخول المنصة</Link>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-[800px] mx-auto px-6 py-20 text-right space-y-12">
        <h1 className="text-[36px] md:text-[44px] font-normal tracking-tight leading-tight">عن PR Agent</h1>
        <div className="space-y-6 text-[17px] text-[#bdbdbd] leading-relaxed">
          <p>PR Agent مساعد آلي بيرد على عملاء المحلات والشركات الصغيرة في مصر، بالعامية، ومن غير ما صاحب المحل يفضل ماسك الموبايل.</p>
          <p>التاجر بيكتب منتجاته أو خدماته بأسعارها، وياخد رابط شات يبعته لعملائه. المساعد بيرد من المعلومات دي، ويجمع بيانات العميل، ويسلّم المحادثة لموظف لما ما يعرفش.</p>
          <p>المساعد بيقول للعميل إنه رد آلي. وتأكيد الطلب أو الحجز بيفضل في إيد صاحب المحل.</p>
        </div>
      </main>
    </div>
  );
}
