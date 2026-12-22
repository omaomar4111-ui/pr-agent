import type { Metadata } from "next";
import LandingClient from "@/components/pages/LandingClient";
import { absoluteUrl, buildPageMetadata, getSiteUrl, SITE_NAME } from "@/lib/seo";

const DESCRIPTION =
  "PR Agent بيرد على عملاء واتساب بالعامية المصرية من كتالوج منتجاتك، وبيسجّل الأوردرات، وبيحوّل لك أي حاجة محتاجة إنسان. تجربة 3 أيام مجاناً.";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "رد تلقائي على واتساب للمتاجر بالعامية المصرية",
    description: DESCRIPTION,
    path: "/",
  }),
};

export default function LandingPage() {
  const site = getSiteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${site}#organization`,
        name: SITE_NAME,
        url: site,
        logo: absoluteUrl("/icon-512.png"),
      },
      {
        "@type": "SoftwareApplication",
        name: SITE_NAME,
        url: site,
        description: DESCRIPTION,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "ar",
        publisher: { "@id": `${site}#organization` },
      },
    ],
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <LandingClient />
    </>
  );
}
