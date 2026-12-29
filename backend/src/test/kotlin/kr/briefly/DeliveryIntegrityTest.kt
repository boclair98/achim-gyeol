package kr.briefly

import kr.briefly.domain.*
import kr.briefly.integration.*
import kr.briefly.repository.*
import kr.briefly.service.*
import kr.briefly.web.ReaderExperienceController
import kr.briefly.web.AdminAuthorizer
import kr.briefly.web.EditorialController
import kr.briefly.web.ApiExceptionHandler
import kr.briefly.web.GenerationController
import kr.briefly.web.RequesterIdentity
import nl.martijndwars.webpush.Notification
import nl.martijndwars.webpush.PushService
import org.apache.http.HttpVersion
import org.apache.http.message.BasicHttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito.*
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.EnableAutoConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.WebApplicationContext
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

// No application runners, scheduler, external providers, or real push transport.
@SpringBootTest(
    classes = [DeliveryIntegrityTest.TestConfig::class],
    properties = [
        "spring.datasource.url=jdbc:h2:mem:delivery_integrity;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.jpa.open-in-view=false",
    ],
)
class DeliveryIntegrityTest @Autowired constructor(
    context: WebApplicationContext,
    private val tx: TransactionTemplate,
    private val news: ControlledNews,
    private val generator: NewsBriefingGenerator,
    private val editions: BriefingEditionRepository,
    private val editorial: EditorialOperationsService,
    private val realBriefing: BriefingService,
    private val reader: ReaderExperienceService,
    private val preferences: ReaderPreferenceRepository,
    private val events: ReaderEventRepository,
    private val subscriptions: PushSubscriptionRepository,
    private val attempts: PushDeliveryAttemptRepository,
    private val metrics: SubscriptionMetricsService,
) {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @Import(
        ArticleClusterer::class, QualityGate::class, BriefingCoveragePolicy::class, ControlledNews::class,
        NewsBriefingGenerator::class, EditorialOperationsService::class, ReaderExperienceService::class, BriefingService::class,
        ReaderExperienceController::class, RequesterIdentity::class, SubscriptionMetricsService::class,
    )
    class TestConfig

    class ControlledNews : NewsProvider, AiSummarizer {
        lateinit var date: LocalDate
        var onCollect: (() -> Unit)? = null
        var calls = 0
        override fun search(query: String, display: Int, start: Int): List<CollectedArticle> {
            calls++
            onCollect?.let { onCollect = null; it() }
            if (query != "물가 소비 경기" || start != 1) return emptyList()
            return (1..2).map { index ->
                CollectedArticle(
                    "자동수집검사", "새 요약을 확인하는 시험용 자료입니다.", "https://paper$index.example/$date",
                    date.minusDays(1).atTime(14, 0).atOffset(ZoneOffset.ofHours(9)), "시험용 출처 $index",
                    editorialPriority = 65,
                )
            }
        }
        override fun summarize(articles: List<CollectedArticle>) = AiSummary(
            "자동수집검사", "새 요약", "새 요약 본문입니다.", "요약 검증", "",
            listOf(AiFact("시험 사실 하나", listOf("S1", "S2")), AiFact("시험 사실 둘", listOf("S1", "S2"))),
            uncertainty = null, sourcesConflict = false, importanceScore = 85, recommendedForMorningBriefing = true,
            importanceReason = "테스트", backgroundContext = "테스트 배경", plainExplanation = "테스트 설명",
        )
    }

    private val mvc = MockMvcBuilders.webAppContextSetup(context).build()
    private val briefing = mock(BriefingService::class.java)
    private val device = UUID.randomUUID().toString()
    private val owner = "device:$device"
    private val endpoint = "https://push.example/$device"
    private var push = webPush(subscriptions)
    private var sent = 0

    private fun webPush(repository: PushSubscriptionRepository, reader: BriefingService = briefing) = WebPushService(
        repository, reader, generator, editions, metrics, attempts, preferences,
        true, "", Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32) { 1 }),
        "https://example.invalid", "https://example.invalid", "07:00", 4,
    )

    @AfterEach
    fun resetFixtures() {
        news.onCollect = null
        news.calls = 0
        push.shutdownDeliveryExecutor()
    }

    private fun register(url: String = endpoint, key: String = "first") = tx.execute {
        push.subscribe(owner, PushRegistration(url, PushKeys(key, "fixture"), "Asia/Seoul", 7, 30, null))
    }!!

    private fun withProvider(status: Int, onResponse: () -> Unit = {}, action: () -> Unit) {
        mockConstruction(Notification::class.java).use {
            mockConstruction(PushService::class.java) { service, _ ->
                `when`(service.send(any(Notification::class.java), eq(WEB_PUSH_CONTENT_ENCODING))).thenAnswer {
                    sent++
                    onResponse()
                    BasicHttpResponse(HttpVersion.HTTP_1_1, status, "stub")
                }
            }.use { action() }
        }
    }

    @Test
    fun `첫 설정을 저장하지 않은 사람도 마지막 기기 해지 후 수신 동의가 꺼진다`() {
        register()
        register("$endpoint/other")
        tx.executeWithoutResult { push.unsubscribe(owner, endpoint) }
        assertThat(reader.preferences(owner).consent).isTrue()
        tx.executeWithoutResult { push.unsubscribe(owner, "$endpoint/other") }
        assertThat(reader.preferences(owner).consent).isFalse()
    }

    @Test
    fun `다른 탭에서 등록한 뒤 분량만 저장하면 현재 수신 동의를 유지한다`() {
        reader.savePreferences(owner, setOf("금융"), "standard", false)
        register()
        for (extra in listOf("", ""","consent":null""")) {
            mvc.perform(put("/api/reader/preferences").header("X-Achim-Device", device)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"categories":["생활"],"digestSize":"deep"$extra}"""))
                .andExpect(status().isOk).andExpect(jsonPath("$.consent").value(true))
                .andExpect(jsonPath("$.digestSize").value("deep"))
            assertThat(subscriptions.findAllByOwnerId(owner).single().active).isTrue()
        }
    }

    @Test
    fun `과거 지연 응답으로 등록만 활성인 경우에도 철회된 동의를 우선한다`() {
        val stale = register()
        reader.savePreferences(owner, setOf("생활"), "standard", false)
        subscriptions.saveAndFlush(stale)
        assertThat(subscriptions.findAllByOwnerId(owner).single().active).isTrue()
        withProvider(201) { assertThat(push.sendTest(owner, endpoint).delivered).isFalse() }
        assertThat(sent).isZero()
        assertThat(push.subscriptionStatus(owner, endpoint)?.active).isNotEqualTo(true)
    }

    @Test
    fun `등록이 바뀌지 않은 기기는 시험 발송 이후 만료 응답을 정상 반영한다`() {
        register()
        withProvider(201) { assertThat(push.sendTest(owner, endpoint).delivered).isTrue() }
        assertThat(subscriptions.findAllByOwnerId(owner).single().lastSentAt).isNull()
        withProvider(410) { assertThat(push.sendTest(owner, endpoint).delivered).isFalse() }
        val expired = subscriptions.findAllByOwnerId(owner).single()
        assertThat(expired.active).isFalse()
        assertThat(expired.lastError).contains("HTTP 410")
        assertThat(sent).isEqualTo(2)
    }

    @Test
    fun `제공자가 뒤늦게 수락해도 철회된 동의와 기기를 되살리지 않는다`() {
        register()
        withProvider(201, { reader.savePreferences(owner, setOf("금융"), "standard", false) }) {
            assertThat(push.sendTest(owner, endpoint).delivered).isTrue()
        }
        assertThat(sent).isOne()
        assertThat(subscriptions.findAllByOwnerId(owner).single().active).isFalse()
        assertThat(reader.preferences(owner).consent).isFalse()
    }

    @Test
    fun `일시 오류 응답을 기다리다가 동의를 철회하면 같은 알림을 재시도하지 않는다`() {
        register()
        withProvider(503, { reader.savePreferences(owner, setOf("생활"), "deep", false) }) {
            assertThat(push.sendTest(owner, endpoint).delivered).isFalse()
        }
        assertThat(sent).isOne()
        assertThat(subscriptions.findAllByOwnerId(owner).single().active).isFalse()
    }

    @Test
    fun `이전 요청에 대한 만료 응답으로 새 등록을 지우지 않는다`() {
        register()
        withProvider(410, { register(key = "second") }) { push.sendTest(owner, endpoint) }
        assertThat(sent).isOne()
        val saved = subscriptions.findAllByOwnerId(owner).single()
        assertThat(saved.active).isTrue()
        assertThat(saved.p256dh).isEqualTo("second")
        assertThat(saved.lastError).isNull()
    }

    @Test
    fun `제공자 수락 후 상태 기록이 실패하더라도 같은 요청을 다시 보내지 않는다`() {
        register()
        push.shutdownDeliveryExecutor()
        push = webPush(mock(PushSubscriptionRepository::class.java) { call ->
            if (call.method.name in setOf("save", "saveAndFlush", "recordProviderResult")) error("fixture write failure")
            call.method.invoke(subscriptions, *call.arguments)
        })
        withProvider(201) {
            val result = push.sendTest(owner, endpoint)
            assertThat(result.delivered).isTrue()
            assertThat(result.retryable).isFalse()
        }
        assertThat(sent).isOne()
    }

    private val today = LocalDate.now(ZoneId.of("Asia/Seoul"))

    private fun currentIssue(): Long = tx.execute {
        val issue = editions.findByBriefingDate(today) ?: BriefingEdition(today, "시험 발행본", pipelineGenerated = true).apply {
            addStory(NewsStory(Category.ECONOMY, "시험 기사", "시험 요약", whyItMatters = "설명",
                verificationStatus = VerificationStatus.VERIFIED, qualityScore = 90, displayOrder = 1))
        }
        issue.editorialState = EditorialState.AUTO_APPROVED
        issue.stories.forEach { it.editorialState = EditorialState.AUTO_APPROVED }
        val id = editions.saveAndFlush(issue).id!!
        `when`(briefing.latest()).thenReturn(BriefingResponse(
            id, today, true, EditorialState.AUTO_APPROVED, false, "", "", 1, 1, "", listOf(mock(StoryResponse::class.java)),
        ))
        id
    }!!

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `편집실은 미래판을 오늘판으로 오인하지 않으며 조치 결과는 지정한 판을 반환한다`() {
        val id = currentIssue()
        editions.saveAndFlush(BriefingEdition(today.plusDays(1), "예약", pipelineGenerated = true))
        assertThat(editorial.queue().editionId).isEqualTo(id)
        val old = edition(20)
        val changed = editorial.holdEdition(old.id!!, "test", "보류 요청")
        assertThat(changed.editionId).isEqualTo(old.id)
        assertThat(changed.state).isEqualTo(EditorialState.HELD)
        assertThat(editorial.queue().state).isEqualTo(EditorialState.AUTO_APPROVED)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `수동 정기 발송은 날짜 발행본 등록 수를 서버에서 확인하고 달라진 요청을 거절한다`() {
        val id = currentIssue()
        val reviewed = editorial.queue()
        val selected = reviewed.stories.single()
        val expected = reviewed.revision
        val credential = UUID.randomUUID().toString()
        // An empty isolated repository means even the accepted request has no recipient.
        val noRecipients = webPush(mock(PushSubscriptionRepository::class.java), realBriefing)
        try {
            val admin = MockMvcBuilders.standaloneSetup(GenerationController(
                mock(MorningGenerationJob::class.java), briefing, noRecipients, metrics, AdminAuthorizer(credential),
            )).setControllerAdvice(ApiExceptionHandler()).build()
            fun request(day: LocalDate, issue: Long, count: Int, authorize: Boolean = true,
                        ids: String = "[${selected.id}]", revision: String = expected) = admin.perform(
                post("/api/admin/briefings/dispatch-confirmed")
                    .apply { if (authorize) header("X-Briefing-Admin-Token", credential) }
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"expectedBriefingDate":"$day","expectedEditionId":$issue,"expectedActiveSubscriptions":$count,"expectedStoryIds":$ids,"expectedRevision":"$revision"}"""),
            )
            request(today, id, 0, false).andExpect(status().isForbidden)
            request(today.minusDays(1), id, 0).andExpect(status().isConflict)
            request(today, id + 1, 0).andExpect(status().isConflict)
            request(today, id, 1).andExpect(status().isConflict)
            request(today, id, 0, ids = "[${selected.id + 1}]").andExpect(status().isConflict)
            request(today, id, 0, ids = "[0,0]").andExpect(status().isConflict)
            admin.perform(post("/api/admin/briefings/dispatch-confirmed")
                .header("X-Briefing-Admin-Token", credential).contentType(MediaType.APPLICATION_JSON)
                .content("""{"expectedBriefingDate":"$today","expectedEditionId":$id}"""))
                .andExpect(status().isBadRequest)
            request(today, id, 0).andExpect(status().isOk).andExpect(jsonPath("$.delivered").value(0))
            val refreshed = editions.findByBriefingDate(today)!!.stories.single()
            refreshed.title = "재수집으로 달라진 제목"
            editions.flush()
            assertThat(refreshed.id).isEqualTo(selected.id)
            request(today, id, 0).andExpect(status().isConflict)
            admin.perform(post("/api/admin/briefings/retry-failed/$id").header("X-Briefing-Admin-Token", credential)
                .contentType(MediaType.APPLICATION_JSON).content("""{"expectedRevision":"$expected"}"""))
                .andExpect(status().isConflict)
            request(today, id, 0, revision = editorial.queue().revision).andExpect(status().isOk)
            assertThat(sent).isZero()
        } finally { noRecipients.shutdownDeliveryExecutor() }
    }

    @Test
    fun `제공자 일시 오류 이후 기사 번호와 제목이 같아도 독립 근거가 줄면 그 제목을 다시 보내지 않는다`() {
        val headline = "제목".repeat(55)
        verifyRetryAfterEvidenceChange(headline, headline, expectedCalls = 1)
    }

    @Test
    fun `110자 초과로 제목을 싣지 않은 안내는 미사용 제목의 근거가 바뀌어도 재시도한다`() {
        verifyRetryAfterEvidenceChange("제목".repeat(55) + "글", "이날 발행한 뉴스와 출처를 확인하세요.", expectedCalls = 3)
    }

    private fun verifyRetryAfterEvidenceChange(headline: String, expectedBody: String, expectedCalls: Int) {
        val current = register()
        val id = currentIssue()
        val (articleId, previousTitle) = tx.execute {
            val item = editions.findById(id).orElseThrow().stories.single()
            val originalTitle = item.title
            item.title = headline
            item.addSource(NewsSource("검사 1", "https://first.example/news", OffsetDateTime.now()))
            item.addSource(NewsSource("검사 2", "https://second.example/news", OffsetDateTime.now()))
            item.addClaim(NewsClaim(item.title, "0,1", 1))
            item.id!! to originalTitle
        }!!
        val live = webPush(subscriptions, realBriefing)
        try {
            val original = realBriefing.latest()
            assertThat(original.coreStoryIds).containsExactly(articleId)
            assertThat(original.notification().body).isEqualTo(expectedBody)
            val reviewed = editorial.queue().revision
            attempts.save(PushDeliveryAttempt(id, current.id!!, DeliveryState.FAILED, attempts = 1))
            withProvider(503, onResponse = {
                if (sent == 1) tx.executeWithoutResult {
                    val item = editions.findById(id).orElseThrow().stories.single()
                    item.claims.single().sourceIndexes = "0"
                }
            }) { live.retryFailedDeliveries(id, reviewed) }
            val updated = realBriefing.latest()
            assertThat(updated.stories.single().title).isEqualTo(original.stories.single().title)
            assertThat(updated.coreStoryIds).isEmpty()
            assertThat(sent).isEqualTo(expectedCalls)
            assertThat(attempts.findByEditionIdAndSubscriptionId(id, current.id!!)!!.state).isEqualTo(DeliveryState.FAILED)
            assertThat(subscriptions.findAllByOwnerId(owner).single().active).isTrue()
            // A new operator retry rebuilds the message without the old headline.
            assertThat(updated.notification().body).doesNotContain(original.stories.single().title)
            assertThatThrownBy { live.retryFailedDeliveries(id, reviewed) }.isInstanceOf(OperationConflict::class.java)
            val fresh = editorial.queue().revision
            withProvider(201) { assertThat(live.retryFailedDeliveries(id, fresh).delivered).isOne() }
            assertThat(sent).isEqualTo(expectedCalls + 1)
        } finally {
            live.shutdownDeliveryExecutor()
            tx.executeWithoutResult {
                val item = editions.findById(id).orElseThrow().stories.single()
                item.title = previousTitle
                item.claims.clear()
                item.sources.clear()
                push.unsubscribe(owner, endpoint)
            }
        }
    }

    @Test
    fun `첫 제공자 응답이 오기 전에 긴급 중단을 커밋하면 해당 판을 다시 시도하지 않는다`() {
        val user = register()
        val id = currentIssue()
        attempts.save(PushDeliveryAttempt(id, user.id!!, DeliveryState.FAILED, attempts = 1))
        try {
            withProvider(503, onResponse = {
                if (sent == 1) editorial.declareIncident(id, "test", "긴급 검토를 위해 지금부터 보류합니다")
            }) { push.retryFailedDeliveries(id) }
            assertThat(sent).isOne()
            assertThat(subscriptions.findAllByOwnerId(owner).single().active).isTrue()
            assertThat(attempts.findByEditionIdAndSubscriptionId(id, user.id!!)!!.state).isNotEqualTo(DeliveryState.DELIVERED)
        } finally {
            tx.executeWithoutResult { push.unsubscribe(owner, endpoint) }
        }
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `발행한 요약과 제목은 일반 저장으로 덮어쓰지 않고 정정 전 내용이 다르면 충돌로 알린다`() {
        currentIssue()
        val article = editions.findByBriefingDate(today)!!.stories.single()
        val id = requireNotNull(article.id)
        val credential = UUID.randomUUID().toString()
        val admin = MockMvcBuilders.standaloneSetup(EditorialController(editorial, AdminAuthorizer(credential)))
            .setControllerAdvice(ApiExceptionHandler()).build()
        val correction = post("/api/admin/editorial/stories/$id/corrections")
            .header("X-Briefing-Admin-Token", credential).contentType(MediaType.APPLICATION_JSON)
            .content("""{"actor":"test","expectedBefore":"이전 판의 요약","afterText":"다른 변경","reason":"충돌 검사"}""")
        admin.perform(correction).andExpect(status().isConflict)
        assertThat(article.summary).isEqualTo("시험 요약")
        for (change in listOf(EditorialStoryUpdate(summary = "무기록 변경"), EditorialStoryUpdate(title = "새 제목"))) {
            assertThatThrownBy { editorial.updateStory(id, change, "test") }.isInstanceOf(IllegalArgumentException::class.java)
        }
        assertThat(article.title).isEqualTo("시험 기사")
        assertThat(article.summary).isEqualTo("시험 요약")
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `공개 후 기사를 보류해도 기존 제목과 본문을 일반 편집으로 바꿀 수 없다`() {
        currentIssue()
        val article = editions.findByBriefingDate(today)!!.stories.single()
        val id = article.id!!
        editorial.updateStory(id, EditorialStoryUpdate(state = EditorialState.HELD), "test")
        assertThatThrownBy {
            editorial.updateStory(id, EditorialStoryUpdate(title = "변경된 제목", summary = "근거와 다른 문장",
                state = EditorialState.APPROVED), "test")
        }.isInstanceOf(IllegalArgumentException::class.java)
        assertThat(article.title).isEqualTo("시험 기사")
        assertThat(article.summary).isEqualTo("시험 요약")
        assertThat(article.editorialState).isEqualTo(EditorialState.HELD)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `긴급 중단한 판의 정정은 이력에 남으며 보류를 해제하지 않는다`() {
        val editionId = currentIssue()
        val id = editions.findByBriefingDate(today)!!.stories.single().id!!
        editorial.declareIncident(editionId, "test", "원문 확인이 끝날 때까지 발행을 중단합니다")
        val credential = UUID.randomUUID().toString()
        val admin = MockMvcBuilders.standaloneSetup(EditorialController(editorial, AdminAuthorizer(credential)))
            .setControllerAdvice(ApiExceptionHandler()).build()
        admin.perform(get("/api/admin/editorial/queue").header("X-Briefing-Admin-Token", credential))
            .andExpect(jsonPath("$.stories[0].publiclyReadable").value(false))
            .andExpect(jsonPath("$.stories[0].requiresCorrection").value(true))
        val correction = editorial.correct(id, CorrectionInput("수정한 요약", "원문에 맞게 수정", "시험 요약"), "test")
        assertThat(correction.beforeText).isEqualTo("시험 요약")
        assertThat(correction.afterText).isEqualTo("수정한 요약")
        assertThat(editorial.queue().state).isEqualTo(EditorialState.HELD)
        assertThat(editorial.queue().stories.single().editorialState).isEqualTo(EditorialState.HELD)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `같은 판 ID와 상태로 기사만 교체한 경우 이전 승인 요청은 충돌한다`() {
        val editionId = currentIssue()
        val issue = editions.findByBriefingDate(today)!!
        issue.stories.single().addClaim(NewsClaim("시험 요약", "0,1", 1))
        editions.saveAndFlush(issue)
        val credential = UUID.randomUUID().toString()
        val admin = MockMvcBuilders.standaloneSetup(EditorialController(editorial, AdminAuthorizer(credential)))
            .setControllerAdvice(ApiExceptionHandler()).build()
        fun revision(): String {
            val body = admin.perform(get("/api/admin/editorial/queue").header("X-Briefing-Admin-Token", credential))
                .andExpect(status().isOk).andReturn().response.contentAsString
            return com.jayway.jsonpath.JsonPath.read<String>(body, "$.revision")
        }
        fun approve(version: String) = admin.perform(post("/api/admin/editorial/editions/$editionId/approve")
            .header("X-Briefing-Admin-Token", credential).contentType(MediaType.APPLICATION_JSON)
            .content("""{"actor":"test","expectedState":"AUTO_APPROVED","expectedRevision":"$version"}"""))
        val first = revision()
        issue.stories.clear()
        issue.addStory(NewsStory(Category.ECONOMY, "나중에 생성한 기사", "새로운 문장", whyItMatters = "설명",
            verificationStatus = VerificationStatus.VERIFIED, qualityScore = 90, displayOrder = 1).apply {
            addClaim(NewsClaim(summary, "0,1", 1))
        })
        editions.saveAndFlush(issue)
        approve(first).andExpect(status().isConflict)
        assertThat(issue.editorialState).isEqualTo(EditorialState.AUTO_APPROVED)
        val second = revision()
        assertThat(second).isNotEqualTo(first)
        approve(second).andExpect(status().isOk).andExpect(jsonPath("$.state").value("APPROVED"))
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `검토 상태에서 바뀐 제목을 같은 요약으로 덮어쓰지 않으며 자동 승인으로 보류를 풀 수 없다`() {
        currentIssue()
        val edition = editions.findByBriefingDate(today)!!
        edition.pipelineGenerated = false
        edition.editorialState = EditorialState.REVIEW
        val story = edition.stories.single()
        val id = story.id!!
        val credential = UUID.randomUUID().toString()
        val admin = MockMvcBuilders.standaloneSetup(EditorialController(editorial, AdminAuthorizer(credential)))
            .setControllerAdvice(ApiExceptionHandler()).build()
        val body = admin.perform(get("/api/admin/editorial/queue").header("X-Briefing-Admin-Token", credential))
            .andExpect(jsonPath("$.stories[0].requiresCorrection").value(false)).andReturn().response.contentAsString
        val revision = com.jayway.jsonpath.JsonPath.read<String>(body, "$.revision")
        editorial.updateStory(id, EditorialStoryUpdate(title = "다른 작업자가 바꾼 제목"), "test")
        admin.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/admin/editorial/stories/$id")
            .header("X-Briefing-Admin-Token", credential).contentType(MediaType.APPLICATION_JSON)
            .content("""{"actor":"test","update":{"title":"이전 제목","expectedRevision":"$revision"}}"""))
            .andExpect(status().isConflict)
        assertThat(story.title).isEqualTo("다른 작업자가 바꾼 제목")
        editorial.updateStory(id, EditorialStoryUpdate(state = EditorialState.HELD), "test")
        for (state in listOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED)) {
            assertThatThrownBy { editorial.updateStory(id, EditorialStoryUpdate(state = state), "test") }
                .isInstanceOf(IllegalArgumentException::class.java)
        }
        assertThat(story.editorialState).isEqualTo(EditorialState.HELD)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `보류된 기사에서도 검증 당시의 독립 보도와 원래 문장을 조회할 수 있다`() {
        val editionId = currentIssue()
        val story = editions.findByBriefingDate(today)!!.stories.single()
        story.addSource(NewsSource("검사 1", "https://first.example/news", OffsetDateTime.now()))
        story.addSource(NewsSource("검사 2", "https://second.example/news", OffsetDateTime.now()))
        story.addClaim(NewsClaim("시험 요약", "0,1", 1))
        story.addClaim(NewsClaim("관련 보도만 확인", "0", 2))
        editions.flush()
        editorial.declareIncident(editionId, "test", "원문 확인이 끝날 때까지 발행을 중단합니다")
        editorial.correct(story.id!!, CorrectionInput("수정한 요약", "정정 이유", "시험 요약"), "test")
        val held = editorial.queue().stories.single()
        assertThat(held.publiclyReadable).isFalse()
        assertThat(held.requiresCorrection).isTrue()
        assertThat(held.summary).isEqualTo("수정한 요약")
        assertThat(held.draftEvidence?.map { it.statement }).containsExactly("시험 요약")
        assertThat(held.draftEvidence?.single()?.sources?.map { it.url })
            .containsExactly("https://first.example/news", "https://second.example/news")
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `검증된 발행 전 초안은 정정 API로 근거 문장 검사를 건너뛸 수 없다`() {
        currentIssue()
        val issue = editions.findByBriefingDate(today)!!
        issue.editorialState = EditorialState.REVIEW
        val item = issue.stories.single()
        editions.flush()
        assertThatThrownBy {
            editorial.correct(item.id!!, CorrectionInput("수치가 바뀐 요약", "원고 수정", item.summary), "test")
        }.isInstanceOf(IllegalArgumentException::class.java)
        assertThat(item.summary).isEqualTo("시험 요약")
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `검증된 초안은 편집으로 수치를 바꿔도 원래 근거를 물려주지 않고 직접 근거 문장을 사용할 수 있다`() {
        currentIssue()
        val edition = editions.findByBriefingDate(today)!!
        edition.editorialState = EditorialState.REVIEW
        val item = edition.stories.single()
        val original = "시험 대상은 10명이다."
        val wrong = "시험 대상은 100명이다."
        item.addSource(NewsSource("검사 1", "https://first.example/news", OffsetDateTime.now()))
        item.addSource(NewsSource("검사 2", "https://second.example/news", OffsetDateTime.now()))
        item.addClaim(NewsClaim(original, "0,1", 1))
        item.addClaim(NewsClaim("검사 중인 표현", "0", 2))
        editions.flush()
        for (change in listOf(
            EditorialStoryUpdate(title = wrong, state = EditorialState.APPROVED),
            EditorialStoryUpdate(oneLineSummary = wrong),
            EditorialStoryUpdate(summary = wrong, state = EditorialState.REVIEW),
            EditorialStoryUpdate(title = "검사 중인 표현"),
        )) {
            assertThatThrownBy { editorial.updateStory(item.id!!, change, "검수") }.isInstanceOf(IllegalArgumentException::class.java)
            assertThat(item.title).isEqualTo("시험 기사")
            assertThat(item.summary).isEqualTo("시험 요약")
            assertThat(item.oneLineSummary).isNull()
        }
        val approved = editorial.updateStory(item.id!!, EditorialStoryUpdate(
            title = original, summary = original, state = EditorialState.APPROVED), "검수")
        assertThat(approved.title).isEqualTo(original)
        assertThat(approved.editorialState).isEqualTo(EditorialState.APPROVED)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `승인 보류 중단은 다른 편집자가 변경한 발행 상태를 덮어쓰지 않는다`() {
        val id = currentIssue()
        val credential = UUID.randomUUID().toString()
        val admin = MockMvcBuilders.standaloneSetup(EditorialController(editorial, AdminAuthorizer(credential)))
            .setControllerAdvice(ApiExceptionHandler()).build()
        for (action in listOf("hold", "approve", "incident")) {
            admin.perform(post("/api/admin/editorial/editions/$id/$action")
                .header("X-Briefing-Admin-Token", credential).contentType(MediaType.APPLICATION_JSON)
                .content("""{"actor":"test","expectedState":"APPROVED","reason":"이전 조회 결과로 내린 조치"}"""))
                .andExpect(status().isConflict)
        }
        assertThat(editorial.queue().state).isEqualTo(EditorialState.AUTO_APPROVED)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `발행 조치에서 빈 작업자와 저장 길이를 넘는 이유는 거절한다`() {
        val id = currentIssue()
        assertThatThrownBy { editorial.holdEdition(id, " ", "발행 보류") }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { editorial.holdEdition(id, "test", "가".repeat(801)) }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { editorial.declareIncident(id, "test", "가".repeat(801)) }.isInstanceOf(IllegalArgumentException::class.java)
        assertThat(editorial.queue().state).isEqualTo(EditorialState.AUTO_APPROVED)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `편집 입력의 길이를 넘긴 원문은 자르지 않고 거절한다`() {
        val item = edition(21, EditorialState.HELD).stories.single()
        assertThatThrownBy { editorial.updateStory(item.id!!, EditorialStoryUpdate(title = "가".repeat(301)), "test") }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThat(item.title).isEqualTo("기존 기사")
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `최근 일주일과 2주의 활동일은 각 기간에 해당하는 한국 날짜만 센다`() {
        val base = editorial.metrics()
        val zone = ZoneId.of("Asia/Seoul")
        fun record(actor: String, day: Int) {
            events.save(ReaderEvent(ReaderEventType.BRIEFING_OPEN, 1L, actorHash = actor,
                createdAt = today.minusDays(day.toLong()).atStartOfDay(zone).toOffsetDateTime().withOffsetSameInstant(ZoneOffset.UTC)))
        }
        for (i in 15..24) record("previous", i)
        for (i in 2..6) { record("week", i); record("week", i) }
        for (i in 4..13) record("fortnight", i)
        record("outside", 30)
        record("midnight", 29)
        record("future", -1)
        record("future", -2)
        val result = editorial.metrics()
        assertThat(result.uniqueReaders30d - base.uniqueReaders30d).isEqualTo(4)
        assertThat(result.returningReaders30d - base.returningReaders30d).isEqualTo(3)
        assertThat(result.loyalReaders7d - base.loyalReaders7d).isOne()
        assertThat(result.loyalReaders14d - base.loyalReaders14d).isOne()
        assertThat(result.opens30d - base.opens30d).isEqualTo(31)
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    fun `재시도 가능 수에서 이미 보냈거나 동의를 철회한 기기를 제외한다`() {
        val id = currentIssue()
        `when`(briefing.buildStatus(today)).thenReturn(BriefingBuildStatus(today, true, true, 1, 1, 1, 1, emptyList(), emptyList()))
        val start = push.morningDeliveryStatus().retryableFailed
        reader.savePreferences(owner, setOf("생활"), "standard", false)
        val current = register()
        attempts.saveAndFlush(PushDeliveryAttempt(id, current.id!!, DeliveryState.FAILED, attempts = 1))
        assertThat(push.morningDeliveryStatus().retryableFailed).isEqualTo(start + 1)
        current.lastSentAt = today.atStartOfDay(ZoneId.of("Asia/Seoul")).toOffsetDateTime().withOffsetSameInstant(ZoneOffset.UTC)
        subscriptions.saveAndFlush(current)
        assertThat(push.morningDeliveryStatus().retryableFailed).isEqualTo(start)
        current.lastSentAt = null
        subscriptions.saveAndFlush(current)
        val prefs = requireNotNull(preferences.findByOwnerId(owner))
        prefs.consent = false
        preferences.saveAndFlush(prefs)
        assertThat(push.morningDeliveryStatus().retryableFailed).isEqualTo(start)
    }

    @Test
    fun `당일 이미 보낸 기기는 남은 실패 이력만 보고 다시 보내지 않는다`() {
        val day = LocalDate.now(ZoneId.of("Asia/Seoul"))
        val current = register()
        current.lastSentAt = day.atStartOfDay(ZoneId.of("Asia/Seoul")).toOffsetDateTime().withOffsetSameInstant(ZoneOffset.UTC)
        subscriptions.save(current)
        val editionId = 5000L
        attempts.save(PushDeliveryAttempt(editionId, current.id!!, DeliveryState.FAILED, attempts = 1))
        `when`(briefing.latest()).thenReturn(BriefingResponse(
            editionId, day, true, EditorialState.AUTO_APPROVED, false, "", "", 1, 1, "",
            listOf(mock(StoryResponse::class.java)),
        ))
        withProvider(201) { push.retryFailedDeliveries(editionId) }
        assertThat(sent).isZero()
        assertThat(attempts.findByEditionIdAndSubscriptionId(editionId, current.id!!)!!.attempts).isOne()
    }

    @Test
    fun `아직 수신하지 않은 기기를 재시도하면 제공자 수락과 시각을 기록하고 한 번만 보낸다`() {
        val day = LocalDate.now(ZoneId.of("Asia/Seoul"))
        val current = register()
        val editionId = currentIssue()
        attempts.save(PushDeliveryAttempt(editionId, current.id!!, DeliveryState.FAILED, attempts = 1))
        `when`(briefing.latest()).thenReturn(BriefingResponse(
            editionId, day, true, EditorialState.AUTO_APPROVED, false, "", "", 1, 1, "",
            listOf(mock(StoryResponse::class.java)),
        ))
        withProvider(201) {
            assertThat(push.retryFailedDeliveries(editionId).delivered).isOne()
            assertThat(push.retryFailedDeliveries(editionId).dueSubscriptions).isZero()
        }
        assertThat(sent).isOne()
        val saved = subscriptions.findAllByOwnerId(owner).single()
        assertThat(saved.lastSentAt).isNotNull()
        assertThat(saved.onboardingPreviewSentAt).isNull()
        val recorded = attempts.findByEditionIdAndSubscriptionId(editionId, current.id!!)!!
        assertThat(recorded.state).isEqualTo(DeliveryState.DELIVERED)
        assertThat(recorded.attempts).isEqualTo(2)
    }

    private fun edition(day: Int, state: EditorialState = EditorialState.AUTO_APPROVED): BriefingEdition {
        news.date = LocalDate.of(2025, 1, day)
        return editions.saveAndFlush(BriefingEdition(news.date, "기존 안내", pipelineGenerated = true, editorialState = state).apply {
            addStory(NewsStory(
                Category.ECONOMY, "기존 기사", "기존 요약", whyItMatters = "기존 의미",
                verificationStatus = VerificationStatus.VERIFIED, qualityScore = 90, displayOrder = 1,
            ))
        })
    }

    private fun stored() = tx.execute {
        editions.findByBriefingDate(news.date)!!.also { it.stories.size }
    }!!

    @Test
    fun `강제 수집도 보류 검토 승인 발행한 판과 개별 기사를 보호한다`() {
        val states = listOf(EditorialState.HELD, EditorialState.REVIEW, EditorialState.APPROVED, EditorialState.PUBLISHED)
        for ((index, state) in states.withIndex()) {
            val before = edition(index + 1, state)
            val result = generator.generate(news.date, force = true)
            assertThat(stored().editorialState).isEqualTo(state)
            assertThat(stored().stories.single().id).isEqualTo(before.stories.single().id)
            assertThat(result.deliveryReady).isEqualTo(state in setOf(EditorialState.APPROVED, EditorialState.PUBLISHED))
        }
        val item = edition(5).stories.single()
        editorial.updateStory(item.id!!, EditorialStoryUpdate(state = EditorialState.HELD), "test")
        assertThat(generator.generate(news.date, force = true).deliveryReady).isFalse()
        assertThat(stored().stories.single().editorialState).isEqualTo(EditorialState.HELD)
        assertThat(news.calls).isZero()
    }

    @Test
    fun `상태를 바꾸지 않은 편집과 정정도 강제 수집 전에 확인한다`() {
        val draft = edition(6)
        draft.pipelineGenerated = false
        editions.saveAndFlush(draft)
        val edited = draft.stories.single()
        editorial.updateStory(edited.id!!, EditorialStoryUpdate(summary = "직접 수정"), "test")
        generator.generate(news.date, force = true)
        assertThat(stored().stories.single().summary).isEqualTo("직접 수정")
        val corrected = edition(7).stories.single()
        editorial.correct(corrected.id!!, CorrectionInput("정정 결과", "정정 이유"), "test")
        generator.generate(news.date, force = true)
        assertThat(stored().stories.single().summary).isEqualTo("정정 결과")
        assertThat(news.calls).isZero()
    }

    @Test
    fun `수집 중 별도 트랜잭션에서 사고 보류한 발행판은 저장 직전에 다시 확인한다`() {
        val initial = edition(8)
        val separate = TransactionTemplate(tx.transactionManager!!).apply {
            propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
        }
        var transactionDuringCollection: Boolean? = null
        news.onCollect = {
            transactionDuringCollection = TransactionSynchronizationManager.isActualTransactionActive()
            separate.executeWithoutResult { editorial.declareIncident(initial.id!!, "test", "오류 확인을 위해 발송을 보류합니다") }
        }
        val result = generator.generate(news.date, force = true)
        assertThat(stored().editorialState).isEqualTo(EditorialState.HELD)
        assertThat(stored().stories.single().id).isEqualTo(initial.stories.single().id)
        assertThat(result.deliveryReady).isFalse()
        assertThat(transactionDuringCollection).isFalse()
    }

    @Test
    fun `손대지 않은 자동 판은 계속 재수집한다`() {
        edition(9)
        assertThat(generator.generate(news.date, force = true).publishedStories).isOne()
        assertThat(stored().stories.single().title).isEqualTo("자동수집검사")
        assertThat(news.calls).isPositive()
    }

    @Test
    fun `과거 수량 보류는 복구하되 이후 편집자가 중단한 이력이 있으면 손대지 않는다`() {
        val old = edition(10, EditorialState.HELD)
        old.approvedBy = "COVERAGE_GATE"
        editions.saveAndFlush(old)
        assertThat(generator.generate(news.date, force = true).deliveryReady).isTrue()
        assertThat(stored().stories.single().title).isEqualTo("자동수집검사")

        val manual = edition(11, EditorialState.HELD)
        editorial.holdEdition(manual.id!!, "test", "확인 필요")
        manual.approvedBy = "COVERAGE_GATE" // Earlier versions kept the original marker on a manual hold.
        editions.saveAndFlush(manual)
        val calls = news.calls
        assertThat(generator.generate(news.date, force = true).deliveryReady).isFalse()
        assertThat(stored().editorialState).isEqualTo(EditorialState.HELD)
        assertThat(news.calls).isEqualTo(calls)
    }

    @Test
    fun `지연 안내를 저장하는 경로도 비어 있는 승인판을 변경하지 않는다`() {
        news.date = LocalDate.of(2025, 1, 12)
        editions.saveAndFlush(BriefingEdition(news.date, "승인된 안내", pipelineGenerated = true, editorialState = EditorialState.APPROVED))
        generator.persistUnavailableEdition(news.date, "수집 실패")
        val saved = stored()
        assertThat(saved.editorialState).isEqualTo(EditorialState.APPROVED)
        assertThat(saved.lead).isEqualTo("승인된 안내")
    }
}
