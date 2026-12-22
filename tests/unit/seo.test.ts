import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { getSiteUrl, DEFAULT_SITE_URL, PUBLIC_PATHS } from "@/lib/seo";

const PUBLIC_PAGES = ["page", "pricing/page", "about/page", "contact/page", "login/page"];
const PRIVATE_DIRS = ["agents", "analytics", "broadcast", "catalog", "channels", "comments", "dashboard", "fleet", "flows", "inbox", "onboarding", "pipeline", "settings"];
const appDir = path.resolve(__dirname, "../../src/app");

afterEach(() => vi.unstubAllEnvs());

describe("public page metadata", () => {
  it.each(PUBLIC_PAGES)("%s exports title+description in Arabic with canonical/OG/Twitter", async (p) => {
    const mod = await import(`@/app/${p}`);
    const m = mod.metadata;
    expect(typeof m.title).toBe("string");
    expect(m.title).toMatch(/[\u0600-\u06FF]/);
    expect(m.description).toMatch(/[\u0600-\u06FF]/);
    expect(m.alternates?.canonical).toBeTruthy();
    expect(m.openGraph?.title).toBe(m.title);
    expect(m.twitter?.description).toBe(m.description);
    expect(m.robots).toMatchObject({ index: true });
  });
});

describe("private areas", () => {
  it.each(PRIVATE_DIRS)("%s layout sets noindex", async (d) => {
    const mod = await import(`@/app/${d}/layout`);
    expect(mod.metadata.robots).toMatchObject({ index: false });
  });
});

describe("one h1 per public page", () => {
  it.each(["Landing", "About", "Contact", "Pricing", "Login"])("%sClient has exactly one <h1", (n) => {
    const src = fs.readFileSync(path.resolve(appDir, `../components/pages/${n}Client.tsx`), "utf8");
    expect(src.match(/<h1[\s>]/g)?.length).toBe(1);
  });
});

describe("site url", () => {
  it("falls back when unset/invalid and strips trailing path", () => {
    expect(getSiteUrl(undefined)).toBe(DEFAULT_SITE_URL);
    expect(getSiteUrl("not a url")).toBe(DEFAULT_SITE_URL);
    expect(getSiteUrl("javascript:alert(1)")).toBe(DEFAULT_SITE_URL);
    expect(getSiteUrl("https://example.com/")).toBe("https://example.com");
  });
});

describe("sitemap + robots", () => {
  it("sitemap lists only public pages that exist", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.com");
    const urls = sitemap().map((e) => e.url);
    expect(urls).toEqual(PUBLIC_PATHS.map((p) => (p === "/" ? "https://example.com" : `https://example.com${p}`)));
    for (const p of PUBLIC_PATHS) {
      const f = path.join(appDir, p === "/" ? "" : p, "page.tsx");
      expect(fs.existsSync(f)).toBe(true);
    }
  });
  it("robots disallows private areas and points to the sitemap", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.com");
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    for (const d of ["/api/", "/dashboard", "/inbox", "/settings"]) expect(rule.disallow).toContain(d);
    expect(rule.allow).toBe("/");
    expect(r.sitemap).toBe("https://example.com/sitemap.xml");
  });
});

describe("public pages stay plain (no AI-look regressions)", () => {
  const files = ["Landing", "About", "Contact", "Pricing", "Login"].map((n) =>
    fs.readFileSync(path.resolve(appDir, `../components/pages/${n}Client.tsx`), "utf8"),
  );
  it("has no gradients, glow/blur, sparkles or emoji", () => {
    for (const src of files) {
      expect(src).not.toMatch(/gradient|blur-|shadow-\[|Sparkles|✦|\p{Extended_Pictographic}/u);
    }
  });
});
