import type { Metadata } from "next";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://morningnews.coders.kr";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const siteUrl = (route: string) => new URL(basePath + route, site).href;
// The CDN also retains the previous unversioned icons. Match the offline shell.
export const mastheadAsset = (file: string) => `${basePath}/${file}?v=2`;

export const socialCard = {
  url: new URL(mastheadAsset("og-morning.png"), site).href,
  width: 1200,
  height: 630,
  alt: "아침결 · 아침에 읽는 주요 뉴스",
};

export function pageMetadata(title: string, description: string, route: string): Metadata {
  const fullTitle = title + " | 아침결";
  const url = siteUrl(route);
  return {
    title: fullTitle,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: fullTitle, description, siteName: "아침결", locale: "ko_KR", url, type: "website",
      images: [socialCard],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [socialCard] },
  };
}
