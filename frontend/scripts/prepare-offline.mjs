import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// A first visit can finish downloading the app before the worker takes control.
// Include only local assets linked by the exported shell. Fonts may be
// requested before the first worker has control of the page.
export function readerAssets(html) {
  const paths = new Set();
  for (const match of html.matchAll(/(?:href|src)="\/(?:[\w.-]+\/)*(_next\/static\/chunks\/[\w.~/-]+\.(?:css|js))"/g)) {
    if (!match[1].split("/").includes("..")) paths.add("./" + match[1]);
  }
  for (const link of html.matchAll(/<link\b[^>]*>/g)) {
    if (!link[0].includes('as="font"')) continue;
    const path = link[0].match(/href="\/(?:[\w.-]+\/)*(_next\/static\/media\/[\w.~\-]+\.woff2)"/)?.[1];
    if (path) paths.add("./" + path);
  }
  return [...paths];
}

export function releaseWorker(source, pages) {
  const files = new Set();
  const revision = createHash("sha256").update(source);
  for (const html of pages) {
    revision.update(html);
    const paths = readerAssets(html);
    if (!paths.some(path => path.endsWith(".js")) || !paths.some(path => path.endsWith(".css"))) {
      throw new Error("Missing reader assets");
    }
    for (const path of paths) files.add(path);
  }
  const marker = "const READER_ASSETS = [];";
  const cache = /const CACHE = "achim-gyeol-[a-z0-9-]+";/;
  if (!source.includes(marker) || !cache.test(source)) throw new Error("Missing offline manifest marker");
  return source.replace(marker, "const READER_ASSETS = " + JSON.stringify([...files].sort()) + ";")
    .replace(cache, 'const CACHE = "achim-gyeol-' + revision.digest("hex").slice(0, 16) + '";');
}

export async function prepareOffline(dir) {
  const routes = ["", "briefing", "briefing/delivery", "archive", "preferences", "trust"];
  const source = await readFile("public/sw.js", "utf8");
  const pages = await Promise.all(routes.map(route => readFile(join(dir, route, "index.html"), "utf8")));
  await writeFile(join(dir, "sw.js"), releaseWorker(source, pages));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await prepareOffline(process.argv[2] || "out");
}
