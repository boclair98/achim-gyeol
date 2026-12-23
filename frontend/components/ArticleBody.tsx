import { useState, type Ref } from "react";
import type { Story } from "@/lib/briefing";
import { composeFullArticle } from "@/lib/received-reading";
import { editionNote } from "@/lib/newsletter/edition-notes";
import { articleImage, ClaimDetails, EditionContext, PreviousCoverage, ReadingGuide, readingExample, SourcePublication } from "./StoryNotes";
import styles from "./ArticleBody.module.css";

export function ArticleBody({ story, date, evidenceLabel, checkRef }: {
  story: Story; date?: string; evidenceLabel: string; checkRef?: Ref<HTMLElement>;
}) {
  const { body, explanation, background, impact, watch, cautions, supplemental, extra } = composeFullArticle(story);
  const [failedImage, setFailedImage] = useState<string>();
  const image = articleImage(story);
  const note = editionNote(story, date);
  const notices = !cautions.length && story.verificationStatus === "CONFLICTING"
    ? ["출처가 서로 다르게 전한 부분이 있어요. 아래 원문을 함께 확인해 주세요."] : cautions;
  const caveatTitle = note ? "발행 당시 확인할 점" : "확인할 점";
  const conflict = story.verificationStatus === "CONFLICTING";
  const caveat = notices.length > 0 && <aside ref={checkRef} className={styles.caution} data-reading-section={caveatTitle}>
    <h2>{caveatTitle}</h2>
    {notices.map(text => <p key={text}>{text}</p>)}
  </aside>;

  return <>
    {!!story.corrections?.length && <section className={styles.caution} data-reading-section="바로잡은 내용">
      <h2>바로잡은 내용</h2>
      {story.corrections.map((correction, index) => <p key={index}>{correction.reason} <SourcePublication value={correction.correctedAt} correction /></p>)}
    </section>}
    {conflict && caveat}
    {image && failedImage !== image && <figure className={styles.photo} data-news-photo>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt={story.title + " 관련 사진"} decoding="async" referrerPolicy="no-referrer" onError={() => setFailedImage(image)} />
      {story.imagePublisher && <figcaption>사진 · {story.imagePublisher}</figcaption>}
    </figure>}
    {!!body.length && <div className={styles.body} data-article-body>
      {body.map(line => <p key={line}>{line}</p>)}
    </div>}
    {!body.length && !explanation.length && !note && !notices.length && <p className={styles.missing}>확인된 본문이 부족해요. 원문이 있으면 아래에서 확인할 수 있어요.</p>}
    <Passage heading="쉽게 풀어 보면" lines={explanation} />
    <EditionContext note={note} />
    <Passage heading="추가로 확인된 사실" lines={extra} />
    <Passage heading="어떤 배경이 있나요?" lines={background} />
    <Passage heading="무엇이 달라지나요?" lines={impact} />
    <ReadingGuide story={story} example={readingExample(story)} />
    <Passage heading="앞으로 확인할 점" lines={watch} sectionRef={caveat ? undefined : checkRef} />
    {!conflict && caveat}
    <PreviousCoverage story={story} date={date} />
    <ClaimDetails label={evidenceLabel} story={story} supplemental={supplemental} />
  </>;
}

function Passage({ heading, lines, sectionRef }: { heading: string; lines: string[]; sectionRef?: Ref<HTMLElement> }) {
  if (!lines.length) return null;
  return <section ref={sectionRef} className={styles.passage} data-reading-section={heading}>
    <h2>{heading}</h2>
    {lines.map(line => <p key={line}>{line}</p>)}
  </section>;
}
