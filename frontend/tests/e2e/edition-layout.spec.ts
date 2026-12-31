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
async function load(page: Page, path: string, headlines = titles, firstDetail = "") {
  const stories = headlines.map((title, index) => ({
    id: ids[index], title, category: ["국제", "테크", "금융"][index],
    summary: title + ". " + [firstDetail, detail, unconfirmed][index],
    verificationStatus: index || firstDetail ? "VERIFIED" : "DEVELOPING", whyItMatters: "", imageUrl,
    imagePublisher: "사진 제공처", sources, claims: index ? [
      { statement: index === 1 ? detail : unconfirmed, sources: sources.slice(0, index === 1 ? 2 : 1) },
    ] : firstDetail ? [{ statement: firstDetail, sources }] : [],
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

test("긴 제목 세 건이 이어져도 사진과 출처를 남기고 마지막 글자까지 보인다", async ({ page }) => {
  // 05:05 공개 응답에서 줄바꿈을 재현한다. 길이에 따라 기사 선택을 바꾸지 않는다.
  const long = [
    "연장 대상에는 자금 공급과 PF 사업장 재구조화·정리 관련 금융지원이 포함된다.",
    "경기와 강원 일부 지역에는 한파특보가 내려진 가운데 중부지방과 남부 내륙의 아침 기온은 영하 5도 안팎까지 떨어질 전망이다.",
    "사이버 공격으로 시스템에 장애가 발생해도 필수 서비스를 이용할 수 있도록 대체 수단과 긴급 복구 체계도 강화한다.",
  ];
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  await load(page, "/", long);
  const headings = page.locator(".front-story h3");
  await expect(headings).toHaveText(long);
  await page.locator(".front-story img").evaluateAll(photos =>
    Promise.all(photos.map(photo => (photo as HTMLImageElement).decode())));
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[360, 800], [390, 844], [393, 659], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const bounds = await headings.evaluateAll(titles => titles.map(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rect = range.getBoundingClientRect();
      return { bottom: rect.bottom, font: parseFloat(getComputedStyle(el).fontSize), right: rect.right };
    }));
    expect.soft(Math.max(...bounds.map(b => b.bottom)), String(width)).toBeLessThanOrEqual(height);
    expect(Math.min(...bounds.map(b => b.font))).toBeGreaterThanOrEqual(19);
    expect(Math.max(...bounds.map(b => b.right))).toBeLessThanOrEqual(width);
    await expect(page.locator(".front-story img:visible")).toHaveCount(3);
    await expect(page.getByText("사진 사진 제공처", { exact: true })).toHaveCount(3);
  }
});

test("발행일 아래에서 다음 정기 알림을 한 번만 안내하고 세 번째 제목을 유지한다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  await load(page, "/");
  const schedule = page.locator(".issue-slot");
  await expect(schedule).toHaveCount(1);
  await expect(schedule).toContainText("12월 30일 수요일 오전 7시 30분");
  const third = page.getByRole("heading", { name: titles[2] });
  const first = page.getByRole("heading", { name: titles[0] });
  await expect(third).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const slot = (await schedule.boundingBox())!;
    expect(slot.y + slot.height).toBeLessThan((await first.boundingBox())!.y);
    await expect(third).toBeInViewport({ ratio: 1 });
  }
});

test("한 장의 사진이 모바일 첫 화면의 세 번째 제목을 밀어내지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  await load(page, "/");
  const first = page.getByRole("heading", { name: titles[0] });
  const third = page.getByRole("heading", { name: titles[2] });
  await expect(first).toBeVisible();
  await page.locator(".front-story img").evaluateAll(photos =>
    Promise.all(photos.map(photo => (photo as HTMLImageElement).decode())));
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await expect.soft(third).toBeInViewport({ ratio: 1, timeout: 1800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect((await first.boundingBox())!.width).toBeGreaterThan(width * .83);
    await expect(page.getByText("사진 사진 제공처", { exact: true }).first()).toBeVisible();
  }
});

test("홈 세 번째 기사에서 전체판, 알림 순서로 화면을 읽고 키보드로 이동한다", async ({ page, browserName, isMobile }) => {
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  await load(page, "/");
  const third = page.locator(".front-story").nth(2);
  const all = page.getByRole("link", { name: /전체 뉴스 읽기/ });
  const reminder = page.locator(".morning-reminder");
  await expect(third).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator("#archive a").evaluateAll(links => links.map(a => [
    a.className, (a as HTMLAnchorElement).tabIndex,
  ]))).toEqual([["front-story", 0], ["front-story", 0], ["front-story", 0], ["all-news-link", 0]]);
  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const end = (await third.boundingBox())!;
    const action = (await all.boundingBox())!;
    expect.soft(action.y).toBeGreaterThanOrEqual(end.y + end.height - 1);
    expect.soft(action.height).toBeGreaterThanOrEqual(44);
    expect.soft(action.y + action.height).toBeLessThanOrEqual((await reminder.boundingBox())!.y + 1);
    // Mobile WebKit in this profile tabs between form controls only.
    // Keep native links in reading order and check keyboard activation below.
    if (browserName === "webkit" && isMobile) await all.focus();
    else {
      await third.focus();
      await page.keyboard.press("Tab");
    }
    await expect(all).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/briefing\/?\?date=2026-12-29$/);
});

test("두 열에서 첫 기사에 근거 있는 설명과 사진이 함께 있어도 전체판 링크가 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const secondary = "공영버스 이용자는 기존처럼 교통카드를 차량 단말기에 접촉하면 요금 없이 이용할 수 있다.";
  await load(page, "/", ["신안군, 2027년부터 공영버스 전면 무료화", "11월 은행 주담대 금리 7개월 만에 하락", "라이칭더, 트럼프의 ‘대만은 중국 일부’ 발언에 반박"], secondary);
  const first = page.locator(".front-story").first();
  await expect(first.getByText(secondary)).toBeVisible();
  await first.locator("img").evaluate(photo => (photo as HTMLImageElement).decode());
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("link", { name: /전체 뉴스 읽기/ })).toBeInViewport({ ratio: 1, timeout: 1800 });
});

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

test("연말의 긴 알림 시각과 보조 메뉴를 좁은 화면에서 확대해도 가리지 않는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-31T11:00:00+09:00"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 720 });
  await load(page, "/");
  await expect(page.getByRole("heading", { name: titles[0] })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const brand = page.getByRole("link", { name: "아침결 홈" });
  const tracking = await brand.evaluate(link => {
    const style = getComputedStyle(link);
    return (parseFloat(style.letterSpacing) || 0) / parseFloat(style.fontSize);
  });
  expect.soft(tracking).toBeGreaterThanOrEqual(-.031);
  await expect(page.locator(".issue-slot")).toContainText("2027년 1월 1일");
  await page.addStyleTag({ content: "html { font-size: 150% }" });
  await page.getByText("지난 기사도 찾을 수 있나요?", { exact: true }).click();
  await expect(page.getByRole("link", { name: "지난 뉴스 검색" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running").length)).toBe(0);
});

for (const path of ["/briefing/", "/briefing/delivery/"]) {
  test(path + " 작은 한글 제목은 자간을 좁히지 않고 브라우저 기본 글자 크기에 맞춘다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await load(page, path + "?date=" + issue);
    await page.getByRole("button", { name: "제목만 보기" }).click();
    const title = page.getByText(titles[1], { exact: true });
    await expect(title).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const size = () => title.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const initial = await size();
    expect.soft(await title.evaluate(el => getComputedStyle(el).letterSpacing)).toMatch(/^(normal|0px)$/);
    await page.addStyleTag({ content: "html { font-size: 125% }" });
    expect.soft(await size()).toBeGreaterThanOrEqual(initial * 1.24);
    await expect(title).toHaveText(titles[1]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });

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

test("홈을 열 때 이미 표시한 홈을 미리 불러오지 않고 같은 판을 한 번만 요청한다", async ({ page }) => {
  const documents: string[] = [];
  page.on("request", request => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/__next.") || pathname.startsWith("/api/briefings/")) documents.push(pathname);
  });
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  await load(page, "/");
  await expect(page.getByRole("heading", { name: titles[2] })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(documents).toEqual(["/api/briefings/today"]);
});

test("브라우저 도구 모음이 있는 짧은 화면에서 세 번째 제목을 끝까지 읽는다", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.clock.setFixedTime(new Date("2026-12-29T08:00:00+09:00"));
  // 12월 30일 공개판의 제목 길이와 한글 줄바꿈을 사용한다.
  const headlines = [
    "경기와 강원 일부 지역에는 한파특보가 내려져 있다.",
    "11월 은행 가계대출 금리 상승…예대금리차도 확대",
    "청와대, 주요 정보통신 기반시설 시스템 전환 2031년으로 단축",
  ];
  await load(page, "/", headlines);
  const last = page.getByRole("heading", { name: headlines[2] });
  await last.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await expect(last).toBeInViewport({ ratio: 1, timeout: 1800 });
  expect(await last.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(19);
});
