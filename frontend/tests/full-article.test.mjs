import assert from "node:assert/strict";
import test from "node:test";
import { composeFullArticle } from "../lib/received-reading.ts";

const base = {
  title: "시내버스 환승 제도 변경", category: "생활", verificationStatus: "VERIFIED",
  oneLineSummary: "환승 조건이 달라졌다.", sources: [],
};
test("긴 기사에서 원고 순서, 조건, 숫자, 마지막 문장과 맥락을 보존한다", () => {
  const lines = [
    "시는 시내버스 환승 제도를 바꿨다.", "평일 환승 시간은 30분이다.", "주말 환승 시간은 45분이다.",
    "막차에는 예외를 둔다.", "같은 노선을 다시 타면 할인되지 않는다.", "하차할 때도 교통카드를 찍어야 한다.",
    "기존 정기권은 유효 기간까지 쓸 수 있다.", "적용 시점은 1월 3일이다.",
  ];
  const article = composeFullArticle({
    ...base, summary: lines.join(" "), plainExplanation: lines[2],
    backgroundContext: "외곽 정류장에는 버스가 드물게 왔다.",
    whyItMatters: "기다리는 시간이 긴 구간도 혜택을 받는다.",
    whatToWatch: "시는 월요일부터 안내문을 배포한다.",
  });
  assert.deepEqual(article.body, lines);
  assert.deepEqual(article.explanation, []);
  assert.equal(article.background.length, 1);
  assert.equal(article.impact.length, 1);
  assert.equal(article.watch.length, 1);
});
test("원고가 없는 구판만 알림 문구로 대체하고 없는 사실을 만들지 않는다", () => {
  assert.deepEqual(composeFullArticle(base).body, [base.oneLineSummary]);
  assert.deepEqual(composeFullArticle({ ...base, oneLineSummary: "" }).body, []);
});
test("정정 전 알림과 설명의 낡은 숫자를 본문에 되살리지 않는다", () => {
  const result = composeFullArticle({
    ...base, summary: "대상은 30명이다.", oneLineSummary: "대상은 40명이다.",
    backgroundContext: "기존 안내문은 40명으로 안내했다.", corrections: [{reason: "인원 정정"}],
  });
  assert.deepEqual(result.body, ["대상은 30명이다."]);
  assert.doesNotMatch(JSON.stringify(result), /40명/);
});
test("출처가 엇갈리는 숫자를 추가 사실로 단정하지 않는다", () => {
  const result = composeFullArticle({
    ...base, verificationStatus: "CONFLICTING", summary: "신청을 받는다.",
    uncertainty: "접수 일자는 아직 확인되지 않았다.",
    claims: [{statement:"기간은 2주다.",sources:[]}],
  });
  assert.deepEqual(result.extra, []);
  assert.deepEqual(result.cautions, ["접수 일자는 아직 확인되지 않았다."]);
});

test("본문과 근거가 일치하면 날짜·점수 표기 안에서 문단을 나누지 않는다", () => {
  const lines = ["한국의 최종 스코어는 3대2.", "결승 일정은 2026. 12. 18. 오후로 잡혔다."];
  const claims = lines.map(statement => ({statement, sources: []}));
  assert.deepEqual(composeFullArticle({...base, summary:lines.join(" "), claims}).body, lines);
});
test("구판의 신청 기한은 두 출처가 있으면 놓치지 않고 같은 사실은 한 번만 쓴다", () => {
  const sources = [{url:"https://a.example/a"},{url:"https://b.example/b"}];
  const summary = "참여 사업자를 모집한다.";
  const deadline = "신청 기한은 다음 달 3일이다.";
  const claims = [summary, deadline].map(statement => ({statement, sources}));
  const result = composeFullArticle({...base, summary, oneLineSummary:deadline, claims});
  assert.deepEqual(result.body,[summary]);
  assert.deepEqual(result.extra,[deadline]);
});
test("본문과 근거가 부족할 때 확인 안 된 알림 숫자를 대신 쓰지 않는다", () => {
  const article = composeFullArticle({...base, summary:"", oneLineSummary:"임시 열람실은 93석이다.",
    uncertainty:"일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요."});
  assert.deepEqual(article.body,[]);
});
