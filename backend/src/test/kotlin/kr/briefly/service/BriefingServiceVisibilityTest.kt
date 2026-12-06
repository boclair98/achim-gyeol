package kr.briefly.service

import kr.briefly.domain.*
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.repository.NewsStoryRepository
import kr.briefly.repository.StoryCorrectionRepository
import kr.briefly.repository.StoryFeedbackRepository
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.LocalDate
import java.time.OffsetDateTime

class BriefingServiceVisibilityTest {
    private val editionRepository = mock(BriefingEditionRepository::class.java)
    private val storyRepository = mock(NewsStoryRepository::class.java)
    private val feedbackRepository = mock(StoryFeedbackRepository::class.java)
    private val correctionRepository = mock(StoryCorrectionRepository::class.java)
    private val service = BriefingService(editionRepository, storyRepository, feedbackRepository, correctionRepository, BriefingCoveragePolicy(1, 1))

    @Test
    fun `검수 중인 최신판 대신 가장 최근 발행본을 공개한다`() {
        val review = edition(LocalDate.of(2026, 8, 13), EditorialState.REVIEW, 13)
        val published = edition(LocalDate.of(2026, 8, 12), EditorialState.AUTO_APPROVED, 12)
        `when`(editionRepository.findTop30ByOrderByBriefingDateDesc()).thenReturn(listOf(review, published))
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(setOf(120L))).thenReturn(emptyList())

        val result = service.latest()

        assertThat(result.id).isEqualTo(12L)
        assertThat(result.briefingDate).isEqualTo(LocalDate.of(2026, 8, 12))
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `검수 중인 날짜는 공개 주소로 조회할 수 없다`() {
        val date = LocalDate.of(2026, 8, 13)
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(edition(date, EditorialState.REVIEW, 13))

        assertThatThrownBy { service.byDate(date) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("발행된 브리핑")
    }

    @Test
    fun `두 건 한 분야인 브리핑도 공개하고 발송 준비로 표시한다`() {
        val date = LocalDate.of(2026, 8, 13)
        val thinEdition = edition(date, EditorialState.AUTO_APPROVED, 13)
        thinEdition.addStory(story(Category.TECH, 131))
        `when`(editionRepository.findTop30ByOrderByBriefingDateDesc()).thenReturn(listOf(thinEdition))
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(setOf(130L, 131L))).thenReturn(emptyList())
        val strictService = BriefingService(
            editionRepository, storyRepository, feedbackRepository, correctionRepository,
            BriefingCoveragePolicy(minimumStories = 8, minimumCategories = 5, requiredCategories = "SPORTS,ESPORTS"),
        )

        val result = strictService.latest()

        assertThat(result.stories).hasSize(2)
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `근거가 없어 생략한 설명은 날짜별 응답에서 되채우지 않고 과거 필드 누락은 호환한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val issue = edition(date, EditorialState.AUTO_APPROVED, 21)
        val omitted = issue.stories.single().apply {
            backgroundContext = ""
            plainExplanation = ""
        }
        val legacy = story(Category.TECH, 211).apply {
            backgroundContext = null
            plainExplanation = null
            oneLineSummary = "기존 기사에 저장된 핵심이다."
        }
        issue.addStory(legacy)
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(issue)

        val stories = service.byDate(date).stories.associateBy { it.id }

        assertThat(stories.getValue(omitted.id!!).backgroundContext).isEmpty()
        assertThat(stories.getValue(omitted.id!!).plainExplanation).isEmpty()
        assertThat(stories.getValue(omitted.id!!).summary).isEqualTo(omitted.summary)
        assertThat(stories.getValue(legacy.id!!).backgroundContext).isEqualTo(legacy.oneLineSummary)
        assertThat(stories.getValue(legacy.id!!).plainExplanation).isEqualTo(legacy.summary)
    }

    @Test
    fun `15건을 넘는 발행본도 모두 공개하고 정정은 한 번에 조회한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val expanded = edition(date, EditorialState.AUTO_APPROVED, 21)
        (211L..230L).forEach { id -> expanded.addStory(story(Category.ECONOMY, id)) }
        expanded.stories.last().addSource(NewsSource("동일 매체", "https://m.b.example/second", OffsetDateTime.now()))
        val storyIds = (210L..230L).toSet()
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(expanded)
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(storyIds))
            .thenReturn(listOf(StoryCorrection(230, "이전", "이후", "기사 정정", "TEST")))

        val result = service.byDate(date)

        assertThat(result.stories.map(StoryResponse::id)).containsExactlyElementsOf(storyIds)
        assertThat(result.stories.last().sourceCount).isEqualTo(2)
        assertThat(result.stories.last().corrections.map(CorrectionResponse::reason)).containsExactly("기사 정정")
        assertThat(result.stories.first().corrections).isEmpty()
        verify(correctionRepository).findAllByStoryIdInOrderByCreatedAtDesc(storyIds)
    }

    @Test
    fun `검증 카드가 없는 날도 안내판을 공개하고 발송 준비로 표시한다`() {
        val date = LocalDate.of(2026, 8, 13)
        val emptyEdition = BriefingEdition(
            briefingDate = date,
            lead = "자동 검증을 통과한 카드가 아직 없습니다.",
            pipelineGenerated = true,
            editorialState = EditorialState.AUTO_APPROVED,
            id = 14,
        )
        `when`(editionRepository.findTop30ByOrderByBriefingDateDesc()).thenReturn(listOf(emptyEdition))

        val result = service.latest()

        assertThat(result.stories).isEmpty()
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `자동 발행본의 안내는 기사별 상태와 일치하고 아카이브 원문을 덮어쓰지 않는다`() {
        val date = LocalDate.of(2026, 12, 1)
        val value = edition(date, EditorialState.AUTO_APPROVED, 31)
        val historical = "11월 30일 보도 중 3개 분야 핵심 3건을 서로 다른 출처로 교차 확인했습니다."
        value.lead = historical
        value.addStory(story(Category.TECH, 311).apply { verificationStatus = VerificationStatus.DEVELOPING })
        value.addStory(story(Category.ECONOMY, 312).apply { verificationStatus = VerificationStatus.CONFLICTING })
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(value)
        `when`(editionRepository.findTop30ByOrderByBriefingDateDesc()).thenReturn(listOf(value))
        val dated = service.byDate(date)
        assertThat(dated.lead).contains("11월 30일", "3개 분야", "3건", "출처 간 내용이 다른 기사 1건", "추가 확인 중인 기사 1건")
            .doesNotContain("교차 확인했습니다", "출처가 한 곳")
        assertThat(service.archive().single().lead).isEqualTo(dated.lead)
        assertThat(value.lead).isEqualTo(historical)
        value.lead = editionCoverageLead(date.minusDays(1), value.stories)
        value.stories.last().verificationStatus = VerificationStatus.SINGLE_SOURCE
        assertThat(service.latest().lead).contains("출처가 한 곳인 기사 1건").doesNotContain("출처 간 내용이 다른")
        value.stories.forEach { it.verificationStatus = VerificationStatus.VERIFIED }
        assertThat(service.latest().lead).isEqualTo(value.lead)
        value.lead = "편집자 안내: 여러 지역의 발표를 비교했습니다."
        assertThat(service.archive().single().lead).isEqualTo(value.lead)
    }

    private fun edition(date: LocalDate, state: EditorialState, id: Long): BriefingEdition {
        val edition = BriefingEdition(
            briefingDate = date,
            lead = "검증된 브리핑",
            pipelineGenerated = true,
            editorialState = state,
            id = id,
        )
        edition.addStory(story(Category.SOCIETY, id * 10))
        return edition
    }

    private fun story(category: Category, id: Long): NewsStory {
        val story = NewsStory(
            category = category,
            title = "검증된 뉴스",
            summary = "서로 다른 출처에서 확인한 사실입니다.",
            oneLineSummary = "확인된 한 줄 결론입니다.",
            whyItMatters = "독자가 알아야 할 이유입니다.",
            verificationStatus = VerificationStatus.VERIFIED,
            qualityScore = 90,
            displayOrder = 1,
            id = id,
        )
        story.addSource(NewsSource("출처 A", "https://a.example/news", OffsetDateTime.now()))
        story.addSource(NewsSource("출처 B", "https://b.example/news", OffsetDateTime.now()))
        story.addClaim(NewsClaim("두 출처에서 확인한 핵심입니다.", "0,1", 1))
        return story
    }
}
