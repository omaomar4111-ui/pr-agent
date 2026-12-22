import type { Metadata } from "next";

export const DEFAULT_SITE_URL = "https://pr-agent-ai.vercel.app";
export const SITE_NAME = "PR Agent";

/** Public, indexable pages. Single source of truth for sitemap + robots. */
export const PUBLIC_PATHS = ["/", "/pricing", "/about", "/contact", "/login"] as const;

/** Private app areas: never indexed, disallowed in robots.txt. */
export const PRIVATE_PATHS = [
  "/api/",
  "/dashboard",
  "/inbox",
  "/settings",
  "/agents",
  "/analytics",
  "/broadcast",
  "/catalog",
  "/channels",
  "/comments",
  "/fleet",
  "/flows",
  "/onboarding",
  "/pipeline",
] as const;

/** Site origin from NEXT_PUBLIC_SITE_URL; falls back to the default when unset or invalid. */
export function getSiteUrl(raw: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  const value = raw?.trim();
  if (value) {
    try {
      const u = new URL(value);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      // fall through to default
    }
  }
  return DEFAULT_SITE_URL;
}

export function absoluteUrl(path: string): string {
  const base = getSiteUrl();
  return path === "/" ? base : `${base}${path}`;
}

export function buildPageMetadata(opts: { title: string; description: string; path: string }): Metadata {
  const { title, description, path } = opts;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "ar_EG",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: true, follow: true },
  };
}

export const PRIVATE_METADATA: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

/** True for the public marketing pages (no signed-in app chrome). */
export function isPublicPath(pathname: string | null | undefined): boolean {
  return !!pathname && (PUBLIC_PATHS as readonly string[]).includes(pathname);
}
