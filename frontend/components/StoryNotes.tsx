import { ArrowUpRight, BookOpen, ChevronDown, MessageCircleQuestion } from "lucide-react";
import type { Story } from "@/lib/briefing";
import { safeNewsUrl } from "@/lib/daily-letter";
import { articleEvidence, corroboratedStatements, relatedGlossaryTerm, storyPreview } from "@/lib/received-reading";
import { editionNote } from "@/lib/newsletter/edition-notes";
import { explainHeadline, transitExample } from "@/lib/reading-guide";
import styles from "./StoryNotes.module.css";

export function articlePreview(story: Story) {
  const note = editionNote(story);
  if (note) return { text: note.lead, caution: !!note.compareFigures };
  return storyPreview(story);
}

export function EditionContext({ note }: { note: ReturnType<typeof editionNote> }) {
  if (!note) return null;
  return <section className={styles.followup} aria-label="추가 보도">
    <span className={styles.kicker}>{note.compareFigures ? "수치 비교" : "추가 보도"} · <time dateTime="2026-12-15">2026년 12월 15일 기준</time></span>
    <h2>{note.heading}</h2>
    <p>{note.lead}</p>
    {note.detail.split("\n\n").map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    <div className={styles.references}>{note.links.map(([publisher, url]) =>
      <a key={url} href={url} target="_blank" rel="noopener noreferrer">{publisher}<ArrowUpRight size={15} aria-hidden="true" /></a>)}</div>
  </section>;
}

export function SourcePublication({ value, correction = false }: { value?: string; correction?: boolean }) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const text = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(date);
  return <time className={styles.date} dateTime={value}>
    <span className={styles.hidden}>{correction ? "정정" : "원문 보도"} </span>{text} (한국 시간)
  </time>;
}

export function citedLinks(story: Story) {
  return new Set(articleEvidence(story).flatMap(claim => claim.sources.map(source => safeNewsUrl(source?.url))).filter(Boolean));
}

export function SourceRole({ cited, url }: { cited: ReturnType<typeof citedLinks>; url: string }) {
  if (!cited.size) return null;
  return <small className={styles.sourceRole} data-cited={cited.has(url)}>{cited.has(url) ? "문장 근거" : "관련 보도"}</small>;
}

const formatWon = (value: number) => value.toLocaleString("ko-KR") + "원";

export function ReadingGuide({ story }: { story: Story }) {
  const term = relatedGlossaryTerm(story);
  const note = explainHeadline(story);
  const example = transitExample(story, corroboratedStatements(story));
  if (!note && !term && !example) return null;
  return <aside className={styles.guide} aria-label="기사 해설">
    {example && <div>
      <h2><MessageCircleQuestion size={21} aria-hidden="true" />교통비를 더 쓰면 얼마나 돌려받나요?</h2>
      <p>한 달에 {formatWon(example[0].spending)}을 넘겨 쓴 금액만 계산해요. 초과분이 커져도 추가 환급은 {formatWon(example[2].refund)}까지예요.</p>
      <table className={styles.example}>
        <caption>월 교통비에 따른 추가 환급 계산 예시</caption>
        <thead><tr><th scope="col">월 교통비</th><th scope="col">초과분</th><th scope="col">추가 환급</th></tr></thead>
        <tbody>{example.map(row => <tr key={row.spending}>
          <th scope="row"><span aria-hidden="true">월 교통비</span>{formatWon(row.spending)}</th>
          <td><span aria-hidden="true">초과분</span>{formatWon(row.excess)}</td>
          <td><span aria-hidden="true">추가 환급</span>{formatWon(row.refund)}</td>
        </tr>)}</tbody>
      </table>
      <p className={styles.exampleNote}>기사에 나온 기준과 상한만 적용한 예시예요. 실제 환급액은 세부 조건에 따라 달라질 수 있어요.</p>
    </div>}
    {note && <div><h2><MessageCircleQuestion size={21} aria-hidden="true" />{note.heading}</h2><p>{note.text}</p></div>}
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
