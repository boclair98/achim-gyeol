package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.Category
import kr.briefly.domain.NewsClaim
import kr.briefly.domain.NewsSource
import kr.briefly.domain.NewsStory
import kr.briefly.domain.VerificationStatus
import kr.briefly.integration.AiSummarizer
import kr.briefly.integration.CollectedArticle
import kr.briefly.integration.NewsProvider
import kr.briefly.integration.OpenAiSummarizer
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.repository.NewsStoryRepository
import kr.briefly.repository.StoryCorrectionRepository
import kr.briefly.repository.StoryFeedbackRepository
import org.assertj.core.api.Assertions.assertThat
import org.hibernate.cfg.Configuration
import org.junit.jupiter.api.Test
import org.springframework.transaction.support.TransactionOperations
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.time.LocalDate
import java.time.OffsetDateTime

class EditorialSourceOrderTest {
    private fun database() = Configuration()
        .setProperty("hibernate.connection.driver_class", "org.h2.Driver")
        .setProperty("hibernate.connection.url", "jdbc:h2:mem:editorial_source_order;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
        .setProperty("hibernate.connection.username", "sa")
        .setProperty("hibernate.hbm2ddl.auto", "create-drop")
        .addAnnotatedClass(BriefingEdition::class.java)
        .addAnnotatedClass(NewsStory::class.java)
        .addAnnotatedClass(NewsSource::class.java)
        .addAnnotatedClass(NewsClaim::class.java)
        .buildSessionFactory()

    @Test
    fun `여덟 문장 원고가 생성부터 DB 재조회와 공개 응답까지 순서와 문장별 근거를 유지한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val title = "광역버스 환급 신청 방식 변경"
        val sentences = listOf(
            "시청은 다음 달부터 광역버스 요금 환급을 온라인으로도 신청받는다.",
            "지금까지는 신청자가 거주지 주민센터를 직접 방문해야 했다.",
            "시청 누리집에서 본인 인증을 마치면 교통카드를 등록할 수 있다.",
            "신청할 때에는 주민등록상 거주지와 카드 이용 기간을 확인한다.",
            "신청일 이전의 이용 내역은 이번 환급 대상에서 빠진다.",
            "야간 노선의 추가 요금도 지원하지 않는다.",
            "심사를 마치면 신청자에게 문자로 결과를 알린다.",
            "온라인 신청이 어려운 주민은 기존처럼 주민센터에서 접수할 수 있다.",
        )
        val whole = sentences.joinToString(" ")
        val sourceUrls = listOf("https://z.example/news", "https://a.example/news", "https://c.example/news")
        val reports = sourceUrls.mapIndexed { index, url ->
            CollectedArticle(title, "매체별 보도 $index: $whole", url,
                OffsetDateTime.parse("2026-11-05T16:00:00+09:00"), "매체 $index", editorialPriority = 80)
        }
        val provider = object : NewsProvider {
            override fun search(query: String, display: Int, start: Int) =
                if (query == "날씨 재난 생활" && start == 1) reports else emptyList()
        }
        val parser = OpenAiSummarizer("", "offline", 1, 15)
        val mapper = jacksonObjectMapper()
        val response = mapOf(
            "title" to title, "recommendedForMorningBriefing" to true, "importanceScore" to 90,
            "importanceReason" to "광역버스 이용자들의 신청 방식이 달라진다.",
            "backgroundContext" to "", "plainExplanation" to "", "whyItMatters" to "", "whatToWatch" to "",
            "sourcesConflict" to false, "uncertainty" to "",
            "keyFacts" to sentences.mapIndexed { index, sentence ->
                mapOf("statement" to sentence, "sourceIds" to listOf("S1", if (index % 2 == 0) "S2" else "S3"))
            },
        )
        val summarizer = object : AiSummarizer {
            override fun summarize(articles: List<CollectedArticle>) =
                parser.readCandidate(mapper.readTree(mapper.writeValueAsString(response)))
        }
        val edition = BriefingEdition(date, "")
        val repo = mock(BriefingEditionRepository::class.java)
        `when`(repo.findByBriefingDate(date)).thenReturn(edition)
        `when`(repo.findForEditingByDate(date)).thenReturn(edition)
        val policy = BriefingCoveragePolicy(10, 5, "SPORTS,ESPORTS")
        val result = NewsBriefingGenerator(
            listOf(provider), summarizer, null, ArticleClusterer(), QualityGate(), policy, repo, TransactionOperations.withoutTransaction(),
        ).generate(date, force = true)
        assertThat(result.deliveryReady).isTrue()
        assertThat(result.publishedStories).isOne()

        database().use { factory ->
            factory.openSession().use { session ->
                val tx = session.beginTransaction()
                session.persist(edition)
                tx.commit()
            }
            factory.openSession().use { session ->
                val loaded = session.find(BriefingEdition::class.java, requireNotNull(edition.id))
                `when`(repo.findByBriefingDate(date)).thenReturn(loaded)
                val service = BriefingService(
                    repo, mock(NewsStoryRepository::class.java), mock(StoryFeedbackRepository::class.java),
                    mock(StoryCorrectionRepository::class.java), policy,
                )
                val story = service.byDate(date).stories.single()
                assertThat(story.summary).isEqualTo(whole)
                assertThat(story.oneLineSummary).isEqualTo(sentences.first())
                assertThat(story.claims.map { it.statement }).containsExactlyElementsOf(sentences)
                story.claims.forEachIndexed { index, claim ->
                    val second = if (index % 2 == 0) 1 else 2
                    assertThat(claim.sources.map { it.url }).containsExactly(sourceUrls.first(), sourceUrls[second])
                }
            }
        }
    }

    @Test
    fun `저장 후 다시 읽어도 사실의 출처 인덱스가 같은 원문을 가리킨다`() {
        val db = database()
        db.use { factory ->
            val id = factory.openSession().use { session ->
                val transaction = session.beginTransaction()
                val edition = BriefingEdition(LocalDate.of(2026, 11, 6), "테스트 브리핑")
                val story = NewsStory(
                    category = Category.SOCIETY,
                    title = "테스트 기사",
                    summary = "검증용 요약",
                    whyItMatters = "",
                    verificationStatus = VerificationStatus.VERIFIED,
                    qualityScore = 80,
                    displayOrder = 1,
                )
                val published = OffsetDateTime.parse("2026-11-05T16:00:00+09:00")
                story.addSource(NewsSource("나중 보도", "https://z.example/news", published.plusHours(2)))
                story.addSource(NewsSource("먼저 보도", "https://a.example/news", published))
                story.addSource(NewsSource("다른 보도", "https://c.example/news", published.plusHours(1)))
                story.addClaim(NewsClaim("검증용 사실", "0,2", 1))
                edition.addStory(story)
                session.persist(edition)
                transaction.commit()
                requireNotNull(story.id)
            }
            factory.openSession().use { session ->
                val story = session.find(NewsStory::class.java, id)
                val urls = story.claims.single().sourceIndexes.split(',').map { story.sources[it.toInt()].url }
                assertThat(urls).containsExactly("https://z.example/news", "https://c.example/news")
            }
        }
    }
}
