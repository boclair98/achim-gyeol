import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { readerAssets } from "../scripts/prepare-offline.mjs";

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
  async function load(path, { response, headers, mode = "navigate", destination = "document" } = {}) {
    await installed;
    server = response;
    return dispatch("fetch", { url: key(path), method: "GET", mode, destination, headers: new Headers(headers) });
  }
  return { load, previous, active };
}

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
  assert.equal((await load(path, { response: new Response(null, { status: 404 }) })).status, 404);
  assert.equal(await (await load(path, { response: new Response("fresh") })).text(), "fresh");
});

test("기기 요청이 실패하면 오래된 공개판으로 기기의 저장본을 가리지 않는다", async () => {
  const { load, active } = reader();
  const path = "/api/briefings/today";
  const api = { mode: "cors", destination: "" };
  const headers = { "X-Achim-Device": "00000000-0000-0000-0000-000000000001" };
  const response = Response.json({ personalized: false, briefingDate: "2026-12-24" });
  await load(path, { ...api, response });
  await load(path, { ...api, headers, response: Response.json({ personalized: true, briefingDate: "2026-12-25" }) });
  assert.equal(active.get(origin + path).headers.has("X-Achim-Offline"), false);
  const saved = await load(path, api);
  assert.equal(saved.headers.get("X-Achim-Offline"), "1");
  assert.equal((await saved.json()).briefingDate, "2026-12-24");
  assert.equal((await load(path, { ...api, response: new Response(null, { status: 503 }) })).status, 503);
  await assert.rejects(load(path, { ...api, headers }), /Offline/);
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
