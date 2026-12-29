import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = join(process.cwd(), "out");
const port = Number(process.env.PORT ?? 4173);
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json", ".xml": "application/xml; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

const server = createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let candidate = join(root, safePath);
  try {
    if ((await stat(candidate)).isDirectory()) candidate = join(candidate, "index.html");
  } catch {
    candidate = join(root, safePath, "index.html");
  }
  try {
    const body = await readFile(candidate);
    response.writeHead(200, { "Content-Type": contentTypes[extname(candidate)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    response.end(body);
  } catch {
    const page = await readFile(join(root, "404.html")).catch(() => "Not found");
    response.writeHead(404, { "Content-Type": contentTypes[".html"], "Cache-Control": "no-store" });
    response.end(page);
  }
}).listen(port, "127.0.0.1", () => console.log(`Static test server listening on ${port}`));

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
