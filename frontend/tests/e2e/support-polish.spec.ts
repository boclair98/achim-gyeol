import { expect, test, type Page } from "@playwright/test";

// Public December 29 edition. Keep a neighbouring edition to test a two-column archive.
const edition = {
  briefingDate: "2026-12-29", dateLabel: "12월 29일 화요일", lead: "12월 28일 보도 중 5개 분야의 주요 뉴스 9건을 골랐습니다.",
  readMinutes: 12, verifiedCount: 3, storyCount: 9, categories: ["국제", "테크", "금융", "정책", "사회"],
  headlines: ["미국, 쿠바 공습…미 증시 선물 하락", "금융위, 인터넷뱅킹·카드결제부터 양자내성암호 전환 추진", "교보증권 해킹으로 고객·임직원 992명 개인정보 유출"],
  headlineIds: [4571, 4575, 4572],
};

async function openArchive(page: Page) {
  await page.route("**/api/**", route => route.fulfill({ json: new URL(route.request().url()).pathname === "/api/briefings"
    ? [edition, { ...edition, briefingDate: "2026-12-28", dateLabel: "12월 28일 월요일", readMinutes: 0,
      headlines: ["중수청, 5개 국가핵심기관 해킹 사건 수사 착수"], headlineIds: [4560] }]
    : { items: [] } }));
  await page.goto("/archive/");
  await expect(page.getByRole("article")).toHaveCount(2);
}

test("archive preview keeps both actions in place and the next tab reaches the newly shown title", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openArchive(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [first, second] = await page.getByRole("article").all();
  const toggle = first.getByRole("button", { name: "제목 2건 더 보기" });
  const neighbour = second.getByRole("link", { name: /전체/ });
  const top = await toggle.evaluate(node => node.getBoundingClientRect().top);
  const adjacentTop = await neighbour.evaluate(node => node.getBoundingClientRect().top);
  await toggle.press("Enter");
  const collapse = first.getByRole("button", { name: "미리보기 접기" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  expect.soft(await collapse.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  expect.soft(await neighbour.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(adjacentTop, 0);
  await page.keyboard.press("Tab");
  await expect(first.getByRole("link", { name: edition.headlines[1] })).toBeFocused();
  await expect(first).toContainText("약 12분");
  await expect(second).not.toContainText("0분");
});

test("archive reset and the empty saved view return focus to a clean search field", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openArchive(page);
  const field = page.getByRole("searchbox");
  await field.fill("찾는 기사가 없는 경우");
  await page.getByRole("button", { name: "필터 초기화" }).press("Enter");
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await page.getByRole("button", { name: "저장함" }).press("Enter");
  await expect(page.getByRole("status")).toContainText("날짜 옆");
  await page.getByRole("button", { name: "전체 보기" }).press("Enter");
  await expect(field).toBeFocused();
  await expect(page.getByRole("article")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("archive search, date and category stay legible with doubled text on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openArchive(page);
  const controls = page.getByRole("search");
  await controls.evaluate(search => {
    const nodes = [search.parentElement!, search, ...search.querySelectorAll("*")];
    const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
    nodes.forEach((node, index) => (node as HTMLElement).style.fontSize = sizes[index] * 2 + "px");
  });
  for (const field of [controls.getByRole("searchbox"), controls.getByLabel("발행일"), controls.getByRole("combobox")]) {
    const widthInEm = await field.evaluate(node => node.clientWidth / parseFloat(getComputedStyle(node).fontSize));
    expect(widthInEm).toBeGreaterThanOrEqual(8);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("choose a single topic from all ten without losing digest size or notification consent", async ({ page }) => {
  const writes: unknown[] = [];
  await page.route("**/api/**", route => {
    if (new URL(route.request().url()).pathname !== "/api/reader/preferences") return route.fulfill({ json: {} });
    if (route.request().method() === "GET") return route.fulfill({ json: {
      categories: "정책,경제,금융,사회,국제,테크,생활,문화,스포츠,e스포츠", digestSize: "deep", consent: false,
    } });
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { categories: "사회", digestSize: "deep", consent: false } });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/preferences/");
  const reading = page.getByRole("region", { name: "읽기 설정" });
  const save = reading.getByRole("button", { name: "설정 저장", exact: true });
  await expect(save).toBeEnabled();
  const guidance = reading.locator(".digest-options span, .preference-summary small");
  await expect(guidance).toHaveCount(4);
  const sizes = await guidance.evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const clear = reading.getByRole("button", { name: "전체 해제" });
  await expect(clear).toBeVisible();
  expect(await clear.evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await clear.press("Enter");
  const all = reading.getByRole("button", { name: "전체 선택" });
  await expect(all).toBeFocused();
  await expect(save).toBeDisabled();
  await expect(save).toHaveAccessibleDescription(/하나 이상/);
  await all.press("Enter");
  await expect(reading).toContainText("10개 선택");
  await clear.press("Enter");
  await reading.getByRole("button", { name: "사회", exact: true }).press("Enter");
  await expect(reading).toContainText("1개 선택");
  await expect(save).toBeEnabled();
  expect(writes).toEqual([]);
  await save.press("Enter");
  await expect(reading.getByRole("status")).toContainText("저장했습니다");
  expect(writes).toEqual([{ categories: ["사회"], digestSize: "deep" }]);
});
