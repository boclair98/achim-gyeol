import type { MetadataRoute } from "next";
import { mastheadAsset } from "@/lib/page-metadata";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const mark = { src: mastheadAsset("mail-icon.svg"), sizes: "any", type: "image/svg+xml" };
  return {
    name: "아침결 — 아침 뉴스 브리핑",
    short_name: "아침결",
    description: "평일 오전 7시 30분, 전날의 중요 뉴스를 읽기 좋은 모바일 브리핑과 관련 원문으로 전달합니다.",
    start_url: `${basePath}/`,
    id: `${basePath}/`,
    scope: `${basePath}/`,
    display: "standalone",
    lang: "ko",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: mastheadAsset("icon-192.png"), sizes: "192x192", type: "image/png" },
      { src: mastheadAsset("icon-512.png"), sizes: "512x512", type: "image/png" },
      { ...mark, purpose: "any" },
    ],
    shortcuts: [
      { name: "전체 뉴스", short_name: "브리핑", url: `${basePath}/briefing/`, icons: [mark] },
      { name: "브리핑 보관함", short_name: "보관함", url: `${basePath}/archive/`, icons: [mark] },
      { name: "내 브리핑 설정", short_name: "설정", url: `${basePath}/preferences/`, icons: [mark] },
    ],
  };
}
