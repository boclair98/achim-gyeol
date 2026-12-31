import { expect, test, type Page } from "@playwright/test";

// Reduced versions of the December 25 and 29 public issues. Keep the clock
// independent of the computer's time zone, without sending any reports.
const earlier = {
  id: 104, briefingDate: "2026-12-25", dateLabel: "12월 25일 금요일", productionReady: true,
  coreStoryIds: [4559], stories: [{
    id: 4559, category: "국제", title: "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의",
    summary: "", verificationStatus: "VERIFIED", sources: [],
  }],
};
const latest = {
  id: 120, briefingDate: "2026-12-29", dateLabel: "12월 29일 화요일", productionReady: true,
  coreStoryIds: [4571], stories: [{
    id: 4571, category: "국제", title: "미국, 쿠바 공습…미 증시 선물 하락",
    summary: "", verificationStatus: "DEVELOPING", sources: [],
  }],
};

async function resume(page: Page, time: string, event: string) {
  await page.clock.setFixedTime(new Date(time + "+09:00"));
  await page.evaluate(name => {
    const target = name === "visibilitychange" ? document : window;
    target.dispatchEvent(new Event(name));
  }, event);
}

test("홈은 한국 자정과 발행 시각이 지난 뒤 한 번씩만 확인하고 연결이 끊겨도 읽던 판을 유지한다", async ({ page }) => {
  let requests = 0;
  await page.clock.setFixedTime(new Date("2026-12-28T23:57:00+09:00"));
  await page.route("**/api/briefings/today", route => {
    requests++;
    if (requests === 2) return route.fulfill({ status: 503 });
    return route.fulfill({ json: requests === 1 ? earlier : latest });
  });
  await page.goto("/");
  const previous = page.getByRole("heading", { name: earlier.stories[0].title });
  await expect(previous).toBeVisible();
  await resume(page, "2026-12-29T00:01:00", "focus");
  await expect(page.getByRole("button", { name: "다시 확인" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "다시 확인" })).toContainText("12월 28일 23:57 저장");
  await expect(previous).toBeVisible();
  await resume(page, "2026-12-29T07:29:00", "pageshow");
  await resume(page, "2026-12-29T07:30:00", "visibilitychange");
  await expect(page.getByRole("heading", { name: latest.stories[0].title })).toBeVisible();
  await resume(page, "2026-12-29T07:31:00", "focus");
  await expect(previous).toHaveCount(0);
  expect(requests).toBe(3);
});

test("워커 교체와 다음 판 발행이 겹쳐도 닫아 둔 신고 초안과 선택을 잃지 않는다", async ({ page }) => {
  await page.addInitScript(() => {
    const worker = Object.assign(new EventTarget(), {
      controller: {}, async getRegistration() {}, async register(path: string, options?: RegistrationOptions) {
        document.documentElement.dataset.worker = path;
        document.documentElement.dataset.updateCache = options?.updateViaCache;
      },
    });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  });
  let requests = 0;
  await page.clock.setFixedTime(new Date("2026-12-29T07:25:00+09:00"));
  await page.route("**/api/briefings/today", route => route.fulfill({ json: ++requests === 1 ? earlier : latest }));
  await page.goto("/");
  const open = page.getByRole("button", { name: "오류 신고", exact: true });
  await open.click();
  const selected = page.getByRole("radio", { name: earlier.stories[0].title });
  const detail = page.getByRole("textbox", { name: /문제가 된 문장/ });
  await selected.check();
  await detail.fill("작성 중인 내용");
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
  await page.getByRole("button", { name: "신고 양식 닫기" }).click();
  await resume(page, "2026-12-29T07:32:00", "pageshow");
  await open.click();
  await expect(detail).toHaveValue("작성 중인 내용");
  await expect(selected).toBeChecked();
  expect(requests).toBe(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.worker)).toBe("/sw.js?v=19");
  expect(await page.evaluate(() => document.documentElement.dataset.updateCache)).toBe("none");
});

test("오프라인 기사에는 마지막 저장 시각과 정정 한계를 알리고 새로 확인할 때는 중복을 막는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-29T23:05:00Z"));
  let requests = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/briefings/" + earlier.briefingDate, async route => {
    requests++;
    if (requests === 2) return route.fulfill({ status: 503 });
    if (requests > 2) await gate;
    return route.fulfill({ json: earlier });
  });
  const suffix = "?date=2026-12-25&story=4559#news-4559";
  await page.goto("/briefing/" + suffix);
  await expect(page.locator("#news-4559")).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-12-30T03:55:00Z"));
  await page.goto("/briefing/delivery/" + suffix);
  const notice = page.getByRole("status").filter({ hasText: "저장된 뉴스레터" });
  await expect(notice).toContainText("12월 30일 08:05 저장");
  await expect(notice).toContainText("정정");
  const refresh = notice.getByRole("button");
  await refresh.press("Enter");
  try {
    await expect(refresh).toBeDisabled();
    await expect(refresh).toHaveText("확인 중");
  } finally { release(); }
  await expect(notice).toHaveCount(0);
  await expect(page.locator("#news-4559")).toBeVisible();
  expect(requests).toBe(3);
});

test("오프라인 기사를 새로 확인할 때 503이면 읽던 기사를 유지하고 410이면 닫는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T03:55:00Z"));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
  });
  let requests = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/briefings/" + earlier.briefingDate, async route => {
    requests++;
    if (requests === 1) return route.fulfill({
      json: { ...earlier, personalized: false },
      headers: { "X-Achim-Offline": "1", "X-Achim-Saved-At": String(Date.parse("2026-12-29T23:05:00Z")) },
    });
    if (requests === 2) {
      await gate;
      return route.fulfill({ status: 503 });
    }
    return route.fulfill({ status: 410 });
  });
  await page.goto("/briefing/delivery/?date=2026-12-25&story=4559#news-4559");
  const article = page.getByRole("article", { name: earlier.stories[0].title });
  const notice = page.getByRole("status").filter({ hasText: "저장된 뉴스레터" });
  const refresh = notice.getByRole("button");
  await expect(article).toBeVisible();
  await refresh.click();
  try {
    await expect(refresh).toBeDisabled();
  } finally { release(); }
  await expect(refresh).toBeEnabled();
  await expect(article).toBeVisible();
  await expect(notice).toContainText("12월 30일 08:05 저장");
  await refresh.click();
  await expect(page.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
  await expect(article).toHaveCount(0);
  expect(requests).toBe(3);
});

test("메일 미리보기는 연결이 끊기면 공용 저장본을 방금 받은 메일처럼 표시하지 않는다", async ({ page }) => {
  await page.route("**/api/briefings/" + earlier.briefingDate, route => route.fulfill({
    json: earlier, headers: { "X-Achim-Offline": "1" },
  }));
  await page.goto("/briefing/delivery/preview/?date=" + earlier.briefingDate);
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "메일 파일 받기" })).toHaveCount(0);
});

test("기록 삭제 후 다른 창에서 늦게 도착한 발행본은 식별자와 개인화 내용을 되살리지 않는다", async ({ page, context }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const pending = page.waitForRequest("**/api/briefings/today");
  await page.route("**/api/briefings/today", async route => {
    await gate;
    await route.fulfill({ json: { ...earlier, stories: [{ ...earlier.stories[0], viewerInterest: "INTERESTED" }] } });
  }, { times: 1 });
  await page.goto("/briefing/", { waitUntil: "domcontentloaded" });
  const headers = (await pending).headers();
  expect(headers["x-achim-device"]).toBeTruthy();
  const second = await context.newPage();
  await second.route("**/api/reader/preferences", route => route.fulfill({
    json: { categories: "경제,금융", digestSize: "standard", consent: true },
  }));
  await second.route("**/api/reader/data", route => route.fulfill({ json: {
    deletedPreferences: 0, deletedSubscriptions: 0, deletedFeedback: 0, deletedEvents: 0,
  } }));
  await second.goto("/preferences/");
  await expect(second.getByRole("button", { name: "설정 저장", exact: true })).toBeEnabled();
  second.once("dialog", dialog => dialog.accept());
  await second.getByRole("button", { name: "전체 데이터 삭제" }).click();
  await expect(second.getByRole("status")).toContainText("모두 삭제했습니다");
  release();
  await expect(page.getByText("다른 창에서 기기 정보가 바뀌었어요")).toBeVisible({ timeout: 2500 });
  await expect(page.getByText(earlier.stories[0].title)).toHaveCount(0);
  expect(await page.evaluate(() => [localStorage.getItem("achim-gyeol-device-id"),
    localStorage.getItem("achim-gyeol-last-live-briefing")])).toEqual([null, null]);
  await page.route("**/api/briefings/today", route => route.fulfill({ json: latest }));
  await page.getByRole("button", { name: "다시 연결", exact: true }).click();
  await expect(page.getByText(latest.stories[0].title).first()).toBeVisible();
});

test("신고 초안을 닫은 뒤 직접 새 발행본을 확인해도 신고할 기사와 내용은 바뀌지 않는다", async ({ page }) => {
  await page.addInitScript(issue => {
    localStorage.setItem("achim-gyeol-last-live-briefing", JSON.stringify(issue));
  }, earlier);
  let requests = 0;
  await page.route("**/api/briefings/today", route => ++requests === 1
    ? route.fulfill({ status: 503 }) : route.fulfill({ json: latest }));
  await page.goto("/");
  const open = page.getByRole("button", { name: "오류 신고", exact: true });
  await open.click();
  const selected = page.getByRole("radio", { name: earlier.stories[0].title });
  const detail = page.getByRole("textbox", { name: /문제가 된 문장/ });
  await selected.check();
  await detail.fill("작성 중인 내용");
  await page.getByRole("button", { name: "신고 양식 닫기" }).click();
  await page.getByRole("button", { name: "다시 확인", exact: true }).click();
  await expect(page.getByRole("heading", { name: latest.stories[0].title })).toBeVisible({ timeout: 2500 });
  await open.click();
  await expect(selected).toBeChecked();
  await expect(detail).toHaveValue("작성 중인 내용");
  await expect(page.getByText(/12월 25일.*작성 중인 신고/)).toBeVisible();
  expect(requests).toBe(2);
});

test("관심 표시에는 서버의 저장 응답이 필요하고 실패하면 다시 시도할 수 있다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-25T09:31:00+09:00"));
  await page.route("**/api/briefings/2026-12-25", route => route.fulfill({ json: earlier }));
  let attempts = 0;
  await page.route("**/api/stories/4559/interest", route => ++attempts === 1
    ? route.fulfill({ status: 200, contentType: "text/html", body: "<html></html>" }) : route.fulfill({ status: 204 }));
  await page.goto("/briefing/delivery/?date=2026-12-25&story=4559#news-4559");
  const section = page.getByRole("region", { name: "이 뉴스 관심도" });
  const button = section.getByRole("button", { name: "흥미로웠어요" });
  await button.click();
  await expect(section.getByRole("status")).toContainText("다시 눌러", { timeout: 2500 });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(section.getByRole("status")).toContainText("관심 표시를 저장했어요");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(attempts).toBe(2);
});
