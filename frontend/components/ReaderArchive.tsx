"use client";

import Link from "next/link";
import { ArrowRight, Bookmark, ChevronDown, Clock3, Search } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import {
  ArchiveConnectionError, commitSavedDays, fetchArchive, mergeSavedDays, readSavedDays, recentArchiveHits,
  returnKey, savedDaysKey, searchArchive, takeArchivePosition,
  type ArchiveFilters, type ArchivePosition, type EditionPreview, type SearchHit,
} from "@/lib/archive";
import { editionReadingTime, storyHref } from "@/lib/edition";
import { lastLiveBriefingKey, lastReceivedEditionKey, savedTimeLabel } from "@/lib/daily-letter";
import { defaultReaderPreferences } from "@/lib/experience";
import { restoreRow } from "@/lib/restore-row";
import styles from "./ReaderArchive.module.css";

const readError = "이 기기에 저장한 브리핑을 확인하지 못했어요. 지난 뉴스는 계속 읽을 수 있어요.";
const writeError = "이번 화면에만 반영했어요. 기기 저장소를 허용한 뒤 다시 저장해 주세요.";
// WebKit can skip ordinary links when tabbing between archive buttons.
// Explicit zero keeps story, edition and preview links in document order.
const archiveLinkProps = { tabIndex: 0, prefetch: false } as const;
const initial: ArchiveFilters = { query: "", date: "", category: "", savedOnly: false };
const dayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "short" });
const dayLabel = (date: string) => dayFormat.format(new Date(date));

export function ReaderArchive() {
  const [filters, setFilters] = useState(initial);
  const [saved, setSaved] = useState<string[]>([]);
  const [storageNotice, setStorageNotice] = useState("");
  const [position, setPosition] = useState<ArchivePosition | null>();
  const savedRef = useRef<string[]>([]);
  const changes = useRef(new Map<string, boolean>());
  const lastBookmark = useRef<HTMLButtonElement | null>(null);
  const savedToggle = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);

  function showSaved(days: string[]) {
    savedRef.current = days;
    setSaved(days);
  }

  const refreshSaved = useEffectEvent((clear = false) => {
    if (clear) changes.current.clear();
    try {
      const days = mergeSavedDays(readSavedDays(), changes.current);
      const selectedRemoved = filters.date && savedRef.current.includes(filters.date) && !days.includes(filters.date);
      if (filters.savedOnly) {
        const active = document.activeElement;
        const focusedDay = active?.closest("#archive-results article")?.querySelector("time")?.dateTime;
        const losesDatePicker = active?.matches('[aria-label="발행일"]') && Boolean(days.length) !== Boolean(savedRef.current.length);
        if ((focusedDay && (!days.includes(focusedDay) || selectedRemoved)) || losesDatePicker) savedToggle.current?.focus();
        if (selectedRemoved) change({ date: "" });
      }
      showSaved(days);
      if (!changes.current.size) setStorageNotice("");
    } catch { setStorageNotice(changes.current.size ? writeError : readError); }
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const restore = takeArchivePosition();
      if (restore) setFilters(restore.filters);
      setPosition(restore ?? null);
      refreshSaved();
    }, 0);
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === savedDaysKey) refreshSaved(event.newValue === null);
    };
    const resume = (event: PageTransitionEvent) => { if (event.persisted) refreshSaved(); };
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", resume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", resume);
    };
  }, []);

  async function persistSaved(retry = false) {
    try {
      const next = await commitSavedDays(changes.current);
      changes.current.clear();
      showSaved(next);
      setStorageNotice("");
      if (retry) (lastBookmark.current?.isConnected ? lastBookmark.current : savedToggle.current)?.focus();
    } catch {
      showSaved(mergeSavedDays(savedRef.current, changes.current));
      setStorageNotice(writeError);
    }
  }

  function toggleSaved(date: string, button: HTMLButtonElement) {
    const save = !savedRef.current.includes(date);
    if (!save && filters.savedOnly && filters.date === date) {
      // Clearing the date remounts the results and may also remove the date picker.
      savedToggle.current?.focus();
      change({ date: "" });
    }
    changes.current.set(date, save);
    lastBookmark.current = button;
    void persistSaved();
  }

  function change(update: Partial<ArchiveFilters>) {
    setPosition(null);
    setFilters(current => ({ ...current, ...update }));
  }

  const searching = Boolean(filters.query.trim() || filters.date || filters.category);
  const filtered = searching || filters.savedOnly;
  function reset() {
    change(initial);
    // Both reset controls disappear when the last filter is removed.
    searchField.current?.focus();
  }
  return <div className={styles.archive}>
    <header className={styles.heading}>
      <h1>지난 뉴스</h1>
      {filtered && <button type="button" onClick={reset}>필터 초기화</button>}
    </header>
    <div className={styles.tools} role="search" aria-label="지난 뉴스">
      <label className={styles.search}>
        <Search size={19} aria-hidden="true" />
        <input ref={searchField} aria-label="전체 기사 제목 검색" type="search" maxLength={300} value={filters.query}
          onChange={event => change({ query: event.target.value })} placeholder="전체 기사 제목 검색" />
      </label>
      <button ref={savedToggle} className={styles.saved} type="button" aria-pressed={filters.savedOnly}
        onClick={() => change({ savedOnly: !filters.savedOnly })}>
        <Bookmark size={16} aria-hidden="true" fill={filters.savedOnly ? "currentColor" : "none"} />저장함
      </button>
      {filters.savedOnly && saved.length > 0 ? <select className={styles.date}
        aria-label="발행일" value={filters.date} onChange={event => change({ date: event.target.value })}>
        <option value="">저장한 날짜</option>
        {filters.date && !saved.includes(filters.date) && <option value={filters.date}>{filters.date}</option>}
        {saved.map(date => <option key={date} value={date}>{date}</option>)}
      </select> : <label className={styles.date}>
        <span>발행일</span>
        <input aria-label="발행일" type="date" value={filters.date} onChange={event => change({ date: event.target.value })} />
      </label>}
      <select aria-label="분야" value={filters.category} onChange={event => change({ category: event.target.value })}>
        <option value="">전체 분야</option>
        {defaultReaderPreferences.categories.map(item => <option key={item}>{item}</option>)}
      </select>
    </div>
    {storageNotice && <div className={"archive-storage-notice " + styles.notice} role="status">
      <span>{storageNotice}</span>
      {storageNotice === writeError && <button type="button" onClick={() => void persistSaved(true)}>다시 저장</button>}
    </div>}
    {position !== undefined && <ArchiveResults key={JSON.stringify([filters.query.trim(), filters.category, filters.date])}
      filters={filters} searching={searching} saved={saved} toggleSaved={toggleSaved} position={position} reset={reset} />}
  </div>;
}

type ResultsProps = {
  filters: ArchiveFilters;
  searching: boolean;
  saved: string[];
  position: ArchivePosition | null;
  toggleSaved: (date: string, button: HTMLButtonElement) => void;
  reset: () => void;
};

type ArchiveRow = EditionPreview | SearchHit;
const dateOf = (row: ArchiveRow) => "briefingDate" in row ? row.briefingDate : row.id;

function ArchiveResults({ filters, searching, saved, position, toggleSaved, reset }: ResultsProps) {
  const [rows, setRows] = useState<ArchiveRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "snapshot" | "device">("loading");
  const [request, setRequest] = useState<{ cursor?: string }>({});
  const [next, setNext] = useState<string>();
  const [expanded, setExpanded] = useState<string[]>(position?.expanded ?? []);
  const [snapshotAt, setSnapshotAt] = useState<number>();
  const pageCount = useRef(0);
  const restore = useRef(position);
  const focusIndex = useRef<number | null>(null);
  const results = useRef<HTMLElement>(null);
  const { date, category, savedOnly } = filters;
  const query = filters.query.trim();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timeout = 0;
    let unmounted = false;
    const timer = window.setTimeout(async () => {
      timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const result = searching
          ? await searchArchive(signal, { query, date, category, savedOnly: false }, request.cursor)
          : await fetchArchive(signal, request.cursor);
        if (signal.aborted) return;
        if ("offline" in result && result.offline) {
          // A cached index is only a list of titles. Prefer the issues
          // that can actually be opened, including titles outside the preview.
          const recent = recentArchiveHits({ query, date, category });
          setRows(recent.length ? recent : result.editions);
          setNext(undefined);
          pageCount.current = 1;
          setSnapshotAt(result.savedAt);
          setStatus(recent.length ? "device" : "snapshot");
          return;
        }
        const items = "items" in result ? result.items : result.editions;
        pageCount.current++;
        setRows(current => {
          const seen = new Set(current.map(row => row.id));
          return [...current, ...items.filter(row => !seen.has(row.id))];
        });
        setNext(result.next ?? undefined);
        if (result.next && restore.current && pageCount.current < restore.current.pages) {
          setRequest({ cursor: result.next });
        } else setStatus("ready");
      } catch (error) {
        if (unmounted) return;
        if (!request.cursor && error instanceof ArchiveConnectionError) {
          const recent = recentArchiveHits({ query, date, category });
          if (recent.length || searching) {
            pageCount.current = 1;
            setRows(recent);
            setStatus("device");
            return;
          }
        }
        setStatus("error");
      } finally { clearTimeout(timeout); }
    }, query && !request.cursor && !restore.current ? 260 : 0);
    return () => { unmounted = true; clearTimeout(timer); clearTimeout(timeout); controller.abort(); };
  }, [request, query, date, category, searching]);

  useEffect(() => {
    if (status !== "device") return;
    const update = (event: StorageEvent | PageTransitionEvent) => {
      if ("key" in event && event.key && event.key !== lastLiveBriefingKey && event.key !== lastReceivedEditionKey) return;
      setRows(recentArchiveHits({ query, date, category }));
    };
    window.addEventListener("storage", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener("pageshow", update);
    };
  }, [status, query, date, category]);

  // Finish the previous page's focus work before a newly rendered button can
  // be activated. A deferred effect could consume the next page's focus index.
  useLayoutEffect(() => {
    if (status === "loading") return;
    const index = focusIndex.current;
    focusIndex.current = null;
    const section = results.current;
    if (index !== null && section && document.activeElement === document.body) {
      // Use rendered rows: a page can start with several unsaved dates.
      const rows = section.querySelectorAll<HTMLElement>("article");
      const action = section.querySelector<HTMLButtonElement>(":scope > button, :scope > [role] button");
      const target = status === "error" ? action : rows[index] ?? action ?? rows[rows.length - 1];
      target?.focus();
    }
    if (status === "error") return;
    const old = restore.current;
    restore.current = null;
    if (old) {
      const link = document.getElementById(old.target);
      if (link) {
        link.focus({ preventScroll: true });
        return restoreRow(link, old.top, "archive-results");
      }
    }
  }, [status, saved]);

  function remember(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const item = event.currentTarget;
    const state: ArchivePosition = {
      target: item.id, top: item.getBoundingClientRect().top, pages: pageCount.current, filters, expanded,
    };
    try { sessionStorage.setItem(returnKey, JSON.stringify(state)); } catch { /* Navigation still works. */ }
  }

  function load(cursor?: string) {
    focusIndex.current = cursor ? visible.length : 0;
    if (!cursor) {
      pageCount.current = 0;
      setRows([]);
      setNext(undefined);
    }
    setStatus("loading");
    setRequest({ cursor });
  }
  function saveButton(day: string) {
    const selected = saved.includes(day);
    const label = Number(day.slice(5, 7)) + "월 " + Number(day.slice(8)) + "일";
    return <button className={styles.bookmark} type="button" aria-label={label + (selected ? " 저장 해제" : " 저장")}
      title={dayLabel(day) + (selected ? " 브리핑 전체 저장 해제" : " 브리핑 전체 저장")}
      aria-pressed={selected} onClick={event => {
        if (savedOnly && selected && !date) {
          const index = visible.findIndex(row => dateOf(row) === day);
          const remaining = visible.filter(row => dateOf(row) !== day).length;
          focusIndex.current = remaining ? Math.min(index, remaining - 1) : 0;
        }
        toggleSaved(day, event.currentTarget);
      }}>
      <Bookmark size={20} fill={selected ? "currentColor" : "none"} aria-hidden="true" />
    </button>;
  }

  const visible = savedOnly ? rows.filter(row => saved.includes(dateOf(row))) : rows;
  const deviceDates = status === "device" ? new Set(visible.map(dateOf)) : null;
  const first = visible[0];
  const savedAt = deviceDates?.size === 1 && first && "briefingDate" in first ? first.savedAt
    : status === "snapshot" ? snapshotAt : undefined;
  const filtered = searching || savedOnly;
  const hasMore = Boolean(next && (!savedOnly || saved.length));
  return <section ref={results} id="archive-results" aria-label={searching || status === "device" ? "검색된 기사" : "날짜별 브리핑"} aria-busy={status === "loading"}>
    {(status === "snapshot" || status === "device") && <div className={styles.notice} role="status">
      <div>{status === "snapshot" ? "이 기기에 저장된 목록이에요. 기사와 정정 내용은 연결한 뒤 확인해 주세요."
        : visible.length ? "이 기기에서 읽을 수 있는 기사만 보여 드려요. 전체 검색과 정정 확인은 연결이 필요해요."
        : "이 기기에 남은 기사 중에는 일치하는 제목이 없어요. 전체 검색은 연결이 필요해요."}
        {savedAt && <div>{savedTimeLabel(savedAt)}</div>}
      </div>
      <button type="button" onClick={() => load()}>다시 연결</button>
    </div>}
    {filtered && status === "ready" && !!visible.length && <p className={styles.resultCount} aria-live="polite">
      {savedOnly && "저장한 브리핑 · "}{searching ? "기사 " : "발행일 "}{visible.length}{searching ? "건" : "개"}{hasMore && " 표시 중"}
    </p>}
    <div className={styles.list}>
      {visible.map((row, index) => {
        const day = dateOf(row);
        const open = expanded.includes(day);
        if ("briefingDate" in row) return <article key={row.id} id={"archive-row-" + row.id} tabIndex={-1} className={styles.row}>
          <div className={styles.meta}><time dateTime={day}>{dayLabel(day)}</time><span>{row.category}</span>{saveButton(day)}</div>
          {deviceDates && deviceDates.size > 1 && row.savedAt && (!index || dateOf(visible[index - 1]) !== day)
            && <div className={styles.meta}>{savedTimeLabel(row.savedAt)}</div>}
          <h2><Link {...archiveLinkProps} id={"archive-story-" + row.id} onClick={remember} href={storyHref(day, row.id)}>{row.title}</Link></h2>
        </article>;

        const editionLink = "/briefing/?date=" + day;
        const duration = editionReadingTime(row.readMinutes);
        const title = (index: number) => {
          const id = row.headlineIds?.[index];
          return id ? <Link {...archiveLinkProps} id={"archive-story-" + id} onClick={remember} href={storyHref(day, id)}>{row.headlines[index]}</Link>
            : row.headlines[index];
        };
        return <article key={day} id={"archive-row-" + day} tabIndex={-1} className={styles.row} data-edition={day}>
          <div className={styles.meta}>
            <time dateTime={day}>{dayLabel(day)}</time>
            {duration && <span className={styles.duration}>
              <Clock3 size={14} aria-hidden="true" />{duration}
            </span>}
            {saveButton(day)}
          </div>
          <h2>{title(0) || row.lead}</h2>
          <div className={styles.actions}>
            <Link {...archiveLinkProps} id={"archive-read-" + day} href={editionLink} onClick={remember}>
              전체 {row.storyCount}건 읽기<ArrowRight size={16} aria-hidden="true" />
            </Link>
            {row.headlines.length > 1 && <button type="button" aria-expanded={open}
              aria-controls={"archive-preview-" + day} onClick={() => setExpanded(current =>
                open ? current.filter(value => value !== day) : [...current, day])}>
              {open ? "미리보기 접기" : "제목 " + (row.headlines.length - 1) + "건 더 보기"}
              <ChevronDown size={16} aria-hidden="true" />
            </button>}
          </div>
          {row.headlines.length > 1 && <div id={"archive-preview-" + day} hidden={!open} className={styles.preview}>
            {row.headlines.slice(1).map((_, i) => <div key={i}>{title(i + 1)}</div>)}
          </div>}
        </article>;
      })}
    </div>
    {status === "loading" && <p className={styles.message} role="status">{searching ? "기사 제목을 찾고 있어요." : "지난 뉴스를 불러오고 있어요."}</p>}
    {status === "error" && <div className={styles.message} role="alert">
      {request.cursor ? "이전 발행분을 불러오지 못했어요." : "지난 뉴스를 불러오지 못했어요."} 연결을 확인해 주세요.
      <button type="button" onClick={() => load(request.cursor)}>{request.cursor ? "이전 발행분 다시 시도" : "다시 시도"}</button>
    </div>}
    {status === "ready" && !visible.length && <p className={styles.message} role="status">
      {hasMore && savedOnly && !date ? "불러온 기사 중에는 일치하는 저장본이 없어요. 저장한 날짜를 선택하거나 이전 발행분을 확인해 주세요."
        : hasMore ? "불러온 날짜에 해당하는 결과가 없어요. 이전 발행분에서도 찾아보세요."
        : !filtered ? "아직 발행된 브리핑이 없습니다."
        : searching ? "조건에 맞는 기사가 없습니다."
        : "조건에 맞는 브리핑이 없습니다."}
      {savedOnly && !saved.length && <span>날짜 옆 책갈피를 누르면 그날의 뉴스를 저장함에서 다시 볼 수 있어요.</span>}
      {filtered && <button type="button" onClick={reset}>전체 보기</button>}
    </p>}
    {status === "ready" && hasMore && <button type="button" className={styles.more} onClick={() => load(next)}>
      {searching ? "검색 결과 더 보기" : "이전 발행분 더 보기"}
    </button>}
  </section>;
}
