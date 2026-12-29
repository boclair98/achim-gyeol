import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/page-metadata";

export const dynamic = "force-static";

// Editions can be held or corrected after a build. Only include stable public pages.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/archive/", "/briefing/", "/privacy/", "/terms/", "/trust/"]
    .map(path => ({ url: siteUrl(path) }));
}
