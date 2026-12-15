import type { Story } from "./briefing";

type ReaderQuestion = {
  heading: string;
  answer: string;
  publisher: string;
  url: string;
};

// Definitions are editorial context. They never raise a story's verification status.
export function readerQuestion(story: Story): ReaderQuestion | null {
  if (story.corrections?.length || !["VERIFIED", "DEVELOPING"].includes(story.verificationStatus)) return null;
  const { title, category } = story;
  const economy = category === "금융" || category === "경제";
  if (economy && /주택담보대출|주담대|스트레스\s*DSR/iu.test(title) &&
      (/스트레스\s*DSR/iu.test(title + " " + story.summary) ||
       (title === "지방 주택담보대출 규제 강화, 내년 6월까지 유예" &&
        story.sources.some(source => source.url === "https://www.kado.net/news/articleView.html?idxno=2090920")))) {
    return {
      heading: "스트레스 금리만큼 이자를 더 내나요?",
      answer: "은행은 금리가 올라도 원금과 이자를 갚을 수 있을지 따져 봐요. 이때 금리를 더 높게 가정해 대출 한도를 계산해요. 이렇게 더한 금리 때문에 매달 내는 이자가 늘지는 않아요.",
      publisher: "금융위원회",
      url: "https://www.fsc.go.kr/po010105/81777?curPage=1",
    };
  }
  if (economy && /원\s*[·/・-]?\s*(?:달러|엔)\s*환율/u.test(title)) {
    return {
      heading: "환율과 원화 가치는 왜 반대로 움직일까요?",
      answer: title.includes("달러")
        ? "원·달러 환율이 오르면 같은 1달러를 사는 데 원화가 더 많이 필요해요. 그만큼 달러에 비해 원화 가치가 떨어진 거예요. 환율이 내리면 더 적은 원화로 1달러를 살 수 있어요."
        : "원·엔 환율이 오르면 같은 금액의 엔화를 사는 데 원화가 더 많이 필요해요. 엔화에 비해 원화 가치가 떨어진 거예요. 환율이 내리면 원화 가치는 올라가요.",
      publisher: "한국은행",
      url: "https://www.bok.or.kr/portal/bbs/B0000273/view.do?menuNo=700805&nttId=10056517",
    };
  }
  if (economy && /금통위|금융통화위원회/u.test(title) && /소수\s*의견/u.test(title)) {
    return {
      heading: "소수의견만으로 기준금리 결정을 알 수 있나요?",
      answer: "소수의견은 일부 위원이 지지한 안이에요. 금융통화위원회는 위원 5명 이상이 참석하고 참석자의 절반 넘게 찬성해야 안건을 의결해요. 실제 금리가 어떻게 바뀌었는지는 의결 결과를 따로 봐야 해요.",
      publisher: "한국은행",
      url: "https://www.bok.or.kr/portal/main/contents.do?menuNo=200180",
    };
  }
  if (economy && /금리|성장률|물가상승률/u.test(title) && /%\s*(?:포인트|p\b)|퍼센트포인트/iu.test(title + " " + story.summary)) {
    return {
      heading: "퍼센트포인트는 어떻게 읽나요?",
      answer: "두 비율을 뺀 차이를 퍼센트포인트(%p)로 써요. 예를 들어 금리가 3%에서 4%가 됐다면 차이는 1%p예요. 이전 금리와 비교한 증가율은 약 33%예요.",
      publisher: "유럽통계청",
      url: "https://ec.europa.eu/eurostat/statistics-explained/SEPDF/cache/42722.pdf",
    };
  }
  if (economy && /한국은행|한은/u.test(title) && /물가/u.test(title) &&
      /(?:물가안정목표(?:인)?\s*2%|물가가\s*2%에\s*수렴)/u.test(story.summary)) {
    return {
      heading: "물가 상승률이 2%로 낮아지면 물건값도 내릴까요?",
      answer: "한국은행의 물가안정목표는 소비자물가를 지난해 같은 시기와 비교한 상승률이에요. 2%라면 물가가 1년 전보다 2% 높은 수준이에요. 상승률이 낮아져도 물가는 계속 오를 수 있어요.",
      publisher: "한국은행",
      url: "https://www.bok.or.kr/portal/main/contents.do?menuNo=200291",
    };
  }
  if (["사회", "생활", "경제"].includes(category) && /1인\s*가구/u.test(title) &&
      /전체\s*(?:일반)?가구의\s*[\d.]+%/u.test(story.summary)) {
    return {
      heading: "혼자 사는 사람이 전체 인구에서 차지하는 비율인가요?",
      answer: "여기서는 가구 수를 기준으로 계산해요. 혼자 사는 집도 네 명이 함께 사는 집도 한 가구씩 세요. 전체 인구 중 혼자 사는 사람의 비율을 구하려면 사람 수를 기준으로 다시 계산해야 해요.",
      publisher: "국가지표체계",
      url: "https://www.index.go.kr/unify/idx-info.do?idxCd=5065",
    };
  }
  if (["테크", "과학", "경제"].includes(category) && /(?:\bAI\b|인공지능)/iu.test(title) &&
      /피지컬\s*AI\b/iu.test(title + " " + story.summary)) {
    return {
      heading: "피지컬 AI는 어떤 일을 하나요?",
      answer: "로봇처럼 실제 공간에서 움직이는 기계가 주변을 파악하고 다음 동작을 정하도록 돕는 인공지능이에요. 예를 들어 로봇이 카메라로 물건의 위치를 보고 팔을 어디로 뻗을지 정할 때 쓰여요.",
      publisher: "엔비디아",
      url: "https://www.nvidia.com/ko-kr/glossary/generative-physical-ai/",
    };
  }
  const summit = /(?:\bG20|주요\s*20개국).{0,20}(?:정상회의|정상회담|회동|참석|초청)/iu;
  if (["국제", "경제", "정책"].includes(category) && /(?:\bG20|주요\s*20개국)/iu.test(title) &&
      (summit.test(title) || summit.test(story.summary))) {
    return {
      heading: "G20에는 누가 참여하나요?",
      answer: "세계 주요 경제권이 함께 현안을 논의하는 협의체예요. 한국을 포함한 19개 나라에 유럽연합(EU)과 아프리카연합(AU)이 함께해요. 회원 명단과 개별 회의의 실제 참석자는 다를 수 있어요.",
      publisher: "EU 이사회",
      url: "https://www.consilium.europa.eu/en/meetings/international-summit/2026/12/14-15/",
    };
  }
  if (["정책", "사회"].includes(category) && /탄핵(?:소추)?안.{0,14}(?:발의|가결|의결|추진)|탄핵소추\s*추진/u.test(title)) {
    return {
      heading: "발의와 가결은 어떻게 다른가요?",
      answer: "발의는 국회의원들이 탄핵안을 내는 단계예요. 국회 표결에서 가결되면 해당 공직자의 권한 행사가 멈춰요. 파면 여부는 헌법재판소의 심판을 거쳐 결정돼요.",
      publisher: "헌법재판소",
      url: "https://www.ccourt.go.kr/site/kor/03/10302030000002020100508.jsp",
    };
  }
  if (["사회", "생활", "금융", "테크"].includes(category) &&
      (/스미싱/u.test(title) || (/택배비\s*사칭/u.test(title) && /문자/u.test(story.summary)))) {
    return {
      heading: "택배나 기관을 사칭한 문자는 어떻게 확인하나요?",
      answer: "문자로 개인정보를 요구하거나 결제를 유도하는 사기를 스미싱이라고 해요. 발신자가 익숙해도 문자에 적힌 링크는 누르지 말고, 해당 기관이 공개한 연락처로 사실을 확인하세요.",
      publisher: "대한민국 정책브리핑",
      url: "https://www.korea.kr/news/policyNewsView.do?newsId=148928566",
    };
  }
  return null;
}

// These are edition dates, not event dates. Link only to earlier reporting on
// the same subject. Matching a keyword alone could connect unrelated events.
type EditionLink = { date: string; id: number; title: string; original: string };
const series: EditionLink[][] = [
  [
    { date: "2026-12-09", id: 3965, title: "민주당, 조희대 대법원장 탄핵소추 추진", original: "https://www.hani.co.kr/arti/politics/politics_general/1291133.html" },
    { date: "2026-12-10", id: 3990, title: "조희대 탄핵안 발의…선거법 사건 절차 운영 등 문제 삼아", original: "http://www.kjdaily.com/article.php?aid=1796815485695017002" },
    { date: "2026-12-11", id: 4000, title: "국회, 조희대 대법원장 탄핵소추안 가결", original: "https://www.getnews.co.kr/news/articleView.html?idxno=890352" },
    { date: "2026-12-15", id: 4099, title: "헌법재판소, 조희대 대법원장 탄핵심판 심리", original: "https://news.cpbc.co.kr/article/1177681?division=NAVER" },
  ],
  [
    { date: "2026-12-14", id: 4031, title: "GDP 대비 가계부채 비율 10년여 만에 최저", original: "https://www.gokorea.kr/news/articleView.html?idxno=889096" },
    { date: "2026-12-15", id: 4104, title: "가계부채 비율 80% 아래로 추산…반도체 특수 영향", original: "https://www.hani.co.kr/arti/economy/finance/1291934.html" },
  ],
];

export function earlierEditions(story: Story, date?: string): EditionLink[] {
  if (!date || story.corrections?.length || !["VERIFIED", "DEVELOPING"].includes(story.verificationStatus)) return [];
  for (const topic of series) {
    const current = topic.findIndex(item => item.date === date && item.id === story.id && item.title === story.title &&
      story.sources.some(source => source.url === item.original));
    if (current > 0) return topic.slice(0, current);
  }
  return [];
}
