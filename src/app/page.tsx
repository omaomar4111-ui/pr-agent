import type { Metadata } from "next";
import LandingClient from "@/components/pages/LandingClient";
import { absoluteUrl, buildPageMetadata, getSiteUrl, SITE_NAME } from "@/lib/seo";

const DESCRIPTION =
  "إيجنت ذكاء اصطناعي فاهم اللهجة المصرية، يجمع قنواتك (واتساب، إنستجرام، فيسبوك)، ويدقق إيصالات إنستاباي ويسترجع السلات المهجورة ذاتياً.";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "مساعد مبيعات ذكي بالعامية المصرية للتجار",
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
