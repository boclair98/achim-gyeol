import { ArrowUpRight, BookOpen, ChevronDown } from "lucide-react";
import type { Story } from "@/lib/briefing";
import { safeNewsUrl } from "@/lib/daily-letter";
import { articleEvidence, relatedGlossaryTerm } from "@/lib/received-reading";
import styles from "./StoryNotes.module.css";

export function SourcePublication({ value, correction = false }: { value?: string; correction?: boolean }) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const text = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric",
    ...(correction ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
  return <time className={styles.date} dateTime={value} aria-label={`${correction ? "정정" : "원문 보도"} ${text} (한국 시간)`}>{text}</time>;
}

// Interpret the wording of a headline, without deriving a new total or forecast.
function explainHeadline(story: Story) {
  if (story.corrections?.length || story.verificationStatus === "CONFLICTING") return null;
  const lowerBound = story.title.match(/최소\s*[\d,]+(?:만\s*[\d,]*)?명(?=\s*(?:사망|부상|실종|대피))/u)?.[0];
  if (lowerBound) return {
    heading: "‘최소’는 어떤 뜻인가요?",
    text: `‘${lowerBound}’은 보도 당시 적어도 그만큼의 인원이 파악됐다는 뜻이에요. 이후 집계에 따라 숫자가 달라질 수 있어요.`,
  };
  if (/최저치.*반등/u.test(story.title)) return {
    heading: "반등하면 예전 가격을 회복한 건가요?",
    text: "반등은 내려가던 값이 다시 올랐다는 뜻이에요. 이 표현만으로는 내려가기 전 수준까지 회복했는지 알 수 없어요.",
  };
  return null;
}

export function ReadingGuide({ story }: { story: Story }) {
  const term = relatedGlossaryTerm(story);
  const note = explainHeadline(story);
  if (!note && !term) return null;
  return <aside className={styles.guide} aria-label="기사 해설">
    {note && <div><h2>{note.heading}</h2><p>{note.text}</p></div>}
    {term && <div>
      <h2><BookOpen size={19} aria-hidden="true" />{term.name}</h2>
      <p>{term.explanation}</p>
      <a href={term.url} target="_blank" rel="noopener noreferrer">{term.publisher} 설명 <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>}
  </aside>;
}

export function ClaimDetails({ story, supplemental, label }: { story: Story; supplemental: string[]; label: string }) {
  const claims = articleEvidence(story).flatMap(claim => {
    const sources = claim.sources.flatMap(source => {
      const href = safeNewsUrl(source?.url);
      return href ? [{ href, name: source.publisher || new URL(href).hostname }] : [];
    });
    return sources.length && claim.statement.trim() ? [{ text: claim.statement.trim(), sources }] : [];
  });
  if (!claims.length && !supplemental.length) return null;
  return <details className={styles.evidence}>
    <summary>{label}<ChevronDown size={19} aria-hidden="true" /></summary>
    {claims.length > 0 && <>
      <p className={styles.caption}>각 문장 아래에서 해당 내용을 전한 원문을 열 수 있어요.</p>
      <ol>{claims.map(({ text, sources }, index) => <li key={index}>
        <p>{text}</p>
        <div>{sources.map(({ href, name }, i) =>
          <a key={i} href={href} target="_blank" rel="noopener noreferrer">{name}<ArrowUpRight size={15} aria-hidden="true" /></a>)}</div>
      </li>)}</ol>
    </>}
    {supplemental.length > 0 && <section>
      <h2>원문에 함께 언급된 내용</h2>
      {supplemental.map(text => <p key={text}>{text}</p>)}
    </section>}
  </details>;
}
