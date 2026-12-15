"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarDays, Check, ChevronDown, Mail, RefreshCw } from "lucide-react";
import type { Briefing, Story } from "@/lib/briefing";
import { confirmationLabel, fragmentStoryId, koreaToday, safeNewsUrl, validEditionDate } from "@/lib/daily-letter";
import { composeReceivedReading, storyPreview } from "@/lib/received-reading";
import { editionLeadIndexes } from "@/lib/newsletter/edition-leads.mjs";
import { readReceivedStorage, receivedApiBase, receivedDeviceHeaders, useReceivedEdition, writeReceivedStorage, type ReceivedEditionResult } from "@/lib/use-received-edition";
import { ClaimDetails, ReadingGuide, SourcePublication } from "./StoryNotes";
import styles from "./ReceivedBriefing.module.css";

const contentsId = "received-contents";
const fontKey = "achim-gyeol-reader-font";
const fontOptions = [
  ["small", "가−", "작은 글자"], ["normal", "가", "기본 글자"], ["large", "가+", "큰 글자"],
] as const;
type FontSize = (typeof fontOptions)[number][0];
const storyAnchor = (id: number) => `#news-${id}`;
const rowId = (id: number) => `received-story-${id}`;

export function ReceivedBriefing() {
  const { date, fragment, result, retry } = useReceivedEdition();
  const data = result.data;
  const isReadable = (result.state === "ready" || result.state === "cached") && data;
  const retryFromStatus = useRef(false);
  useEffect(() => {
    if (!isReadable || !retryFromStatus.current) return;
    retryFromStatus.current = false;
    if (document.activeElement === document.body) document.getElementById("received-edition-title")?.focus();
  }, [isReadable]);
  const notice = result.state === "cached" ? "최신 내용을 확인하지 못해 이 기기에 저장된 뉴스레터를 보여드려요."
    : data && !data.productionReady ? "최종 발행본이 아니에요. 지금 읽을 수 있는 기사만 모았어요."
    : !date && data?.briefingDate && data.briefingDate !== koreaToday() ? "가장 최근에 발행한 뉴스레터예요."
    : "";

  return <main className={styles.surface}>
    <div className={styles.sheet} data-reading={!!data?.stories.some(item => item.id === fragmentStoryId(fragment))}>
      <header className={styles.masthead}>
        <Link href="/" className={styles.brand} aria-label="아침결 홈" prefetch={false}>
          <i className={styles.brandMark} aria-hidden="true"><Mail size={15} strokeWidth={2.4} /></i>
          <span>아침결</span>
        </Link>
        <nav className={styles.mastheadLinks} aria-label="브리핑 바로가기">
          <Link href="/archive" prefetch={false}><CalendarDays size={16} aria-hidden="true" />지난 뉴스</Link>
          <Link href="/preferences" prefetch={false}><Bell size={16} aria-hidden="true" />알림 설정</Link>
        </nav>
      </header>
      {isReadable ? <>
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <ReceivedEdition key={data.id} briefing={data} fragment={fragment}
          report={result.state === "ready" && data.productionReady === true && data.briefingDate === koreaToday()} />
      </> : <ReceivedEditionStatus state={result.state} date={date || (result.state === "empty" ? result.data.briefingDate ?? null : null)}
        onRetry={() => { retryFromStatus.current = true; retry(); }} />}
      <footer className={styles.sheetFooter}>
        <p>아침결</p>
        <nav aria-label="뉴스레터 안내">
          <Link href="/trust" prefetch={false}>서비스 원칙</Link>
        </nav>
      </footer>
    </div>
  </main>;
}

export function ReceivedEditionStatus({ state, date, onRetry, heading: Heading = "h1" }: {
  state: ReceivedEditionResult["state"]; date: string | null; onRetry: () => void; heading?: "h1" | "h2";
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const loading = state === "loading";
  const editionDate = date && validEditionDate(date) ? date : null;
  const [year, month, day] = editionDate?.split("-") ?? [];
  const archiveFirst = state === "empty" || state === "invalid";
  const title = loading ? "뉴스레터를 불러오고 있어요"
    : state === "empty" ? "이번 뉴스레터에 기사가 없어요"
    : state === "invalid" ? "발행일 링크를 확인해 주세요"
    : "뉴스레터를 열지 못했어요";
  const description = loading ? ""
    : state === "empty" ? "지난 뉴스에서 다른 날의 기사를 읽어보세요."
    : state === "invalid" ? "링크에 담긴 날짜가 올바르지 않아요. 지난 뉴스에서 발행일을 선택해 주세요."
    : "기사가 있는지 확인하지 못했어요. 다시 불러오거나 지난 뉴스를 살펴보세요.";
  // Explicit native tab order keeps this recovery link reachable on mobile WebKit, too.
  const archive = <Link href="/archive" tabIndex={0} className={archiveFirst ? styles.statusPrimary : styles.statusSecondary} prefetch={false}>
    지난 뉴스 보기 <ArrowRight size={16} aria-hidden="true" />
  </Link>;
  const retry = <button className={archiveFirst ? styles.statusSecondary : styles.statusPrimary} type="button" onClick={() => {
    titleRef.current?.focus({ preventScroll: true });
    onRetry();
  }}><RefreshCw size={16} aria-hidden="true" /> 다시 불러오기</button>;
  return <section className={styles.state} aria-busy={loading}>
    {editionDate && <time dateTime={editionDate} className={styles.statusDate}>{year}년 {Number(month)}월 {Number(day)}일</time>}
    <div role="status"><Heading className={styles.statusTitle} ref={titleRef} tabIndex={-1}>{title}</Heading>
      {description && <p>{description}</p>}
    </div>
    {!loading && <div className={styles.stateActions}>
      {archiveFirst ? archive : retry}
      {state === "empty" ? retry : !archiveFirst ? archive : null}
    </div>}
  </section>;
}

function restoreRow(row: HTMLElement, top: number) {
  const visibleTop = Math.max(0, Math.min(top, window.innerHeight - 48));
  function align() {
    if (document.activeElement !== row) return;
    const delta = row.getBoundingClientRect().top - visibleTop;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
  }
  align();

  // The list remounts on return. A photo or font above this row can finish
  // loading after focus, even when the row itself never changes size.
  const contents = document.getElementById(contentsId);
  if (!contents || typeof ResizeObserver === "undefined") return;
  const controller = new AbortController();
  let frame = 0;
  const observer = new ResizeObserver(() => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(align);
  });
  observer.observe(contents);
  const timeout = window.setTimeout(stop, 2000);
  function stop() {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    controller.abort();
  }
  for (const event of ["pointerdown", "touchstart", "wheel", "keydown", "resize"]) {
    window.addEventListener(event, stop, { signal: controller.signal, passive: true });
  }
  row.addEventListener("blur", stop, { signal: controller.signal });
  return stop;
}

function ReceivedEdition({ briefing, fragment, report }: { briefing: Briefing; fragment: string; report: boolean }) {
  const { id, stories, dateLabel, briefingDate } = briefing;
  const requested = fragmentStoryId(fragment);
  const position = requested === null ? -1 : stories.findIndex(item => item.id === requested);
  const story = stories[position];
  const selectedId = story?.id ?? null;
  const opener = useRef<{ id: string; top: number } | null>(null);
  const lastArticle = useRef<number | null>(null);
  const readKey = `achim-gyeol-read-${id}`;
  const [read, setRead] = useState(() => loadReadIds(readKey, stories));
  const [requestedCategory, setCategory] = useState("");
  const categoryCounts = new Map<string, number>();
  for (const item of stories) {
    const name = item.category.trim() || "기타";
    categoryCounts.set(name, (categoryCounts.get(name) ?? 0) + 1);
  }
  const category = categoryCounts.size > 1 && categoryCounts.has(requestedCategory) ? requestedCategory : "";
  const inSection = (item: Story) => !category || (item.category.trim() || "기타") === category;
  const sectionStories = category ? stories.filter(inSection) : stories;
  const editionLeads = editionLeadIndexes(stories);
  const readRef = useRef(read);
  const [font, setFont] = useState<FontSize>(() => {
    const saved = readReceivedStorage(fontKey);
    return saved === "small" || saved === "large" ? saved : "normal";
  });
  const nextUnread = sectionStories.find(item => !read.has(item.id));
  const openedInSection = category ? sectionStories.filter(item => read.has(item.id)).length : read.size;

  useEffect(() => {
    if (report) void reportReaderEvent("BRIEFING_OPEN", id);
  }, [report, id]);

  useEffect(() => {
    // WebKit can coalesce several hash changes into a single paint. Remember
    // each opened article before a later navigation can cancel the focus work.
    const previous = lastArticle.current;
    lastArticle.current = selectedId;
    if (selectedId !== null && !readRef.current.has(selectedId)) {
      const next = new Set(readRef.current).add(selectedId);
      readRef.current = next;
      writeReceivedStorage(readKey, JSON.stringify([...next]));
      if (report) {
        void reportReaderEvent("CARD_VIEW", id, selectedId);
        if (next.size === stories.length) void reportReaderEvent("COMPLETE", id);
      }
    }
    let stopRestoring: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      setRead(readRef.current);
      if (selectedId !== null && selectedId !== previous) {
        window.scrollTo({ top: 0, behavior: "instant" });
        document.getElementById(`news-${selectedId}`)?.focus({ preventScroll: true });
      } else if (selectedId === null && (previous !== null || fragment === `#${contentsId}`)) {
        const origin = opener.current;
        const row = (origin && document.getElementById(origin.id)) ??
          (previous !== null ? document.getElementById(rowId(previous)) : null);
        const target = row ?? document.getElementById(contentsId);
        target?.focus({ preventScroll: true });
        if (row && origin?.id === row.id) {
          stopRestoring = restoreRow(row, origin.top);
        } else {
          target?.scrollIntoView({ block: row ? "center" : "start", behavior: "instant" });
        }
        opener.current = null;
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      stopRestoring?.();
    };
  }, [selectedId, fragment, readKey, report, id, stories.length]);

  function rememberOpener(event: MouseEvent<HTMLAnchorElement>, id: number) {
    if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      opener.current = { id: event.currentTarget.id || rowId(id), top: event.currentTarget.getBoundingClientRect().top };
    }
  }

  if (story) {
    const date = briefingDate ? `?date=${encodeURIComponent(briefingDate)}` : "";
    // A pasted hash may refer to an article outside the selected section.
    const scope = category && inSection(story) ? category : "";
    const sequence = scope ? sectionStories : stories;
    const offset = scope ? sequence.findIndex(item => item.id === story.id) : position;
    const next = sequence[offset + 1];
    return <div className={styles.reading} data-font={font}>
      <div className={styles.readingBar}>
        <a href={`#${contentsId}`} className={styles.textAction}><ArrowLeft size={18} aria-hidden="true" /> 뉴스 목록</a>
        <div className={styles.fontControls} role="group" aria-label="글자 크기">
          {fontOptions.map(([size, label, accessibleLabel]) => <button type="button" key={size} aria-label={accessibleLabel} aria-pressed={size === font}
            onClick={() => { setFont(size); writeReceivedStorage(fontKey, size); }}>{label}</button>)}
        </div>
        {next && <a href={storyAnchor(next.id)} className={styles.nextQuick} aria-label={scope ? `다음 ${scope} 기사` : "다음 뉴스"}>
          <span>다음</span><ArrowRight size={18} aria-hidden="true" />
        </a>}
      </div>
      <ReceivedStory key={story.id} story={story} dateLabel={dateLabel} date={briefingDate}
        position={offset + 1} total={sequence.length} scope={scope} publicHref={`/briefing/${date}${storyAnchor(story.id)}`} canReport={report} />
      <ArticleNeighbors previous={sequence[offset - 1]} next={next} scope={scope} />
    </div>;
  }

  return <>
    <section className={styles.contents} id={contentsId} tabIndex={-1} aria-label={category ? `${category} 뉴스` : "전체 뉴스"}>
      <header className={styles.intro}>
        <div>
          <time className={styles.editionEyebrow} dateTime={briefingDate}>{dateLabel} 발행</time>
          <h1 id="received-edition-title" tabIndex={-1}>어제의 핵심 뉴스</h1>
        </div>
        {categoryCounts.size > 1 ? <div className={styles.sectionControls}>
          <label className={styles.sectionPicker}>
            <span className={styles.visuallyHidden}>뉴스 분야</span>
            <select id="received-category" value={category} aria-controls="received-story-list"
              onChange={event => setCategory(event.target.value)}>
              <option value="">전체 {stories.length}건</option>
              {Array.from(categoryCounts, ([name, count]) => <option key={name} value={name}>{name} {count}건</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
          {category && <button type="button" className={styles.allSections} onClick={() => {
            setCategory("");
            document.getElementById("received-category")?.focus();
          }}>전체 보기</button>}
        </div> : <span className={styles.editionFacts}>뉴스 {stories.length}건</span>}
      </header>
      {openedInSection > 0 && <aside className={styles.readProgress} aria-label="이 기기의 읽기 기록">
        <strong><Check size={15} aria-hidden="true" />{openedInSection} / {sectionStories.length}편 열어봄</strong>
        {nextUnread && <a id="received-continue" href={storyAnchor(nextUnread.id)} onClick={event => rememberOpener(event, nextUnread.id)} className={styles.textAction}>이어서 읽기 <ArrowRight size={16} aria-hidden="true" /></a>}
      </aside>}
      {fragment.startsWith("#news-") && <p className={styles.notice} role="status">이 뉴스레터에서 해당 기사를 찾지 못했어요. 아래 목록을 확인해 주세요.</p>}
      <ol id="received-story-list" className={styles.storyList}>
        {stories.map((item, index) => inSection(item) && <ReceivedStoryRow key={item.id} story={item} index={index}
          showTeaser={category ? item === sectionStories[0] : editionLeads.has(index)}
          opened={read.has(item.id)} onOpen={rememberOpener} />)}
      </ol>
    </section>
  </>;
}

function ReceivedStoryRow({ story, index, showTeaser, opened, onOpen }: {
  story: Story; index: number; showTeaser: boolean; opened: boolean; onOpen: (event: MouseEvent<HTMLAnchorElement>, id: number) => void;
}) {
  const confidence = confirmationLabel(story);
  const lead = index === 0;
  const metaId = `received-meta-${story.id}`;
  const titleId = `received-title-${story.id}`;
  const teaser = showTeaser ? storyPreview(story) : undefined;
  const sources = story.sources.filter(source => safeNewsUrl(source.url));
  const teaserId = `received-teaser-${story.id}`;
  return <li className={lead ? styles.leadItem : undefined}>
    <a href={storyAnchor(story.id)} id={rowId(story.id)} className={styles.row}
      aria-labelledby={titleId} aria-describedby={teaser ? `${metaId} ${teaserId}` : metaId}
      onClick={event => onOpen(event, story.id)} data-received-story={story.id} data-lead={lead}
      data-has-photo={lead && !!safeNewsUrl(story.imageUrl)}>
      <span className={styles.rowText}>
        <span className={styles.rowHeading}>
          <span className={styles.rowMeta} id={metaId}>
            <span className={styles.folio} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <span className={styles.sectionName}>{story.category}</span>
            {!!story.corrections?.length && <span className={styles.confidence}>정정</span>}
            {confidence && <span className={styles.confidence}>{confidence}</span>}
            {opened && <span className={styles.readMark}><Check size={12} aria-hidden="true" />열어봄</span>}
          </span>
          <strong id={titleId}>{story.title}</strong>
          {!lead && <StoryThumbnail story={story} />}
        </span>
        {teaser && <span className={styles.teaser} id={teaserId} data-edition-lead-note>
          {teaser.caution && <b>확인할 점</b>}{teaser.text}
        </span>}
        <span className={styles.rowFooter}>
          {sources.length > 0 && <span className={styles.rowSources}>{sourceLabel(story)}</span>}
          <span className={styles.rowAction}>기사 읽기 <ArrowRight size={17} aria-hidden="true" /></span>
        </span>
      </span>
      {lead && <ReceivedPhoto story={story} className={styles.rowPhoto} />}
    </a>
  </li>;
}

function StoryThumbnail({ story }: { story: Story }) {
  const [failed, setFailed] = useState(false);
  const href = safeNewsUrl(story.imageUrl);
  if (!href || failed) return null;
  // The full, credited photograph is in the article. This is a visual cue on the same link.
  return <span className={styles.thumbnail}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={href} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  </span>;
}

function sourceLabel(story: Story) {
  const sources = story.sources.filter(source => safeNewsUrl(source.url));
  if (!sources.length) return "기사 내용 보기";
  return `${sources[0].publisher || "원문"}${sources.length > 1 ? ` 외 ${sources.length - 1}개 원문` : ""}`;
}

function ReceivedStory({ story, dateLabel, date, position, total, scope, publicHref, canReport }: {
  story: Story; dateLabel: string; date?: string; position: number; total: number; scope: string; publicHref: string; canReport: boolean;
}) {
  const { keyPoints, explanation, hasPlainExplanation, rest, background, impact, watch, cautions, supplemental } = composeReceivedReading(story);
  const confidence = confirmationLabel(story);
  const displayedCautions = cautions.length ? cautions : story.verificationStatus === "CONFLICTING"
    ? ["출처가 서로 다르게 전한 부분이 있어요. 아래 원문을 함께 확인해 주세요."] : [];
  const sources = story.sources.flatMap(source => {
    const href = safeNewsUrl(source.url);
    return href ? [{ href, publisher: source.publisher, publishedAt: source.publishedAt, primary: source.primarySource === true }] : [];
  });
  const contextTopics = [
    background.length ? "배경" : null,
    impact.length ? "중요한 이유" : null,
    watch.length ? "앞으로 확인할 점" : null,
  ].filter((topic): topic is string => topic !== null);
  const sourcesHeading = useRef<HTMLHeadingElement>(null);
  return <article id={`news-${story.id}`} tabIndex={-1} aria-labelledby={`received-headline-${story.id}`} className={styles.story}>
    <div className={styles.articleMeta}>
      <span><strong>{story.category}</strong><time dateTime={date}>{dateLabel}</time>{confidence && <span className={styles.confidence}>{confidence}</span>}</span>
      <span className={styles.folioCount} aria-label={`${scope || "전체"} ${total}건 중 ${position}번째`}>{scope || "전체"} {position} / {total}</span>
    </div>
    <h1 id={`received-headline-${story.id}`}>{story.title}</h1>
    <div className={styles.articleByline}>
      {sources.length > 0 && <span>{sourceLabel(story)}</span>}
      {sources.length > 0 && <button className={styles.sourceJump} type="button" onClick={() => {
        sourcesHeading.current?.focus({ preventScroll: true });
        sourcesHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
      }}>원문 {sources.length}건 보기 <ArrowDown size={16} aria-hidden="true" /></button>}
    </div>
    {!!story.corrections?.length && <section className={styles.storySection}>
      <h2>바로잡은 내용</h2>
      {story.corrections.map((correction, index) => <p key={index}>{correction.reason} <SourcePublication value={correction.correctedAt} correction /></p>)}
    </section>}
    {!!keyPoints.length && <section className={styles.takeaway} aria-labelledby="received-takeaway">
      <h2 id="received-takeaway">핵심 내용</h2>
      {keyPoints.length === 1 ? <p>{keyPoints[0]}</p> : <ul>{keyPoints.map(point => <li key={point}>{point}</li>)}</ul>}
    </section>}
    {!!explanation.length && <StorySection label={hasPlainExplanation ? "쉽게 풀어 보면" : "주요 내용"} paragraphs={explanation} />}
    {!!displayedCautions.length && <aside className={styles.caveat} aria-labelledby="received-caveat">
      <h2 id="received-caveat">확인할 점</h2>
      {displayedCautions.map(note => <p key={note}>{note}</p>)}
    </aside>}
    {!!rest.length && <StorySection label="보도 내용" paragraphs={rest} />}
    <ReadingGuide story={story} />
    {!!contextTopics.length && <details className={styles.moreContext} open>
      <summary>
        <span className={styles.contextSummaryText}>
          <strong>이 뉴스의 맥락</strong>
        </span>
        <span className={styles.contextControl}>
          <span className={styles.contextAction}>
            <span className={styles.contextCollapse}>접기</span>
            <span className={styles.contextExpand}>펼치기</span>
          </span>
          <ChevronDown size={20} aria-hidden="true" />
        </span>
      </summary>
      <div className={styles.contextBody}>
        <StorySection label="배경" paragraphs={background} />
        <StorySection label="중요한 이유" paragraphs={impact} />
        <StorySection label="앞으로 확인할 점" paragraphs={watch} />
      </div>
    </details>}
    <ReceivedPhoto story={story} />
    <ClaimDetails label="근거 확인" story={story} supplemental={supplemental} />
    <footer className={styles.articleFooter}>
      {!!sources.length && <section aria-labelledby="received-sources">
        <h2 id="received-sources" tabIndex={-1} ref={sourcesHeading}>원문과 출처</h2>
        <ul>{sources.map(({ href, publisher, publishedAt, primary }, index) => <li key={index}>
          <a className={styles.sourceLink} href={href} target="_blank" rel="noopener noreferrer">
            <span>{publisher || "원문 기사"}{primary && <small className={styles.sourceType}>1차 자료</small>}</span>
            <span className={styles.sourceMeta}><SourcePublication value={publishedAt} /><ArrowUpRight size={16} aria-hidden="true" /></span>
          </a>
        </li>)}</ul>
      </section>}
      {canReport && <Link className={styles.textAction} href={publicHref} prefetch={false}>
        공유·의견 남기기 <ArrowRight size={15} aria-hidden="true" />
      </Link>}
    </footer>
  </article>;
}

function StorySection({ label, paragraphs }: { label: string; paragraphs: string[] }) {
  if (!paragraphs.length) return null;
  return <section className={styles.storySection}><h2>{label}</h2>
    {paragraphs.map(text => <p key={text}>{text}</p>)}
  </section>;
}

function ReceivedPhoto({ story, className }: { story: Story; className?: string }) {
  const [failed, setFailed] = useState(false);
  const href = safeNewsUrl(story.imageUrl);
  if (!href || failed) return null;
  return <figure className={[styles.photo, className].filter(Boolean).join(" ")} data-news-photo>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={href} alt={`${story.title} 관련 사진`} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    {story.imagePublisher && <figcaption>사진 · {story.imagePublisher}</figcaption>}
  </figure>;
}

function ArticleNeighbors({ previous, next, scope }: { previous?: Story; next?: Story; scope: string }) {
  return <nav className={styles.neighbors} aria-label="이전·다음 기사">
    {next && <a className={styles.nextHeadline} href={storyAnchor(next.id)}><span>{scope ? `다음 ${scope} 기사` : "다음 기사"} <ArrowRight size={16} aria-hidden="true" /></span><strong>{next.title}</strong></a>}
    {previous && <a className={styles.previousHeadline} href={storyAnchor(previous.id)}><span><ArrowLeft size={15} aria-hidden="true" /> {scope ? `이전 ${scope} 기사` : "이전 기사"}</span><strong>{previous.title}</strong></a>}
    <a className={styles.neighborIndex} href={`#${contentsId}`}><span>{scope ? `${scope} 목록으로` : "뉴스 목록으로"} <ArrowRight size={15} aria-hidden="true" /></span></a>
  </nav>;
}

function loadReadIds(key: string, stories: readonly Story[]) {
  try {
    const saved: unknown = JSON.parse(readReceivedStorage(key) ?? "[]");
    if (!Array.isArray(saved)) return new Set<number>();
    const ids = new Set(stories.map(story => story.id));
    return new Set(saved.filter((id): id is number => typeof id === "number" && ids.has(id)));
  } catch { return new Set<number>(); }
}

async function reportReaderEvent(type: string, editionId: number, storyId?: number) {
  try {
    await fetch(`${receivedApiBase}/api/reader/events`, {
      method: "POST", headers: receivedDeviceHeaders(), keepalive: true, body: JSON.stringify({ type, editionId, storyId }),
    });
  } catch { /* A reader event must not interrupt the edition. */ }
}
