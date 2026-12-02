package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.Category
import kr.briefly.domain.VerificationStatus
import kr.briefly.integration.AiFact
import kr.briefly.integration.AiEditorialReviewer
import kr.briefly.integration.AiSummarizer
import kr.briefly.integration.AiSummary
import kr.briefly.integration.CollectedArticle
import kr.briefly.integration.EditorialCandidate
import kr.briefly.integration.EditorialReview
import kr.briefly.integration.NewsProvider
import kr.briefly.repository.BriefingEditionRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.LocalDate
import java.time.OffsetDateTime

class EditorialEvidenceTest {
    private val published = OffsetDateTime.parse("2026-11-05T18:20:00+09:00")

    @Test
    fun `기사 번호는 그대로 두고 명백한 추적 매개변수만 뺀다`() {
        val first = "https://paper.example/news/articleView.html?idxno=21"
        val second = "https://paper.example/news/articleView.html?idxno=22"
        assertThat(articleIdentity("https://PAPER.example:443/news/articleView.html?UTM_source=test&idxno=21&fbclid=test#photo")).isEqualTo(first)
        assertThat(articleIdentity(second)).isNotEqualTo(first)
        assertThat(articleIdentity("https://paper.example/view?id=%2F42&edition=print")).endsWith("?id=%2F42&edition=print")
        assertThat(
            selectBalancedCoverageArticles(
                listOf(
                    listOf(article(first, "첫 기사"), article(second, "두 번째 기사")),
                    listOf(article("$first&utm_campaign=briefing", "첫 기사의 재유입")),
                ), 4,
            ).map(CollectedArticle::title),
        ).containsExactly("첫 기사", "두 번째 기사")
    }

    @Test
    fun `같은 주소 경로에 있는 다른 사건이 각각 출처를 갖고 남는다`() {
        val samePath = "https://paper.example/news/articleView.html"
        val football = "여자 축구 국가대표 결승 우승"
        val vaccine = "광역시 가금농장 조류인플루엔자 방역"
        val clusters = ArticleClusterer().cluster(
            Category.SOCIETY,
            listOf(
                article("$samePath?idxno=21", football),
                article("$samePath?idxno=22", vaccine),
                article("https://other.example/news?no=31", football),
                article("https://other.example/news?no=32", vaccine),
            ),
        )
        assertThat(clusters.map { cluster -> cluster.articles.map(CollectedArticle::title).toSet() })
            .containsExactlyInAnyOrder(setOf(football), setOf(vaccine))
        assertThat(clusters).allMatch { it.articles.size == 2 }
    }

    @Test
    fun `같은 사건의 공식 원문은 나중 보도에 밀려 요약 입력에서 빠지지 않는다`() {
        val title = "금융위원회 금융권 보안 강화 정책 발표"
        val official = article("https://www.fsc.go.kr/no010101/123", title, at = published.minusHours(5))
        val reporters = (1..7).map { article("https://paper$it.example/news", title) }
        val cluster = ArticleClusterer().cluster(Category.FINANCE, reporters + official).single()
        assertThat(cluster.articles).hasSize(6)
        assertThat(cluster.articles.first()).isEqualTo(official)
    }

    @Test
    fun `쉼표와 한국어 단위를 정규화해 같은 금액을 찾는다`() {
        val outlets = listOf(
            article("https://a.example/a", "과징금 1조 4,000억 원"),
            article("https://b.example/b", "과징금 1400000000000원"),
        )
        val facts = resolveCitedFacts(listOf(AiFact("과징금이 1조4000억 원으로 결정됐다.", listOf("S1", "S2", "S8", "S1"))), 2)
        assertThat(facts.single().sourceIndexes).containsExactly(0, 1)
        assertThat(headlineHasUnconfirmedFigure("과징금 1조4000억원", "", facts, outlets)).isFalse()
    }

    @Test
    fun `서로 다른 주장에 나온 같은 숫자를 합쳐 교차 확인하지 않는다`() {
        val applicants = "서울 지원자 100명"
        val seats = "부산 선발 인원 100명"
        val reports = listOf(
            article("https://a.example/a", applicants), article("https://b.example/b", seats),
            article("https://c.example/c", "두 지역에서 모집을 시작했다"),
        )
        val facts = resolveCitedFacts(listOf(AiFact(applicants, listOf("S1", "S3")), AiFact(seats, listOf("S2", "S3"))), 3)
        assertThat(headlineHasUnconfirmedFigure(applicants, "", facts, reports)).isTrue()
        val confirmedSeats = reports.toMutableList().also { it[2] = article("https://c.example/c", seats) }
        // The two independent reports on seats still don't corroborate applicants.
        val ambiguousFacts = listOf(CitedFact(applicants, listOf(0)), CitedFact(seats, listOf(1, 2)))
        assertThat(headlineHasUnconfirmedFigure(applicants, "", ambiguousFacts, confirmedSeats)).isTrue()
    }

    @Test
    fun `최댓값 추정값 확정값을 같은 숫자라는 이유로 혼동하지 않는다`() {
        fun uncertain(headline: String, a: String, b: String, fact: String = headline) =
            headlineHasUnconfirmedFigure(headline, "", listOf(CitedFact(fact, listOf(0, 1))),
                listOf(article("https://a.example/a", a), article("https://b.example/b", b)))
        assertThat(uncertain("100명 지원", "최대 100명 지원", "100명 이하 지원")).isTrue()
        assertThat(uncertain("최대 100명 지원", "최대 100명 지원", "100명 이하 지원")).isFalse()
        assertThat(uncertain("100명 이상 지원", "최소 100명 지원", "100명 초과 지원")).isTrue()
        assertThat(uncertain("100명 미만 지원", "100명 이하 지원", "100명 미만 지원")).isTrue()
        assertThat(uncertain("100명 지원", "100명 지원", "100명 지원", "약 100명 지원")).isTrue()
        assertThat(uncertain("약 100명 지원", "100여 명 지원", "100명가량 지원")).isFalse()
        assertThat(uncertain("약 100명 지원", "최대 약 100명 지원", "약 100명 지원")).isTrue()
        assertThat(uncertain("신청 기간 3개월", "신청 대상 3개", "신청 기간 3개월")).isTrue()
        assertThat(uncertain("계약 100건", "계약 100건", "100건 계약")).isFalse()
    }

    @Test
    fun `임의 정수나 잘못된 표식은 기사 출처 ID로 쓰지 않는다`() {
        val fact = AiFact("인원은 100명이다.", listOf("1", "S+1", "S01", "S0", "S3", "S2", "S2"))
        assertThat(resolveCitedFacts(listOf(fact), 2).single().sourceIndexes).containsExactly(1)
    }

    @Test
    fun `퍼센트포인트와 퍼센트는 다르고 같은 매체 두 링크는 두 근거가 아니다`() {
        val first = article("https://a.example/a", "기준금리 0.25%p 인하")
        val facts = listOf(CitedFact("기준금리가 0.25%포인트 낮아졌다.", listOf(0, 1)))
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://b.example/b", "기준금리 0.25% 인하")),
            ),
        ).isTrue()
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://m.a.example/b", "기준금리 0.250%p 인하")),
            ),
        ).isTrue()
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://b.example/b", "기준금리 0.250%p 인하")),
            ),
        ).isFalse()
        assertThat(headlineHasUnconfirmedFigure("지수 5%대 움직임", "", emptyList(), emptyList())).isFalse()
    }

    @Test
    fun `근거가 덜 확인된 수치는 표시를 낮추되 발행과 실제 원문은 보존한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val edition = BriefingEdition(date, "")
        val repository = mock(BriefingEditionRepository::class.java)
        `when`(repository.findByBriefingDate(date)).thenReturn(edition)
        val reports = listOf(
            article("https://a.example/a", "한국은행 기준금리 인하", "조정 폭은 0.25%p다."),
            article("https://b.example/b", "한국은행 기준금리 인하", "인하를 결정했다."),
            article("https://c.example/c", "한국은행 기준금리 인하", "회의 결과를 발표했다."),
        )
        val provider = object : NewsProvider {
            override fun search(query: String, display: Int, start: Int) =
                if (query == "한국은행 금리" && start == 1) reports else emptyList()
        }
        val summarizer = object : AiSummarizer {
            override fun summarize(articles: List<CollectedArticle>) = AiSummary(
                title = "한국은행 기준금리 0.25%p 인하",
                oneLineSummary = "한국은행이 기준금리를 0.25%p 내렸다.",
                summary = "기준금리 인하가 발표됐다. 조정 폭은 0.25%p로 제시됐다.",
                whyItMatters = "대출 금리 변화에 관심이 있는 독자가 확인할 만하다.",
                whatToWatch = "",
                keyFacts = listOf(
                    AiFact("조정 폭은 0.25%p였다.", listOf("S1", "S2")),
                    AiFact("한국은행이 기준금리 인하를 발표했다.", listOf("S1", "S2")),
                ),
                uncertainty = null,
                sourcesConflict = false,
                importanceScore = 95,
                recommendedForMorningBriefing = true,
                importanceReason = "검증용 핵심 소식",
                backgroundContext = "",
                plainExplanation = "",
            )
        }
        var reviewedCandidates = emptyList<EditorialCandidate>()
        val reviewer = object : AiEditorialReviewer {
            override val modelName = "offline-test-editor"
            override fun review(candidates: List<EditorialCandidate>, headlineLimit: Int): EditorialReview {
                reviewedCandidates = candidates
                return EditorialReview(candidates.take(headlineLimit).map(EditorialCandidate::ref), "검증용 순서")
            }
        }
        val result = NewsBriefingGenerator(
            listOf(provider), summarizer, reviewer, ArticleClusterer(), QualityGate(),
            BriefingCoveragePolicy(10, 5, "SPORTS,ESPORTS"), repository,
        ).generate(date, force = true)
        val story = edition.stories.single()
        assertThat(result.deliveryReady).isTrue()
        assertThat(result.publishedStories).isEqualTo(1)
        assertThat(story.verificationStatus).isEqualTo(VerificationStatus.DEVELOPING)
        assertThat(story.uncertainty).contains("값·단위·범위 표현까지 일치하는지 확인하지 못했어요")
        assertThat(story.sources.map { it.url }).containsExactlyElementsOf(reports.map(CollectedArticle::originalUrl))
        assertThat(story.claims.first().sourceIndexes).isEqualTo("0,1")
        assertThat(result.editorialPassApplied).isTrue()
        assertThat(reviewedCandidates.single().verificationStatus).isEqualTo("DEVELOPING")
        assertThat(reviewedCandidates.single().uncertainty).isEqualTo(story.uncertainty)
        assertThat(reviewedCandidates.single().sourceCount).isEqualTo(3)
        assertThat(reviewedCandidates.single().claims).containsExactlyElementsOf(story.claims.map { it.statement })
    }

    private fun article(url: String, title: String, description: String = title, at: OffsetDateTime = published) =
        CollectedArticle(title, description, url, at, "검증용 출처", editorialPriority = 70)
}
