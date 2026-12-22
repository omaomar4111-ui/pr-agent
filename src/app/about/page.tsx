import type { Metadata } from "next";
import AboutClient from "@/components/pages/AboutClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "عن PR Agent",
  description: "PR Agent بيرد على عملاء واتساب بالعامية المصرية من كتالوج منتجاتك، وبيسجّل الأوردرات، وبيحوّل لك أي سؤال محتاج إنسان.",
  path: "/about",
});

export default function AboutPage() {
  return <AboutClient />;
}
