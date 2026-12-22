import type { Metadata } from "next";
import AboutClient from "@/components/pages/AboutClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "عن المنصة",
  description: "تعرف على PR Agent: منصة ذكاء اصطناعي لأتمتة خدمة العملاء والمبيعات للتجارة الإلكترونية في مصر والشرق الأوسط.",
  path: "/about",
});

export default function AboutPage() {
  return <AboutClient />;
}
