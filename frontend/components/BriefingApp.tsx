"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Clock3 } from "lucide-react";
import { SiteFooter, SiteHeader, NotificationLink } from "@/components/SiteChrome";
import { MorningHorizon } from "./MorningArt";
import { ReportIssue } from "@/components/ReportIssue";
import type { Briefing, Story } from "@/lib/briefing";
import { confirmationLabel, editionSourceCount, newsPhotoUrl, savedTimeLabel, validEditionDate } from "@/lib/daily-letter";
import { coreStories, coverageDate, editionReadingTime, formatIssueDate, issueNotice, nextAlertLabel, storyHref } from "@/lib/edition";
import { useReceivedEdition } from "@/lib/use-received-edition";
import { frontPageDetail } from "@/lib/received-reading";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function useKoreaSchedule() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      setNow(new Date());
      timer = window.setTimeout(sync, 60_000 - Date.now() % 60_000);
    }
    sync();
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return now;
}

export function BriefingApp() {
  const now = useKoreaSchedule();
  const [report, setReport] = useState<{ date: string; withdrawn?: boolean }>();
  const trackReport = useCallback((date?: string) => {
    setReport(current => current?.date === date ? current : date ? { date } : undefined);
  }, []);
  const onWithdraw = useCallback((date?: string) => {
    setReport(current => current && (!date || current.date === date) ? { ...current, withdrawn: true } : current);
  }, []);
  const { date: requestedDate, result, refreshing, retry } = useReceivedEdition(false, {
    now, pauseRefresh: Boolean(report && !report.withdrawn), onWithdraw,
  });
  const edition = result.data?.productionReady && result.data.briefingDate && validEditionDate(result.data.briefingDate)
    ? result.data : undefined;
  const date = edition?.briefingDate;
  const loading = result.state === "loading";
  const unavailable = result.state === "error";
  const invalid = result.state === "invalid";
  const withdrawn = result.state === "withdrawn";
  const cleared = result.state === "cleared";
  const coverage = date && (edition?.coverageDate && validEditionDate(edition.coverageDate) ? edition.coverageDate : coverageDate(date));
  const notice = date && now && !requestedDate ? issueNotice(date, now) : "";
  const latestLink = requestedDate && <a className="latest-link" href={base + "/"}>최근 뉴스 보기</a>;
  const duration = edition && editionReadingTime(edition.readMinutes);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = ["ios-guide", "subscribe"].find(key => params.get(key) === "1");
    if (flag) window.location.replace(base + "/preferences/?" + flag + "=1#notifications");
  }, []);

  return <div className="morning">
    <a className="morning-skip" href="#archive">주요 뉴스로 건너뛰기</a>
    <SiteHeader />
    <main>
      <div className="issue-mast" id="top">
        <div>
          <h1>{date ? <><time dateTime={date}>{formatIssueDate(date)}</time><small>발행</small></> : loading ? "아침결 뉴스를 불러오는 중" : "최근 발행 뉴스"}</h1>
          <p className="issue-coverage">{date && coverage && <time dateTime={coverage}>
            {coverage.slice(0, 4) === date.slice(0, 4) ? formatIssueDate(coverage).slice(6, -4) : formatIssueDate(coverage).slice(0, -4)} 보도 기준
          </time>}<MorningHorizon /></p>
          <p className="issue-slot">다음 알림 <strong>{now ? nextAlertLabel(now) : "평일 오전 7시 30분"}</strong> <span>한국 시간</span></p>
        </div>
      </div>
      <section className="front-edition" id="archive" aria-labelledby="edition-heading" tabIndex={-1} aria-busy={loading}>
        <h2 id="edition-heading">주요 뉴스</h2>
        {edition && date && (result.state === "cached" || notice || latestLink) && <p className="issue-notice">
          {result.state === "cached" ? "이 기기에 저장된 발행본" : notice}
          {edition.stories.length > 0 && latestLink}
        </p>}
        {result.state === "cached" && <p className="edition-retry" role="status">
          {result.receivedAt && <span className="saved-time">{savedTimeLabel(result.receivedAt)}</span>}
          {requestedDate ? "이후 정정 내용을 불러오지 못했어요." : "최신 발행본과 정정 내용을 불러오지 못했어요."}{" "}
          <button disabled={refreshing} onClick={retry}>{refreshing ? "확인 중" : "다시 확인"}</button>
        </p>}
        {loading ? <div className="issue-placeholder" role="status">기사를 불러오고 있어요.</div>
          : edition && date && edition.stories.length > 0
            ? <>
              <NewsFront briefing={edition} date={date} />
              <Link className="all-news-link" prefetch={false} href={"/briefing/?date=" + date}>
                전체 뉴스 읽기 <span>{edition.stories.length}건</span>
                {duration && <span className="issue-duration"><Clock3 size={15} aria-hidden="true" />{duration}</span>}
                <ArrowRight size={20} aria-hidden="true"/>
              </Link>
            </>
            : invalid ? <div className="issue-problem" role="alert">
              <h3>주소에 적힌 날짜를 확인해 주세요.</h3>
              <p>최근 뉴스를 보거나 지난 뉴스에서 발행일을 다시 고를 수 있어요.</p>
              {latestLink}
              <Link href="/archive/" prefetch={false}>지난 뉴스 보기</Link>
            </div> : <div className="issue-problem" role={unavailable ? "alert" : "status"}>
              <h3>{cleared ? "다른 창에서 기기 정보가 바뀌었어요"
                : withdrawn ? (requestedDate ? "이 날짜에 공개된 발행본이 없어요" : "지금은 공개된 발행본이 없어요")
                : unavailable ? "뉴스를 불러오지 못했어요." : "아직 읽을 수 있는 기사가 없어요."}</h3>
              <p>{cleared ? "이전 기기의 기록을 닫았어요. 지금 설정으로 뉴스를 불러올 수 있어요."
                : withdrawn ? "아직 발행되지 않았거나 공개가 중단된 뉴스예요. 지난 뉴스도 살펴보세요."
                : unavailable ? "연결을 확인한 뒤 다시 시도해 주세요." : "편집을 마친 기사가 발행되면 여기에 표시됩니다."}</p>
              <button type="button" onClick={retry}>{cleared ? "다시 연결" : "다시 시도"}</button>
              {latestLink}
              <Link href="/archive/" prefetch={false}>지난 뉴스 보기</Link>
            </div>}
      </section>
      <section id="how-it-works" className="morning-reminder">
        <svg className="reminder-bell" aria-hidden="true" viewBox="0 0 72 64" fill="none">
          <circle cx="32" cy="34" r="28" fill="#d7f2e6" />
          <g transform="rotate(-14 32 34)" stroke="#114c3b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="32" cy="48" r="5" fill="#fff" />
            <circle cx="32" cy="17" r="3.5" fill="#ffda83" />
            <path d="M14 45C24 34 14 20 32 20S40 34 50 45Z" fill="#ffca5b" />
            <path d="M24 33Q24 27 29 26" stroke="white" />
            <path d="M49 22Q53 26 53 31M12 31Q12 26 16 22" />
          </g>
          <path fill="#e29620" d="M56 0Q57 10 66 11Q57 12 56 22Q55 12 46 11Q55 10 56 0M66 19Q67 24 72 25Q67 26 66 31Q65 26 60 25Q65 24 66 19" />
        </svg>
        <div>
          <h2>평일 아침 7시 30분 알림</h2>
          <p>알림을 누르면 그날의 전체 뉴스가 열려요. 주말에는 쉬어요.</p>
        </div>
        <NotificationLink className="morning-cta" />
      </section>
      <section className="morning-guidance" aria-label="이용 안내">
        <div>
          <h2>아침결의 편집 원칙</h2>
          <p>전날 보도에서 생활에 미치는 영향과 시급성을 살펴 주요 뉴스를 고릅니다. 출처가 많은 순서와는 다를 수 있어요.</p>
          <p>문장의 근거와 관련 보도를 구분하고, 추가로 확인할 부분과 정정한 내용을 기사에 남깁니다.</p>
          <Link href="/trust/" prefetch={false}>서비스 원칙 보기 <ChevronRight size={17} aria-hidden="true" /></Link>
          {(edition || (report && !cleared)) && <ReportIssue
            stories={edition?.stories ?? []} date={date} withdrawn={report?.withdrawn} onEditingChange={trackReport} />}
        </div>
        <div>
          <h2>자주 묻는 질문</h2>
          <details><summary>지난 기사도 찾을 수 있나요?</summary>
            <p>지난 뉴스에서 기사 제목을 검색하거나 발행일과 분야를 선택하세요.</p>
            <Link href="/archive/" prefetch={false}>지난 뉴스 검색 <ChevronRight size={17} aria-hidden="true" /></Link>
          </details>
          <details><summary>알림은 무료인가요?</summary><p>회원가입이나 결제 없이 이 기기에서 받을 수 있습니다. 기기별로 등록하고 언제든 해지할 수 있어요.</p></details>
          <details><summary>아이폰에서 알림을 받으려면요?</summary><p>Safari에서 홈 화면에 아침결을 추가한 뒤, 추가한 아이콘으로 열어 알림을 허용하세요.</p>
            <Link href="/preferences/?ios-guide=1#notifications" prefetch={false}>설치 방법 보기 <ChevronRight size={17} aria-hidden="true"/></Link>
          </details>
          <details><summary>기사에 오류가 있으면 어떻게 하나요?</summary><p>기사 안의 ‘오류 신고’에서 문제가 된 문장을 알려주세요. 신고를 저장하면 접수 안내가 표시됩니다.</p></details>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>;
}

function NewsFront({ briefing, date }: { briefing: Briefing; date: string }) {
  const stories = coreStories(briefing);
  if (!stories.length) return <p className="edition-retry">추가 확인이 필요한 뉴스는 전체 목록에서 확인할 수 있어요.</p>;
  // Reserve full title width on small screens without waiting for fonts
  // or measuring after paint. This never changes selection or title text.
  const long = stories.length === 3 && stories.reduce((sum, story) => sum + story.title.length, 0) > 96;
  return <ol className="issue-leads" data-count={stories.length} data-long={long || undefined}>
    {stories.map((story, index) => <li key={story.id}>
      <FrontStory story={story} date={date} index={index} />
    </li>)}
  </ol>;
}

function FrontStory({ story, date, index }: { story: Story; date: string; index: number }) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? null : newsPhotoUrl(story.imageUrl);
  const count = editionSourceCount(story);
  const status = confirmationLabel(story);
  const detail = frontPageDetail(story);
  const publisher = story.imagePublisher?.trim();
  return <article>
    <Link href={storyHref(date, story.id)} prefetch={false} className="front-story">
      <div className="front-copy">
        <div className="front-category">
          <span aria-hidden="true">0{index + 1}</span>{story.category}
          {status && <span className="front-caution">{status}</span>}
        </div>
        <h3>{story.title}</h3>
        {detail && <p className="front-summary">{detail}</p>}
        {(count > 0 || (photo && publisher)) && <p className="front-credit">
          {count > 0 && <span>출처 {count}곳</span>}
          {photo && publisher && <span>사진 {publisher}</span>}
        </p>}
      </div>
      {photo && <figure>
        <Image unoptimized src={photo} alt="" width={420} height={252}
          loading="eager" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </figure>}
    </Link>
  </article>;
}
