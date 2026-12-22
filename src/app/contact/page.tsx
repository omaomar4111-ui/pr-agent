import type { Metadata } from "next";
import ContactClient from "@/components/pages/ContactClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "كلّمنا",
  description: "عندك سؤال عن ربط واتساب أو الباقات؟ سيب بياناتك ورقم واتساب وفريق PR Agent هيتواصل معاك.",
  path: "/contact",
});

export default function ContactPage() {
  return <ContactClient />;
}
