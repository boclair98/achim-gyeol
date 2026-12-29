import { useId, useState, type Ref } from "react";
import { ArrowUpRight, BookOpenCheck } from "lucide-react";
import type { Story } from "@/lib/briefing";
import { figureKind, type ReadingSettings } from "@/lib/daily-letter";
import { articleEvidence, composeFullArticle } from "@/lib/received-reading";
import { editionNote } from "@/lib/newsletter/edition-notes";
import { articleImage, ClaimDetails, EditionContext, linkedClaims, PreviousCoverage, ReadingGuide, readingExample, SourcePublication } from "./StoryNotes";
import styles from "./ArticleBody.module.css";

export function prepareArticle(story: Story) {
  const article = composeFullArticle(story);
  const evidence = articleEvidence(story);
  const claims = linkedClaims(story, evidence);
  // A review can apply even without a linked source. Index by the complete
  // sentence, never by the position in the shorter list of linked claims.
  const reviews = new Map<string, string[]>();
  if (!story.corrections?.length) {
    for (const claim of evidence) {
      if (!claim.reviewFigures?.length) continue;
      const line = claim.statement.trim();
      reviews.set(line, [...new Set([...(reviews.get(line) ?? []), ...claim.reviewFigures])]);
    }
  }

  // When an exact sentence becomes the headline, move its citations too.
  // A generic legacy warning cannot identify which number needed review.
  const title = story.title.trim();
  const unresolvedNumber = /\d/u.test(title) && article.cautions.some(text =>
    /일부 수치는 두 출처에서 값·단위·범위 표현까지|어느 항목인지 개별 기록/u.test(text));
  const eligible = article.body.length > 1 && article.body.includes(title)
    && !story.corrections?.length && !reviews.has(title) && !unresolvedNumber
    && !/한도|상한|이상|이하|이내|미만|초과|다만|제외|조건|예외/u.test(title)
    && (story.verificationStatus === "VERIFIED" || story.verificationStatus === "DEVELOPING");
  const titleReference = eligible
    ? claims.findIndex(claim => claim.text === title && new Set(claim.sources.map(link => link.href)).size >= 2)
    : -1;
  const body = titleReference < 0 ? article.body : article.body.filter(line => line !== title);
  return { ...article, body, claims, titleReference, reviews };
}

export function ArticleBody({ story, article, date, depth, evidenceLabel, checkRef }: {
  story: Story; article: ReturnType<typeof prepareArticle>; date?: string;
  depth: ReadingSettings["digestSize"]; evidenceLabel: string; checkRef?: Ref<HTMLElement>;
}) {
  const { body, explanation, background, impact, watch, cautions, supplemental, extra, claims, titleReference, reviews } = article;
  const checkId = useId();
  const [failedImage, setFailedImage] = useState<string>();
  const [showFull, setFull] = useState(depth !== "compact");
  const image = articleImage(story);
  const note = editionNote(story, date);
  const conflict = story.verificationStatus === "CONFLICTING";
  const notices = [...cautions];
  if (!cautions.length && conflict) notices.push("출처가 서로 다르게 전한 부분이 있어요. 아래 원문을 함께 확인해 주세요.");
  if (!cautions.length && reviews.size) {
    const figures = [...new Set([...reviews.values()].flat())];
    notices.push("발행 자료에 ‘" + figures.join("’, ‘") + "’이 확인 대상으로 표시됐어요. 구체적인 이유는 기록돼 있지 않아요.");
  }
  // Old offline editions recorded a generic warning, not a per-figure
  // verdict. Identify candidates without asserting that any one is wrong.
  const oldWarning = !story.corrections?.length && notices.some(text => /일부 수치는 두 출처에서 값·단위·범위 표현까지/u.test(text));
  const candidates = oldWarning ? body.flatMap((sentence, index) => {
    const values = sentence.match(/\d[\d,]*(?:\.\d+)?(?:\s?(?:개월|시간|포인트|억원|만원|원|명|건|년|월|일|주|%|대))?/gu);
    return values?.length ? [(index + 1) + "번째 문장의 " + values.join(", ")] : [];
  }) : [];
  const caveatTitle = note ? "발행 당시 확인할 점" : "확인할 점";
  const caveat = notices.length > 0 && <aside ref={checkRef} className={styles.caution} data-reading-section={caveatTitle}
    id={checkId} tabIndex={-1} aria-labelledby={checkId + "-heading"}>
    <h2 id={checkId + "-heading"}>{caveatTitle}</h2>
    {notices.map(text => <p key={text}>{text}</p>)}
    {!!candidates.length && <p>원문을 대조할 때 {candidates.join(", ")}을 살펴보세요. 이 발행본에는 수치별 대조 결과가 남아 있지 않아요.</p>}
  </aside>;

  // A shorter view never hides a correction, caveat, or a qualification
  // attached to a limit, a threshold, an exception, or an offer.
  const split = body.length > 1 && !/(한도|상한|이상|이하|이내|제외|다만|단,|예외|초과|미만|조건|대상|적용|취소|수정)/u.test(body.join(" "))
    && !conflict && !story.corrections?.length;
  const short = !showFull && split;
  const condensed = !showFull && (split || explanation.length + background.length + impact.length + extra.length > 0 || note);
  const visible = short ? body.slice(0, 1) : body;
  const references = visible.map(line => claims.findIndex(claim => claim.text === line));
  return <>
    {!!story.corrections?.length && <section className={styles.caution} data-reading-section="바로잡은 내용">
      <h2>바로잡은 내용</h2>
      {story.corrections.map((correction, index) => <div key={index}>
        <SourcePublication value={correction.correctedAt} correction />
        {correction.changes?.map(change => <p key={change}>{change}</p>)}
        <p>정정 이유 · {correction.reason}</p>
      </div>)}
    </section>}
    {conflict && caveat}
    {image && failedImage !== image && <figure className={styles.photo} data-news-photo>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={story.title + " 관련 사진"} decoding="async" fetchPriority="high"
          referrerPolicy="no-referrer" onError={() => setFailedImage(image)} />
      </span>
      {story.imagePublisher && <figcaption>사진 · {story.imagePublisher}</figcaption>}
    </figure>}
    {!!visible.length && <div className={styles.body} data-article-body>
      {visible.map((line, index) => {
        const reference = references[index];
        const direct = claims[reference];
        const figures = reviews.get(line);
        const check = figures && reviewLabel(figures);
        return <div key={line} className={styles.sentence}>
          <p>{line}</p>
          {direct && depth === "deep" ? <div className={styles.inlineEvidence} aria-label={(index + 1) + "번째 문장 근거"}>
            {direct.sources.map((source, i) => <a href={source.href} key={i} target="_blank" rel="noopener noreferrer">
              <span>{source.name} <ArrowUpRight size={14} aria-hidden="true" /></span>
              <SourcePublication value={source.publishedAt} />
            </a>)}
          </div> : direct && <button type="button" className={styles.reference} id={"reference-" + reference}
            aria-label={(index + 1) + "번째 문장 근거 " + direct.sources.length + "건 보기"}
            onClick={() => showReference(reference)}>
            <BookOpenCheck size={19} aria-hidden="true" />
          </button>}
          {check && caveat && <button type="button" className={styles.check} aria-controls={checkId}
            aria-label={check.name}
            onClick={() => {
              const note = document.getElementById(checkId);
              note?.focus({ preventScroll: true });
              note?.scrollIntoView({ block: "center", behavior: "instant" });
            }}>
            {check.label}
          </button>}
        </div>;
      })}
    </div>}
    {condensed && <button type="button" className={styles.expand} onClick={() => {
      setFull(true);
      requestAnimationFrame(() => {
        const start = document.querySelector<HTMLElement>(short ? "[data-article-body] > div:nth-child(2)" : "[data-reading-section]");
        if (start) {
          start.tabIndex = -1;
          start.focus({ preventScroll: true });
        }
      });
    }}>전문과 해설 읽기</button>}
    {!body.length && !explanation.length && !note && !notices.length && <p className={styles.missing}>확인된 본문이 부족해요. 원문이 있으면 아래에서 확인할 수 있어요.</p>}
    {!condensed && <>
      <Passage heading="쉽게 풀어 보면" lines={explanation} />
      <EditionContext note={note} />
      <Passage heading="추가로 확인된 사실" lines={extra} />
      <Passage heading="어떤 배경이 있나요?" lines={background} />
      <Passage heading="무엇이 달라지나요?" lines={impact} />
      <ReadingGuide story={story} example={readingExample(story)} />
    </>}
    <Passage heading="앞으로 확인할 점" lines={watch} sectionRef={caveat ? undefined : checkRef} />
    {!conflict && caveat}
    <PreviousCoverage story={story} date={date} />
    <ClaimDetails story={story} claims={claims} label={evidenceLabel} supplemental={supplemental}
      titleReference={titleReference} referenceIndexes={depth === "deep" ? [] : references} />
  </>;
}

function reviewLabel(figures: string[]) {
  // "30일" alone can be a day of the month or a duration.
  if (figures.length === 1 && /^\d+일$/u.test(figures[0])) {
    const label = "‘" + figures[0] + "’ 확인 중 · 이유 보기";
    return { label, name: label };
  }
  const label = figureKind(figures) + " 확인 중 · 이유 보기";
  return { label, name: label + " (" + figures.join(", ") + ")" };
}

export function showReference(index: number) {
  const target = document.getElementById("claim-" + index);
  const disclosure = target?.closest("details");
  if (!target || !disclosure) return;
  disclosure.open = true;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center", behavior: "instant" });
}

function Passage({ heading, lines, sectionRef }: { heading: string; lines: string[]; sectionRef?: Ref<HTMLElement> }) {
  if (!lines.length) return null;
  return <section ref={sectionRef} className={styles.passage} data-reading-section={heading}>
    <h2>{heading}</h2>
    {lines.map(line => <p key={line}>{line}</p>)}
  </section>;
}
