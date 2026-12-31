import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { prepareOffline, readerAssets, releaseWorker } from "../scripts/prepare-offline.mjs";
import { socialCard } from "../lib/page-metadata.ts";

test("오프라인 리더는 같은 배포의 스크립트와 스타일만 한 번 저장한다", () => {
  const html = [
    '<link rel="stylesheet" href="/_next/static/chunks/main~1.css">',
    '<link rel="preload" href="/_next/static/chunks/reader.js">',
    '<script src="/_next/static/chunks/reader.js"></script>',
    '<script src="/morning/_next/static/chunks/vendors/base.js"></script>',
    '<link href="/_next/static/media/local.woff2">',
    '<img src="https://images.example/news.jpg">',
    '<script src="https://other.example/_next/static/chunks/another.js"></script>',
    '<link href="/api/reader/preferences">',
    '<script src="/_next/static/chunks/../secret.js"></script>',
    '<script src="/_next/static/chunks/script.js?device=1"></script>',
  ].join("");
  assert.deepEqual(readerAssets(html), [
    "./_next/static/chunks/main~1.css", "./_next/static/chunks/reader.js", "./_next/static/chunks/vendors/base.js",
  ]);
});

const workerScript = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://reader.example";

test("열어 본 적 없는 지난 뉴스와 설정도 저장한 HTML에 맞는 동작과 한글 글꼴을 갖춘다", async t => {
  const dir = await mkdtemp(join(tmpdir(), "achim-offline-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "sw.js"), workerScript);
  for (const path of ["", "briefing", "briefing/delivery", "archive", "preferences", "trust"]) {
    await mkdir(join(dir, path), { recursive: true });
    const stem = path.replace("/", "-") || "home";
    await writeFile(join(dir, path, "index.html"), [
      '<link rel="preload" as="font" href="/_next/static/media/local.woff2">',
      '<script src="/_next/static/chunks/' + stem + '.js"></script>',
      '<link rel="stylesheet" href="/_next/static/chunks/' + stem + '.css">',
    ].join(""));
  }
  await prepareOffline(dir);
  const source = await readFile(join(dir, "sw.js"), "utf8");
  for (const page of ["archive", "preferences", "trust"]) {
    assert.ok(source.includes("/chunks/" + page + ".js"), page);
    assert.ok(source.includes("/chunks/" + page + ".css"), page);
  }
  assert.equal(source.match(/media\/local\.woff2/g)?.length, 1);
});

test("열어 둔 이전 버전 탭에 새 워커를 강제로 적용하지 않는다", async () => {
  let installation;
  let forced = 0;
  vm.runInNewContext(workerScript, {
    caches: { open: async () => ({ addAll: async () => {} }) },
    self: {
      registration: { scope: origin + "/", active: { scriptURL: origin + "/sw.js?v=16" } },
      skipWaiting: () => { forced++; },
      addEventListener: (name, handle) => {
        if (name === "install") handle({ waitUntil: pending => { installation = pending; } });
      },
    },
  });
  await installation;
  assert.equal(forced, 0);
});

test("오프라인 캐시는 리더 HTML뿐 아니라 워커 코드만 바뀌어도 교체된다", () => {
  const pages = ['<script src="/_next/static/chunks/reader.js"></script><link href="/_next/static/chunks/layout.css">'];
  const name = source => source.match(/const CACHE = "(achim-gyeol-[a-z0-9-]+)";/)?.[1];
  const built = releaseWorker(workerScript, pages);
  assert.deepEqual(releaseWorker(workerScript, pages), built);
  assert.ok(name(built));
  assert.notEqual(name(built), name(workerScript));
  assert.notEqual(name(built), name(releaseWorker(workerScript + "\n// Worker update", pages)));
  assert.notEqual(name(built), name(releaseWorker(workerScript, [pages[0] + "<title>뉴스</title>"])));
  assert.ok(built.includes("./_next/static/chunks/reader.js"));
  assert.throws(() => releaseWorker(workerScript, ["<title>미완성</title>"]));
});

// Dispatch fetches through the actual worker. Each origin can have multiple
// Cache Storage buckets and an earlier build can still exist during activation.
function reader(scope = origin + "/") {
  const handlers = new Map();
  const key = request => new URL(request.url ?? request, scope).href;
  const active = new Map();
  const previous = new Map();
  const cache = {
    addAll: async paths => paths.forEach(path => active.set(key(path), new Response(path))),
    put: async (request, value) => active.set(key(request), value),
    match: async request => active.get(key(request))?.clone(),
    delete: async request => active.delete(key(request)),
  };
  let activeName;
  const caches = {
    open: async name => { activeName ??= name; return cache; },
    match: async (request, { cacheName } = {}) => {
      if (cacheName && cacheName !== activeName) return;
      const url = key(request);
      if (!cacheName && previous.has(url)) return previous.get(url).clone();
      return active.get(url)?.clone();
    },
  };
  let server;
  vm.runInNewContext(workerScript, {
    URL, Response, Headers, caches,
    fetch: async () => {
      if (!server) throw new Error("Offline");
      return server;
    },
    self: {
      registration: { scope }, location: { origin }, skipWaiting() {},
      addEventListener: (name, callback) => handlers.set(name, callback),
    },
  });
  async function dispatch(type, request) {
    let result;
    const tasks = [];
    handlers.get(type)({
      request, respondWith: promise => { result = promise; }, waitUntil: task => tasks.push(task),
    });
    await Promise.all(tasks);
    return result;
  }
  const installed = dispatch("install");
  async function load(path, { response, headers, mode = "navigate", destination = "document", credentials = "same-origin" } = {}) {
    await installed;
    server = response;
    return dispatch("fetch", { url: key(path), method: "GET", mode, destination, credentials, headers: new Headers(headers) });
  }
  return { load, previous, active };
}

test("새 지면의 제호와 설치 아이콘은 이전 캐시와 구분하고 오프라인에서도 연다", async () => {
  const version = new URL(socialCard.url).search;
  assert.match(version, /^\?v=\w+$/);
  const { load } = reader(origin + "/morning/");
  for (const asset of ["mail-icon.svg", "received-horizon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"]) {
    const image = await load(asset + version, { mode: "no-cors", destination: "image" });
    assert.ok(image.ok, asset);
  }
});

test("연결이 끊겨도 이전 기사 주소는 홈 대신 해당 뉴스 화면을 연다", async () => {
  for (const prefix of ["/", "/morning/"]) {
    const { load } = reader(origin + prefix);
    for (const route of ["briefing", "briefing/delivery"]) {
      for (const suffix of ["", "/index.html", "/"]) {
        const page = await load(route + suffix + "?date=2026-12-25&story=4559");
        assert.equal(await page.text(), "./" + route + "/");
      }
    }
  }
});

test("오프라인 문서는 같은 출처의 이전 버전과 섞지 않는다", async () => {
  const { load, previous } = reader();
  previous.set(origin + "/briefing/", new Response("old script references"));
  assert.equal(await (await load("briefing/")).text(), "./briefing/");
});

test("일시적인 게이트웨이 오류에는 저장된 리더와 자산으로 복구하고 정상 응답을 우선한다", async () => {
  const { load } = reader();
  const path = "briefing/delivery/?date=2026-12-25";
  const script = { mode: "cors", destination: "script" };
  await load("chunk.js", { ...script, response: new Response("saved") });
  const unavailable = () => new Response("unavailable", { status: 503 });
  assert.equal(await (await load(path, { response: unavailable() })).text(), "./briefing/delivery/");
  assert.equal(await (await load("chunk.js", { ...script, response: unavailable() })).text(), "saved");
  assert.equal((await load("missing.js", { ...script, response: unavailable() })).status, 503);
  assert.equal((await load("unknown", { response: unavailable() })).status, 503);
  assert.equal((await load("unknown", { response: new Response(null, { status: 404 }) })).status, 404);
  assert.equal((await load("unknown")).ok, false);
  assert.equal((await load("/api/briefings/today")).ok, false);
  assert.equal(await (await load("/?subscribe=1")).text(), "./");
  assert.equal((await load(path, { response: new Response(null, { status: 404 }) })).status, 404);
  assert.equal(await (await load(path, { response: new Response("fresh") })).text(), "fresh");
});

// Public title and ID from 2026-12-25. A reduced response is enough to
// exercise the worker without contacting the live publication service.
const date = "2026-12-25";
const article = { id: 4559, category: "국제", title: "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의" };
const edition = {
  id: 25, personalized: false, productionReady: true, briefingDate: date, dateLabel: "12월 25일 금요일",
  stories: [{ ...article, summary: article.title, sources: [] }],
};
const today = "/api/briefings/today";
const dated = "/api/briefings/" + date;
const publicApi = { mode: "cors", destination: "" };

test("지난 뉴스의 잘못된 응답은 오프라인에서 읽을 수 있는 마지막 목록을 덮지 않는다", async () => {
  const { load } = reader();
  const archive = "/api/briefings";
  const entry = {
    briefingDate: date, dateLabel: edition.dateLabel, lead: article.title, categories: [article.category],
    headlines: [article.title], storyCount: 1, readMinutes: 1, verifiedCount: 1,
  };
  const older = { ...entry, briefingDate: "2026-12-24" };
  const publish = list => load(archive, { ...publicApi, response: Response.json(list) });
  await publish([entry, older]);
  for (const invalid of [
    [{ ...entry, headlines: [null] }], [{ ...entry, categories: [false] }],
    [{ ...entry, dateLabel: null }], [{ ...entry, lead: null }],
    [{ ...entry, readMinutes: -1 }], [{ ...entry, verifiedCount: 0.5 }], [{ ...entry, storyCount: "1" }],
    [older, entry], [entry, entry], [entry, { ...older, briefingDate: "2026-02-30" }],
    Array.from({ length: 31 }, (_, i) => ({ ...entry, briefingDate: "2026-12-" + String(31 - i).padStart(2, "0") })),
  ]) {
    assert.deepEqual(await (await publish(invalid)).json(), invalid);
    const cached = await load(archive, publicApi);
    assert.equal(cached.headers.get("X-Achim-Offline"), "1");
    assert.deepEqual(await cached.json(), [entry, older]);
  }
  await publish([]);
  assert.deepEqual(await (await load(archive, publicApi)).json(), []);
});

test("공개 중단 후 도착한 이전 요청은 워커가 지운 발행본을 되살리지 않는다", async () => {
  const { load } = reader();
  await load(today, { ...publicApi, response: Response.json(edition) });
  const pending = Promise.withResolvers();
  const older = load(today, { ...publicApi, response: pending.promise });
  await new Promise(setImmediate);
  await load(dated, { ...publicApi, response: new Response(null, { status: 410 }) });
  pending.resolve(Response.json(edition));
  await older;
  for (const url of [today, dated]) assert.equal((await load(url, publicApi)).ok, false);
  await load(today, { ...publicApi, response: Response.json(edition) });
  assert.equal((await load(dated, publicApi)).headers.get("X-Achim-Offline"), "1");
});

test("공개가 철회된 날짜는 최신판과 날짜별 저장본에서 함께 지우고 다른 날짜는 보존한다", async () => {
  for (const [path, status, headers] of [[dated, 404], [today, 410], [dated, 410, { "X-Achim-Device": "test-device" }]]) {
    const { load } = reader();
    const other = "/api/briefings/2026-12-24";
    for (const url of [dated, today]) await load(url, { ...publicApi, response: Response.json(edition) });
    await load(other, { ...publicApi, response: Response.json({ ...edition, briefingDate: "2026-12-24" }) });
    const withdrawn = await load(path, { ...publicApi, headers, response: new Response(null, { status }) });
    assert.equal(withdrawn.status, status);
    for (const url of [today, dated]) assert.equal((await load(url, publicApi)).ok, false, url);
    assert.equal((await load(other, publicApi)).headers.get("X-Achim-Offline"), "1");
  }
});

test("기기 요청이 실패하면 오래된 공개판으로 기기의 저장본을 가리지 않는다", async () => {
  const { load, active } = reader();
  const path = "/api/briefings/today";
  const api = { mode: "cors", destination: "" };
  const headers = { "X-Achim-Device": "00000000-0000-0000-0000-000000000001" };
  const response = Response.json({ ...edition, briefingDate: "2026-12-24" });
  const since = Date.now();
  await load(path, { ...api, response });
  await load(path, { ...api, headers, response: Response.json({ personalized: true, briefingDate: "2026-12-25" }) });
  assert.equal(active.get(origin + path).headers.has("X-Achim-Offline"), false);
  const saved = await load(path, api);
  assert.equal(saved.headers.get("X-Achim-Offline"), "1");
  const savedAt = Number(saved.headers.get("X-Achim-Saved-At"));
  assert.ok(savedAt >= since && savedAt <= Date.now());
  assert.equal((await load(path, api)).headers.get("X-Achim-Saved-At"), String(savedAt));
  assert.equal((await saved.json()).briefingDate, "2026-12-24");
  assert.equal((await load(path, { ...api, response: new Response(null, { status: 503 }) })).status, 503);
  await assert.rejects(load(path, { ...api, headers }), /Offline/);
});

test("공개판은 같은 날짜의 마지막 정상 응답만 저장하고 미리보기·훼손·개인화 응답과 분리한다", async () => {
  const { load } = reader();
  const updated = { ...edition, coreStoryIds: [article.id] };
  for (const path of [today, dated]) await load(path, { ...publicApi, response: Response.json(edition) });
  await load(today, { ...publicApi, response: Response.json(updated) });
  assert.deepEqual(await (await load(dated, publicApi)).json(), updated);
  await load(dated, { ...publicApi, response: Response.json(edition) });
  assert.deepEqual(await (await load(today, publicApi)).json(), edition);
  for (const invalid of [
    { ...updated, briefingDate: "2026-12-24" }, { ...updated, briefingDate: "2026-02-30" },
    { ...updated, stories: [] }, { ...updated, productionReady: false },
    { ...updated, stories: [...edition.stories, ...edition.stories] },
    { ...updated, coverageDate: "2026-02-30" }, { ...updated, coreStoryIds: "4559" },
    { ...updated, stories: [{ ...edition.stories[0], corrections: [null] }] },
    { ...updated, stories: [{ ...edition.stories[0], viewerInterest: "INTERESTED" }] },
    { ...updated, stories: [{ ...edition.stories[0], oneLineSummary: {} }] },
    { ...updated, personalized: true },
  ]) await load(dated, { ...publicApi, response: Response.json(invalid) });
  await load(dated, { ...publicApi, response: Response.json(updated, { headers: { "Cache-Control": "private" } }) });
  const preview = { ...publicApi, credentials: "omit" };
  await load(dated, { ...preview, response: Response.json(updated) });
  await assert.rejects(load(dated, preview), /Offline/);
  for (const path of [today, dated]) assert.deepEqual(await (await load(path, publicApi)).json(), edition);
});

test("설정과 개인화 응답, 인증한 요청은 공용 캐시에 보관하지 않는다", async () => {
  const { load, active } = reader();
  const api = { mode: "cors", destination: "" };
  const path = "/api/briefings/2026-12-25";
  await load("/api/reader/preferences", { ...api, response: Response.json({}) });
  assert.equal(active.has(origin + "/api/reader/preferences"), false);
  await load(path, { ...api, response: Response.json({ personalized: true }) });
  assert.equal(active.has(origin + path), false);
  for (const name of ["X-Achim-Device", "X-Coders-User", "Authorization"]) {
    await load(path, { ...api, headers: { [name]: "fixture" }, response: Response.json({ personalized: false }) });
    assert.equal(active.has(origin + path), false, name);
  }
});
