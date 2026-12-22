import type { Metadata } from "next";
import PricingClient from "@/components/pages/PricingClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "الأسعار والباقات",
  description: "باقات PR Agent بنظام جهات الاتصال النشطة والكريديت، مع تجربة مجانية 3 أيام بدون فيزا، ودعم للهجة المصرية وفحص إنستاباي وبوالص الشحن.",
  path: "/pricing",
});

export default function PricingPage() {
  return <PricingClient />;
}
