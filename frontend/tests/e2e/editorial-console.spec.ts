import { expect, test, type Page } from "@playwright/test";

// All admin calls are intercepted locally, including the write paths.
const date = "2026-12-30";
const revision = "a".repeat(64);
const article = {
  id: 4587, order: 1, category: "TECH", qualityScore: 90, verificationStatus: "VERIFIED",
  editorialState: "AUTO_APPROVED", claims: 2, sources: 6, whyItMatters: "",
  title: "청와대, 주요 정보통신 기반시설 시스템 전환 2031년으로 단축",
  summary: "청와대는 주요 정보통신 기반시설의 시스템 전환 일정을 2035년에서 2031년으로 단축하겠다고 밝혔다.",
};
const values: Record<string, unknown> = {
  "editorial/queue": { editionId: 107, briefingDate: date, state: "AUTO_APPROVED", revision, stories: [article] },
  "editorial/metrics": {
    activeSubscriptions: 3, recentFailed: 1, recentDelivered: 1, uniqueReaders30d: 0, returningReaders30d: 0,
    loyalReaders7d: 0, loyalReaders14d: 0, loyalReaders30d: 0, averageActiveDays30d: 0, opens30d: 0, completed30d: 0, sourceOpens30d: 0,
  },
  "editorial/audits": [],
  "editorial/deliveries": [],
  "briefings/status": {
    date, coverageReady: false, productionReady: true, stories: 1, categories: 1, activeSubscriptions: 3,
    minimumStories: 10, minimumCategories: 5, blockReasons: [], generationJob: { state: "COMPLETED" },
  },
  "briefings/delivery-status": {
    date, newsReady: true, targetDevices: 3, providerAccepted: 1, failed: 1, pending: 1, retryableFailed: 0,
  },
};

async function studio(page: Page) {
  const server = { deny: false, offline: false, noIssue: false, failedWrite: false, otherStory: false,
    requests: 0, writes: [] as { path: string; data: unknown }[] };
  await page.clock.setFixedTime(new Date(date + "T07:31:00+09:00"));
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.split("/api/admin/")[1];
    if (!path) return route.fulfill({ status: 404 });
    server.requests++;
    if (server.deny || !req.headers()["x-briefing-admin-token"]) return route.fulfill({ status: 403 });
    if (req.method() !== "GET") {
      server.writes.push({ path, data: req.postDataJSON() });
      if (server.failedWrite) return route.fulfill({ status: 409 });
      if (server.otherStory) return route.fulfill({ json: { ...article, id: article.id + 1, editorialState: "HELD" } });
      if (path === "briefings/dispatch-confirmed") return route.fulfill({ json: {
        status: "COMPLETED", delivered: 1, failed: 1, dueSubscriptions: 2, activeSubscriptions: 3,
      } });
      if (path === "briefings/generate") return route.fulfill({ status: 202, json: { state: "RUNNING", briefingDate: date } });
      return route.fulfill({ json: { id: article.id, storyId: article.id } });
    }
    if (server.offline) return route.fulfill({ status: 503 });
    if (server.noIssue && path === "editorial/queue") return route.fulfill({ status: 404 });
    if (server.noIssue && path === "briefings/status") return route.fulfill({ json: {
      date: null, activeSubscriptions: 3, productionReady: false, stories: 0, categories: 0,
      generationJob: { state: "IDLE" }, blockReasons: ["오늘 브리핑이 없습니다"],
    } });
    return path in values ? route.fulfill({ json: values[path] }) : route.fulfill({ status: 404 });
  });
  await page.goto("/studio/");
  await expect(page.getByLabel("관리자 토큰")).toBeVisible();
  expect(server.requests).toBe(0);
  return server;
}

async function connect(page: Page) {
  const credential = page.getByLabel("관리자 토큰");
  await credential.fill(crypto.randomUUID());
  await credential.press("Enter");
  await expect(page.getByRole("button", { name: "연결 해제" })).toBeVisible();
}


test("편집실은 스크립트가 준비되기 전 토큰 입력과 전송을 막는다", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/static/**/*.js*", async route => { await gate; await route.continue(); });
  await page.goto("/studio/", { waitUntil: "commit" });
  const token = page.getByLabel("관리자 토큰");
  try {
    await expect(token).toBeVisible();
    await expect(token).toBeDisabled({ timeout: 1500 });
    await expect(page.locator(".ops-login button")).toBeDisabled();
  } finally { release(); }
  await expect(token).toBeEditable();
});

test("편집실은 입력에 필요한 크기와 대비를 지키고 빈 토큰으로 요청하지 않는다", async ({ page }) => {
  const server = await studio(page);
  const submit = page.locator(".ops-login button");
  const size = await submit.evaluate(element => {
    const css = getComputedStyle(element);
    const luminance = (value: string) => {
      const [r, g, b] = value.match(/\d+/g)!.map(Number).map(channel => channel / 255)
        .map(n => n <= 0.04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const luminances = [luminance(css.color), luminance(css.backgroundColor)];
    return { contrast: (Math.max(...luminances) + .05) / (Math.min(...luminances) + .05),
      font: parseFloat(css.fontSize), height: element.getBoundingClientRect().height };
  });
  expect(size.contrast).toBeGreaterThanOrEqual(4.5);
  expect(size.height).toBeGreaterThanOrEqual(44);
  expect(size.font).toBeGreaterThanOrEqual(16);
  await submit.click();
  await expect(page.getByLabel("관리자 토큰")).toBeFocused();
  expect(server.requests).toBe(0);
});

test("편집실 실제 발송에는 취소 가능한 확인과 발행본이 필요하며 접수와 실패를 구분한다", async ({ page }) => {
  const server = await studio(page);
  await connect(page);
  const open = page.getByRole("button", { name: "정기 알림 발송", exact: true });
  await expect(open).toBeVisible();
  await expect(page.getByRole("button", { name: "실패 건 재시도" })).toBeDisabled();
  await open.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(date);
  await expect(dialog).toContainText("3대");
  await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "실제 발송 요청" })).toBeFocused({ timeout: 1500 });
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  expect(server.writes).toHaveLength(0);
  await open.click();
  await dialog.getByRole("button", { name: "실제 발송 요청" }).click();
  await expect(page.getByRole("status").filter({ hasText: "제공자 접수 1건" })).toContainText("실패 1건");
  expect(server.writes).toEqual([{ path: "briefings/dispatch-confirmed", data: {
    expectedBriefingDate: date, expectedEditionId: 107, expectedActiveSubscriptions: 3, expectedStoryIds: [article.id], expectedRevision: revision,
  } }]);
  await page.getByRole("button", { name: "연결 해제" }).click();
  await expect(page.getByLabel("관리자 토큰")).toHaveValue("");
  await expect(page.getByText(article.title)).toHaveCount(0);
});

test("연결이 끊긴 뒤 편집실은 오래된 정보로 발송하지 않고 인증 거부 시 비공개 정보를 닫는다", async ({ page }) => {
  const server = await studio(page);
  await connect(page);
  await expect(page.getByText(article.title)).toBeVisible();
  server.offline = true;
  await page.getByRole("button", { name: "새로고침" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("다시");
  await expect(page.getByRole("button", { name: "정기 알림 발송", exact: true })).toBeDisabled();
  server.offline = false;
  server.deny = true;
  await page.getByRole("button", { name: "새로고침" }).click();
  await expect(page.getByLabel("관리자 토큰")).toBeVisible();
  await expect(page.getByText(article.title)).toHaveCount(0);
  await expect(page.locator("main [role=alert]")).toContainText("토큰");
  expect(server.writes).toHaveLength(0);
});

test("편집실은 판이 없는 첫날에도 생성 요청의 실제 상태를 알려준다", async ({ page }) => {
  const server = await studio(page);
  server.noIssue = true;
  await connect(page);
  await expect(page.getByText("아직 발행본이 없어요.")).toBeVisible();
  await page.getByRole("button", { name: "오늘 뉴스 생성" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "생성 요청" }).click();
  await expect(page.getByRole("status").filter({ hasText: "생성 중" })).toBeVisible();
  expect(server.writes.map(r => r.path)).toEqual(["briefings/generate"]);
});

test("수동 정기 발송은 한국 시각 발송 구간에만 선택할 수 있다", async ({ page }) => {
  const server = await studio(page);
  await page.clock.setFixedTime(new Date(date + "T07:29:59+09:00"));
  await connect(page);
  const send = page.getByRole("button", { name: "정기 알림 발송", exact: true });
  await expect(send).toBeDisabled({ timeout: 1500 });
  await page.clock.setFixedTime(new Date(date + "T07:30:00+09:00"));
  await page.getByRole("button", { name: "새로고침" }).click();
  await expect(send).toBeEnabled();
  await send.click();
  await page.clock.setFixedTime(new Date(date + "T08:00:00+09:00"));
  await page.getByRole("button", { name: "실제 발송 요청" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("다시 조회");
  expect(server.writes).toHaveLength(0);
});

test("다른 기사에 대한 응답을 받으면 성공 안내와 중복 저장 요청을 막는다", async ({ page }) => {
  const server = await studio(page);
  await connect(page);
  await page.getByRole("button", { name: /청와대/ }).click();
  const dialog = page.getByRole("dialog");
  server.otherStory = true;
  const save = dialog.getByRole("button", { name: "보류", exact: true });
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("다시 요청하기 전에", { timeout: 1500 });
  await expect(save).toBeDisabled();
  await expect(page.getByText("기사 상태를 저장했어요.")).toHaveCount(0);
  expect(server.writes).toHaveLength(1);
});

test("편집실의 정정은 이전 요약을 함께 보내고 충돌 시 작성 내용을 보존한다", async ({ page }) => {
  const server = await studio(page);
  await connect(page);
  await page.getByRole("button", { name: /청와대/ }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "정정 작성" }).click();
  const text = drawer.getByLabel("정정할 요약");
  const next = article.summary + " 정부는 시스템 장애가 발생해도 필수 서비스를 계속 이용할 수 있도록 대체 수단 확보와 긴급 복구 체계 마련에 힘쓰고 있다고 밝혔다.";
  await text.fill(next);
  await drawer.getByLabel("정정 이유").fill("뒤 문장 누락");
  server.failedWrite = true;
  await drawer.getByRole("button", { name: "정정 발행" }).click();
  await expect(drawer.getByRole("alert")).toContainText("다시");
  await expect(text).toHaveValue(next);
  expect(server.writes[0].path).toBe("editorial/stories/4587/corrections");
  expect(server.writes[0].data).toMatchObject({ afterText: next, expectedBefore: article.summary, reason: "뒤 문장 누락" });
});

test("최종 승인은 검토한 기사 버전을 포함하고 충돌 시 다시 확인하도록 안내한다", async ({ page }) => {
  const server = await studio(page);
  await connect(page);
  await page.getByRole("button", { name: "최종 승인", exact: true }).click();
  server.failedWrite = true;
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "최종 승인", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("다시");
  expect(server.writes[0].data).toMatchObject({ expectedRevision: revision, expectedState: "AUTO_APPROVED" });
});

test("보류된 공개 기사는 정정 사유를 남겨야 하며 정정 기록이 곧 공개를 뜻하지 않는다", async ({ page }) => {
  const server = await studio(page);
  await page.route("**/api/admin/editorial/queue", route => route.fulfill({ json: {
    editionId: 107, briefingDate: date, state: "HELD", revision,
    stories: [{ ...article, editorialState: "HELD", publiclyReadable: false, requiresCorrection: true,
      draftEvidence: [{ statement: article.summary, sources: [
        { publisher: "검증 원문", url: "https://first.example/story" }, { publisher: "관련 원문", url: "https://second.example/story" },
      ] }],
    }],
  } }));
  await connect(page);
  await page.getByRole("button", { name: /청와대/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toHaveCount(0, { timeout: 2500 });
  await dialog.getByText(/검증 당시 근거 문장/).click();
  await expect(dialog.getByRole("link", { name: "검증 원문" })).toHaveAttribute("href", "https://first.example/story");
  await expect(dialog.getByRole("button", { name: /쓰기/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "정정 작성" }).click();
  await expect(dialog).toContainText("보류");
  await dialog.getByLabel("정정할 요약").fill(article.summary + " (시험)");
  await dialog.getByLabel("정정 이유").fill("보류 중인 기사 정정 시험");
  server.failedWrite = true;
  await dialog.getByRole("button", { name: "정정 기록 저장" }).click();
  await expect(dialog.getByRole("alert")).toContainText("다시");
  expect(server.writes[0].data).toMatchObject({ expectedRevision: revision, expectedBefore: article.summary });
});

test("검증한 초안은 직접 근거를 확인할 수 있고 임의로 바꾼 숫자에 이전 승인을 물려주지 않는다", async ({ page }) => {
  const server = await studio(page);
  const sentence = article.summary;
  await page.route("**/api/admin/editorial/queue", route => route.fulfill({ json: {
    editionId: 107, briefingDate: date, state: "REVIEW", revision, stories: [{
      ...article, publiclyReadable: false, requiresCorrection: false, editorialState: "REVIEW",
      draftEvidence: [{ statement: sentence, sources: [
        { publisher: "시험 출처 1", url: "https://first.example/1" }, { publisher: "B", url: "https://second.example/2" },
      ] }],
    }],
  } }));
  await connect(page);
  await page.getByRole("button", { name: /청와대/ }).click();
  const dialog = page.getByRole("dialog");
  const title = dialog.getByRole("textbox", { name: "제목", exact: true });
  const approve = dialog.getByRole("button", { name: "저장 후 승인" });
  await title.fill(article.title.replace("2031", "2041"));
  await expect(approve).toBeDisabled({ timeout: 1500 });
  await expect(dialog).toContainText("근거 문장");
  const proof = dialog.locator("details summary");
  await proof.press("Enter");
  await expect(dialog.getByRole("link", { name: "시험 출처 1" })).toHaveAttribute("href", "https://first.example/1");
  for (const source of await dialog.getByRole("link").all()) {
    const box = (await source.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await dialog.getByRole("button", { name: "제목에 쓰기", exact: true }).click();
  await expect(title).toHaveValue(sentence);
  await expect(approve).toBeEnabled();
  server.failedWrite = true;
  await approve.click();
  await expect(dialog.getByRole("alert")).toContainText("다시");
  expect(server.writes).toHaveLength(1);
  expect(server.writes[0].data).toMatchObject({ update: { expectedRevision: revision, title: sentence } });
});

test("실패한 기기 재시도에도 검토한 발행본 버전을 함께 보낸다", async ({ page }) => {
  const server = await studio(page);
  await page.route("**/api/admin/briefings/delivery-status", route => route.fulfill({ json: {
    date, newsReady: true, targetDevices: 3, providerAccepted: 1, failed: 1, pending: 1, retryableFailed: 1,
  } }));
  await connect(page);
  await page.getByRole("button", { name: "실패 건 재시도" }).click();
  server.failedWrite = true;
  await page.getByRole("button", { name: "실제 재전송 요청" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("다시");
  expect(server.writes).toEqual([{ path: "briefings/retry-failed/107", data: { expectedRevision: revision } }]);
});
