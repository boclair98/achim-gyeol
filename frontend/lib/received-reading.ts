import type { EvidenceClaim, Story } from "./briefing";
import { editionLeadSentence } from "./newsletter/edition-leads.mjs";

const tokenPattern = /[가-힣]+|[a-z][a-z0-9-]*|\d+(?:\.\d+)?|[<>=≤≥~∼±%↑↓]/gi;
const commonEnding = /(?:되었습니다|됐습니다|되었다|됐다|하였습니다|했습니다|하였다|했다|은|는|이|가|을|를)$/u;
const quantityEnding = /^(건|곳|명|원|대|개)(?:이|은|는|을|를|으로)$/u;
const meaningfulQualifiers = [
  /확정|의결/u, /검토|논의/u, /예정|추진/u, /전망|추정|예측|가능성/u,
  /않|아니|아닌|없|못했|못하|미확인|부인|보류/u, /이상|초과/u, /이하|미만/u,
  /인하|하락|급락|감소/u, /인상|상승|급등|증가/u, /이전|앞서/u, /이후|뒤에/u,
  /보도|전했다/u, /금지|제한/u, /허용|해제/u,
  /일부/u, /최대/u, /최소/u, /(?:약|대략)\s*\d/u,
];
const koreanDomainSuffixes = new Set(["co.kr", "or.kr", "go.kr", "ac.kr", "ne.kr"]);
const caveatPattern = /확인되지 않|확인할 수 없|확인하기 어려|확인하지 못|확정되지 않|확정할 수 없|확정하기 어려|판단하기 어려|단정하기는? 어렵|특정할 수 없|알 수 없|출처.{0,25}엇갈/u;

const editorialGlossary = [
  {
    matches: /지진(?:이|으로|의|[ ·,]|$)|강진(?:으로| 발생)/u, categories: ["사회", "생활", "국제", "과학"],
    name: "지진의 규모와 진도",
    explanation: "규모는 지진이 방출한 에너지의 크기예요. 진도는 각 지역에서 땅이 얼마나 흔들렸는지를 나타내요. 같은 지진이라도 지역마다 진도는 다를 수 있어요.",
    publisher: "기상청",
    url: "https://www.weather.go.kr/kids/32.jsp",
  },
  {
    matches: /전자여행허가|\bK-ETA\b/iu, context: /\bK-ETA\b|(?:한국|법무부).{0,15}전자여행허가/iu,
    categories: ["국제", "테크", "정책", "사회", "생활"],
    name: "전자여행허가(K-ETA)",
    explanation: "한국에 비자 없이 오는 외국인 중 허가 대상자가 출발 전에 온라인으로 여행 허가를 받는 제도예요.",
    publisher: "법무부",
    url: "https://www.k-eta.go.kr/portal/guide/viewetaapplication.do?locale=KO",
  },
  {
    matches: /(?:법안|법률안|법\s*개정안).{0,12}(?:국회\s*(?:본회의)?|본회의)(?:를|에서)?\s*(?:통과|가결)/u,
    categories: ["정책", "경제", "사회", "금융", "생활", "테크"],
    name: "법안 통과와 시행",
    explanation: "국회 본회의를 통과한 법안은 정부로 넘어가요. 법의 효력이 생기는 날은 법에서 따로 정할 수 있어요. 별도 규정이 없으면 공포한 날부터 20일이 지나야 효력이 생겨요.",
    publisher: "국가법령정보센터",
    url: "https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1000979897",
  },
  {
    matches: /(?:헌법재판소|헌재).{0,40}탄핵\s*심판/u, categories: ["정책", "사회"],
    name: "탄핵심판의 심리와 선고",
    explanation: "국회가 탄핵을 소추하면 헌법재판소가 해당 공직자를 파면할 사유가 있는지 살펴봐요. 이 과정이 심리이고, 결론을 발표하는 절차가 선고예요.",
    publisher: "헌법재판소",
    url: "https://www.ccourt.go.kr/site/kor/03/10302030000002020100508.jsp",
  },
  {
    matches: /양자\s*컴퓨(?:팅|터)/u, categories: ["국제", "테크", "경제", "정책"],
    name: "양자컴퓨팅",
    explanation: "일반 컴퓨터의 비트는 0과 1 중 하나를 나타내요. 양자컴퓨터는 0과 1의 상태가 겹쳐 있을 수 있는 ‘큐비트’로 계산해요.",
    publisher: "미국 국립표준기술연구소(NIST)",
    url: "https://www.nist.gov/quantum-information-science/quantum-computing-explained",
  },
  {
    matches: /\bAPEC\b|아시아태평양\s*경제협력체/iu, categories: ["국제", "경제", "정책"],
    name: "아시아태평양경제협력체(APEC)",
    explanation: "아시아·태평양 지역의 무역과 경제 협력을 논의하는 자리예요. 참여하는 경제권들이 합의로 결정을 내리고, 합의한 내용은 각자 자율적으로 이행해요.",
    publisher: "APEC",
    url: "https://www.apec.org/faq",
  },
  {
    matches: /가계\s*부채\s*비율/u, categories: ["금융", "경제"],
    context: /(?:국내총생산(?:\(GDP\))?|GDP)\s*대비\s*가계\s*부채/iu,
    name: "GDP 대비 가계부채 비율",
    explanation: "가계가 진 빚이 늘어도 명목 국내총생산(GDP)이 더 빠르게 늘면 이 비율은 내려갈 수 있어요. 비율이 낮아졌다는 사실만으로 빚이 줄었다고 볼 수는 없어요.",
    publisher: "한국은행",
    url: "https://www.bok.or.kr/portal/bbs/B0000170/view.do?depth=200060&menuNo=200060&nttId=11064972&oldMenuNo=201151&programType=multiCont&relate=Y",
  },
  {
    matches: /사이드카/u, categories: ["금융", "경제"],
    name: "사이드카",
    explanation: "시장이 급변할 때 프로그램매매 주문의 효력을 잠시 멈추는 장치예요. 모든 주식 거래가 멈추는 건 아니에요.",
    publisher: "한국거래소",
    url: "https://global.krx.co.kr/contents/GLB/01/0109/0109000000/guide_to_trading_in_the_korean_stock_market.pdf",
  },
  {
    matches: /\bELS\b|주가연계증권/iu, categories: ["금융", "경제"],
    name: "ELS(주가연계증권)",
    explanation: "연결된 주식이나 주가지수의 움직임에 따라 상환 금액이 달라져요. 상품 조건에 따라 원금을 잃을 수 있어요.",
    publisher: "금융위원회",
    url: "https://www.fsc.go.kr/no010107/84076",
  },
  {
    matches: /조류\s*인플루엔자|고병원성\s*AI\b/iu, categories: ["사회", "생활", "정책", "국제"],
    name: "조류인플루엔자(AI)",
    explanation: "여기서 AI는 인공지능이 아니라, 닭이나 오리 같은 조류에 주로 감염되는 바이러스성 질병을 뜻해요.",
    publisher: "질병관리청",
    url: "https://www.kdca.go.kr/bbs/kdca/42/310672/download.do",
  },
];

// These are sourced definitions, not evidence about the event itself.
export function relatedGlossaryTerm(story: Pick<Story, "title" | "category"> & Partial<Pick<Story, "summary">>) {
  return editorialGlossary.find(term =>
    term.categories.includes(story.category) && term.matches.test(story.title) &&
    (!term.context || term.context.test(story.title) || term.context.test(story.summary ?? ""))) ?? null;
}

function sentences(value?: string | null): string[] {
  return typeof value === "string"
    ? value.trim().split(/(?<=[.!?。！？])\s+|\r?\n+/u).map(text => text.trim()).filter(Boolean)
    : [];
}

function clean(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/(?<=\d),(?=\d)/gu, "");
}

function figureSignature(value: string): string {
  const numbers = clean(value).match(/[+−-]?\d+(?:\.\d+)?\s*(?:%\s*(?:p|포인트|대)?|조|억|만|천|원|명|곳|건|대|년|월|일)?/gu);
  return (numbers ?? []).map(number => number.replace(/\s/g, "")).join("/");
}

function wordSequence(value: string): string[] {
  return (clean(value).match(tokenPattern) ?? []).map(word => {
    const unit = quantityEnding.exec(word)?.[1];
    if (unit) return unit;
    const root = word.replace(commonEnding, "");
    return root.length >= 2 ? root : word;
  });
}

/** A deleted word can change who qualifies or when the rule applies. */
function alreadySaid(candidate: string, prior: string): boolean {
  if (candidate === prior) return true;
  if (figureSignature(candidate) !== figureSignature(prior)) return false;
  if (meaningfulQualifiers.some(signal => signal.test(candidate) !== signal.test(prior))) return false;
  if (clean(candidate).replace(/[.!?。！？]$/u, "") === clean(prior).replace(/[.!?。！？]$/u, "")) return true;
  const wanted = compactEvent(candidate);
  const earlier = compactEvent(prior);
  return wanted.length >= 4 && wanted.length === earlier.length &&
    wanted.every((word, index) => word === earlier[index]);
}

// A change in a count, unit, qualifier or subject must survive. Normalize only
// common sentence endings and a few equivalent headline verbs, not whole topics.
function compactEvent(text: string) {
  return wordSequence(text.replace(/에서 발생한 지진/gu, " 지진").replace(/국내총생산\(GDP\)/giu, "국내총생산"))
    .map(word => word === "숨졌다" ? "사망" : word === "줄인다" || word === "축소한다" ? "축소" : word);
}

const figureWarning = /수치.{0,30}(?:값·단위|교차 확인|일치|확인하지 못)/u;
const namedSubject = /(?:주석|대통령|총리|장관|위원장|후보자?|의원|대표|회장|교수|감독)(?:은|는|이|가)\s/u;

/** A second official mentioned by both newspapers can be a different story.
 * Retain uncertain connections with the source material, outside the digest. */
function separateReport(sentence: string, headline: string) {
  if (!namedSubject.test(sentence)) return false;
  const terms = new Set(wordSequence(headline).filter(word => word.length >= 2));
  const overlaps = wordSequence(sentence).filter(word => terms.has(word));
  return !overlaps.some(word => word.length >= 3) && new Set(overlaps).size < 2;
}

export function articleEvidence(story: Story) {
  const corrected = story.corrections?.length ? sentences(story.summary) : null;
  return (Array.isArray(story.claims) ? story.claims : []).filter(claim =>
    typeof claim?.statement === "string" && Array.isArray(claim.sources) &&
    (corrected ? corrected.includes(claim.statement.trim()) : !separateReport(claim.statement, story.title)));
}

function listedOutlets(claim: EvidenceClaim): number {
  if (!Array.isArray(claim.sources)) return 0;
  const outlets = new Set<string>();
  for (const source of claim.sources) {
    if (!source?.url) continue;
    try {
      const url = new URL(source.url);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) continue;
      const labels = url.hostname.toLowerCase().split(".");
      outlets.add(labels.slice(koreanDomainSuffixes.has(labels.slice(-2).join(".")) ? -3 : -2).join("."));
    } catch { /* An invalid link isn't evidence. */ }
  }
  return outlets.size;
}

export function composeReceivedReading(story: Story) {
  const headline = story.title.trim();
  const corrected = !!story.corrections?.length;
  const supplemental: string[] = [];
  const partition = (items: string[]) => items.filter(sentence => {
    if (!separateReport(sentence, headline) || caveatPattern.test(sentence)) return true;
    if (!supplemental.includes(sentence)) supplemental.push(sentence);
    return false;
  });
  const summary = corrected ? sentences(story.summary) : partition(sentences(story.summary));
  const lead = corrected ? [] : partition(sentences(story.oneLineSummary));
  // Older corrections only replaced summary. An unchanged lead lets us keep
  // non-numeric context, but figures must come from the corrected text itself.
  const currentLead = summary.includes(story.oneLineSummary?.trim() ?? "");
  const context = (copy?: string | null) => partition(sentences(copy)
    .filter(item => !corrected || (currentLead && !figureSignature(item))));
  const plain = context(story.plainExplanation);
  const background = context(story.backgroundContext);
  const impact = context(story.whyItMatters);
  const watch = context(story.whatToWatch);
  const all = [...lead, ...plain, ...summary, ...background, ...impact, ...watch];
  const unique = (items: string[], seen: string[]) => items.filter(item => {
    if (seen.some(prior => alreadySaid(item, prior))) return false;
    seen.push(item);
    return true;
  });
  const cautions = unique([
    ...sentences(story.uncertainty).filter(item => !corrected ||
      ((currentLead || figureWarning.test(item)) && !figureSignature(item))),
    ...all.filter(sentence => caveatPattern.test(sentence)),
  ], []);
  const ordinary = (items: string[]) => items.filter(item => !caveatPattern.test(item) && !cautions.some(note => alreadySaid(item, note)));
  const coreCopy = ordinary([...lead, ...summary, ...plain]);
  const claims = !["CONFLICTING", "SINGLE_SOURCE"].includes(story.verificationStatus)
    ? articleEvidence(story).flatMap(claim => {
      const text = typeof claim?.statement === "string" ? claim.statement.trim() : "";
      // Near-duplicate detection is useful for layout, not corroboration:
      // removing even "일부" can change the population a report describes.
      if (!text || text.length > 105 || caveatPattern.test(text) || listedOutlets(claim) < 2) return [];
      const match = coreCopy.find(sentence => sentence.replace(/\s+/gu, " ") === text.replace(/\s+/gu, " "));
      return match ? [match] : [];
    })
    : [];
  // A split headline can cover two facts with different numbers. Compare
  // against each full clause too, without discarding a new number or qualifier.
  const headlineClauses = headline.split(/…+|\.{3,}|\s+—\s+/u).map(part => part.trim()).filter(Boolean);
  const seen = headline ? [headline, ...headlineClauses] : [];
  const keyPoints: string[] = [];
  const hasFigureWarning = cautions.some(note => figureWarning.test(note));
  const highlight = (items: string[]) => ordinary(items).filter(item => !hasFigureWarning || !figureSignature(item));
  for (const item of highlight(corrected ? summary : [...lead, ...claims])) {
    if (keyPoints.length >= 2) break;
    if (item.length > 110 || keyPoints.join("").length + item.length > 165 || seen.some(prior => alreadySaid(item, prior))) continue;
    // A short recap should not spend both lines on the same figure. This
    // is a layout decision, never evidence that two claims mean the same thing.
    const figures = figureSignature(item);
    if (figures && keyPoints.some(point => figureSignature(point) === figures)) continue;
    keyPoints.push(item);
    seen.push(item);
  }
  if (!keyPoints.length) {
    const next = highlight([...summary, ...lead])
      .find(item => item.length <= 145 && !seen.some(prior => alreadySaid(item, prior)));
    if (next) { keyPoints.push(next); seen.push(next); }
  }
  // A warning limits promotion. Equal figures alone never justify dropping
  // a sentence from the full reading.
  const body = unique(ordinary([...plain, ...summary, ...lead]), seen);
  // Prefer a new detail over repeating the opening figure or subject.
  // This only chooses the preview; every other sentence remains in rest.
  const explanation: string[] = [];
  const highlightFigures = new Set(keyPoints.map(figureSignature).filter(Boolean));
  const previewWords = new Set<string>();
  for (const text of body) {
    if (text.length > 165 || highlightFigures.has(figureSignature(text)) || (hasFigureWarning && figureSignature(text))) continue;
    const words = wordSequence(text).filter(word => word.length >= 3);
    if (words.some(word => previewWords.has(word))) continue;
    explanation.push(text);
    words.forEach(word => previewWords.add(word));
    if (explanation.length === 2) break;
  }
  const rest = body.filter(text => !explanation.includes(text));
  return {
    keyPoints,
    explanation,
    hasPlainExplanation: explanation.some(sentence => plain.includes(sentence)),
    supplemental,
    rest,
    background: unique(ordinary(background), seen),
    impact: unique(ordinary(impact), seen),
    watch: unique(ordinary(watch), seen),
    cautions,
  };
}

export function storyPreview(story: Story) {
  const reading = composeReceivedReading(story);
  // Keep conditions together when the impact explicitly supplies the threshold
  // and the cap. A definition on its own doesn't explain what changed.
  const warning = reading.cautions.some(text => figureWarning.test(text));
  const candidates = [
    ...reading.impact.filter(text => /최대|최소|이상|이하|초과|미만/u.test(text)),
    ...reading.keyPoints,
    ...sentences(story.summary).filter(text => reading.explanation.includes(text)),
    ...reading.impact,
  ];
  // If an opening line says little beyond the headline, the next sentence
  // often gives the reader a more useful action, condition, or next step.
  const titleWords = new Set(wordSequence(story.title).filter(word => word.length > 1));
  const repeatsTitle = (text: string) => {
    const words = wordSequence(text).filter(word => word.length > 1);
    const repeated = words.filter(word => titleWords.has(word)).length;
    return repeated >= 3 && repeated >= words.length * .65;
  };
  const alternatives = candidates.filter(text => !repeatsTitle(text));
  for (const text of [...alternatives, ...candidates.filter(repeatsTitle)]) {
    if (warning && figureSignature(text)) continue;
    const sentence = editionLeadSentence(story.title, text);
    if (sentence) return { text: sentence, caution: false };
  }
  const shortNotes = reading.cautions.filter(text => text.length <= 130 && (!warning || !figureSignature(text)));
  const note = shortNotes.find(text => !figureWarning.test(text)) ?? shortNotes[0];
  return note ? { text: note, caution: true } : undefined;
}
