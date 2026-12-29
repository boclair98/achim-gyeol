import { test, expect, type Page } from "@playwright/test";

const issue = "2026-12-25";
const titles = [
  "성탄절 충청·전라·제주에 눈, 오후부터 기온 하강 전망",
  "노태악 전 선관위원장, 외유성 출장 의혹으로 특검 조사",
  "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의",
];

// Titles and IDs from the public 25 December issue. No publisher calls.
const ids = [4554, 4557, 4559];
const data = {
  briefingDate: issue, coverageDate: "2026-12-24", dateLabel: "12월 25일 금요일",
  productionReady: true, id: 104, coreStoryIds: ids, readMinutes: 0,
  verifiedCount: 2, lastVerifiedAt: "", lead: "",
  stories: titles.map((title, i) => ({
    title, summary: title, id: ids[i], category: ["생활", "사회", "정책"][i],
    verificationStatus: i === 1 ? "DEVELOPING" : "VERIFIED", whyItMatters: "",
    imageUrl: i === 0 ? "https://mois.go.kr/images/og_logo.jpg" : i === 1 ? "https://img.khan.co.kr/spko/company/Khan_CI_180212.jpg" : null,
    sources: [], claims: [],
  })),
};

async function serveIssue(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-27T01:00:00Z"));
  await page.route("**/api/briefings/**", r => r.fulfill({ json: data }));
}

test("홈에 지정한 날짜는 최신 발행 지연으로 안내하지 않는다", async ({ page }) => {
  await serveIssue(page);
  await page.goto("/?date=" + issue);
  await expect(page.locator(".front-story h3")).toHaveText(titles);
  await expect(page.locator("main")).not.toContainText(/최근 발행한 뉴스|새 발행|주말에는 발행/);
  await page.getByRole("link", { name: "최근 뉴스 보기" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".issue-notice")).toContainText("주말에는 발행");
});

test("홈에서 잘못된 날짜를 다시 요청하지 않고 최근 뉴스로 돌아간다", async ({ page }) => {
  await serveIssue(page);
  await page.goto("/?date=2026-02-30");
  const error = page.getByRole("alert").filter({ hasText: "날짜" });
  await expect(error).toContainText("날짜");
  await expect(error.getByRole("button", { name: "다시 시도" })).toHaveCount(0);
  await error.getByRole("link", { name: "최근 뉴스 보기" }).click();
  await expect(page.locator(".front-story h3")).toHaveText(titles);
});

test("weekend home puts the real issue before alerts and links every headline once", async ({ page }) => {
  await serveIssue(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("2026년 12월 25일 금요일");
  await expect(page.locator(".issue-coverage")).toContainText("12월 24일 보도 기준");
  await expect(page.locator(".issue-slot")).toContainText("12월 28일 월요일 오전 7시 30분");
  await expect(page.locator("main")).not.toContainText(/어제|오늘|약 0분|10\+/);
  await expect(page.locator(".front-story h3")).toHaveText(titles);
  for (const h of await page.locator(".front-story h3").all()) await expect(h).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".front-story img")).toHaveCount(0);
  await page.locator(".front-story").nth(2).click();
  await expect(page).toHaveURL(/\/briefing\/\?date=2026-12-25&story=4559#news-4559$/);
  await expect(page).toHaveTitle(/한미 정상회담/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /한미 정상회담/);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", page.url());
  // WebKit can commit a static route head after the article is already visible.
  await page.evaluate(async () => {
    const head = document.head;
    const tags = Array.from(head.querySelectorAll('title, meta[property="og:type"], meta[property="og:title"], meta[property="og:url"], link[rel="canonical"]'));
    for (const tag of tags) tag.remove();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    for (const tag of tags) head.appendChild(tag);
    // Static head markup can survive when the router inserts its own fields.
    document.title = "전체 뉴스 | 아침결";
    head.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
    head.querySelector('meta[property="og:type"]')?.setAttribute("content", "website");
    head.querySelector('meta[property="og:url"]')?.setAttribute("content", "/briefing/");
    head.querySelector('link[rel="canonical"]')?.setAttribute("href", "/briefing/");
    for (const tag of tags) head.prepend(tag.cloneNode(true));
  });
  await expect(page.locator('head title')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /한미 정상회담/);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:url"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", page.url());
  await expect(page).toHaveTitle(/한미 정상회담/);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", page.url());
  await page.goBack();
  await expect(page.locator(".front-story")).toHaveCount(3);
  await expect(page.locator('head title')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await expect(page).toHaveTitle(/아침에 읽는 주요 뉴스/);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/$/);
});

for (const path of ["/", "/briefing/", "/briefing/delivery/"]) {
  test("retries the same historical report only after failure on " + path, async ({ page }) => {
    await serveIssue(page);
    const reports: unknown[] = [];
    let finish!: () => void;
    const waiting = new Promise<void>(resolve => { finish = resolve; });
    await page.route("**/api/stories/*/feedback", async route => {
      const request = route.request();
      expect(request.url()).toContain("/api/stories/4559/feedback");
      expect(request.method()).toBe("POST");
      expect(request.headers()["x-achim-device"]).toBeTruthy();
      reports.push(request.postDataJSON());
      if (reports.length === 1) {
        await waiting;
        await route.fulfill({ status: 503, body: "" });
      } else await route.fulfill({ status: 204 });
    });
    await page.goto(path === "/" ? path : path + "?date=" + issue + "#news-4559");
    await page.getByRole("button", { name: "오류 신고", exact: true }).click();
    if (path === "/") await page.getByRole("radio", { name: /한미 정상회담/ }).check();
    const field = page.getByLabel(/문제가 된 문장/);
    const text = "시험 환경에서 접수와 입력 보존을 확인합니다.";
    await field.fill(text);
    const submit = page.getByRole("button", { name: "신고 보내기" });
    await expect(submit).toBeEnabled();
    await submit.evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
    await expect.poll(() => reports.length).toBe(1);
    await expect(page.getByText("오류 신고를 접수했습니다.")).toHaveCount(0);
    finish();
    await expect(page.getByText(/접수를 확인하지/)).toBeVisible();
    await expect(field).toHaveValue(text);
    await page.getByRole("button", { name: "다시 시도", exact: true }).click();
    await expect(page.getByText("오류 신고를 접수했습니다.")).toBeVisible();
    expect(reports).toEqual(Array(2).fill({ type: "INCORRECT", detail: text }));
  });
}

test("report failure is described on the field until the reader edits it", async ({ page }) => {
  await serveIssue(page);
  await page.route("**/api/stories/*/feedback", r => r.fulfill({ status: 503 }));
  await page.goto("/briefing/?date=" + issue + "#news-4559");
  await page.getByRole("button", { name: "오류 신고", exact: true }).click();
  const field = page.getByRole("textbox", { name: /문제가 된 문장/ });
  await field.fill("확인 요청");
  await page.getByRole("button", { name: "신고 보내기" }).click();
  const failure = page.getByRole("article").getByRole("alert");
  await expect(failure).toContainText("접수를 확인하지 못했어요");
  await expect(field).toHaveAccessibleDescription(/개인정보.*접수를 확인하지 못했어요/);
  await field.fill("수정한 확인 요청");
  await expect(failure).toHaveCount(0);
  await expect(field).not.toHaveAccessibleDescription(/접수를 확인하지 못했어요/);
  await expect(page.getByRole("button", { name: "신고 보내기" })).toBeEnabled();
});

test("reporting another story returns keyboard focus to the article choices", async ({ page }) => {
  await serveIssue(page);
  await page.route("**/api/stories/*/feedback", r => r.fulfill({ status: 204 }));
  await page.goto("/");
  await page.getByRole("button", { name: "오류 신고", exact: true }).press("Enter");
  await page.getByRole("radio", { name: titles[2] }).check();
  const field = page.getByRole("textbox", { name: /문제가 된 문장/ });
  await field.fill("두 번째 신고 전에 선택을 초기화합니다.");
  await page.getByRole("button", { name: "신고 보내기" }).press("Enter");
  await page.getByRole("button", { name: "다른 기사 신고하기" }).press("Enter");
  await expect(page.getByRole("radio", { name: titles[0] })).toBeFocused();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(field).toHaveValue("");
});

test("keyboard users can close the report with Escape after a failed or successful submission", async ({ page }) => {
  await serveIssue(page);
  let attempts = 0;
  await page.route("**/api/stories/*/feedback", route => route.fulfill({ status: ++attempts === 1 ? 503 : 204 }));
  await page.goto("/briefing/delivery/?date=" + issue + "#news-4559");
  const opener = page.getByRole("button", { name: "오류 신고", exact: true });
  await opener.press("Enter");
  const field = page.getByLabel(/문제가 된 문장/);
  await field.fill("키보드로 신고한 뒤 초점을 확인합니다.");
  await page.getByRole("button", { name: "신고 보내기" }).press("Enter");
  await expect(page.getByText(/접수를 확인하지/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await opener.press("Enter");
  await page.getByRole("button", { name: "다시 시도", exact: true }).press("Enter");
  await expect(page.getByText("오류 신고를 접수했습니다.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(attempts).toBe(2);
});

test("공개되지 않은 발행본과 일시 오류를 구분하고 저장된 기사로 대체하지 않는다", async ({ page }) => {
  let status = 200;
  await page.route("**/api/briefings/*", route => status === 200
    ? route.fulfill({ json: data }) : route.fulfill({ status }));
  for (const path of ["/", "/briefing/", "/briefing/delivery/"]) {
    status = 200;
    const url = path === "/" ? path : path + "?date=" + data.briefingDate;
    await page.goto(url);
    await expect(page.getByText(data.stories[0].title, { exact: true }).first()).toBeVisible();
    status = path === "/" ? 404 : 410;
    await page.reload();
    await expect(page.getByRole("heading", { name: "지금은 공개된 발행본이 없어요" })).toBeVisible();
    await expect(page.getByRole("link", { name: "지난 뉴스 보기", exact: true })).toBeVisible();
    await expect(page.getByText(data.stories[0].title, { exact: true })).toHaveCount(0);
    const retry = page.getByRole("button", { name: path === "/" ? "다시 시도" : "다시 불러오기" });
    status = 503;
    await retry.press("Enter");
    await expect(page.getByRole("heading", { name: /못했어요/ })).toBeVisible();
    await expect(page.getByText(data.stories[0].title, { exact: true })).toHaveCount(0);
    status = 200;
    await retry.click();
    await expect(page.getByText(data.stories[0].title, { exact: true }).first()).toBeVisible();
  }
});

test("unavailable and empty responses expose recovery without demo stories", async ({ page }) => {
  let attempt = 0;
  await page.route("**/api/briefings/today", r => {
    attempt++;
    if (attempt === 1) return r.fulfill({ status: 503, body: "" });
    return r.fulfill({ json: attempt === 2 ? { ...data, stories: [] } : data });
  });
  await page.goto("/");
  await expect(page.locator("#archive").getByRole("alert")).toContainText("뉴스를 불러오지 못했어요.");
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByText("아직 읽을 수 있는 기사가 없어요.")).toBeVisible();
  await expect(page.locator(".front-story")).toHaveCount(0);
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator(".front-story")).toHaveCount(3);
});

test("신고 양식은 공유와 같은 첫 줄을 유지하고 그 아래 기사 폭을 쓴다", async ({ page }) => {
  await serveIssue(page);
  await page.goto("/briefing/?date=" + issue + "&story=4559#news-4559");
  const share = page.getByRole("button", { name: "공유", exact: true });
  await page.getByRole("button", { name: "오류 신고", exact: true }).click();
  const toggle = page.getByRole("button", { name: "신고 양식 닫기" });
  const field = page.getByLabel(/문제가 된 문장/);
  await expect(field).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const textbox = (await field.boundingBox())!;
  const footer = (await page.locator("article[data-story-id] footer").boundingBox())!;
  expect(textbox.width).toBeGreaterThanOrEqual(footer.width - 2);
  expect(Math.abs((await toggle.boundingBox())!.y - (await share.boundingBox())!.y)).toBeLessThan(4);
});

test("기사 신고를 누르면 실패와 완료에 초점이 남고 다른 동작으로 이동한 초점은 지킨다", async ({ page, isMobile }) => {
  await serveIssue(page);
  let attempts = 0;
  let finish!: () => void;
  const waiting = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/stories/*/feedback", async route => {
    attempts++;
    if (attempts === 2) await waiting;
    await route.fulfill({ status: attempts === 3 ? 204 : 503 });
  });
  await page.goto("/briefing/delivery/?date=" + issue + "&story=4559#news-4559");
  const opener = page.getByRole("button", { name: "오류 신고", exact: true });
  await opener.click();
  const text = page.getByLabel(/문제가 된 문장/);
  await text.fill("응답을 기다리다 다른 버튼으로 이동합니다.");
  const send = page.getByRole("button", { name: "신고 보내기" });
  if (isMobile) await send.tap();
  else await send.click();
  const retry = page.getByRole("button", { name: "다시 시도", exact: true });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(page.getByRole("button", { name: "보내는 중" })).toBeDisabled();
  const share = page.getByRole("button", { name: "공유", exact: true });
  await share.focus();
  finish();
  await expect(retry).toBeEnabled();
  await expect(share).toBeFocused();
  if (isMobile) await retry.tap();
  else await retry.click();
  await expect(page.getByRole("status").filter({ hasText: "오류 신고를 접수했습니다." })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});
