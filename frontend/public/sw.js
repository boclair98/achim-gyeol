const CACHE = "achim-gyeol-v14";
const READER_ASSETS = [];
const RECEIVED_EDITION = "./briefing/delivery/";
const SHELL = ["./", "./briefing/", RECEIVED_EDITION, "./archive/", "./preferences/", "./trust/", "./manifest.webmanifest", "./mail-icon.svg", "./received-horizon.svg"];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE)
  .then(cache => cache.addAll([...SHELL, ...READER_ASSETS]))
  .then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("achim-gyeol-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const isApi = url.pathname.startsWith("/api/");
  const isPublicBriefingApi = /^\/api\/briefings(?:\/(?:today|\d{4}-\d{2}-\d{2}))?$/.test(url.pathname) && !url.search;

  // Cache keys do not vary by identity. Bypass both reads and writes so
  // a stale public /today cannot hide the reader's own saved edition.
  if (isApi && (!isPublicBriefingApi || ["X-Achim-Device", "X-Coders-User", "Authorization"]
    .some(name => event.request.headers.has(name)))) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Only public, non-personalized data belongs in the shared cache. The
  // reader has its own last-edition fallback for personalized responses.
  const network = fetch(event.request);
  const navigation = event.request.mode === "navigate";
  const cacheable = isApi || (!url.search && (navigation || ["style", "script", "font", "image"].includes(event.request.destination)));
  if (cacheable) {
    event.waitUntil(network.then(async response => {
      if (!response.ok || response.status === 206 || response.headers.get("Vary") === "*") return;
      const copy = response.clone();
      if (isApi && (await copy.clone().json()).personalized) return;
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
      if (page || !unavailable) {
        const shell = await caches.match(page || "./", { cacheName: CACHE });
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
    body: data.body, icon: "./mail-icon.svg", badge: "./mail-icon.svg",
    tag: data.tag || "achim-gyeol-daily", renotify: true,
    data: { url: data.url || new URL(RECEIVED_EDITION, self.registration.scope).href },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || RECEIVED_EDITION, self.registration.scope).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => new URL(client.url).origin === new URL(target).origin);
    if (existing) { await existing.navigate(target); return existing.focus(); }
    return clients.openWindow(target);
  }));
});
