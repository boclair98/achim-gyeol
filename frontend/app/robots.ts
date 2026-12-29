import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/page-metadata";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return {
    rules: {
      userAgent: "*",
      allow: base + "/",
      disallow: ["/api/", "/actuator/", "/prototype/", "/newsletter-prototypes/"].map(path => base + path),
    },
    sitemap: siteUrl("/sitemap.xml"),
  };
}
