import type { Story } from "../briefing";

type NoteContent = {
  title: string;
  original: string;
  heading: string;
  lead: string;
  detail: string;
  links: [publisher: string, url: string][];
  compareFigures?: boolean;
};

// The reporting cut-off can be later than the archived edition. These
// references never change the edition's verification or source count.
function datedNotes(asOf: string, notes: NoteContent[]) {
  return notes.map(note => ({ ...note, asOf }));
}

export const notesDecember15 = datedNotes("2026-12-15", [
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
]);

export const notesDecember18 = datedNotes("2026-12-19", [
  {
    title: "금융위, 은행권 해킹 피해에 5대 금융지주 소집",
    original: "https://www.fnnews.com/news/202612172157458522",
    heading: "우리은행은 정보 건수, SC제일은행은 고객 수를 발표했어요",
    compareFigures: true,
    lead: "해커가 침입한 곳은 외부 업체가 우리은행에 제휴 서비스를 신청하는 시스템이었어요. 유출된 정보 1만 4,175건 가운데 1만 3,437건은 우리은행 직원, 738건은 제휴 서비스 신청인에 관한 기록이었어요.",
    detail: [
      "우리은행은 이름과 사용자 아이디, 전화번호, 이메일 주소가 유출됐다고 밝혔어요. 주민등록번호와 금융 정보는 유출 항목에 없었다는 게 은행 측의 설명이에요.",
      "SC제일은행에서는 고객 236명의 인터넷뱅킹 이용자 번호와 입출금 계좌번호가 유출됐어요. 두 은행이 집계한 단위가 달라서 1만 4,175건과 236명을 더해 전체 피해 인원을 계산할 수는 없어요.",
      "금융당국은 12월 말까지 약 580개 금융사를 대상으로 관리 목록에서 빠진 시스템이 있는지 등을 점검하고 있어요. 금융위는 12월 22일 정부서울청사에서 금융지주와 은행 관계자들을 만나 보안 대책을 어떻게 보완할지 논의할 예정이에요.",
    ].join("\n\n"),
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261217100152002?section=economy%2Fall"],
      ["파이낸셜뉴스", "https://www.fnnews.com/news/202612172157458522"],
    ],
  },
  {
    title: "노사정, 석유화학 고용안정 지원에 합의",
    original: "https://www.energy-news.co.kr/news/articleView.html?idxno=230719",
    heading: "공장 일감이 줄면 운송 기사에게는 어떤 지원이 갈까요?",
    lead: "석유화학 공장에서 생산을 줄이면 원료와 제품을 실어 나르는 일도 줄어들어요. 공장에 직접 고용되지 않은 화물차주가 이번 합의에 포함된 이유예요.",
    detail: [
      "경제사회노동위원회는 7월에 석유화학 산업의 고용 문제를 논의할 위원회를 꾸리고 10월에는 여수·울산·서산을 찾았어요. 공장과 협력업체에서 일하는 사람들뿐 아니라 설비를 짓는 노동자와 화물차 기사들의 얘기도 들었어요.",
      "12월 17일 나온 합의에는 직종별로 다른 지원책이 담겼어요. 생산 협력업체가 고용유지지원금을 신청할 때는 증빙 절차를 간소화하기로 했어요. 공장 설비를 짓는 노동자에게는 기술을 익히고 관련 자격을 딸 수 있도록 직업훈련을 지원하기로 했고요.",
      "화물차주는 불황으로 운송 일을 접고 차량을 팔 때 폐업 절차를 상담하거나 새 일자리를 찾기 위한 교육을 받을 수 있어요. 다만 소상공인 기준과 ‘희망리턴패키지’ 신청 조건을 모두 충족해야 해요. 운송 물량이 줄었다고 해서 모든 기사에게 수당이 지급되는 건 아니에요.",
    ].join("\n\n"),
    links: [
      ["경제사회노동위원회", "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156794233&pWise=mSub&pWiseSub=C1"],
      ["에너지신문", "https://www.energy-news.co.kr/news/articleView.html?idxno=230719"],
    ],
  },
  {
    title: "중국 상무부 “미·중 무역 휴전 추가 연장”",
    original: "https://www.hankyung.com/article/2026121772401",
    heading: "관세를 없애는 것과 ‘휴전’을 연장하는 건 달라요",
    lead: "미국이 중국산 제품에 높은 관세를 매기자 중국도 미국산 제품에 보복관세를 부과했어요. 양국이 이 가운데 일부 관세를 일정 기간 매기지 않기로 한 게 ‘무역 휴전’이에요.",
    detail: [
      "2025년 10월 양국 협상팀이 말레이시아 쿠알라룸푸르에서 만나고 두 정상이 부산에서 회담하면서 조건이 구체화됐어요. 중국은 희토류 수출을 재개하고 미국산 대두 같은 농산물을 사들이기로 했어요. 미국은 펜타닐 문제를 이유로 중국산 제품에 매기는 관세율을 20%에서 10%로 낮췄어요.",
      "2026년 9월 두 정상은 휴전 기한을 두 달 늘려 2027년 1월 10일까지로 정했어요. 이어 도널드 트럼프 미국 대통령이 추가 연장을 언급했고, 12월 17일 중국 상무부도 연장을 추진한다고 밝혔어요.",
      "수입업체가 새해에 들여올 물건의 비용을 계산하려면 유예 기간이 언제까지인지, 어떤 품목에 어떤 세율이 적용되는지 알아야 해요. 중국 측은 이날 새 만료일이나 품목별로 달라지는 조건을 공개하지 않았어요.",
    ].join("\n\n"),
    links: [
      ["한국경제", "https://www.hankyung.com/article/2026121772401"],
      ["AP통신", "https://apnews.com/article/4dc825c0b0ee818de07c81272f585936"],
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261217160251083"],
    ],
  },
  {
    title: "유럽중앙은행, 금리 2.75%로 인상",
    original: "https://www.mt.co.kr/world/2026/12/17/2026121722221945114",
    heading: "시중은행이 하루 동안 돈을 맡길 때 받는 금리",
    lead: "유럽중앙은행(ECB)이 정한 2.75%는 시중은행이 여윳돈을 중앙은행에 하룻밤 맡겼을 때 받는 이자를 연 단위로 나타낸 수치예요. 개인이 은행에 드는 예금이나 주택담보대출에 이 숫자가 그대로 적용되지는 않아요.",
    detail: [
      "반대로 은행이 중앙은행에서 돈을 빌릴 때는 기간에 따라 금리가 달라요. 일주일간 빌릴 때 적용하는 주요 재융자 금리는 2.90%, 하루 동안 빌리는 한계대출 금리는 3.15%가 돼요. 세 금리 모두 0.25%포인트씩 올라 12월 23일부터 적용돼요.",
      "ECB가 주목한 건 3월에 시작된 에너지 가격 충격이 예상보다 오래 이어진다는 점이에요. 기업이 늘어난 에너지 비용을 상품과 서비스 가격에 반영하면 다른 물가까지 오를 수 있기 때문이에요.",
      "11월의 3.7%는 한 달의 물가를 1년 전과 비교한 수치예요. ECB는 2027년 한 해 물가가 평균 3.1% 오를 것으로 내다봤어요. 중기 목표인 2%를 웃돌지만 ECB는 다음 금리를 미리 정하지 않고 회의 때마다 새 수치를 살펴 결정하겠다고 밝혔어요.",
    ].join("\n\n"),
    links: [
      ["ECB 금리 결정문", "https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.mp261217~97b834c192.en.html?date=20261217"],
      ["ECB 예금금리 해설", "https://www.ecb.europa.eu/ecb-and-you/explainers/tell-me/html/what-is-the-deposit-facility-rate.en.html"],
      ["머니투데이", "https://www.mt.co.kr/world/2026/12/17/2026121722221945114"],
    ],
  },
  {
    title: "선관위 특검, 투표록 변조 혐의 공무원 3명 구속영장 청구",
    original: "https://www.wolyo.co.kr/news/articleView.html?idxno=322330",
    heading: "투표용지가 부족했던 날, 투표록에는 무엇이 남았나",
    lead: "투표용지는 유권자가 후보를 골라 기표하는 종이예요. 투표록은 투표소에서 용지를 어떻게 관리했고 투표가 어떻게 진행됐는지 남기는 공문서예요. 이번에 특검이 문제 삼은 건 선거가 끝난 뒤 이 기록에 내용을 추가한 과정이에요.",
    detail: [
      "특검에 따르면 일부 선관위는 선거가 끝나고 나흘에서 닷새가 지난 뒤 투표록을 다시 꺼냈어요. 특검은 이때 투표용지가 부족할 것으로 예상해 미리 대책을 요청했다는 내용 등을 덧붙인 것으로 보고 있어요. 현장에서 실제로 어떤 조치가 있었는지 확인하려면 그날 작성한 기록과 나중에 적은 내용을 구분해야 해요.",
      "영장이 청구된 사람은 중앙선관위 직원 두 명과 시도선관위 직원 한 명이에요. 중앙선관위 직원 두 명 중 한 명은 11월 23일 법원이 구속영장을 기각한 뒤 특검이 추가 수사를 거쳐 다시 영장을 청구한 경우예요.",
      "서울중앙지법은 12월 22일 세 사람을 차례로 심문할 예정이에요. 이 절차에서 법원이 판단하는 건 수사 과정에서 구속할 필요가 있는지예요. 영장 청구만으로 혐의가 사실로 확정되거나 선거 결과에 영향이 있었다고 볼 수는 없어요.",
    ].join("\n\n"),
    links: [
      ["연합뉴스", "https://www.yna.co.kr/view/AKR20261217144651004"],
      ["뉴시스", "https://mobile.newsis.com/view_amp.html?ar_id=NISX20261218_0003914655"],
    ],
  },
  {
    title: "EU, 틱톡에 중독 유발 설계로 약 2.8조 원 과징금",
    original: "https://www.etnews.com/20261217000538",
    heading: "다음 영상을 볼지 말지, 이용자가 고를 틈이 있나요?",
    lead: "영상 한 편이 끝나면 다음 영상이 자동으로 재생되고, 화면을 밀어 올려도 목록의 끝이 보이지 않아요. 유럽연합 집행위원회는 여기에 이용자별 추천까지 맞물리면 시청을 그만둘지 스스로 결정할 기회가 줄어든다고 봤어요.",
    detail: [
      "틱톡에는 사용 시간을 제한하는 기능이 있지만 집행위는 실제로 과도한 시청을 줄이기엔 부족하다고 판단했어요. 특히 청소년이 밤늦게까지 영상을 보느라 수면에 지장을 받을 위험을 지적했어요.",
      "집행위는 2024년 2월 정식 조사에 착수한 뒤 2026년 2월 잠정 판단을 발표했어요. 이후 틱톡에 의견을 낼 기회를 주고 12월 17일 과징금 19억 1,000만 유로를 부과했어요. 틱톡은 자사가 제안한 개선책을 집행위가 외면했다며 EU 법원에 항소하겠다고 밝혔어요.",
      "집행위가 요구한 조치에는 무한 스크롤을 끄고 시청 도중 쉬는 시간을 두는 것, 미성년자의 심야 이용을 막는 것이 포함돼요. 틱톡은 이런 위험을 어떻게 줄일지 2027년 5월 말까지 개선 계획을 내야 해요. 이 기한은 계획을 제출할 시점이지 앱의 변경을 마칠 날짜는 아니에요.",
    ].join("\n\n"),
    links: [
      ["EU 집행위원회", "https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2854"],
      ["전자신문", "https://www.etnews.com/20261217000538"],
    ],
  },
  {
    title: "FIFA, 2030 월드컵 48개국 체제 유지",
    original: "https://www.sportschosun.com/football/2026-12-17/202612170100105020008098",
    heading: "아시아에 배정된 ‘8.5장’, 왜 반 장일까요?",
    lead: "아시아 예선을 통해 여덟 팀은 월드컵 본선에 바로 올라가요. 한 팀은 다른 대륙 대표들과 한 번 더 경쟁할 자격을 얻어요. 이 기회를 흔히 ‘반 장’이라고 불러요. 아시아에서 아홉 팀이 출전하려면 마지막 한 팀이 두 경기를 연달아 이겨야 해요.",
    detail: [
      "2030년 3월 열리는 대륙 간 플레이오프에는 아프리카와 남미에서 두 팀씩, 아시아와 유럽, 북중미카리브해, 오세아니아에서 한 팀씩 나와요. 여덟 팀이 네 팀씩 두 갈래로 나뉘어 준결승과 결승을 치르고, 각 결승의 승자만 본선에 올라가요.",
      "대진을 짤 때는 참가 여덟 팀 가운데 FIFA 세계 랭킹이 가장 높은 두 팀을 서로 다른 쪽에 배치해요. 남미 두 팀이 서로 맞붙거나 아프리카 두 팀끼리 만나는 일도 없도록 대진을 나눠요.",
      "나머지 본선 직행권 46장에는 개최국 여섯 나라의 몫이 들어 있어요. 스페인·포르투갈·모로코와 대회 100주년 기념 경기를 여는 아르헨티나·파라과이·우루과이가 자동 출전해요. 이 때문에 남미에 배정된 직행권 여섯 장 중 예선에서 가릴 몫은 세 장이에요.",
    ].join("\n\n"),
    links: [
      ["FIFA 평의회", "https://inside.fifa.com/organisation/fifa-council/media-releases/council-important-updates-competitions-major-boost-football-development"],
      ["스포츠조선", "https://www.sportschosun.com/football/2026-12-17/202612170100105020008098"],
    ],
  },
]);

export function editionNote(story: Story, date?: string) {
  if (story.corrections?.length || !["VERIFIED", "DEVELOPING"].includes(story.verificationStatus)) return;
  // Only the original December 15 reader supported an undated lookup.
  const editionDate = date ?? "2026-12-15";
  const notes = editionDate === "2026-12-18" ? notesDecember18 :
    editionDate === "2026-12-15" ? notesDecember15 : undefined;
  if (!notes) return;

  const midnight = Date.parse(editionDate + "T00:00:00+09:00");
  const previousMidnight = midnight - 24 * 60 * 60 * 1000;
  return notes.find(note => note.title === story.title && story.sources.some(source => {
    if (source.url !== note.original || !source.publishedAt || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(source.publishedAt)) return false;
    const published = Date.parse(source.publishedAt);
    return published >= previousMidnight && published < midnight;
  }));
}
