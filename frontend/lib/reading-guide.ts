import type { Story } from "./briefing";

export function explainHeadline(story: Story) {
  if (story.corrections?.length || story.verificationStatus === "CONFLICTING") return null;
  if (/후보자/u.test(story.summary) && /정부의? 공식 입장이 아니라고/u.test(story.summary)) return {
    heading: "후보자 발언은 어떻게 읽으면 될까요?",
    text: "후보자가 어떤 견해를 정부의 공식 입장으로 볼 수 없다고 설명했어요. 이 말만으로 정부가 그 반대 입장을 채택했다고 해석할 수는 없어요.",
  };
  if (/교통|버스/u.test(story.title) && /전액 환급하는 방식(?:으로 지원한다|이다)(?:[.。]|$)/u.test(story.summary) &&
      !/오보|사실무근|철회|부인|폐기|정정|취소|사실과 달/u.test(story.summary)) return {
    heading: "전액 환급이면 탈 때도 무료인가요?",
    text: "환급은 먼저 낸 요금을 돌려받는다는 뜻이에요. ‘전액’은 지원 대상인 요금 전체를 가리켜요. 어떤 교통수단과 이용자가 대상인지 함께 살펴보세요.",
  };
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

// Deliberately support only a single, explicit monthly excess reimbursement.
// Never infer a percentage, eligibility or the total payment across programs.
function won(amount: string) {
  const parts = amount.replace(/\s+/gu, "").match(/^(?:([1-9]\d?)만(\d{1,4})?|([1-9]\d{0,5}))원$/u);
  if (!parts) return null;
  return Number(parts[1] ?? 0) * 10000 + Number(parts[2] ?? parts[3] ?? 0);
}

export function transitExample(story: Story, corroborated: string[]) {
  if (story.verificationStatus !== "VERIFIED" || story.corrections?.length || !/교통/u.test(story.title)) return null;
  if (/철회|보류|검토|협의|제안|조건부|차등|소득별|일부만|제외|비율|%|미정|취소|폐기|정정|부인|잠정|사실무근|오보|틀렸|사실과 달|중단|무산|제한적|않는|아니다|엇갈|다르|불일치/u
    .test([story.title, story.summary, story.uncertainty, story.plainExplanation, story.whyItMatters, ...(story.claims ?? []).map(claim => claim?.statement), ...corroborated].join(" "))) return null;
  const amounts = story.summary.match(/[\d만][\d만 ]*원/gu);
  if (amounts?.length !== 2) return null;
  const floor = story.summary.match(/(?:한 달|월) 대중교통비[로가] ([\d만 ]+원)을 넘게 쓰면 초과 이용액을 환급받을 수 있다\./u)?.[1];
  const cap = story.summary.match(/추가 환급액은 월 최대 ([\d만 ]+원)이다\./u)?.[1];
  if (!floor || !cap) return null;
  const conditions = corroborated.filter(line => line.includes("월 대중교통비가 " + floor + "을 넘으면 초과 이용액을 환급한다."));
  const limits = corroborated.filter(line => line === "추가 환급액은 월 최대 " + cap + "이다.");
  if (conditions.length !== 1 || limits.length !== 1) return null;
  const threshold = won(floor), maximum = won(cap);
  if (!threshold || !maximum || maximum % 2 !== 0) return null;
  return [0, maximum / 2, maximum * 1.5].map(excess => ({
    spending: threshold + excess, excess, refund: Math.min(excess, maximum),
  }));
}
