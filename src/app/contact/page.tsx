import type { Metadata } from "next";
import ContactClient from "@/components/pages/ContactClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تواصل معنا",
  description: "تواصل مع فريق المبيعات والاستشارات في PR Agent وابعتلنا استفسارك عن أتمتة مبيعات الشات وخدمة العملاء.",
  path: "/contact",
});

export default function ContactPage() {
  return <ContactClient />;
}
