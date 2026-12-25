import type { Metadata } from "next";
import PricingClient from "@/components/pages/PricingClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "الأسعار والباقات",
  description: "أسعار PR Agent: تجربة 3 أيام من غير فيزا، وباقات شهرية وسنوية حسب عدد العملاء والردود.",
  path: "/pricing",
});

export default function PricingPage() {
  return <PricingClient />;
}
