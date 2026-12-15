package kr.briefly.service

import kr.briefly.domain.Category
import kr.briefly.integration.CollectedArticle

// Search phrases are source discovery, not quotas or evidence. Keep the same
// 100-query envelope and existing public category names. The model still
// decides newsworthiness only after independent reporting has been assembled.
internal val collectionAgenda = mapOf(
    Category.POLICY to listOf("정부 정책", "국회 법안", "복지 노동", "대통령 국무회의", "지방선거", "규제 시행", "예산 심의", "지방자치 행정"),
    Category.ECONOMY to listOf("물가 소비 경기", "고용 동향", "부동산 주택 공급", "유통 자영업", "수출 실적", "산업 구조조정", "중소기업 제조업", "무역 관세"),
    Category.FINANCE to listOf("한국은행 금리", "금융위원회 금융감독원", "환율 외환 시장", "은행 가계부채", "퇴직연금", "증시 급변"),
    Category.SOCIETY to listOf("재난 안전", "법원 판결", "지역 응급의료", "학교 교육과정", "경찰 수사", "산업재해 노동", "1인가구 통계", "소비자 피해구제", "장애인 돌봄", "인권 차별", "저출생 고령화", "농어촌 지역소멸", "주거 임대차"),
    Category.INTERNATIONAL to listOf("국제 외교 안보", "미중 무역", "유럽연합", "중동 휴전", "정상회담", "세계 경제 무역", "우크라이나 전쟁", "국제기구 기후 협약", "북한 한반도 외교", "아시아 태평양 정상회의", "난민 인도적 지원"),
    Category.TECH to listOf("AI 인공지능", "반도체 기술", "개인정보 유출", "우주 탐사", "공공데이터", "양자컴퓨팅", "기초과학 연구", "신약 임상시험", "통신 장애 복구", "디지털 접근성", "생명과학 발견", "기후과학 연구"),
    Category.LIFE to listOf("날씨 재난 생활", "식품 리콜 소비자", "감염병 예방접종", "대중교통 요금", "환경 기후", "재난 대피 경보", "기상특보", "육아휴직 돌봄", "수돗물 단수", "수능 입시", "생태계 멸종위기"),
    Category.CULTURE to listOf("영화 드라마", "음악 공연", "도서 출판", "방송 콘텐츠", "문화유산 발굴", "웹툰 해외", "문학상 수상", "지역관광", "K팝 공연", "문화 저작권", "미술관 전시"),
    Category.SPORTS to listOf("프로야구 경기 결과", "축구 경기 결과", "프로농구", "국가대표 경기", "올림픽 선수단", "프로배구", "테니스 결승", "스포츠 신기록", "월드컵 예선", "국제대회 메달"),
    Category.ESPORTS to listOf("LCK e스포츠", "리그오브레전드 대회", "발로란트 e스포츠", "오버워치 e스포츠", "e스포츠 경기 결과", "e스포츠 결승", "e스포츠 국가대표", "MSI 국제대회", "배틀그라운드 e스포츠", "e스포츠 이적"),
)

// Interleave each provider's results before the query and desk limits apply.
// Use the same family and canonical URL rules as clustering. An additional
// article from the same publisher remains eligible once others had a turn.
internal fun diversifyNewsOutlets(articles: List<CollectedArticle>): List<CollectedArticle> =
    selectBalancedCoverageArticles(
        queryResults = articles.groupBy { newsSourceFamily(it.originalUrl) }.values.toList(),
        maxTotal = articles.size,
    )

// When the same event is retrieved by two desks at the same evidence rank,
// prefer the desk whose specific subject is corroborated by independent titles.
// Do not reclassify stories on a single buzzword in an article description.
private val deskAnchors = mapOf(
    Category.POLICY to listOf("국회", "법안", "선거", "국무회의", "국정감사", "국민투표"),
    Category.ECONOMY to listOf("수출", "물가", "고용", "공급망", "생산량"),
    Category.FINANCE to listOf("환율", "기준금리", "은행", "채권", "코스피", "코스닥", "퇴직연금"),
    Category.SOCIETY to listOf("응급", "병원", "학교", "교육", "산재", "인권", "산업재해", "돌봄", "판결", "소방", "지역소멸", "1인가구"),
    Category.INTERNATIONAL to listOf("휴전", "외교", "정상회담", "난민", "국제기구", "국경"),
    Category.TECH to listOf("우주", "망원경", "외계행성", "기초과학", "양자", "임상시험", "유전체", "개인정보", "반도체", "공공데이터"),
    Category.LIFE to listOf("수돗물", "단수", "생태계", "멸종위기", "대중교통", "예방접종", "폭염", "한파", "기상특보", "리콜"),
    Category.CULTURE to listOf("박물관", "미술관", "문학상", "문화유산", "유적", "공연", "영화제", "출판", "지역관광"),
    Category.SPORTS to listOf("축구", "야구", "농구", "배구", "국가대표", "올림픽", "승부차기", "월드컵", "테니스"),
    Category.ESPORTS to listOf("e스포츠", "이스포츠", "LCK", "발로란트", "리그오브레전드", "오버워치"),
)

internal fun rankedCollectionClusters(clusters: List<ArticleCluster>): List<ArticleCluster> {
    fun support(cluster: ArticleCluster): Int {
        val terms = deskAnchors[cluster.category].orEmpty()
        return cluster.articles.filter { article -> terms.any { article.title.contains(it, ignoreCase = true) } }
            .distinctBy { newsSourceFamily(it.originalUrl) }.size.takeIf { it >= 2 } ?: 0
    }
    return clusters.sortedWith(compareByDescending<ArticleCluster> { it.rank }.thenByDescending(::support))
}
