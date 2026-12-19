import assert from "node:assert/strict";
import test from "node:test";
import { editionNote, notesDecember15, notesDecember18 } from "../lib/newsletter/edition-notes.ts";

const date = "2026-12-18";
const bankSource = {
  url: "https://www.fnnews.com/news/202612172157458522",
  publishedAt: "2026-12-17T13:11Z",
};
const article = {
  title: "금융위, 은행권 해킹 피해에 5대 금융지주 소집",
  verificationStatus: "VERIFIED",
  sources: [{ url: "https://www.ikbc.co.kr/article/view/kbc202612170098" }, bankSource],
};

test("follow-up reporting has its own date and never adds sources to the published story", () => {
  const snapshot = structuredClone(article);
  const note = editionNote(article, date);
  assert.equal(note.asOf, "2026-12-19");
  assert.match(note.lead, /1만 4,175건/);
  assert.match(note.detail, /고객 236명/);
  assert.deepEqual(article, snapshot);
  assert.equal(editionNote(article), undefined);
  assert.equal(editionNote(article, "2026-12-15"), undefined);
  assert.equal(editionNote(article, "2026-12-19"), undefined);
  assert.equal(editionNote({ ...article, title: article.title + " (수정)" }, date), undefined);
  assert.equal(editionNote({ ...article, sources: [{ ...bankSource, url: bankSource.url + "9" }] }, date), undefined);
  assert.equal(editionNote({ ...article, corrections: [{ reason: "정정" }] }, date), undefined);
  for (const verificationStatus of ["SINGLE_SOURCE", "CONFLICTING", "UNKNOWN"]) {
    assert.equal(editionNote({ ...article, verificationStatus }, date), undefined);
  }
});

test("source timestamps must be on the previous calendar day in Seoul", () => {
  const lookup = publishedAt => editionNote({ ...article, sources: [{ ...bankSource, publishedAt }] }, date);
  assert.ok(lookup("2026-12-16T15:00:00Z"));
  assert.ok(lookup("2026-12-17T23:59:59+09:00"));
  for (const invalid of [undefined, "2026-12-17TbadZ", "2026-12-17T00:00", "2026-12-16T14:59:59Z", "2026-12-17T15:00:00Z"]) {
    assert.equal(lookup(invalid), undefined);
  }
});

test("each December 18 story has distinct supporting paragraphs and traceable references", () => {
  assert.equal(new Set(notesDecember18.map(note => note.original)).size, 7);
  for (const note of notesDecember18) {
    const story = {
      title: note.title,
      verificationStatus: "DEVELOPING",
      sources: [{ url: note.original, publishedAt: "2026-12-17T10:00Z" }],
    };
    assert.equal(editionNote(story, date), note);
    const paragraphs = [note.lead, ...note.detail.split("\n\n")];
    assert.ok(paragraphs.length >= 4);
    assert.equal(new Set(paragraphs).size, paragraphs.length);
    assert.ok(new Set(note.links.map(([, url]) => new URL(url).hostname)).size >= 2);
    for (const [label, url] of note.links) {
      assert.ok(label.trim());
      assert.equal(new URL(url).protocol, "https:");
    }
  }
  const previous = notesDecember15[0];
  const earlierStory = {
    ...article,
    title: previous.title,
    sources: [{ url: previous.original, publishedAt: "2026-12-14T10:00Z" }],
  };
  assert.equal(editionNote(earlierStory, "2026-12-15").asOf, "2026-12-15");
  assert.equal(editionNote(earlierStory, date), undefined);
});
