import type { Metadata } from "next";
import LandingClient from "@/components/pages/LandingClient";
import { absoluteUrl, buildPageMetadata, getSiteUrl, SITE_NAME } from "@/lib/seo";

const DESCRIPTION =
  "مساعد آلي بيرد على عملاء محلك بالعامية المصرية من رابط شات واحد، بأسعارك انت، ويحوّل المحادثة ليك وقت اللزوم.";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "مساعد بيرد على عملاء محلك بالعامية",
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
