"use client";

import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { Story } from "@/lib/briefing";
import { deviceHeaders, isCurrentDevice } from "@/lib/device";
import { formatIssueDate } from "@/lib/edition";
import styles from "./ReportIssue.module.css";

type ReportProps = {
  stories: ReadonlyArray<Pick<Story, "id" | "title">>;
  storyId?: number;
  date?: string;
  withdrawn?: boolean;
  onEditingChange?: (date?: string) => void;
};
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export function ReportIssue({ stories, storyId, date, withdrawn, onEditingChange }: ReportProps) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const firstChoice = useRef<HTMLInputElement>(null);
  const focusAtSubmit = useRef<Element | null>(null);
  const restarting = useRef(false);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<number>();
  const [detail, setDetail] = useState("");
  const [state, setState] = useState<"editing" | "sending" | "failed" | "sent">("editing");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<{ date: string; stories: ReportProps["stories"] }>();
  const busy = state === "sending";
  const editing = open || busy || (state !== "sent" && detail.length > 0);
  const previous = editing && draft && (!stories.length || draft.date !== date) ? draft : null;
  const closed = withdrawn && state !== "sent";
  const choices = closed ? [] : previous?.stories ?? stories;
  const selected = choices.find(story => story.id === (storyId ?? selection));

  useLayoutEffect(() => {
    onEditingChange?.(editing ? draft?.date : undefined);
  }, [editing, draft?.date, onEditingChange]);
  useLayoutEffect(() => () => onEditingChange?.(), [onEditingChange]);

  useLayoutEffect(() => {
    if (restarting.current) {
      restarting.current = false;
      firstChoice.current?.focus();
      return;
    }
    // Restore focus before the result is painted so Escape works immediately.
    // Disabling the submit button can drop keyboard focus onto the document.
    // WebKit can leave focus on the enclosing article when its button is tapped.
    // Don't follow a reader who has moved elsewhere while waiting for the result.
    const active = document.activeElement;
    const stayedOnArticle = active === focusAtSubmit.current && active === opener.current?.closest("article");
    if (active !== document.body && !stayedOnArticle) return;
    if (state === "failed") submitButton.current?.focus();
    if (state === "sent") confirmation.current?.focus();
  }, [state]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !selected || !detail.trim()) return;
    focusAtSubmit.current = document.activeElement;
    pending.current = true;
    setState("sending");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const headers = deviceHeaders();
      const response = await fetch(apiBase + "/api/stories/" + selected.id + "/feedback", {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "INCORRECT", detail: detail.trim() }),
        signal: controller.signal,
        redirect: "error",
      });
      // Only the committed/previously committed API result acknowledges receipt.
      if (!isCurrentDevice(headers)) throw new Error("Device changed");
      if (response.status !== 204) {
        setMessage(response.status === 404 ? "이 기사의 공개 상태를 확인할 수 없어요."
          : response.status === 400 ? "신고한 내용을 다시 확인해 주세요."
          : "접수를 확인하지 못했어요. 입력한 내용을 유지했습니다.");
        setState("failed");
        return;
      }
      setState("sent");
      setDetail("");
    } catch (error) {
      setMessage(error instanceof DOMException && error.name === "SecurityError"
        ? "신고하려면 브라우저의 사이트 데이터 저장을 허용해 주세요."
        : "접수를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
      setState("failed");
    } finally {
      window.clearTimeout(timeout);
      pending.current = false;
    }
  }

  if (!choices.length && !closed) return null;
  return <div className={styles.report} data-report-story={storyId} onKeyDown={event => {
    if (event.key === "Escape" && open && !busy) {
      setOpen(false);
      opener.current?.focus();
    }
  }}>
    <button ref={opener} type="button" aria-expanded={open} aria-controls={id} disabled={busy}
      onClick={() => {
        if (!editing && date) setDraft({ date, stories });
        setOpen(!open);
      }}>{open ? "신고 양식 닫기" : "오류 신고"}</button>
    {closed ? <p role="status">신고하려던 기사가 지금은 공개되지 않아요.{" "}
      {busy ? "보낸 요청의 결과를 기다리고 있어요." : "이 기사로 새 신고를 보낼 수 없어요. 필요하면 작성한 내용을 복사해 두세요."}</p>
      : previous && state !== "sent" && <p role="status">{formatIssueDate(previous.date)} 발행 기사에 작성 중인 신고예요.</p>}
    <div id={id} hidden={!open}>
      {closed ? <div className={styles.result}>
        <label htmlFor={id + "-detail"}>문제가 된 문장과 확인한 내용</label>
        <textarea id={id + "-detail"} value={detail} readOnly rows={4} />
        <button type="button" disabled={busy} onClick={() => {
          setSelection(undefined);
          setDraft(undefined);
          setDetail("");
          setMessage("");
          setState("editing");
          setOpen(false);
          if (stories.length) opener.current?.focus();
          else document.getElementById("archive")?.focus();
        }}>작성 내용 지우기</button>
      </div> : state === "sent" ? <div role="status" className={styles.result} ref={confirmation} tabIndex={-1}>
        <strong>오류 신고를 접수했습니다.</strong>
        <p>내용을 확인한 뒤 정정이 필요하면 기사에 이력을 남깁니다.</p>
        {!storyId && stories.length > 0 && <button type="button" onClick={() => {
          restarting.current = true;
          if (date) setDraft({ date, stories });
          setState("editing");
          setSelection(undefined);
        }}>다른 기사 신고하기</button>}
      </div> : <form onSubmit={submit} aria-busy={busy}>
        {!storyId && <fieldset disabled={busy}>
          <legend>신고할 기사를 선택해 주세요.</legend>
          {choices.map((story, index) => <label key={story.id}>
            <input type="radio" ref={index === 0 ? firstChoice : undefined}
              value={story.id} name={id + "-story"} checked={selection === story.id} required
              onChange={() => { setSelection(story.id); setState("editing"); }} />
            {story.title}
          </label>)}
        </fieldset>}
        <label htmlFor={id + "-detail"}>문제가 된 문장과 확인한 내용을 알려주세요.</label>
        <textarea id={id + "-detail"} value={detail} onChange={event => {
          setDetail(event.target.value);
          if (state === "failed") setState("editing");
        }} required readOnly={busy} rows={4} maxLength={600}
          aria-describedby={state === "failed" ? id + "-hint " + id + "-error" : id + "-hint"} />
        <p id={id + "-hint"}>개인정보는 적지 마세요. {detail.length}/600자</p>
        {state === "failed" && <p id={id + "-error"} role="alert">{message}</p>}
        <button type="submit" ref={submitButton} disabled={busy || !selected || !detail.trim()}
          aria-describedby={state === "failed" ? id + "-error" : undefined}>
          {busy ? "보내는 중" : state === "failed" ? "다시 시도" : "신고 보내기"}
        </button>
      </form>}
    </div>
  </div>;
}
