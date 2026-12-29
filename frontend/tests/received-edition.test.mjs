import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { renderPreviewEml, renderReceivedMail } from "../lib/newsletter/render-received-mail.mjs";
import { articleEvidence, corroboratedStatements, composeReceivedReading, relatedGlossaryTerm, storyPreview } from "../lib/received-reading.ts";
import { explainHeadline, transitExample } from "../lib/reading-guide.ts";
import { editionNote, notesDecember15 } from "../lib/newsletter/edition-notes.ts";
import { earlierEditions, readerQuestion } from "../lib/reading-context.ts";
import { showAdditionalFigures } from "../lib/received-reading.ts";

test("기사 질문은 같은 분야·주제에서만 보이고 정정이나 출처 충돌을 넘지 않는다", () => {
  const story = { category: "금융", title: "미국과 금리차 1%포인트", summary: "", verificationStatus: "VERIFIED", sources: [] };
  assert.match(readerQuestion(story).heading, /퍼센트포인트/);
  assert.equal(readerQuestion({ ...story, title: "대출금리 1% 적용" }), null);
  assert.equal(readerQuestion({ ...story, title: "지방 주택담보대출 규제 강화, 내년 6월까지 유예" }), null);
  assert.match(readerQuestion({ ...story, title: "스트레스 DSR 적용" }).publisher, /금융위원회/);
  assert.equal(readerQuestion({ ...story, category: "스포츠" }), null);
  assert.equal(readerQuestion({ ...story, corrections: [{ reason: "수치 정정" }] }), null);
  for (const verificationStatus of ["SINGLE_SOURCE", "CONFLICTING"]) {
    assert.equal(readerQuestion({ ...story, verificationStatus }), null);
  }
});

test("상승·하락과 비교 통화, 통계의 기준을 구분해 풀이한다", () => {
  const question = (category, title, summary = "") => readerQuestion({ category, title, summary, verificationStatus: "VERIFIED" });
  for (const movement of ["상승", "하락"]) {
    const fx = question("금융", "원·달러 환율 " + movement);
    assert.match(fx.heading, /원화 가치/);
    assert.match(fx.answer, /오르면.*더 많이.*내리면.*더 적은/);
    assert.doesNotMatch(fx.answer, /엔화/);
  }
  assert.doesNotMatch(question("금융", "원·엔 환율 상승").answer, /달러/);
  assert.match(question("경제", "한은 물가 전망", "물가안정목표인 2%를 웃돈다.").answer, /지난해 같은 시기/);
  assert.equal(question("경제", "한국은행 생활물가", "개별 품목이 2% 올랐다."), null);
  assert.match(question("경제", "금통위 금리 소수의견").answer, /의결 결과/);
  assert.match(question("사회", "1인 가구 비율", "전체 가구의 30%다.").answer, /가구 수/);
  assert.equal(question("사회", "1인 가구 설문", "전체 응답자의 30%다."), null);
  assert.match(question("테크", "AI 연구", "피지컬 AI 분야를 키운다.").answer, /로봇/);
  assert.equal(question("테크", "AI 연구", "AI 데이터센터를 짓는다."), null);
  assert.match(question("국제", "G20서 관세 논의", "G20 정상회의에서 논의했다.").answer, /회원 명단/);
  assert.equal(question("국제", "다른 회의 소식", "G20 정상회의에서도 논의했다."), null);
});

test("더 긴 환율 문장이 같은 시각·가격을 포함하고 두 매체가 인용될 때만 짧은 반복을 줄인다", () => {
  const sources = [{ publisher: "일간", url: "https://a.example/" }, { publisher: "경제", url: "https://b.example/" }];
  const oneLineSummary = "15일 오후 3시 30분 기준 달러당 1,344.4원을 기록했다.";
  const full = "15일 서울 외환시장에서 원·달러 환율은 오후 3시 30분 기준 전 거래일보다 22.1원 오른 달러당 1,344.4원을 기록했다.";
  const other = "장중 1,345.0원까지 올랐다.";
  const story = { title: "원·달러 환율 상승", oneLineSummary, summary: full + " " + other,
    verificationStatus: "VERIFIED", claims: [full, other].map(statement => ({ statement, sources })) };
  const body = update => {
    const { keyPoints, explanation, rest } = composeReceivedReading({ ...story, ...update });
    return [...keyPoints, ...explanation, ...rest];
  };
  assert.deepEqual(body({}), [full, other]);
  for (const [from, to] of [["15일", "14일"], ["30분", "15분"], ["달러당", "100엔당"], ["1,344", "1,345"], ["기록했다", "기록하지 않았다"]]) {
    const different = oneLineSummary.replace(from, to);
    assert.ok(body({ oneLineSummary: different }).includes(different));
  }
  assert.ok(body({ claims: [{ statement: full, sources: [sources[0]] }] }).includes(oneLineSummary));
  assert.ok(body({ verificationStatus: "CONFLICTING" }).includes(oneLineSummary));
  assert.ok(body({ summary: full.replace("오른", "내린") + " " + other }).includes(oneLineSummary));
  const quote = "물가가 목표에 수렴할 때까지 대응하겠다고 말했다.";
  const attributed = "홍길동 한국은행 총재는 " + quote;
  assert.deepEqual(body({ oneLineSummary: quote, summary: attributed + " " + other,
    claims: [attributed, other].map(statement => ({ statement, sources })) }), [attributed, other]);
});

test("가구 비중은 기준 시점과 모집단이 같을 때만 합친다", () => {
  const sources = [{ url: "https://a.example/" }, { url: "https://b.example/" }];
  const full = "지난해 국내 1인 가구는 전체 가구의 30%인 600만 가구로 집계됐다.";
  const story = { title: "국내 1인 가구 역대 최다", summary: full + " 올해 조사는 진행 중이다.",
    verificationStatus: "VERIFIED", claims: [{ statement: full, sources }] };
  const lead = "지난해 전체 가구의 30%를 차지했다.";
  assert.deepEqual(composeReceivedReading({ ...story, oneLineSummary: lead }).keyPoints, [full]);
  for (const oneLineSummary of [lead.replace("지난해", "올해"), lead.replace("전체", "서울"), lead.replace("30%", "31%")]) {
    assert.ok(composeReceivedReading({ ...story, oneLineSummary }).keyPoints.includes(oneLineSummary));
  }
});

test("누적 귀환과 이번 교환, 승인과 채택을 구별하며 정정이나 단독 보도에는 해석을 덧붙이지 않는다", () => {
  const story = { title: "러시아·우크라이나, 개전 후 최대 규모 포로 교환 시작", verificationStatus: "DEVELOPING",
    summary: "러시아와 우크라이나가 전쟁 발발 이후 최대 규모의 포로 교환을 시작했다. 개전 이후 귀환한 포로는 모두 100명이다." };
  assert.match(explainHeadline(story).text, /이번 교환/);
  assert.deepEqual(composeReceivedReading(story).keyPoints, ["개전 이후 귀환한 포로는 모두 100명이다."]);
  const eu = { title: "EU 회원국 승인", verificationStatus: "DEVELOPING",
    summary: "EU 집행위원회의 최종 채택 절차가 완료되면 모든 회원국에서 사용할 수 있다." };
  assert.match(explainHeadline(eu).text, /조건/);
  assert.equal(explainHeadline({ ...eu, summary: "최종 채택을 마쳤다." }), null);
  for (const update of [{ corrections: [{}] }, { verificationStatus: "SINGLE_SOURCE" }, { verificationStatus: "CONFLICTING" }]) {
    assert.equal(explainHeadline({ ...story, ...update }), null);
    assert.equal(explainHeadline({ ...eu, ...update }), null);
  }
});

test("이전 보도는 현재 발행일·기사·원문이 모두 맞을 때만 시간순으로 연결한다", () => {
  const story = {
    id: 4000, title: "국회, 조희대 대법원장 탄핵소추안 가결", verificationStatus: "VERIFIED",
    sources: [{ url: "https://www.getnews.co.kr/news/articleView.html?idxno=890352" }],
  };
  const date = "2026-12-11";
  assert.deepEqual(earlierEditions(story, date).map(item => item.date), ["2026-12-09", "2026-12-10"]);
  assert.deepEqual(earlierEditions(story, "2026-12-10"), []);
  for (const update of [{ id: 4001 }, { title: "다른 안건" }, { sources: [] }, { corrections: [{}] }, { verificationStatus: "CONFLICTING" }]) {
    assert.deepEqual(earlierEditions({ ...story, ...update }, date), []);
  }
});

test("본문에 빠진 전 거래일 차이는 원문 둘과 묶어 펼치며 같은 매체·정정·불일치에서는 접어 둔다", () => {
  const sources = [{ publisher: "일간", url: "https://first.example/" }, { publisher: "뉴스", url: "https://second.example/" }];
  const statement = "전 거래일보다 0.6원 올랐다.";
  const story = { title: "원·달러 환율 상승", summary: "종가는 1,342.1원이다.", verificationStatus: "VERIFIED", claims: [{ statement, sources }] };
  assert.equal(showAdditionalFigures(story), true);
  assert.equal(showAdditionalFigures({ ...story, whyItMatters: statement }), false);
  assert.equal(showAdditionalFigures({ ...story, claims: [{ statement, sources: [sources[0], sources[0]] }] }), false);
  assert.equal(showAdditionalFigures({ ...story, uncertainty: "수치가 매체별로 다르다." }), false);
  assert.equal(showAdditionalFigures({ ...story, corrections: [{}] }), false);
  assert.equal(showAdditionalFigures({ ...story, verificationStatus: "DEVELOPING" }), false);
});

test("날짜별 추가 보도는 같은 원문과 제목일 때만 연결하고 정정·출처 충돌 시 숨긴다", () => {
  const titles = new Set();
  for (const note of notesDecember15) {
    const article = { title: note.title, verificationStatus: "DEVELOPING", sources: [{ url: note.original, publishedAt: "2026-12-14T12:40Z" }] };
    assert.equal(editionNote(article), note);
    assert.equal(editionNote({ ...article, title: article.title + " (수정)" }), undefined);
    assert.equal(editionNote({ ...article, sources: [] }), undefined);
    assert.equal(editionNote({ ...article, corrections: [{ reason: "정정" }] }), undefined);
    assert.equal(editionNote({ ...article, verificationStatus: "CONFLICTING" }), undefined);
    assert.equal(editionNote({ ...article, verificationStatus: "SINGLE_SOURCE" }), undefined);
    assert.equal(editionNote({ ...article, sources: [{ url: note.original, publishedAt: "2026-12-15T12:40Z" }] }), undefined);
    assert.equal(new Set(note.links.map(([,url]) => new URL(url).hostname)).size, 2);
    for (const [publisher, url] of note.links) {
      assert.ok(publisher);
      assert.equal(new URL(url).protocol, "https:");
    }
    titles.add(article.title);
  }
  assert.equal(titles.size, 14);
});

test("환급 예시는 출처·기준·한도를 모두 대조하고 정정과 충돌에는 표시하지 않는다", () => {
  const sources = [{ publisher: "방송", url: "https://TV.example/1" }, { publisher: "신문", url: "https://paper.example/1" }];
  const condition = { statement: "월 대중교통비가 5만 원을 넘으면 초과 이용액을 환급한다.", sources };
  const limit = { statement: "추가 환급액은 월 최대 2만 원이다.", sources };
  const story = {
    title: "대중교통 환급 안내", verificationStatus: "VERIFIED",
    summary: "한 달 대중교통비로 5만 원을 넘게 쓰면 초과 이용액을 환급받을 수 있다. " + limit.statement,
    claims: [condition, limit],
  };
  const example = (patch) => {
    const input = { ...story, ...patch };
    return transitExample(input, corroboratedStatements(input));
  };
  assert.deepEqual(example({}).map(row => row.refund), [0, 10000, 20000]);
  for (const patch of [
    { claims: [condition] }, { claims: [limit, { ...condition, sources: [sources[0], sources[0]] }] },
    { verificationStatus: "DEVELOPING" }, { verificationStatus: "SINGLE_SOURCE" }, { verificationStatus: "CONFLICTING" },
    { corrections: [{ reason: "적용 대상 변경" }] }, { uncertainty: "지원 금액은 미정이다." },
    { summary: story.summary.replace("2만", "3만") }, { summary: story.summary.replace("초과", "초과분의 20%에 해당하는") },
    { summary: story.summary + " 별도 지원은 3만 원이다." },
    { summary: story.summary + " 해당 안내는 오보로 판명돼 폐기됐다." },
  ]) assert.equal(example(patch), null);
});

test("해설은 후보자 발언과 환급의 의미만 풀이하며 정정 전 해석은 남기지 않는다", () => {
  const speech = { title: "장관 후보자 발언", summary: "후보자는 정부의 공식 입장이 아니라고 밝혔다." };
  assert.match(explainHeadline(speech).heading, /후보자/);
  assert.equal(explainHeadline({ ...speech, corrections: [{}] }), null);
  const transit = { title: "버스 요금 지원", summary: "이용료를 전액 환급하는 방식이다." };
  assert.match(explainHeadline(transit).text, /대상/);
  assert.equal(explainHeadline({ ...transit, summary: "교통비를 전액 환급하는 방식은 아니다." }), null);
  assert.equal(explainHeadline({ ...transit, verificationStatus: "CONFLICTING" }), null);
});

const origin = "https://morningnews.coders.kr";
const date = "2026-11-06";
const delivery = `${origin}/briefing/delivery/?date=${date}`;
const edition = count => ({
  briefingDate: date, dateLabel: "11월 6일 금요일",
  stories: Array.from({ length: count }, (_, i) => ({
    id: 200 + i, category: i === 27 ? "e스포츠" : "사회", title: `검증용으로 작성한 긴 기사 제목 ${i + 1}번 — 한국어 문장을 길게 써도 모든 링크가 남습니다.`,
  })),
});

const crossLinks = [
  { publisher: "출처 A", url: "https://a.example/news" },
  { publisher: "출처 B", url: "https://b.example/news" },
];
const startDate = "새 기준은 2027년 3월부터 적용된다.";
const primaryCaveat = "지역별 접수 일정은 아직 확인되지 않았다.";
const plainCaveat = "제공된 기사 설명만으로는 신청 서류를 확인할 수 없다.";
const sameAsHeadline = "서울시가 어린이 버스 지원 대상을 확대했다.";
const readingFixture = {
  title: "서울시 어린이 버스 지원 대상 확대",
  oneLineSummary: sameAsHeadline,
  summary: `${sameAsHeadline} ${startDate} 지역별 접수 창구는 지자체가 안내한다.`,
  plainExplanation: `지원 대상을 넓혀 이용할 수 있는 가족이 늘어난다. ${plainCaveat}`,
  backgroundContext: "기존에는 정해진 연령대에만 지원을 제공했다.",
  whyItMatters: "대상이 달라지면 기존에 이용하지 못하던 가족도 확인할 필요가 있다.",
  uncertainty: primaryCaveat,
  verificationStatus: "DEVELOPING",
  claims: [
    { statement: startDate, sources: crossLinks },
    { statement: "전국에 태풍 경보가 발령됐다.", sources: crossLinks },
  ],
};

test("mobile copy elevates a distinct, linked fact already in the article instead of the headline echo", () => {
  const reading = composeReceivedReading(readingFixture);
  assert.deepEqual(reading.keyPoints, [startDate]);
  assert.deepEqual(reading.cautions, [primaryCaveat, plainCaveat]);
  assert.deepEqual(reading.explanation, ["지원 대상을 넓혀 이용할 수 있는 가족이 늘어난다.", "지역별 접수 창구는 지자체가 안내한다."]);
  assert.ok(reading.background.length);
  assert.doesNotMatch(JSON.stringify(reading), /태풍|서울시가 어린이 버스 지원 대상을 확대했다/);
});

test("article notes keep negation, proposed dates and different numeric units or values", () => {
  const reading = composeReceivedReading({
    title: "지원금 5만 원 지급 확정",
    oneLineSummary: "지원금 5만 원 지급은 아직 확정되지 않았다.",
    summary: "지원금 7만 원 지급은 검토 중이다. 지원 대상은 1,000명이다. 안내 발송 건수는 1,000건이다.",
    whyItMatters: "",
  });
  assert.ok(reading.cautions.includes("지원금 5만 원 지급은 아직 확정되지 않았다."));
  const content = [...reading.keyPoints, ...reading.explanation, ...reading.rest].join(" ");
  assert.match(content, /7만 원 지급은 검토 중이다/);
  assert.match(content, /1,000명/);
  assert.match(content, /1,000건/);
});

test("a fact already in either headline clause is not treated as new information", () => {
  const secondClause = "지원 신청 기간이 연장됐다.";
  const newDetail = "온라인 접수 창구는 2027년에 연다.";
  const reading = composeReceivedReading({
    title: "대상 2만 가구로 확대…지원 신청 기간 연장",
    oneLineSummary: secondClause,
    summary: `${secondClause} ${newDetail}`,
    whyItMatters: "",
    claims: [{ statement: secondClause, sources: crossLinks }, { statement: newDetail, sources: crossLinks }],
  });
  assert.deepEqual(reading.keyPoints, [newDetail]);
  assert.ok(!reading.explanation.includes(secondClause));
});

test("unrelated or same-outlet claims do not get promoted ahead of existing simple copy", () => {
  const lead = "서울시가 신청 절차를 지역별로 안내한다.";
  const reading = composeReceivedReading({
    ...readingFixture,
    oneLineSummary: lead,
    claims: [{
      statement: startDate,
      sources: [{ url: "https://a.example/news/1" }, { url: "https://m.a.example/news/2" }],
    }],
  });
  assert.deepEqual(reading.keyPoints, [lead]);
  assert.match([...reading.explanation, ...reading.rest].join(" "), /2027년 3월부터 적용된다/);
});

test("an evidence paraphrase cannot silently broaden a qualified report in the reading highlights", () => {
  const report = "일부 지역 보건소가 주말 야간 진료를 시작했다.";
  const broader = "지역 보건소가 주말 야간 진료를 시작했다.";
  const reading = composeReceivedReading({
    title: "주말 진료 안내", oneLineSummary: "", summary: report,
    verificationStatus: "VERIFIED", claims: [{ statement: broader, sources: crossLinks }],
  });
  assert.deepEqual(reading.keyPoints, [report]);
  assert.ok(!reading.keyPoints.includes(broader));
});

test("two domains carrying the same named outlet are not counted twice for promotion", () => {
  const lead = "시청이 버스 신청 창구를 공지한다.";
  const story = {
    ...readingFixture, oneLineSummary: lead,
    claims: [{ statement: startDate, sources: [
      { url: "https://a.example/story", publisher: "시민 신문" },
      { url: "https://other.example/copy", publisher: "시민신문" },
    ] }],
  };
  assert.deepEqual(composeReceivedReading(story).keyPoints, [lead]);
  assert.equal(articleEvidence(story)[0].sources.length, 2);
});

test("a recap does not repeat its headline figure or discard other facts with that figure", () => {
  const lead = "한전 시스템에서 약 152만 명의 개인정보가 유출됐다.";
  const detail = "유출 규모는 약 152만 명으로 파악됐다.";
  const other = "약 152만 명에게 사고 안내문을 발송했다.";
  const response = "한전은 정보보안체계를 개선하겠다고 밝혔다.";
  const reading = composeReceivedReading({
    title: "한전 개인정보 유출", oneLineSummary: lead, summary: [detail, other, response].join(" "),
    plainExplanation: "개인정보가 담긴 두 서비스의 이용자가 영향을 받았다.",
    verificationStatus: "VERIFIED",
    claims: [detail, other, response].map(statement => ({ statement, sources: crossLinks })),
  });
  assert.deepEqual(reading.keyPoints, [lead, response]);
  assert.deepEqual(reading.explanation, ["개인정보가 담긴 두 서비스의 이용자가 영향을 받았다."]);
  assert.ok([...reading.explanation, ...reading.rest].includes(other));
  assert.ok([...reading.explanation, ...reading.rest].includes(detail));
});

test("a correction supersedes every old explanation even if the opening sentence did not change", () => {
  const opening = "버스 이용료 지원 기준이 바뀐다.";
  const current = "수정한 기준은 3월부터 적용한다.";
  const old = "종전 기준은 5월부터 적용한다.";
  const corrected = {
    ...readingFixture,
    summary: [opening, current].join(" "), oneLineSummary: opening,
    corrections: [{ correctedAt: "2026-12-15T08:00:00+09:00", reason: "적용 시점 정정" }],
    plainExplanation: old, backgroundContext: old, whyItMatters: old, whatToWatch: old,
    uncertainty: "5월 이후 일정은 확인되지 않았다.",
    claims: [old, current].map(statement => ({ statement, sources: crossLinks })),
  };
  assert.deepEqual(articleEvidence(corrected).map(claim => claim.statement), [current]);
  assert.deepEqual(composeReceivedReading(corrected).keyPoints, [opening, current]);
  assert.doesNotMatch(JSON.stringify(composeReceivedReading(corrected)), /5월/);
  const changedLead = { ...corrected, oneLineSummary: old, summary: current };
  assert.deepEqual(storyPreview(changedLead), { text: current, caution: false });
  assert.doesNotMatch(JSON.stringify(composeReceivedReading(changedLead)), /5월/);
});

test("a name correction with an unchanged opening retains context but not stale numbers from any field", () => {
  const followUp = "시청은 월요일에 접수 창구를 공개한다.";
  const old = "예전 지원 한도는 7만 원이었다.";
  const story = {
    ...readingFixture,
    summary: [sameAsHeadline, startDate].join(" "),
    corrections: [{ correctedAt: "2026-12-15T08:00:00+09:00", reason: "조례 이름 정정" }],
    plainExplanation: [readingFixture.plainExplanation, old].join(" "),
    backgroundContext: [readingFixture.backgroundContext, old].join(" "),
    whyItMatters: [readingFixture.whyItMatters, old].join(" "),
    whatToWatch: [followUp, old].join(" "),
    uncertainty: [primaryCaveat, old].join(" "),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, [startDate]);
  assert.equal(reading.hasPlainExplanation, true);
  assert.deepEqual(reading.background, [readingFixture.backgroundContext]);
  assert.deepEqual(reading.impact, [readingFixture.whyItMatters]);
  assert.deepEqual(reading.watch, [followUp]);
  assert.deepEqual(reading.cautions, [primaryCaveat, plainCaveat]);
  assert.deepEqual(articleEvidence(story).map(claim => claim.statement), [startDate]);
  assert.doesNotMatch(JSON.stringify(reading), /7만 원/);
});

test("an unrelated named official never becomes the lead solely by appearing first or in multiple fields", () => {
  const unrelated = "다른 나라 대통령은 국제회의 참석을 위해 출국했다.";
  const detail = "소방 당국은 피해 지역을 수색 중이다.";
  const story = {
    title: "지진 피해 지역 구조 현황", oneLineSummary: unrelated,
    summary: [unrelated, detail].join(" "), plainExplanation: unrelated, whyItMatters: unrelated,
    claims: [{ statement: unrelated, sources: crossLinks }], verificationStatus: "VERIFIED",
  };
  const { supplemental, ...main } = composeReceivedReading(story);
  assert.deepEqual(supplemental, [unrelated]);
  assert.deepEqual(articleEvidence(story), []);
  assert.deepEqual(main.keyPoints, [detail]);
  assert.doesNotMatch(JSON.stringify(main), /출국/);
  assert.deepEqual(storyPreview(story), { text: detail, caution: false });
});

test("inspection criteria are not an unrelated coach's report", () => {
  const eligibility = "대상은 20인 미만 사업장과 공사금액 10억 원 미만 현장으로, 노동권 보호를 위한 감독이 이뤄진다.";
  const impact = "대상 사업장에서 안전 감독이 시작된다.";
  const separate = "김 감독은 대표팀 훈련을 위해 출국했다.";
  const story = {
    title: "도내 사업장 직접 노동감독 시작", summary: [eligibility, separate].join(" "), whyItMatters: impact,
    claims: [eligibility, separate].map(statement => ({ statement, sources: crossLinks })),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, [eligibility]);
  assert.deepEqual(reading.impact, [impact]);
  assert.deepEqual(reading.supplemental, [separate]);
  assert.deepEqual(corroboratedStatements(story), [eligibility]);
});

test("an attributed follow-up needs a link to the topic, even if two outlets and the summary name the official", () => {
  const opening = "정부가 도서관 이용 연령을 14세에서 13세로 낮추는 방침을 정했다.";
  const detail = "교육부 장관은 연령을 낮춘 뒤 2~3년간 시행 결과를 살펴보자고 말했다.";
  const unrelated = "교육부 장관은 정부 대표로 국제회의에 참석했다.";
  const story = {
    title: "정부, 도서관 이용 연령 기준 하향", oneLineSummary: unrelated,
    summary: [unrelated, opening, detail].join(" "), claims: [unrelated, detail].map(statement => ({ statement, sources: crossLinks })),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.supplemental, [unrelated]);
  assert.deepEqual(reading.keyPoints, [detail]);
  assert.deepEqual(corroboratedStatements(story), [detail]);
  const corrected = { ...story, corrections: [{}], summary: opening };
  assert.deepEqual(articleEvidence(corrected), []);
  assert.doesNotMatch(JSON.stringify(composeReceivedReading(corrected)), /2~3년|국제회의/);
});

test("a short name and its action retain a negative condition without linking other visits", () => {
  const detail = "이안 대표는 회의에 직접 참석하지 않기로 했다.";
  const separate = "이안 대표는 해외 전시회에 출품하지 않기로 했다.";
  const story = {
    title: "이안, 국제회의 화상 참석 예정", summary: [detail, separate].join(" "),
    claims: [detail, separate].map(statement => ({ statement, sources: crossLinks })),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.supplemental, [separate]);
  assert.deepEqual(reading.keyPoints, [detail]);
  assert.deepEqual(corroboratedStatements(story), [detail]);
});

test("an added speaker can restore an evidence link, never overwrite the sentence", () => {
  const original = "지역 도서관 복원의 필요성도 강조했다.";
  const linked = "박 후보자는 지역 도서관 복원의 필요성을 강조했다.";
  const changed = "박 후보자는 지역 도서관 복원 계획을 확정했다.";
  const differentSpeaker = "김 후보자는 지역 도서관 복원의 필요성을 강조했다.";
  const story = {
    title: "박선영, 문화 정책의 방향 설명", summary: original,
    claims: [linked, changed, differentSpeaker].map(statement => ({ statement, sources: crossLinks })),
  };
  assert.deepEqual(articleEvidence(story).map(c => c.statement), [linked]);
  assert.deepEqual(composeReceivedReading(story).keyPoints, [original]);
});

test("missing confirmation and an unverified link are cautions, while a policy with no limit is a fact", () => {
  const notes = [
    "보도된 두 사건의 관계를 확인하기 어렵다.",
    "회담 개최 확정 내용이 없다.",
    "이는 기관의 전망으로, 확정된 사실은 아니다.",
    "향후 지원 여부는 확정하기가 어렵다.",
    "제공된 설명만으로 적용 시점을 판단하기 어려워 추가 취재가 필요하다.",
  ];
  const fact = "이용 횟수 제한은 없다.";
  const story = {
    title: "요금제 안내", oneLineSummary: notes[0], summary: [...notes, fact].join(" "),
    claims: [...notes, fact].map(statement => ({ statement, sources: crossLinks })),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.cautions, notes);
  assert.deepEqual(reading.keyPoints, [fact]);
  assert.deepEqual([...reading.explanation, ...reading.rest], []);
  assert.deepEqual(corroboratedStatements(story), [fact]);
  assert.deepEqual(storyPreview({ ...story, summary: notes.join(" ") }), { text: notes[0], caution: true });
  assert.deepEqual(composeReceivedReading({
    title: "교통비 환급", summary: "월 3만 원을 지급한다.", uncertainty: "금액은 교차 확인하기가 어려웠다.",
  }).keyPoints, []);
});

test("a follow-up in the same report beats a near-repeat of the title on the list", () => {
  const opening = "보험료 지원 대상을 확대하는 법안이 국회 본회의를 통과했다.";
  const next = "정부는 세부 기준을 마련할 예정이다.";
  const story = {
    title: "보험료 지원 대상 확대하는 법안 국회 통과", summary: [opening, next].join(" "), oneLineSummary: opening,
  };
  assert.deepEqual(storyPreview(story), { text: next, caution: false });
  assert.ok(composeReceivedReading(story).keyPoints.includes(opening));
});

test("equal amounts do not erase differences in eligibility, direction, dates, negation or caps", () => {
  const reports = [
    "구청이 상인회를 매월 5만 원씩 지원한다.",
    "구청을 상인회가 매월 5만 원씩 지원한다.",
    "구청 → 상인회 지원액은 월 5만 원이다.",
    "구청 ← 상인회 지원액은 월 5만 원이다.",
    "올해 신규 가입자는 매월 5만 원을 받는다.",
    "올해 가입자는 매월 5만 원을 받는다.",
    "내년부터 가입자는 매월 5만 원을 받는다.",
    "내년까지 가입자는 매월 5만 원을 받는다.",
    "내년까지 가입자는 매월 5만 원을 받지 않는다.",
    "내년까지 가입자는 매월 최대 5만 원을 받는다.",
    "교통비가 월 5만 원 이상이면 지원한다.",
    "교통비가 월 5만 원 초과이면 지원한다.",
    "신청 금액 > 5만 원 조건을 적용한다.",
    "신청 금액 < 5만 원 조건을 적용한다.",
  ];
  const reading = composeReceivedReading({ title: "교통비 지원", oneLineSummary: reports[0], summary: reports.join(" ") });
  assert.deepEqual([...reading.keyPoints, ...reading.explanation, ...reading.rest], reports);
});

test("a figure warning restricts promotion but retains each distinct statement and its supporting detail", () => {
  const lead = "기존 고객에게 월 3만 원을 지급한다.";
  const other = "신규 고객에게 월 3만 원을 지급한다.";
  const note = "지역별 지급 일정은 확인되지 않았다.";
  const warning = "일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요.";
  const story = {
    title: "지원 제도 개편", oneLineSummary: lead, summary: other,
    uncertainty: ["3만 원은 추산액이다.", warning, note].join(" "),
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, []);
  assert.deepEqual(reading.explanation, []);
  assert.deepEqual(reading.rest, [other, lead]);
  assert.deepEqual(storyPreview(story), { text: note, caution: true });
});

test("a spending threshold stays beside its cap even when only the cap is a verbatim claim", () => {
  const opening = "시내버스 요금 환급을 시작한다.";
  const threshold = "거주자가 한 달에 3만 원을 넘게 쓰면 초과분을 환급받는다.";
  const cap = "환급액은 한 달 최대 5천 원이다.";
  const full = "거주자가 한 달에 3만 원을 넘게 쓰면 초과분을 월 최대 5천 원까지 환급받는다.";
  const story = {
    title: "시내버스 요금 정산 기준 발표", oneLineSummary: opening,
    summary: [opening, threshold, cap].join(" "), whyItMatters: full,
    claims: [{ statement: cap, sources: crossLinks }], verificationStatus: "VERIFIED",
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, [threshold, cap]);
  assert.deepEqual(storyPreview(story), { text: full, caution: false });
  assert.ok([...reading.explanation, ...reading.rest].includes(opening));
  const warning = "일부 수치는 두 출처에서 일치하는지 확인하지 못했어요.";
  const cautionary = composeReceivedReading({ ...story, uncertainty: warning });
  assert.deepEqual(cautionary.keyPoints, [opening]);
  assert.deepEqual(cautionary.rest, [threshold, cap]);
});

test("omit only a repeated launch when the actual benefit threshold and cap are both visible", () => {
  const opening = "시청이 2028년 4월 대중교통 요금 할인제인 봄패스를 시행한다.";
  const recap = "시청이 2028년 4월 대중교통비를 추가 환급하는 봄패스를 시행한다.";
  const threshold = "성인이 월 대중교통비로 5만 원을 넘게 쓰면 초과 이용액을 환급받는다.";
  const cap = "추가 환급액은 월 최대 2만 원이다.";
  const story = {
    title: "시청, 2028년 4월 대중교통 환급제 ‘봄패스’ 시행",
    summary: [opening, threshold, cap].join(" "), oneLineSummary: recap, verificationStatus: "VERIFIED",
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, [threshold, cap]);
  assert.deepEqual([...reading.explanation, ...reading.rest], [opening]);
  for (const oneLineSummary of [
    recap.replace("시청이", "구청이"), recap.replace("4월", "5월"), recap.replace("봄패스", "여름패스"),
    recap.replace("대중교통비", "교통비"),
    recap.replace("추가", "일부 추가"), recap.replace("추가", "청소년에게 추가"), recap.replace("추가", "2회 추가"),
    recap.replace("시행한다", "시행하지 않는다"), recap.replace("시행한다", "시행할 예정이다"),
  ]) {
    const changed = composeReceivedReading({ ...story, oneLineSummary });
    assert.ok([...changed.explanation, ...changed.rest].includes(oneLineSummary), oneLineSummary);
  }
  for (const patch of [
    { summary: opening }, { verificationStatus: "CONFLICTING" }, { verificationStatus: "SINGLE_SOURCE" },
    { summary: story.summary.replace("성인이", "예외 지역을 제외한 성인이") },
    { summary: story.summary.replace("2만 원이다", "2만 원이 아니다") },
  ]) {
    const changed = composeReceivedReading({ ...story, ...patch });
    assert.ok([...changed.keyPoints, ...changed.explanation, ...changed.rest].includes(recap));
  }
});

test("a sourced eligibility condition can be found beyond the short summary, without promoting editorial advice", () => {
  const impact = "기존 등록자만 다음 달 면제 대상이다.";
  const instruction = "대상 여부는 발표 내용을 확인할 필요가 있다.";
  const story = {
    title: "도서관 이용료 면제", summary: "도서관 이용료 면제", whyItMatters: impact, whatToWatch: instruction,
    claims: [impact, instruction].map(statement => ({ statement, sources: crossLinks })),
    verificationStatus: "VERIFIED",
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.keyPoints, [impact]);
  assert.deepEqual(reading.impact, []);
  assert.deepEqual(reading.watch, [instruction]);
  const unverified = composeReceivedReading({ ...story, verificationStatus: "SINGLE_SOURCE" });
  assert.deepEqual(unverified.keyPoints, []);
  assert.deepEqual(unverified.impact, [impact]);
});

test("corrections remove obsolete quantities written in words but retain relevant prose", () => {
  const opening = "여름 교육 장소가 달라졌다.";
  const current = "신청 정원은 아홉 명이다.";
  const old = "교육에는 열두 명이 참가한다.";
  const background = "기존 교육장은 공사 중이다.";
  const story = {
    title: "여름 실습 교육", oneLineSummary: opening, summary: [opening, current].join(" "),
    plainExplanation: old, whyItMatters: "참가비는 오천 원이다.", uncertainty: "열두 명의 명단은 확인되지 않았다.",
    backgroundContext: background, corrections: [{ reason: "정원 정정", correctedAt: "2026-07-12T12:00:00Z" }],
  };
  const reading = composeReceivedReading(story);
  assert.ok(reading.keyPoints.includes(current));
  assert.deepEqual(reading.background, [background]);
  assert.doesNotMatch(JSON.stringify(reading), /열두 명|오천 원/);
});

test("source disagreements are visible in the list and unconnected caveats stay in supplemental material", () => {
  const conflicting = "매체의 보도마다 접수 마감일이 다르다.";
  const unrelated = "대통령은 국제회의 참석 여부를 확인하지 못했다.";
  const relevant = "복지관은 추가 신청을 받는다.";
  const story = {
    title: "복지관 신청 접수", verificationStatus: "CONFLICTING",
    summary: [relevant, conflicting, unrelated].join(" "), oneLineSummary: relevant,
  };
  const reading = composeReceivedReading(story);
  assert.deepEqual(reading.cautions, [conflicting]);
  assert.deepEqual(reading.supplemental, [unrelated]);
  assert.deepEqual(storyPreview(story), { text: conflicting, caution: true });
});

test("a repeated topic in a later sentence does not bury genuinely new context in the preview", () => {
  const lead = "노사 양측은 정기 회의를 앞두고 근로시간 논의를 열지 못했다.";
  const detail = "노사 양측은 지난해에도 근로시간을 놓고 합의한 바 있다.";
  const story = {
    title: "노사, 정기 회의 앞두고 근로시간 논의 열지 못해",
    oneLineSummary: lead, summary: [lead, detail].join(" "),
  };
  assert.deepEqual(storyPreview(story), { text: detail, caution: false });
});

test("a possessive particle alone is a repeat but a changed qualifier is a distinct fact", () => {
  const first = "관계자는 협의 결과가 위원회 공식 입장이라고 말했다.";
  const repeat = "관계자는 협의 결과가 위원회의 공식 입장이라고 말했다.";
  const newFact = "관계자는 협의 결과가 위원회의 공식 입장이 아니라고 말했다.";
  const reading = composeReceivedReading({
    title: "회의 결과 안내", oneLineSummary: first, summary: [repeat, newFact].join(" "),
  });
  assert.deepEqual([...reading.keyPoints, ...reading.explanation, ...reading.rest], [first, newFact]);
});

test("a restart headline does not need a recap split into two echoes, but other durations survive", () => {
  const note = "다음 운항일은 확인되지 않았다.";
  const story = {
    title: "여객선, 4개월 만에 운항 재개", oneLineSummary: "여객선이 4개월 만에 운항했다.",
    summary: "여객선이 운항을 재개했다. 여객선 운항은 4개월 만이다.", uncertainty: note,
  };
  const copy = composeReceivedReading(story);
  assert.doesNotMatch(JSON.stringify(copy), /4개월 만에 운항했다/);
  assert.deepEqual(storyPreview(story), { text: note, caution: true });
  const updated = composeReceivedReading({ ...story, oneLineSummary: "여객선이 5개월 만에 운항했다." });
  assert.equal(updated.keyPoints[0], "여객선이 5개월 만에 운항했다.");
  const shortObject = composeReceivedReading({
    title: "중앙은행, 8년 만에 실물 금 매입 재개",
    oneLineSummary: "중앙은행이 8년 만에 실물 금을 매입했다.",
    summary: "중앙은행이 실물 금 매입을 재개했다. 금의 매입 규모는 확인되지 않았다.",
  });
  assert.equal(shortObject.keyPoints.length, 0);
  assert.deepEqual(shortObject.cautions, ["금의 매입 규모는 확인되지 않았다."]);
});

test("a long, complete sentence is readable in the expanded body rather than cut off", () => {
  const long = "내용을 덜어내지 않는지 확인하는 검증 문장".repeat(12) + "입니다.";
  const reading = composeReceivedReading({ title: "검증 기사", oneLineSummary: "", summary: long, whyItMatters: "" });
  assert.deepEqual(reading.keyPoints, []);
  assert.deepEqual(reading.explanation, []);
  assert.deepEqual(reading.rest, [long]);
});

test("glossary terms have a primary source and ambiguous abbreviations alone do not match", () => {
  const term = relatedGlossaryTerm({ title: "증시 급락에 매도 사이드카 발동", category: "금융" });
  assert.equal(term.name, "사이드카");
  assert.equal(new URL(term.url).hostname, "global.krx.co.kr");
  assert.match(term.explanation, /모든 주식 거래가 멈추는 건 아니에요/);
  assert.equal(relatedGlossaryTerm({ title: "고병원성 AI 확인", category: "사회" }).publisher, "질병관리청");
  assert.equal(relatedGlossaryTerm({ title: "AI 수사 도구 논의", category: "사회" }), null);
  assert.equal(relatedGlossaryTerm({ title: "오토바이 사이드카 경주", category: "스포츠" }), null);
});

test("definitions depend on the relevant institution, procedure or denominator", () => {
  const term = (title, category, summary = "") => relatedGlossaryTerm({ title, category, summary });
  const bill = term("세액공제 확대 법안 국회 통과", "정책");
  assert.equal(new URL(bill.url).hostname, "www.law.go.kr");
  assert.match(bill.explanation, /공포/);
  assert.equal(term("법률안 본회의 통과", "정책").name, bill.name);
  assert.equal(term("국회 본회의 예산안 통과", "정책"), null);
  assert.equal(term("세액공제 법안 국회 상임위 통과", "정책"), null);
  assert.equal(term("일본 국회, 법안 통과", "국제"), null);
  assert.equal(term("헌법재판소 탄핵심판 심리", "정책").publisher, "헌법재판소");
  assert.equal(term("탄핵안 국회 통과", "정책"), null);
  assert.equal(term("양자컴퓨팅 수출 규정", "국제").name, "양자컴퓨팅");
  assert.equal(term("양자 회담 개최", "국제"), null);
  assert.equal(term("APEC 정상회의 개막", "국제").publisher, "APEC");
  assert.equal(term("영국 전자여행허가 시행", "국제"), null);
  assert.equal(term("법무부 전자여행허가 안내", "테크").publisher, "법무부");
  const ratio = "가계부채 비율 하락";
  assert.equal(term(ratio, "금융", "국내총생산(GDP) 대비 가계부채 비율이 낮아졌다.").publisher, "한국은행");
  assert.equal(term(ratio, "금융", "가처분소득 대비 가계부채 비율이 낮아졌다."), null);
});

test("financial and political background requires a specific topic and, where needed, article context", () => {
  const term = (title, category, summary = "") => relatedGlossaryTerm({ title, category, summary });
  assert.equal(term("한국은행, 실물 금 매입", "금융").publisher, "한국은행");
  assert.equal(term("한국은행 예금 보유액 집계", "금융"), null);
  assert.equal(term("수집가의 금 매입", "경제"), null);
  assert.equal(term("신용대출 한도 변경", "금융"), null);
  assert.equal(term("신용대출 한도 변경", "금융", "중도상환해약금도 면제한다.").publisher, "금융위원회");
  assert.equal(term("국제유가 전망", "국제").publisher, "미국 에너지정보청(EIA)");
  assert.equal(term("유가족 간담회", "국제"), null);
  assert.equal(term("장관 임명", "정책", "국회 인사청문회 이후에 임명했다.").publisher, "국가법령정보센터");
  assert.equal(term("장관 임명", "정책"), null);
  assert.equal(term("미국 장관 임명", "국제"), null);
});

test("email links to every headline including articles beyond 15 with the edition date pinned", () => {
  const mail = renderReceivedMail(edition(120), origin);
  assert.equal(mail.html.match(/role="main"/g)?.length, 1);
  assert.match(mail.html, /<div role="main">\s*<table role="presentation"/);
  assert.equal(mail.storyCount, 120);
  assert.equal(mail.compact, false);
  assert.equal([...mail.html.matchAll(/href="[^"]+#news-\d+"/g)].length, 120);
  assert.ok(mail.html.includes(`href="${delivery}#news-319"`));
  assert.ok(mail.text.includes(`${delivery}#news-319`));
  assert.doesNotMatch(mail.html, /<script|<img|<iframe|@font-face/i);
});

test("mail includes concrete first-in-topic details in both formats without repeating titles", () => {
  const sample = edition(8);
  const topics = ["정책", "정책", "테크", "문화", "생활", "국제", "스포츠", "사회"];
  sample.stories.forEach((story, i) => {
    story.category = topics[i];
    story.oneLineSummary = i === 0 ? story.title : `다른 사실 ${i}번 & 근거가 있어요.`;
  });
  sample.stories[3].verificationStatus = "CONFLICTING";
  sample.stories[0].title = "원·달러 환율 12.1원 올라 1,359.4원";
  sample.stories[0].oneLineSummary = "원·달러 환율이 12.1원 올라 1,359.4원을 기록했다.";
  const mail = renderReceivedMail(sample, origin);
  for (const i of [2, 4, 5]) {
    assert.ok(mail.html.includes(`다른 사실 ${i}번 &amp; 근거가 있어요.`));
    assert.ok(mail.text.includes(`다른 사실 ${i}번 & 근거가 있어요.`));
  }
  for (const i of [0, 1, 3, 6, 7]) assert.doesNotMatch(mail.text, new RegExp(`다른 사실 ${i}번`));
  assert.match(mail.html, /문화 · 출처 내용 다름/);
  assert.match(mail.text, /문화 · 출처 내용 다름/);
  assert.doesNotMatch(mail.text, /환율이 12\.1원 올라/);
  assert.equal(mail.text.split(sample.stories[0].title).length, 2);
  assert.equal(mail.storyCount, 8);
});

test("mail content and links are escaped, validated and usable under a base path", () => {
  const sample = edition(1);
  sample.stories[0].title = '<script>alert("x")</script>';
  sample.dateLabel += "\r\nBcc: example";
  const mail = renderReceivedMail(sample, origin + "/subdir");
  assert.ok(mail.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.ok(mail.html.includes(`href="${origin}/subdir/briefing/delivery/?date=${date}#news-200"`));
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.throws(() => renderReceivedMail(sample, "javascript:alert(1)"), /Invalid mail link base/);
  assert.throws(() => renderReceivedMail({ ...sample, briefingDate: "2026-02-30" }, origin), /valid edition date/);
});

test("a message that would be clipped retains the complete web edition without a false count", () => {
  const sample = edition(29);
  sample.stories[0].title = "아".repeat(32_000);
  const mail = renderReceivedMail(sample, origin);
  assert.equal(mail.storyCount, 29);
  assert.equal(mail.compact, true);
  assert.ok(Buffer.byteLength(mail.html) < 88 * 1024);
  assert.ok(mail.html.includes(`href="${delivery}"`));
  assert.match(mail.html, /뉴스 29건/);
  assert.match(mail.text, /전체 기사는 아래 링크/);
});

test("downloadable mail preview has both matching MIME bodies and no recipient", () => {
  const mail = renderReceivedMail(edition(2), origin);
  const eml = renderPreviewEml(mail);
  assert.match(eml, /multipart\/alternative/);
  assert.doesNotMatch(eml, /^To:|^Bcc:/m);
  for (const [format, expected] of [["plain", mail.text], ["html", mail.html]]) {
    const encoded = eml.split(`Content-Type: text/${format}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n`)[1].split("\r\n\r\n")[0];
    assert.ok(encoded.split("\r\n").every(line => line.length <= 76));
    assert.equal(Buffer.from(encoded, "base64").toString("utf8"), expected);
  }
});

const workerSource = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

function worker() {
  const handlers = new Map();
  const seen = { opened: [], notified: [] };
  const clients = {
    matchAll: async () => [],
    openWindow: async url => { seen.opened.push(url); },
  };
  const context = {
    URL, Response, clients,
    fetch: async () => { throw new Error("Offline fixture"); },
    caches: { match: async key => ({ "./briefing/": "public shell", "./briefing/delivery/": "received shell" })[key] },
    self: {
      location: { origin },
      registration: {
        scope: origin + "/",
        showNotification: async (title, options) => { seen.notified.push({ title, options }); },
      },
      addEventListener: (name, callback) => handlers.set(name, callback),
    },
  };
  vm.runInNewContext(workerSource, context);
  return { handlers, seen, clients };
}

test("push keeps the supplied dated link and the fallback also opens the received edition", async () => {
  const { handlers, seen } = worker();
  for (const data of [{ title: "테스트", body: "검증", url: delivery }, { title: "테스트", body: "검증" }]) {
    let completion;
    handlers.get("push")({ data: { json: () => data }, waitUntil: task => { completion = task; } });
    await completion;
  }
  assert.equal(seen.notified[0].options.data.url, delivery);
  assert.equal(seen.notified[1].options.data.url, origin + "/briefing/delivery/");
});

test("notification clicks preserve other windows and only focus the exact article already open", async () => {
  const { handlers, seen, clients } = worker();
  const previous = `${origin}/briefing/?date=2026-11-05`;
  async function click(url) {
    let completion;
    handlers.get("notificationclick")({
      notification: { close() {}, data: { url } },
      waitUntil: task => { completion = task; },
    });
    await completion;
  }
  await click(previous);
  assert.deepEqual(seen.opened, [previous]);
  const actions = [];
  const tab = url => ({
    url, navigate: async target => { actions.push("replaced " + target); }, focus: async () => { actions.push(url); },
  });
  const windows = [tab(origin + "/preferences/"), tab(previous), tab(delivery + "#news-200")];
  clients.matchAll = async () => windows;
  await click(delivery);
  assert.deepEqual(actions, []);
  assert.deepEqual(seen.opened, [previous, delivery]);
  windows.push(tab(delivery));
  await click(delivery);
  assert.deepEqual(actions, [delivery]);
  assert.deepEqual(seen.opened, [previous, delivery]);
  windows.at(-1).focus = async () => { throw new Error("Closed"); };
  await click(delivery);
  assert.deepEqual(seen.opened, [previous, delivery, delivery]);
});

test("offline navigation chooses the same surface for dated recipient and public links", async () => {
  const { handlers } = worker();
  async function navigate(url) {
    let response;
    handlers.get("fetch")({
      request: { method: "GET", mode: "navigate", url },
      respondWith: task => { response = task; },
    });
    return await response;
  }
  assert.equal(await navigate(delivery), "received shell");
  assert.equal(await navigate(`${origin}/briefing/?date=${date}`), "public shell");
});
