import { expect, test, type Page } from "@playwright/test";

const issue = "2026-12-29";
const titles = [
  "미국, 쿠바 공습…미 증시 선물 하락",
  "금융위, 인터넷뱅킹·카드결제부터 양자내성암호 전환 추진",
  "교보증권 해킹으로 고객·임직원 992명 개인정보 유출",
];
const ids = [4571, 4575, 4572];
const imageUrl = "https://images.example.org/photos/2026/12/stock-market.jpg";
const detail = "전환 중 장애에 대비해 복구 절차를 마련하고 금융권 합동 모의훈련도 실시할 예정이다.";
const unconfirmed = "개인정보가 유출된 고객에게는 개별 통지를 마쳤다.";
const sources = [{ publisher: "가", url: "https://a.example/1" }, { publisher: "나", url: "https://b.example/1" }];
async function load(page: Page, path: string) {
  const stories = titles.map((title, index) => ({
    id: ids[index], title, category: ["국제", "테크", "금융"][index],
    summary: title + ". " + ["", detail, unconfirmed][index],
    verificationStatus: index ? "VERIFIED" : "DEVELOPING", whyItMatters: "", imageUrl,
    imagePublisher: "사진 제공처", sources, claims: index ? [
      { statement: index === 1 ? detail : unconfirmed, sources: sources.slice(0, index === 1 ? 2 : 1) },
    ] : [],
  }));
  await page.route(imageUrl, route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="green"/></svg>',
  }));
  await page.route("**/api/**", route => route.request().method() === "GET"
    ? route.fulfill({ json: { briefingDate: issue, dateLabel: "12월 29일 화요일", id: 120,
      productionReady: true, coreStoryIds: ids, readMinutes: 4, verifiedCount: 2, lastVerifiedAt: "", lead: "", stories } })
    : route.fulfill({ status: 204 }));
  await page.goto(path);
}

test("홈 첫 화면에서 전체 목록에 접근하고 넓은 지면에는 두 매체가 뒷받침한 후속 문장만 싣는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, "/");
  const all = page.getByRole("link", { name: /전체 뉴스 읽기/ });
  await expect.soft(all).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".front-story").nth(1)).toContainText(detail);
  await expect(page.locator(".front-story").last()).not.toContainText(unconfirmed);
  await all.press("Enter");
  // The client router may normalize the trailing slash of the static URL.
  await expect(page).toHaveURL(/\/briefing\/?\?date=2026-12-29$/);
  await expect(page.locator("[data-list-story] strong")).toHaveText(titles);
});

test("홈의 첫 제목은 작은 사진에 밀리지 않고 전체 뉴스에 예상 읽기 시간을 표시한다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await load(page, "/");
  const first = page.locator(".front-story").first();
  const title = first.getByRole("heading");
  await expect(first.locator("img")).toBeVisible();
  await expect(title).toHaveText(titles[0]);
  expect.soft((await title.boundingBox())!.width).toBeGreaterThanOrEqual((await first.boundingBox())!.width - 1);
  await expect(page.getByRole("link", { name: /전체 뉴스 읽기/ })).toContainText("약 4분");
  await expect(page.locator(".front-story h3").nth(1)).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await first.locator("img").boundingBox())!.width).toBeGreaterThanOrEqual((await title.boundingBox())!.width - 1);
});

for (const path of ["/briefing/", "/briefing/delivery/"]) {
  test(path + " 제목만 보기에서 주의 표시와 검색, 기사 복귀, 기기 선택을 유지한다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await load(page, path + "?date=" + issue);
    const rows = page.locator("[data-received-story], [data-list-story]");
    const toggle = page.getByRole("button", { name: "제목만 보기" });
    await expect(rows.first().locator("img")).toBeVisible();
    const height = (await rows.first().boundingBox())!.height;
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(rows.locator("img")).toHaveCount(0);
    await expect(rows.first()).toContainText("추가 확인 중");
    await expect(rows.locator("strong")).toHaveText(titles);
    expect((await rows.first().boundingBox())!.height).toBeLessThan(height * .8);
    await expect(page.getByText("약 4분", { exact: true })).toBeVisible();
    const search = page.getByRole("searchbox");
    await search.fill("교보증권");
    const space = await search.evaluate(input => {
      const css = getComputedStyle(input);
      return (input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) / parseFloat(css.fontSize);
    });
    expect(space).toBeGreaterThanOrEqual(6);
    await expect(rows).toHaveCount(1);
    await rows.first().press("Enter");
    await expect(page.locator("#news-4572")).toBeFocused();
    await expect(page.locator("#news-4572 img")).toBeVisible();
    await page.goBack();
    await expect(rows.first()).toBeFocused();
    await expect(search).toHaveValue("교보증권");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(rows.first().locator("img")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}

test("저장소 차단 시에도 제목만 보기로 읽다가 목록에 돌아올 수 있다", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
  });
  await load(page, "/briefing/delivery/?date=" + issue);
  const toggle = page.getByRole("button", { name: "제목만 보기" });
  await expect(toggle).toBeVisible();
  await toggle.click();
  const story = page.locator("#received-story-4571");
  await story.click();
  await page.getByRole("link", { name: "뉴스 목록", exact: true }).click();
  await expect(story).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});
