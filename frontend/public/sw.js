// The export replaces this development name with a digest of the worker and reader pages.
const CACHE = "achim-gyeol-dev";
const READER_ASSETS = [];
const RECEIVED_EDITION = "./briefing/delivery/";
const mastheadAsset = file => `./${file}?v=2`;
const SHELL = [
  "./", "./briefing/", RECEIVED_EDITION, "./archive/", "./preferences/", "./trust/",
  "./manifest.webmanifest",
  ...["mail-icon.svg", "received-horizon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"].map(mastheadAsset),
];
// Let the browser activate updates after the previous clients close. Older
// readers reload on controllerchange, which would discard a pending report.
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE)
  .then(cache => cache.addAll([...SHELL, ...READER_ASSETS]))));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("achim-gyeol-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));

const ARCHIVE = "/api/briefings";
const TODAY = ARCHIVE + "/today";

function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

// Match fetchArchive's first-page contract before replacing its offline copy.
function validArchive(data) {
  const strings = items => Array.isArray(items) && items.every(item => typeof item === "string");
  return Array.isArray(data) && data.length <= 30 && data.every((entry, index) =>
    validDate(entry?.briefingDate) && (index === 0 || entry.briefingDate < data[index - 1].briefingDate)
    && typeof entry.dateLabel === "string" && typeof entry.lead === "string"
    && strings(entry.categories) && strings(entry.headlines)
    && [entry.readMinutes, entry.verifiedCount, entry.storyCount].every(n => Number.isSafeInteger(n) && n >= 0));
}

// Only anonymous, published articles belong in Cache Storage. The reader
// independently checks the full payload, including older device copies.
function publicIssue(data) {
  if (data?.productionReady !== true || data.personalized !== false || !validDate(data.briefingDate)
      || (data.coverageDate != null && !validDate(data.coverageDate))
      || (data.coreStoryIds != null && !Array.isArray(data.coreStoryIds))
      || !Number.isSafeInteger(data.id) || typeof data.dateLabel !== "string"
      || !Array.isArray(data.stories) || !data.stories.length) return false;
  if (new Set(data.stories.map(story => story?.id)).size !== data.stories.length) return false;
  const optionalText = value => value == null || typeof value === "string";
  const sources = items => Array.isArray(items) && items.every(source =>
    typeof source?.publisher === "string" && typeof source.url === "string" && optionalText(source.publishedAt));
  const optional = (items, valid) => items == null || (Array.isArray(items) && items.every(valid));
  return data.stories.every(story => story?.viewerInterest == null && Number.isSafeInteger(story?.id)
    && typeof story.title === "string" && typeof story.summary === "string"
    && typeof story.category === "string" && sources(story.sources)
    && [story.oneLineSummary, story.whyItMatters, story.whatToWatch, story.uncertainty,
      story.backgroundContext, story.plainExplanation, story.imageUrl, story.imagePublisher].every(optionalText)
    && optional(story.corrections, item => typeof item?.reason === "string" && typeof item.correctedAt === "string"
      && optional(item.changes, change => typeof change === "string"))
    && optional(story.claims, claim => typeof claim?.statement === "string" && sources(claim.sources)
      && (claim.reviewFigures === undefined || (Array.isArray(claim.reviewFigures)
        && claim.reviewFigures.every(figure => typeof figure === "string" && figure.trim())))));
}

// A personal read can withdraw a public copy while an earlier anonymous
// request is still waiting for its body. Order cache mutations, not fetches.
let publicRevision = 0;
let pendingCacheWrite = Promise.resolve();
function updatePublicCache(write) {
  pendingCacheWrite = pendingCacheWrite.then(write).catch(() => undefined);
  return pendingCacheWrite;
}

async function savePublicResponse(path, copy, revision) {
  if (/\b(private|no-store)\b/i.test(copy.headers.get("Cache-Control")) || copy.headers.has("X-Achim-Offline")) return;
  const data = await copy.clone().json();
  const cache = await caches.open(CACHE);
  const headers = new Headers(copy.headers);
  headers.set("X-Achim-Saved-At", String(Date.now()));
  // The Fetch API has already decoded the response body.
  headers.delete("Content-Encoding");
  headers.delete("Content-Length");
  const saved = new Response(copy.body, { headers });
  return updatePublicCache(async () => {
    if (revision !== publicRevision) return;
    if (path === ARCHIVE) {
      if (validArchive(data)) await cache.put(path, saved);
      return;
    }
    if (!publicIssue(data)) return;
    const dated = ARCHIVE + "/" + data.briefingDate;
    if (path !== TODAY && path !== dated) return;
    const latest = path !== TODAY && await cache.match(TODAY);
    if (path === TODAY || (latest && (await latest.json()).briefingDate === data.briefingDate)) {
      await cache.put(TODAY, saved.clone());
    }
    await cache.put(dated, saved);
  });
}

// A published issue may be reached by date and by /today. A withdrawal
// applies to both, including headlines in the saved archive index.
async function forgetIssue(path) {
  const cache = await caches.open(CACHE);
  const latest = await cache.match(TODAY);
  const date = latest && (await latest.json()).briefingDate;
  const keys = new Set([path, ARCHIVE]);
  if (path === TODAY && date) keys.add(ARCHIVE + "/" + date);
  if (path === ARCHIVE + "/" + date) keys.add(TODAY);
  await Promise.all([...keys].map(key => cache.delete(key, { ignoreVary: true })));
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const isApi = url.pathname.startsWith("/api/");
  const isPublicBriefingApi = /^\/api\/briefings(?:\/(?:today|\d{4}-\d{2}-\d{2}))?$/.test(url.pathname) && !url.search;

  // Mail previews request an anonymous, network-only copy.
  if (isApi && event.request.credentials === "omit") {
    event.respondWith(fetch(event.request));
    return;
  }

  const revision = publicRevision;
  const network = fetch(event.request).then(async response => {
    if (isPublicBriefingApi && (response.status === 404 || response.status === 410)) {
      publicRevision++;
      await updatePublicCache(() => forgetIssue(url.pathname));
    }
    return response;
  });

  // Device requests can invalidate a withdrawn issue, but must never
  // store personalized data or fall back to an old public response.
  if (isApi && (!isPublicBriefingApi || ["X-Achim-Device", "X-Coders-User", "Authorization"]
    .some(name => event.request.headers.has(name)))) {
    event.respondWith(network);
    return;
  }

  // Only public, non-personalized data belongs in the shared cache. The
  // reader has its own last-edition fallback for personalized responses.
  const navigation = event.request.mode === "navigate";
  const cacheable = isApi || (!url.search && (navigation || ["style", "script", "font", "image"].includes(event.request.destination)));
  if (cacheable) {
    event.waitUntil(network.then(async response => {
      if (!response.ok || response.status === 206 || response.headers.get("Vary") === "*") return;
      const copy = response.clone();
      if (isApi) return savePublicResponse(url.pathname, copy, revision);
      await (await caches.open(CACHE)).put(event.request, copy);
    }).catch(() => undefined));
  }
  async function recover(unavailable) {
    const cached = await caches.match(event.request, { cacheName: CACHE });
    // An offline briefing is readable, but is not a fresh publication check.
    if (cached && isApi && isPublicBriefingApi) {
      const headers = new Headers(cached.headers);
      headers.set("X-Achim-Offline", "1");
      return new Response(cached.body, { status: cached.status, headers });
    }
    if (cached) return cached;
    if (navigation) {
      // Offline, the server cannot redirect old /briefing or /index.html
      // links. Keep the original date and story in the browser address.
      const pathname = url.pathname.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
      const page = SHELL.find(path => path.endsWith("/") && new URL(path, self.registration.scope).pathname === pathname);
      if (page) {
        const shell = await caches.match(page, { cacheName: CACHE });
        if (shell) return shell;
      }
    }
    return unavailable || Response.error();
  }
  event.respondWith(network.then(
    response => !isApi && (navigation || cacheable) && response.status >= 500 ? recover(response) : response,
    () => recover(),
  ));
});
self.addEventListener("push", (event) => {
  const data = event.data?.json() ?? { title: "아침결", body: "발행한 뉴스와 근거를 확인하세요." };
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, icon: mastheadAsset("icon-192.png"), badge: mastheadAsset("mail-icon.svg"),
    tag: data.tag || "achim-gyeol-daily", renotify: true,
    data: { url: data.url || new URL(RECEIVED_EDITION, self.registration.scope).href },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || RECEIVED_EDITION, self.registration.scope).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find(client => client.url === target);
    if (existing) {
      try { return await existing.focus(); } catch { /* The window may have closed. */ }
    }
    return clients.openWindow(target);
  }));
});
