import { useEffect, useRef, useState, type FormEvent } from "react";
import { safeNewsUrl } from "@/lib/daily-letter";
import { issueDateInKorea } from "@/lib/edition";
import { stateName, type Change, type EditorialState, type Operation, type QueueStory, type Snapshot } from "@/lib/editorial-operations";

type Props = {
  modal: Operation | QueueStory; data: Snapshot; actor: string;
  busy: boolean; stale: boolean; error: string; close: () => void;
  confirm: (action: Operation, reason: string) => void; save: (change: Change) => void;
};

const actions: Record<Operation, [string, string, string]> = {
  dispatch: ["정기 알림을 발송할까요?", "발송 시간과 등록 시점, 수신 동의를 확인하고 대상 기기에 실제 알림을 요청합니다. 이미 제공자에 넘긴 요청은 취소할 수 없어요.", "실제 발송 요청"],
  retry: ["실패 건을 다시 보낼까요?", "오늘 실패한 알림 중 재시도 가능한 기기에 실제 알림을 요청합니다.", "실제 재전송 요청"],
  generate: ["오늘 뉴스를 생성할까요?", "수집과 요약 작업을 요청합니다. 이미 발행된 뉴스는 유지합니다.", "생성 요청"],
  approve: ["최종 승인할까요?", "기사 전체를 승인합니다. 공개 조건을 충족하면 독자가 읽을 수 있습니다.", "최종 승인"],
  hold: ["발행을 보류할까요?", "이 발행본의 공개와 후속 발송을 보류합니다.", "발행 보류"],
  incident: ["긴급 중단할까요?", "발행본과 모든 기사를 보류하고 이후 요청을 중단합니다. 이미 전송된 요청은 취소할 수 없습니다.", "긴급 중단"],
};

export function StudioDialog({ modal, data, busy, stale, error, close, confirm, actor, save }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const [reason, setReason] = useState("");
  const disabled = stale || busy;

  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector("button")?.focus();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);

  return <dialog ref={ref} className="ops-dialog" aria-labelledby="ops-modal-title"
    onKeyDown={event => {
      if (event.key !== "Tab") return;
      const fields = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, textarea:enabled, summary, a[href]"))
        .filter(element => element.getClientRects().length > 0);
      const first = fields[0], last = fields.at(-1);
      if (!first || !last || (event.shiftKey ? event.target === first : event.target === last)
        || !fields.includes(event.target as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="ops-heading">
      <h2 id="ops-modal-title">{typeof modal === "string" ? actions[modal][0] : "기사 검수"}</h2>
      <button type="button" onClick={close} disabled={busy}>취소</button>
    </div>
    {error && <p ref={alert} role="alert" tabIndex={-1}>{error}</p>}
    {typeof modal === "string" ? <form onSubmit={event => { event.preventDefault(); if (!disabled) confirm(modal, reason); }}>
      <strong>{modal === "generate" ? issueDateInKorea() : data.queue?.briefingDate} · 한국 시간</strong>
      <p>{actions[modal][1]}</p>
      {modal === "dispatch" && <p>활성 등록 {data.build.activeSubscriptions}대 중 정기 발송 조건을 충족하는 기기만 대상입니다.</p>}
      {modal === "retry" && <p>조회 시점에 재시도 가능한 기기 {data.schedule.retryableFailed}대</p>}
      {(modal === "hold" || modal === "incident") && <label>사유{modal === "incident" && " (10자 이상)"}
        <textarea required rows={4} maxLength={800} value={reason} onChange={e => setReason(e.target.value)} />
      </label>}
      <button className={modal === "incident" ? "ops-danger" : "ops-primary"} disabled={disabled ||
        (modal === "hold" && !reason.trim()) || (modal === "incident" && reason.trim().length < 10)}>
        {busy ? "처리 중" : actions[modal][2]}
      </button>
    </form> : <StoryEditor story={modal} revision={data.queue?.revision} disabled={disabled} actor={actor} save={save} />}
  </dialog>;
}

function DraftSources({ story, locked, pick }: {
  story: QueueStory;
  locked: boolean;
  pick?: (change: Partial<QueueStory>) => void;
}) {
  const evidence = story.draftEvidence;
  if (!evidence) return null;
  if (!evidence.length) return pick ? <p>두 곳의 보도로 확인된 근거 문장이 없어 제목과 요약에는 기존 원고를 사용합니다.</p> : null;
  return <details className="ops-evidence">
    <summary>{pick ? "수정에 쓸 수 있는 근거 문장" : "검증 당시 근거 문장"} {evidence.length}개</summary>
    <p>{pick ? "제목과 한 줄 결론에는 확인된 한 문장을, 요약에는 아래 순서대로 한 문장 이상을 사용할 수 있습니다."
      : "정정한 내용과 다를 수 있습니다. 원문을 열어 대조해 주세요."}</p>
    <ol>{evidence.map(({ statement, sources }, index) =>
      <li key={index}>
        <p>{statement}</p>
        <div>{sources.map(({ url, publisher }, i) => {
          const href = safeNewsUrl(url);
          return href && <a key={i} href={href} target="_blank" rel="noopener noreferrer">{publisher || new URL(href).hostname}</a>;
        })}</div>
        {pick && <div>
          {statement.length <= 300 && <button type="button" disabled={locked} onClick={() => pick({ title: statement })}>제목에 쓰기</button>}
          {statement.length <= 400 && <button type="button" disabled={locked} onClick={() => pick({ oneLineSummary: statement })}>한 줄 결론에 쓰기</button>}
          <button type="button" disabled={locked} onClick={() => pick({ summary: statement })}>요약에 쓰기</button>
        </div>}
      </li>)}</ol>
  </details>;
}

function unsupportedField(story: QueueStory, draft: QueueStory) {
  if (!story.draftEvidence) return;
  const statements = story.draftEvidence.map(item => item.statement);
  const title = draft.title.trim(), intro = draft.oneLineSummary?.trim();
  if (title !== story.title && !statements.includes(title)) return "제목";
  if (intro && intro !== story.oneLineSummary && !statements.includes(intro)) return "한 줄 결론";
  let remaining = draft.summary.trim();
  if (remaining === story.summary) return;
  for (const line of statements) {
    if (remaining === line) return;
    if (remaining.startsWith(line) && /\s/u.test(remaining.charAt(line.length))) remaining = remaining.slice(line.length).trimStart();
  }
  return "요약";
}

function StoryEditor({ story, revision, actor, disabled, save }: {
  story: QueueStory; revision?: string; actor: string; disabled: boolean; save: (change: Change) => void;
}) {
  const [correction, setCorrection] = useState(false);
  const [afterText, setAfterText] = useState(story.summary);
  const [reason, setReason] = useState("");
  const [draft, setDraft] = useState(story);
  const protectedCopy = story.requiresCorrection ?? (story.publiclyReadable !== false);
  const held = protectedCopy && story.publiclyReadable === false;
  const unsupported = !protectedCopy && unsupportedField(story, draft);
  const path = "editorial/stories/" + story.id;
  const revised = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (correction) revised.current?.focus(); }, [correction]);

  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || unsupported) return;
    if (correction) {
      if (!afterText.trim() || !reason.trim() || afterText.trim() === story.summary) return;
      save({ path: path + "/corrections", result: "correction", target: story.id,
        data: { actor, expectedRevision: revision, expectedBefore: story.summary, afterText: afterText.trim(), reason: reason.trim() } });
      return;
    }
    const state = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as EditorialState;
    if (!["HELD", "REVIEW", "APPROVED"].includes(state)) return;
    const { title, summary, oneLineSummary, whyItMatters, whatToWatch, uncertainty } = draft;
    const fields = protectedCopy ? {} : { title, summary, oneLineSummary, whyItMatters, whatToWatch, uncertainty };
    save({ path, method: "PATCH", result: "story", target: story.id, state,
      data: { actor, update: { ...fields, expectedRevision: revision, expectedBefore: story.summary, expectedState: story.editorialState, state } } });
  }

  return <form onSubmit={update}>
    <p>{stateName[story.editorialState]} · 근거 문장 {story.claims}개 · 출처 {story.sources}곳</p>
    <DraftSources story={story} locked={disabled} pick={protectedCopy ? undefined
      : fields => setDraft(value => ({ ...value, ...fields }))} />
    {unsupported && <div className="ops-warning">
      <p role="status" id="unsupported-field">{unsupported}에 검증한 근거 문장과 다른 내용이 있습니다.{" "}
        {story.draftEvidence?.length ? "위에서 문장을 선택하거나 기존 문구로 되돌려 주세요." : "기존 문구로 되돌려 주세요."}</p>
      <button type="button" onClick={() => setDraft(value => ({ ...value,
        ...(unsupported === "제목" ? { title: story.title }
          : unsupported === "한 줄 결론" ? { oneLineSummary: story.oneLineSummary } : { summary: story.summary }),
      }))}>{unsupported} 되돌리기</button>
    </div>}
    {protectedCopy || correction ? <>
      <h3>{story.title}</h3>
      <p>{story.summary}</p>
      {story.uncertainty && <p>{story.uncertainty}</p>}
    </> : <>
      <label>제목<textarea aria-invalid={unsupported === "제목"} aria-describedby={unsupported === "제목" ? "unsupported-field" : undefined}
        required rows={2} maxLength={300} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
      <label>한 줄 결론<textarea aria-invalid={unsupported === "한 줄 결론"} aria-describedby={unsupported === "한 줄 결론" ? "unsupported-field" : undefined}
        rows={2} maxLength={400} value={draft.oneLineSummary ?? ""} onChange={e => setDraft({ ...draft, oneLineSummary: e.target.value })} /></label>
      <label>요약<textarea aria-invalid={unsupported === "요약"} aria-describedby={unsupported === "요약" ? "unsupported-field" : undefined}
        required rows={6} maxLength={1200} value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} /></label>
      <label>영향<textarea rows={3} maxLength={700} value={draft.whyItMatters} onChange={e => setDraft({ ...draft, whyItMatters: e.target.value })} /></label>
      <label>다음 확인 사항<textarea rows={3} maxLength={500} value={draft.whatToWatch ?? ""} onChange={e => setDraft({ ...draft, whatToWatch: e.target.value })} /></label>
      <label>불확실한 부분<textarea rows={3} maxLength={600} value={draft.uncertainty ?? ""} onChange={e => setDraft({ ...draft, uncertainty: e.target.value })} /></label>
    </>}
    {correction ? <>
      <label>정정할 요약<textarea required ref={revised} rows={6} maxLength={1200} value={afterText} onChange={e => setAfterText(e.target.value)} /></label>
      <label>정정 이유<textarea required rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <p>{held ? "정정해도 보류나 재검토 상태가 유지됩니다. 다시 공개하면 변경 내용과 이유가 표시됩니다."
        : "정정 전후의 내용과 이유가 독자에게 공개됩니다."}</p>
      <div className="ops-actions">
        <button type="button" onClick={() => setCorrection(false)}>검수로 돌아가기</button>
        <button type="submit" className="ops-primary" disabled={disabled || !afterText.trim() || !reason.trim() || afterText.trim() === story.summary}>{held ? "정정 기록 저장" : "정정 발행"}</button>
      </div>
    </> : <>
      {story.verificationStatus !== "VERIFIED" && <p>검증이 끝나야 승인할 수 있습니다.</p>}
      <div className="ops-actions ops-review">
        {protectedCopy && <button type="button" disabled={disabled} onClick={() => setCorrection(true)}>정정 작성</button>}
        <button type="submit" disabled={disabled || !!unsupported} value="HELD">보류</button>
        <button type="submit" disabled={disabled || !!unsupported} value="REVIEW">재검토</button>
        <button className="ops-primary" type="submit" value="APPROVED"
          disabled={disabled || !!unsupported || story.verificationStatus !== "VERIFIED" || story.claims === 0}>{protectedCopy ? "승인" : "저장 후 승인"}</button>
      </div>
    </>}
  </form>;
}
