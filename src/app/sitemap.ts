import type { MetadataRoute } from "next";
import { absoluteUrl, PUBLIC_PATHS } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
    priority: path === "/" ? 1.0 : path === "/pricing" ? 0.9 : path === "/login" ? 0.3 : 0.7,
  }));
}
