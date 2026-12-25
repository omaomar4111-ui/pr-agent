import type { Metadata } from "next";
import ContactClient from "@/components/pages/ContactClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تواصل معنا",
  description: "عندك سؤال عن PR Agent أو عايز تشترك في باقة؟ ابعتلنا وهنرد عليك.",
  path: "/contact",
});

export default function ContactPage() {
  return <ContactClient />;
}
