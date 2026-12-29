import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const guides = ["AGENTS.md", "design.md", "FEATURES.md", "DEPLOY.md", "docs/guide-map.md"];

test("the project guides are reachable from README and link to existing repository files", async () => {
  const pending = new Set(["README.md"]);
  for (const source of pending) {
    const markdown = await readFile(join(root, source), "utf8");
    for (const [, href] of markdown.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
      if (/^https?:\/\//.test(href)) continue;
      const path = relative(root, resolve(root, dirname(source), href));
      assert.ok(!path.startsWith(".."), source + " → " + href);
      // Match case on Windows too. Linux CI runs on a case-sensitive filesystem.
      let directory = root;
      for (const part of path.split(sep)) {
        assert.ok((await readdir(directory)).includes(part), source + " → " + href);
        directory = join(directory, part);
      }
      const target = path.split(sep).join("/");
      if (guides.includes(target)) pending.add(target);
    }
  }
  for (const guide of guides) assert.ok(pending.has(guide), "Unlinked guide: " + guide);
});
