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

async function withdraw(tab: Page) {
  await tab.route("**/api/briefings/2026-12-25", route => route.fulfill({ status: 410 }));
  await tab.goto("/briefing/delivery/?date=2026-12-25");
  await expect(tab.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
}

test("철회 전에 시작한 다른 창의 응답으로 발행본을 되살리지 않고 새 조회로 재공개를 확인한다", async ({ page, context }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const pending = page.waitForRequest("**/api/briefings/today");
  await page.route("**/api/briefings/today", async route => {
    await wait;
    await route.fulfill({ json: earlier });
  });
  await page.goto("/briefing/", { waitUntil: "domcontentloaded" });
  await pending;
  await withdraw(await context.newPage());
  release();
  await expect(page.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible({ timeout: 2500 });
  expect(await page.evaluate(() => localStorage.getItem("achim-gyeol-last-live-briefing"))).toBeNull();
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByText(earlier.stories[0].title).first()).toBeVisible();
});

test("한 창에서 철회를 확인하면 다른 창도 해당 날짜만 닫는다", async ({ page, context }) => {
  await page.route("**/api/briefings/today", route => route.fulfill({ json: earlier }));
  await page.goto("/");
  const headline = page.getByRole("heading", { name: earlier.stories[0].title });
  await expect(headline).toBeVisible();
  const unrelated = await context.newPage();
  await unrelated.route("**/api/briefings/2026-12-24", route => route.fulfill({ status: 404 }));
  await unrelated.goto("/briefing/?date=2026-12-24");
  await expect(unrelated.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
  await expect(headline).toBeVisible();
  await withdraw(await context.newPage());
  await expect(headline).toHaveCount(0, { timeout: 2500 });
  await expect(page.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
});

async function reportDuringDelay(page: Page) {
  await page.addInitScript(data => localStorage.setItem("achim-gyeol-last-live-briefing", JSON.stringify(data)), earlier);
  let calls = 0;
  await page.route("**/api/briefings/today", route => ++calls === 1 ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { id: 120, briefingDate: "2026-12-29", dateLabel: "12월 29일 화요일", productionReady: false, stories: [] } }));
  await page.goto("/");
  const opener = page.getByRole("button", { name: "오류 신고", exact: true });
  await opener.click();
  const selection = page.getByRole("radio", { name: earlier.stories[0].title });
  const input = page.getByRole("textbox", { name: /문제가 된 문장/ });
  await selection.check();
  await input.fill("작성 중인 사실 확인 요청");
  await page.getByRole("button", { name: "신고 양식 닫기" }).click();
  await page.getByRole("button", { name: "다시 확인", exact: true }).click();
  await expect(page.getByRole("heading", { name: "아직 읽을 수 있는 기사가 없어요." })).toBeVisible();
  await expect(opener).toBeVisible({ timeout: 2500 });
  await opener.click();
  await expect(selection).toBeChecked();
  await expect(input).toHaveValue("작성 중인 사실 확인 요청");
  return { selection, input };
}

test("지연 안내판은 철회와 구별해 작성 중인 신고를 보존한다", async ({ page }) => {
  await reportDuringDelay(page);
});

test("다른 창에서 현재 안내판의 공개를 중단해도 이전 판의 신고 초안은 남는다", async ({ page, context }) => {
  const { selection, input } = await reportDuringDelay(page);
  const other = await context.newPage();
  await other.route("**/api/briefings/2026-12-29", route => route.fulfill({ status: 410 }));
  await other.goto("/briefing/?date=2026-12-29");
  await expect(other.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
  await expect(selection).toBeChecked({ timeout: 2200 });
  await expect(input).toHaveValue("작성 중인 사실 확인 요청");
  await expect(page.getByRole("button", { name: "신고 보내기" })).toBeEnabled();
});

test("다른 창에서 신고 대상만 철회하면 예전 제목을 감추고 쓰던 내용만 보존한다", async ({ page, context }) => {
  const { input } = await reportDuringDelay(page);
  await withdraw(await context.newPage());
  await expect(page.getByText(earlier.stories[0].title)).toHaveCount(0, { timeout: 2200 });
  await expect(page.getByRole("heading", { name: "아직 읽을 수 있는 기사가 없어요." })).toBeVisible();
  await expect(page.getByRole("button", { name: "신고 보내기" })).toHaveCount(0);
  await expect(input).toHaveValue("작성 중인 사실 확인 요청");
  await expect(input).not.toBeEditable();
  await expect(page.getByText(/신고하려던 기사/)).toBeVisible();
  await page.getByRole("button", { name: "작성 내용 지우기" }).click();
  await expect(input).toHaveCount(0);
});
