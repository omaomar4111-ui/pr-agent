import type { Metadata } from "next";
import PricingClient from "@/components/pages/PricingClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "الأسعار",
  description: "باقات PR Agent حسب عدد العملاء النشطين: تجربة 3 أيام مجاناً من غير فيزا، وباقة النمو 690 ج.م في الشهر، والتوسّع 1,450 ج.م.",
  path: "/pricing",
});

export default function PricingPage() {
  return <PricingClient />;
}
