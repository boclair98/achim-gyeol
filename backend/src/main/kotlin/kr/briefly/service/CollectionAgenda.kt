package kr.briefly.service

import kr.briefly.domain.Category

// Search phrases are source discovery, not quotas or evidence. Keep the same
// 100-query envelope and existing public category names. The model still
// decides newsworthiness only after independent reporting has been assembled.
internal val collectionAgenda = mapOf(
    Category.POLICY to listOf("정부 정책", "국회 법안", "복지 노동", "대통령 국무회의", "선거 공공기관", "규제 시행", "예산 심의", "지방자치 행정"),
    Category.ECONOMY to listOf("물가 소비 경기", "고용 산업 생산", "부동산 주택 공급", "유통 자영업", "기업 실적 수출", "산업 구조조정", "중소기업 제조업", "무역 관세 공급망"),
    Category.FINANCE to listOf("한국은행 금리", "금융위원회 금융감독원", "환율 외환 시장", "은행 가계부채", "증시 급변", "금융소비자 보호"),
    Category.SOCIETY to listOf("사건 사고 재난", "법원 판결 수사", "지역 응급의료", "학교 교육과정", "경찰 소방 안전", "산업재해 노동", "저출생 고령화 인구", "소비자 피해구제", "장애인 돌봄", "주거 임대차", "인권 차별 판결", "농어촌 지역소멸", "지역 공공병원"),
    Category.INTERNATIONAL to listOf("국제 외교 안보", "미국 중국", "일본 유럽", "전쟁 휴전 제재", "정상회담 선거", "세계 경제 무역", "중동 우크라이나 러시아", "국제기구 기후 협약", "북한 한반도 외교", "아시아 태평양 정상회의", "난민 인도적 지원"),
    Category.TECH to listOf("AI 인공지능", "반도체 배터리", "개인정보 보안 해킹", "우주 탐사", "플랫폼 모빌리티", "로봇 양자컴퓨팅", "기초과학 연구", "신약 임상시험", "통신 장애 복구", "디지털 접근성", "생명과학 발견", "기후과학 연구"),
    Category.LIFE to listOf("날씨 재난 생활", "식품 리콜 소비자", "감염병 예방접종", "대중교통 요금", "환경 기후", "재난 대피 경보", "교육 시험", "육아휴직 돌봄", "수돗물 단수", "식생활 안전", "생태계 멸종위기"),
    Category.CULTURE to listOf("영화 드라마", "음악 공연", "출판 전시", "방송 콘텐츠", "문화유산 발굴", "웹툰 게임 애니", "문학상 수상", "지역 예술 축제", "K팝 글로벌 투어", "문화 산업 저작권", "박물관 미술관"),
    Category.SPORTS to listOf("프로야구 경기 결과", "축구 경기 결과", "농구 배구 경기 결과", "국가대표 경기", "올림픽 월드컵", "스포츠 이적 부상", "테니스 골프 격투기", "스포츠 기록 우승 화제", "프로스포츠 감독 선수", "국제대회 메달 경기 일정"),
    Category.ESPORTS to listOf("LCK e스포츠", "리그오브레전드 대회", "발로란트 e스포츠", "오버워치 e스포츠", "e스포츠 경기 결과", "게임 업데이트 패치", "스트리머 대회", "MSI 월즈 국제대회", "PUBG 배틀그라운드 e스포츠", "e스포츠 선수 이적 팀 소식"),
)

// When the same event is retrieved by two desks at the same evidence rank,
// prefer the desk whose specific subject is corroborated by independent titles.
// Do not reclassify stories on a single buzzword in an article description.
private val deskAnchors = mapOf(
    Category.POLICY to listOf("국회", "법안", "선거", "국무회의", "국정감사", "국민투표"),
    Category.ECONOMY to listOf("수출", "물가", "고용", "공급망", "생산량"),
    Category.FINANCE to listOf("환율", "기준금리", "은행", "채권", "코스피", "코스닥"),
    Category.SOCIETY to listOf("응급", "병원", "학교", "교육", "산재", "인권", "산업재해", "돌봄", "판결", "소방", "지역소멸"),
    Category.INTERNATIONAL to listOf("휴전", "외교", "정상회담", "난민", "국제기구", "국경"),
    Category.TECH to listOf("우주", "망원경", "외계행성", "기초과학", "양자", "임상시험", "유전체", "개인정보", "반도체"),
    Category.LIFE to listOf("수돗물", "단수", "생태계", "멸종위기", "대중교통", "예방접종", "폭염", "리콜"),
    Category.CULTURE to listOf("박물관", "미술관", "문학상", "문화유산", "유적", "공연", "영화제", "출판"),
    Category.SPORTS to listOf("축구", "야구", "농구", "배구", "국가대표", "올림픽", "승부차기"),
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
