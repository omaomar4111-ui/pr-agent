import type { Metadata } from "next";
import AboutClient from "@/components/pages/AboutClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "عن المنصة",
  description: "PR Agent مساعد آلي بيرد على عملاء المحلات والشركات الصغيرة في مصر بالعامية.",
  path: "/about",
});

export default function AboutPage() {
  return <AboutClient />;
}
