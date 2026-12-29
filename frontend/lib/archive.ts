import { editionStorage, savedTime, validEditionDate } from "./daily-letter";
import type { ArchiveEdition } from "./experience";

export type EditionPreview = ArchiveEdition & { headlineIds?: number[] };
export type SearchHit = { id: number; briefingDate: string; title: string; category: string; savedAt?: number };
export type ArchiveFilters = { query: string; date: string; category: string; savedOnly: boolean };

export const archivePageSize = 30;
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");

export const savedDaysKey = "achim-gyeol-saved-editions";

export function readSavedDays() {
  const raw = localStorage.getItem(savedDaysKey);
  if (!raw) return [];
  let days: unknown;
  try { days = JSON.parse(raw); } catch { return []; }
  return Array.isArray(days) ? days.filter((day): day is string => typeof day === "string" && validEditionDate(day)) : [];
}

export function mergeSavedDays(days: string[], changes: ReadonlyMap<string, boolean>) {
  const merged = new Set(days);
  for (const [day, save] of changes) {
    if (save) merged.add(day);
    else merged.delete(day);
  }
  return Array.from(merged).sort().reverse();
}

// The reader's intent (save/remove) is stable even when two tabs display
// different versions. Read the latest list inside the origin-wide lock.
export function commitSavedDays(changes: ReadonlyMap<string, boolean>) {
  const commit = () => {
    const next = mergeSavedDays(readSavedDays(), changes);
    if (changes.size) localStorage.setItem(savedDaysKey, JSON.stringify(next));
    return next;
  };
  return navigator.locks ? navigator.locks.request(savedDaysKey, commit) : commit();
}

// A failed connection can fall back to prior reads. Server refusals, removals
// and invalid payloads are not a reason to bring a previous result back.
export class ArchiveConnectionError extends Error {}

async function requestArchive(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal }).catch(() => {
    throw new ArchiveConnectionError();
  });
  if (response.status >= 500) throw new ArchiveConnectionError();
  if (!response.ok) throw new Error("Archive unavailable");
  return response;
}

export function recentArchiveHits({ query, date, category }: Omit<ArchiveFilters, "savedOnly">): SearchHit[] {
  // Use the same whitespace-insensitive comparison as the public search.
  const normalize = (text: string) => text.replace(/\s/gu, "").toLowerCase();
  const term = normalize(query);
  return editionStorage().recent().flatMap(([briefingDate, { data, savedAt }]) => {
    if (date && date !== briefingDate) return [];
    return data.stories
      .filter(story => (!category || category === story.category) && normalize(story.title).includes(term))
      .map(({ id, title, category }) => ({ id, title, category, briefingDate, savedAt }));
  });
}

export async function fetchArchive(signal: AbortSignal, beforeDate?: string, limit = archivePageSize) {
  const params = new URLSearchParams();
  if (beforeDate) params.set("beforeDate", beforeDate);
  if (limit !== archivePageSize) params.set("limit", String(limit));
  const endpoint = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "") + "/api/briefings";
  const response = await requestArchive(params.size ? endpoint + "?" + params : endpoint, signal);
  const data: unknown = await response.json();
  if (!Array.isArray(data) || data.length > limit) throw new Error("Invalid archive page");

  const editions: EditionPreview[] = [];
  let cursor = beforeDate;
  for (const entry of data) {
    if (!entry || typeof entry.briefingDate !== "string" || !validEditionDate(entry.briefingDate)
      || (cursor && entry.briefingDate >= cursor)
      || typeof entry.dateLabel !== "string" || typeof entry.lead !== "string"
      || !isStrings(entry.categories) || !isStrings(entry.headlines)
      || ![entry.readMinutes, entry.verifiedCount, entry.storyCount].every(Number.isSafeInteger)
      || entry.readMinutes < 0 || entry.verifiedCount < 0 || entry.storyCount < 0) {
      throw new Error("Invalid archive entry");
    }
    cursor = entry.briefingDate;
    if (!entry.storyCount) continue;
    editions.push({
      id: entry.briefingDate,
      date: entry.dateLabel.split(" ").slice(0, 2).join(" "),
      weekday: entry.dateLabel.split(" ").slice(2).join(" "),
      lead: entry.lead,
      categories: [...new Set<string>(entry.categories)],
      readMinutes: entry.readMinutes,
      verified: entry.verifiedCount,
      storyCount: entry.storyCount,
      headlines: entry.headlines,
      headlineIds: Array.isArray(entry.headlineIds) && entry.headlineIds.length === entry.headlines.length &&
        entry.headlineIds.every((id: unknown) => Number.isSafeInteger(id) && Number(id) > 0)
        ? entry.headlineIds : undefined,
    });
  }
  return {
    editions, next: data.length === limit ? cursor : undefined,
    offline: response.headers.get("X-Achim-Offline") === "1",
    savedAt: savedTime(Number(response.headers.get("X-Achim-Saved-At"))),
  };
}

export async function searchArchive(signal: AbortSignal, filters: ArchiveFilters, cursor?: string) {
  const params = new URLSearchParams({ limit: String(archivePageSize) });
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.date) params.set("date", filters.date);
  if (filters.category) params.set("category", filters.category);
  if (cursor) params.set("cursor", cursor);
  const endpoint = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "") + "/api/briefings/search?";
  const response = await requestArchive(endpoint + params, signal);
  const data = await response.json();
  // Spring omits null properties. A final page can have either no key or
  // an explicit null, but never an empty or repeated non-null cursor.
  const next = data?.nextCursor ?? null;
  if (!Array.isArray(data?.items) || data.items.length > archivePageSize ||
      (next !== null && (typeof next !== "string" || !next || next === cursor || !data.items.length))) {
    throw new Error("Invalid search page");
  }
  const ids = new Set<number>();
  for (const item of data.items) {
    if (!Number.isSafeInteger(item?.id) || item.id <= 0 || ids.has(item.id) ||
        typeof item.title !== "string" || !item.title.trim() || typeof item.category !== "string" ||
        typeof item.briefingDate !== "string" || !validEditionDate(item.briefingDate)) {
      throw new Error("Invalid search result");
    }
    ids.add(item.id);
  }
  return { items: data.items as SearchHit[], next: next as string | null };
}

export const returnKey = "achim-gyeol-archive-return";
export type ArchivePosition = {
  filters: ArchiveFilters;
  target: string;
  top: number;
  pages: number;
  expanded: string[];
};

export function takeArchivePosition(): ArchivePosition | undefined {
  try {
    const raw = sessionStorage.getItem(returnKey);
    if (!raw) return;
    sessionStorage.removeItem(returnKey);
    const pos = JSON.parse(raw);
    if (typeof pos?.target !== "string" || !pos.target.startsWith("archive-") ||
        !Number.isFinite(pos.top) || !Number.isSafeInteger(pos.pages) || pos.pages < 1 ||
        !isStrings(pos.expanded) || typeof pos.filters?.query !== "string" ||
        typeof pos.filters.category !== "string" || typeof pos.filters.savedOnly !== "boolean" ||
        typeof pos.filters.date !== "string" || (pos.filters.date && !validEditionDate(pos.filters.date))) return;
    return pos;
  } catch { /* Public reading is also available without browser storage. */ }
}
