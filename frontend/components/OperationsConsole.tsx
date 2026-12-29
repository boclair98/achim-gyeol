"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { issueDateInKorea } from "@/lib/edition";
import {
  AdminError, canDeliver, changeConsole, makeOperation, readConsole, regularDispatchOpen, stateName,
  type Change, type Operation, type QueueStory, type Snapshot,
} from "@/lib/editorial-operations";
import { StudioDialog } from "./StudioDialog";

const topics: Record<string, string> = {
  deep_briefing: "심화 브리핑·주간 리포트", custom_topics: "관심 주제·키워드", team_digest: "팀·가족 공유",
};
const jobLabels: Record<string, string> = { IDLE: "대기", RUNNING: "생성 중", COMPLETED: "작업 종료", FAILED: "생성 실패" };
const attempts: Record<string, string> = { DELIVERED: "제공자 접수", FAILED: "실패", EXPIRED: "등록 만료", PENDING: "대기" };
const time = (value?: string) => value && new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

const subscribe = () => () => {};

export function OperationsConsole() {
  // The static page can paint before React owns the form. Never let a token
  // be entered or submitted to a plain HTML form during that interval.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [token, setToken] = useState("");
  const [actor, setActor] = useState("운영자");
  const [data, setData] = useState<Snapshot>();
  const [modal, setModal] = useState<Operation | QueueStory>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  const active = useRef(false);
  const credential = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const [, setClock] = useState(0);

  function disconnect(message = "") {
    epoch.current++;
    active.current = false;
    opener.current = null;
    setBusy(false);
    setModal(undefined);
    setToken("");
    setActor("운영자");
    setData(undefined);
    setStale(false);
    setError(message);
    setNotice("");
    requestAnimationFrame(() => credential.current?.focus());
  }

  useEffect(() => {
    const hide = () => disconnect();
    window.addEventListener("pagehide", hide);
    return () => { window.removeEventListener("pagehide", hide); };
  }, []);

  const connected = Boolean(data);
  useEffect(() => {
    if (!connected) return;
    // Keep the date and action availability current in a long-lived console.
    const update = () => setClock(value => value + 1);
    const interval = window.setInterval(update, 15_000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", update); };
  }, [connected]);

  async function run(change?: Change) {
    if (active.current || !token.trim() || !actor.trim() || (change && stale)) return;
    const ticket = ++epoch.current;
    active.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let reading = !change;
    try {
      if (change) {
        const result = await changeConsole(token.trim(), change);
        if (ticket !== epoch.current) return;
        setNotice(result);
        setModal(undefined);
        reading = true;
      }
      const current = await readConsole(token.trim());
      if (ticket !== epoch.current) return;
      setData(current);
      setStale(false);
      if (!data) requestAnimationFrame(() => heading.current?.focus());
    } catch (problem) {
      if (ticket !== epoch.current) return;
      const failure = problem instanceof AdminError ? problem : new AdminError(0);
      if (failure.denied) {
        disconnect(failure.message);
        return;
      }
      // Losing an acknowledgement is different from a rejected form.
      // Block a blind second write until we have a fresh snapshot.
      setStale(Boolean(data) && (reading || failure.status !== 400));
      setError(reading || [400, 409].includes(failure.status) ? failure.message
        : "처리 결과를 확인하지 못했어요. 다시 요청하기 전에 창을 닫고 새로고침해 주세요.");
    } finally {
      if (ticket === epoch.current) {
        setBusy(false);
        active.current = false;
        if (change && reading) requestAnimationFrame(() => {
          if (ticket !== epoch.current || document.activeElement !== document.body) return;
          const trigger = opener.current;
          (trigger?.isConnected && !trigger.matches(":disabled") ? trigger : refresh.current)?.focus({ preventScroll: true });
        });
      }
    }
  }

  if (!data) return <section className="ops-entry" aria-labelledby="studio-title">
    <h1 id="studio-title">아침결 편집실</h1>
    <p>발행할 기사를 검토하고 정기 알림의 처리 상태를 확인합니다.</p>
    <form className="ops-login" method="post" autoComplete="off" aria-busy={!ready || busy}
      onSubmit={event => { event.preventDefault(); void run(); }}>
      <label>관리자 토큰
        <input type="password" ref={credential} required pattern=".*\S.*" value={token} readOnly={busy} disabled={!ready}
          aria-describedby="token-note" onChange={e => { setToken(e.target.value); setError(""); }} />
      </label>
      <p id="token-note">토큰은 이 화면에서 연결하는 동안만 사용합니다.</p>
      <label>작업자 이름<input required pattern=".*\S.*" value={actor} maxLength={80} readOnly={busy} disabled={!ready}
        onChange={e => setActor(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="ops-primary" type="submit" disabled={!ready || busy}>{!ready ? "연결 준비 중" : busy ? "상태 확인 중" : "운영 상태 연결"}</button>
    </form>
  </section>;

  const { queue, build, schedule } = data;
  const blocked = stale || busy;
  const today = issueDateInKorea();
  const current = queue?.briefingDate === today;
  const published = Boolean(build.date === today && build.productionReady && build.stories > 0);
  const queued = build.generationJob.state === "RUNNING";
  const dispatchable = canDeliver(data) && !blocked;
  const approve = queue?.stories.length && queue.stories.every(item =>
    item.verificationStatus === "VERIFIED" && item.claims > 0 && !["HELD", "REVIEW"].includes(item.editorialState));

  function open(next: Operation | QueueStory) {
    if (active.current || stale) return;
    opener.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setError("");
    setModal(next);
  }
  function confirm(action: Operation, reason: string) {
    try { void run(makeOperation(action, data!, actor.trim(), reason)); }
    catch { setStale(true); setError("발송 시간이나 발행 상태가 바뀌었어요. 닫고 다시 조회해 주세요."); }
  }

  return <div className="ops-work">
    <div className="ops-heading">
      <h1 tabIndex={-1} ref={heading}>아침결 편집실</h1>
      <div className="ops-actions">
        <span>{actor}</span>
        <button ref={refresh} disabled={busy} onClick={() => void run()}>새로고침</button>
        <button onClick={() => disconnect()}>연결 해제</button>
      </div>
    </div>
    {(notice || busy) && <p role="status">{notice}{busy && " 운영 상태 확인 중"}</p>}
    {!modal && error && <p role="alert">{error}</p>}
    <section className="ops-block">
      <h2>{today} 발행 현황</h2>
      <p>{published ? "공개 기사 " + build.stories + "건 · " + build.categories + "개 분야"
        : build.date ? "아직 정기 알림을 보낼 수 없어요." : "오늘 발행본이 준비되지 않았어요."}</p>
      <p>생성 작업 · {jobLabels[build.generationJob.state]} {build.generationJob.briefingDate}</p>
      {build.blockReasons?.map(note => <p key={note}>{note}</p>)}
      {!build.coverageReady && build.coverageWarnings?.map(note => <p key={note}>{note}</p>)}
      {!published && <button disabled={blocked || queued || Boolean(current && queue && ["HELD", "REVIEW"].includes(queue.state))}
        onClick={() => open("generate")}>오늘 뉴스 생성</button>}
    </section>

    <div className="ops-columns">
      <section className="ops-block">
        <h2>기사 검수</h2>
        {queue ? <>
          <p>{queue.briefingDate} · {stateName[queue.state]} · {queue.stories.length}건</p>
          {!current && <p>최근 판을 보고 있습니다. 정기 발송은 오늘 발행본만 가능합니다.</p>}
          <div className="ops-actions">
            <button onClick={() => open("approve")} disabled={blocked || !approve || !queue.revision || queue.state === "APPROVED"}>최종 승인</button>
            <button onClick={() => open("hold")} disabled={blocked || queue.state === "HELD"}>발행 보류</button>
            <button className="ops-danger" onClick={() => open("incident")} disabled={blocked}>긴급 발행 중단</button>
          </div>
          {!approve && queue.stories.length > 0 && <p>전체 승인에는 모든 기사의 검증 완료와 문장 근거가 필요합니다. 재검토와 보류 상태도 확인해 주세요.</p>}
          {!queue.revision && <p>검토한 발행본의 버전을 확인할 수 없습니다. 새로고침한 뒤 승인해 주세요.</p>}
          {queue.stories.map(story => <button key={story.id} className="ops-row" disabled={blocked} onClick={() => open(story)}>
            <span>{story.order} · {stateName[story.editorialState]} · 품질 {story.qualityScore}점</span>
            <strong>{story.title}</strong>
            <span>근거 문장 {story.claims}개 · 출처 {story.sources}곳</span>
          </button>)}
          {!queue.stories.length && <p>이 판에는 검수할 기사가 없어요.</p>}
        </> : <p>아직 발행본이 없어요.</p>}
      </section>
      <section className="ops-block">
        <h2>정기 알림</h2>
        <p>{schedule.date} · 한국 시간</p>
        <dl className="ops-numbers">
          <div><dt>제공자 접수</dt><dd>{schedule.providerAccepted}건</dd></div>
          <div><dt>실패·만료</dt><dd>{schedule.failed}건</dd></div>
          <div><dt>대기</dt><dd>{schedule.pending}건</dd></div>
        </dl>
        <p>제공자가 접수하더라도 기기 화면에 표시되지 않을 수 있어요.</p>
        <p>정기 발송은 평일 오전 7시 30분부터 8시 전까지 대상 기기에만 요청합니다.</p>
        <div className="ops-actions">
          <button disabled={!dispatchable || !regularDispatchOpen() || !build.activeSubscriptions} onClick={() => open("dispatch")}>정기 알림 발송</button>
          <button disabled={!dispatchable || !schedule.retryableFailed} onClick={() => open("retry")}>실패 건 재시도</button>
        </div>
        <p>재시도 가능 {schedule.retryableFailed ?? "미확인"}{schedule.retryableFailed != null && "건"}</p>
      </section>
    </div>
    <OperationStats data={data} />
    {modal && <StudioDialog modal={modal} data={data} actor={actor.trim()} busy={busy} stale={stale} error={error}
      close={() => { setModal(undefined); if (!stale) setError(""); }} confirm={confirm} save={change => void run(change)} />}
  </div>;
}

function OperationStats({ data }: { data: Snapshot }) {
  const m = data.metrics;
  const votes = Object.entries(m.premiumFeatureVotes30d ?? {}).sort((a, b) => b[1] - a[1]);
  return <>
    <section className="ops-block">
      <h2>독자 활동</h2>
      <p>활성 기기 {m.activeSubscriptions}대 · 방문일은 한국 날짜 기준입니다.</p>
      <dl className="ops-numbers">{[
        ["30일 독자", m.uniqueReaders30d], ["30일 중 2일 이상", m.returningReaders30d],
        ["7일 중 5일 이상", m.loyalReaders7d], ["14일 중 10일 이상", m.loyalReaders14d],
        ["30일 중 20일 이상", m.loyalReaders30d], ["30일 평균 방문일", m.averageActiveDays30d],
        ["30일 열람", m.opens30d], ["완독", m.completed30d], ["원문 이동", m.sourceOpens30d], ["공유", m.shares30d],
      ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
      <p>최근 30일 기능 관심 표시 {m.premiumIntent30d ?? 0}건</p>
      {votes.map(([name, value]) => <p key={name}>{topics[name] ?? name} · {value}건</p>)}
    </section>
    <div className="ops-columns">
      <section className="ops-block">
        <h2>감사 기록</h2>
        {!data.audits.length && <p>아직 기록이 없어요.</p>}
        {data.audits.slice(0, 8).map(row => <p key={row.id}>{row.action} · {row.actor}<br />{time(row.createdAt)}</p>)}
      </section>
      <section className="ops-block">
        <h2>최근 발송 기록</h2>
        {!data.attempts.length && <p>아직 기록이 없어요.</p>}
        {data.attempts.slice(0, 8).map(row => <p key={row.id}>발행본 {row.editionId} · {attempts[row.state] ?? row.state} · {row.attempts}회<br />
          {time(row.deliveredAt || row.lastAttemptAt)} {row.error}</p>)}
      </section>
    </div>
  </>;
}
