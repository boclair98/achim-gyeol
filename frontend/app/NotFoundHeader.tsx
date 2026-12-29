"use client";

import dynamic from "next/dynamic";

// 정상 페이지의 초기 번들에 404 헤더의 알림 상태 코드를 중복해서 싣지 않는다.
// 서버 렌더링은 유지해 스크립트 실행 전에도 탐색할 수 있다.
export const NotFoundHeader = dynamic(() => import("@/components/SiteChrome").then(view => view.SiteHeader));
