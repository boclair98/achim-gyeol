import type { Story } from "../briefing";

type EditionNote = {
  title: string;
  original: string;
  heading: string;
  lead: string;
  detail: string;
  links: [publisher: string, url: string][];
  compareFigures?: boolean;
};

// Dated editorial additions. Their links are independent of the original
// source list and must never change a briefing's verification or source count.
export const notesDecember15: EditionNote[] = [
  {
    title: "중국 간쑤성 지진으로 최소 62명 사망",
    original: "https://www.asiatoday.co.kr/kn/view.php?key=20261214010005736",
    heading: "눈 내리는 마을에서 보낸 첫날",
    lead: "14일 현지 시각 새벽 5시 13분, 간쑤성 후이닝현에서 지진이 났어요. 구조대가 무너진 집을 수색하는 동안 영하의 날씨에 눈까지 내렸어요.",
    detail: "중국지진대망이 발표한 규모는 5.8이에요. 이튿날 현장 상황을 전한 AP는 집을 잃거나 떠나야 했던 주민이 7천 명을 넘었고, 당국이 이재민과 구조대가 머물 텐트를 세웠다고 전했어요.",
    links: [
      ["MBC", "https://imnews.imbc.com/news/2026/world/article/10000476_36926.html"],
      ["AP·뉴시스", "https://www.newsis.com/view/NISX20261215_0003910370"],
    ],
  },
  {
    title: "법무부 전자여행허가 사이트 해킹으로 외국인 정보 유출",
    original: "http://www.yonhapnewstv.co.kr/news/MYH20261214225732McI",
    heading: "법무부가 확인한 범위",
    lead: "법무부는 12월 14일 외국인 약 1만 2천 명의 전자여행허가 신청 정보가 유출된 것으로 추정했어요.",
    detail: "정확한 인원과 사고 경위는 당시 조사 중이었어요. 법무부는 피해자에게 개별적으로 알리겠다고 밝혔지만, 발표문에는 통지를 마쳤다는 내용이 없어요.",
    links: [
      ["법무부 발표", "https://www.moj.go.kr/bbs/moj/183/613244/artclView.do"],
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261214170600004"],
    ],
  },
  {
    title: "우리은행, 연말까지 신용대출 한도 1000만원으로 축소",
    original: "https://www.newsinside.kr/news/articleView.html?idxno=5071588",
    heading: "이미 받은 대출을 갚을 때는",
    lead: "중도상환 수수료 면제 기간은 12월 14일부터 31일까지예요. 14일 전에 받은 대출인지, 어떤 상품인지가 중요해요.",
    detail: "대상은 기존 신용대출·전세자금대출·담보대출이에요. 기금대출, 보금자리론 같은 유동화대출, 중도금 등 집단대출은 빠져요. 새로 빌릴 때 적용되는 신용대출 한도와는 별개예요.",
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261211129951002"],
      ["뉴스핌", "https://ir.newspim.com/news/view/20261214001150"],
    ],
  },
  {
    title: "전기차 국내생산세액공제 대상에 포함하는 법안 국회 통과",
    original: "https://www.autodaily.co.kr/news/articleView.html?idxno=603016",
    heading: "전기차를 사는 사람에게도 혜택이 갈까요?",
    lead: "국회가 12월 2일 의결한 개정안은 국내에서 전기차를 생산하고 판매한 실적에 따라 기업의 세금을 깎아 주는 내용이에요.",
    detail: "12월 14일 산업통상부는 현대차를 만나 소비자와 부품업체에도 혜택이 돌아가도록 해 달라고 요청했어요. 구매자가 차 한 대에 얼마를 할인받을지는 이 요청만으로 정해지지 않아요.",
    links: [
      ["전자신문", "https://www.etnews.com/20261203000107"],
      ["산업통상부 자료(PDF)", "https://www.motir.go.kr/attach/down/095a2dda9c864e1d90d751f7668a1117/84d1fc12642a51804c67d0af6856a2a5"],
    ],
  },
  {
    title: "대구시, 2027년 3월 대중교통 환급제 ‘D-패스’ 시행",
    original: "https://www.ajunews.com/view/20261214230610361",
    heading: "‘추가’ 환급이라고 부르는 이유",
    lead: "정부의 모두의카드로 돌려받는 금액에 대구시가 지원금을 더하는 방식이에요.",
    detail: "월 1만 원은 대구시가 더해 주는 금액의 상한이에요. 모두의카드 환급금까지 합친 총액은 개인별 이용 조건에 따라 달라져요.",
    links: [
      ["B tv 대구뉴스", "https://news.skbroadband.com/news/articleView.html?idxno=245943"],
      ["한국일보", "https://www.hankookilbo.com/news/article/amp/A2026121409410000892"],
    ],
  },
  {
    title: "한국은행, 13년 만에 실물 금 매입 재개",
    original: "https://www.topstarnews.net/news/articleView.html?idxno=16300801",
    heading: "한국은행이 사들인 금은 어디로 갈까요?",
    lead: "한국은행은 12월 14일 국내에서 생산한 금 350kg을 사들였어요. 거래를 마치면서 외환보유액에 포함됐어요.",
    detail: "한국은행은 금을 사들이는 경로를 다양화하려는 취지라고 설명했어요. 이 거래로 앞으로 금을 얼마나 자주, 얼마나 더 매입할지까지 정해진 건 아니에요.",
    links: [
      ["한국은행 발표", "https://www.bok.or.kr/portal/bbs/B0000502/view.do?depth=201265&menuNo=201265&nttId=11067792&programType=newsData&relate=Y"],
      ["아시아경제", "https://view.asiae.co.kr/article/2026121417294250818"],
    ],
  },
  {
    title: "이 대통령, 한준호·강유정 장관 임명",
    original: "http://www.finomy.com/news/articleView.html?idxno=269921",
    heading: "두 장관이 맡은 부처",
    lead: "한준호 장관은 행정안전부를, 강유정 장관은 문화체육관광부를 맡았어요.",
    detail: "국회가 두 후보자의 인사청문경과보고서를 채택한 뒤, 미국을 방문 중인 이재명 대통령이 두 사람의 임명안을 재가했어요.",
    links: [
      ["뉴시스", "https://mobile.newsis.com/view/NISX20261214_0003907987"],
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261214107351001"],
    ],
  },
  {
    title: "헌법재판소, 조희대 대법원장 탄핵심판 심리",
    original: "https://news.cpbc.co.kr/article/1177681?division=NAVER",
    heading: "첫 기일에는 무엇을 하나요?",
    lead: "헌법재판소가 12월 29일로 잡은 일정은 첫 변론준비기일이에요.",
    detail: "본격적인 변론을 앞두고 양쪽이 어떤 부분을 다투는지, 어떤 증거를 살펴볼지 정리하는 절차예요. 이날 탄핵 여부를 결정한다는 뜻은 아니에요.",
    links: [
      ["연합뉴스 일정", "https://www.yna.co.kr/view/GYH20261214000800044"],
      ["뉴스핌", "https://www.newspim.com/news/view/20261214001296"],
    ],
  },
  {
    title: "홍익표 “평화적 두 국가론, 정부 공식 입장 아냐”",
    original: "https://www.yna.co.kr/view/AKR20261214064752504?input=1195m",
    heading: "청문회에서 제시한 우선 과제",
    lead: "홍익표 후보자는 12월 14일 국회 외교통일위원회 인사청문회에서 남북 간 우발적 충돌을 줄이는 일을 강조했어요.",
    detail: "9·19 합의를 다시 살려야 한다고 말한 배경도 여기 있어요. 남북 사이의 긴장을 낮추고 적대 관계가 굳어지는 걸 막자는 취지였어요.",
    links: [
      ["MBC", "https://imnews.imbc.com/news/2026/politics/article/10000369_36911.html"],
      ["조선일보", "https://www.chosun.com/politics/assembly/2026/12/14/CKHZBHJURJHFPEEQ7HPWTSSZBM/"],
    ],
  },
  {
    title: "중국, 미국의 양자컴퓨팅 수출 통제에 반발",
    original: "https://news.sbs.co.kr/news/endPage.do?news_id=N1008892744&plink=ORI&cooper=NAVER",
    heading: "어디까지 수출이 제한될까요?",
    lead: "미국이 공개한 규정은 일부 양자컴퓨팅과 반도체 관련 장비·소프트웨어·기술을 수출할 때 허가를 받도록 하는 내용이에요.",
    detail: "규정이 적용되는 품목인지와 수출 허가를 받을 수 있는지는 따로 살펴봐야 해요. ‘수출 통제’라는 표현만으로 모든 거래가 중단된다고 볼 수는 없어요.",
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261212007200071"],
      ["뉴시스", "https://www.newsis.com/view/NISX20261215_0003909048"],
    ],
  },
  {
    title: "미·중, APEC 정상회의 앞둔 인공지능 대화 열지 못해",
    original: "https://www.sedaily.com/article/20126555?ref=naver",
    heading: "두 나라가 논의하려던 일",
    lead: "미국과 중국이 9월 마련한 대화 창구에서는 인공지능 관련 사고가 났을 때 이를 어떻게 보고할지 등을 다루려 했어요.",
    detail: "영국 파이낸셜타임스 보도에 따르면, 11월 중국 선전에서 열린 APEC 정상회의에 앞서 기대됐던 대화가 이뤄지지 않았어요. 두 매체 모두 같은 신문 보도를 인용했어요.",
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261214019500009"],
      ["SBS", "https://news.sbs.co.kr/news/endPage.do?news_id=N1008891153"],
    ],
  },
  {
    title: "울산시, 내년 70세부터 대중교통비 전액 환급",
    original: "https://news.kbs.co.kr/news/pc/view/view.do?ncd=8738486&ref=A",
    heading: "생일과 카드 등록일을 확인하세요",
    lead: "울산에 주민등록을 둔 1957년생이라면 2027년 70세 생일부터 등록한 카드로 쓴 교통비가 환급 대상이에요.",
    detail: "본인 명의 K-패스 카드를 발급받고 모두의카드에 가입해 카드를 등록해야 해요. 별도 승차권을 사는 고속·시외버스와 KTX는 지원 범위에서 빠져요.\n\n기존 전용카드 이용자는 울산 시내버스 월 60회 무료 혜택을 유지하거나 모두의카드로 바꿔 횟수 제한 없이 환급받을 수 있어요.",
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261214125100057"],
      ["뉴시스", "https://www.newsis.com/view/NISX20261214_0003907794"],
    ],
  },
  {
    title: "가계부채 비율 80% 아래로 추산…반도체 특수 영향",
    original: "https://www.hani.co.kr/arti/economy/finance/1291934.html",
    heading: "같은 분기인데 왜 80% 위아래로 달라질까요?",
    lead: "SBS가 전한 3분기 말 가계부채 비율은 국제금융협회 기준 80.4%예요. 한국은행의 최신 GDP 잠정치를 적용하면 76.4%로 내려가요.",
    detail: "가계부채를 명목 국내총생산(GDP)으로 나눠 계산해요. 빚이 그대로여도 반도체 호황으로 GDP가 커지면 비율은 낮아져요. 한겨레도 76~77%로 추정했어요. 보도 당시 3분기 자금순환 통계는 발표 전이었어요.",
    compareFigures: true,
    links: [
      ["한겨레", "https://www.hani.co.kr/arti/economy/finance/1291934.html"],
      ["SBS", "https://news.sbs.co.kr/news/endPage.do?news_id=N1008891308"],
    ],
  },
  {
    title: "국제유가, 4개월 만의 최저치에서 반등",
    original: "https://www.thefairnews.co.kr/news/articleView.html?idxno=97618",
    heading: "어느 시장에서 얼마나 올랐나요?",
    lead: "12월 14일 뉴욕에서 거래된 서부텍사스산 원유(WTI) 2027년 1월물은 배럴당 77.52달러로 거래를 마쳤어요.",
    detail: "직전 거래일보다 0.32달러 올랐어요. 이 가격은 특정 시점에 인도할 원유의 거래 가격이에요. 한국 주유소의 휘발유 가격이 같은 날 같은 폭으로 움직였다는 뜻은 아니에요.",
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261215010400072"],
      ["이투데이", "https://www.etoday.co.kr/news/view/2660760?trc=sub_list_news"],
    ],
  },
];

export function editionNote(story: Story) {
  if (story.corrections?.length || !["VERIFIED", "DEVELOPING"].includes(story.verificationStatus)) return;
  return notesDecember15.find(note => note.title === story.title &&
    story.sources.some(source => source.url === note.original && source.publishedAt?.startsWith("2026-12-14T")));
}
