package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.EditorialState
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.repository.PushDeliveryAttemptRepository
import kr.briefly.repository.PushSubscriptionRepository
import kr.briefly.repository.ReaderPreferenceRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.*
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Base64

class ColdStartRecoveryTest {
    private val jobs = mock(MorningGenerationJob::class.java)
    private val service = mock(BriefingService::class.java)
    private val scheduler = NewsGenerationScheduler(jobs, service)
    private val monday = LocalDate.of(2026, 12, 14)

    @Test
    fun `a weekday cold start after finalization resumes only missing news without force`() {
        `when`(jobs.start(monday, false)).thenReturn(GenerationJobSnapshot(GenerationJobState.RUNNING, monday))
        scheduler.resumeMissingEdition(monday, LocalTime.of(6, 0))
        verify(jobs).start(monday, false)
    }

    @Test
    fun `a restart never replaces published review held or empty editions`() {
        for (count in listOf(0, 1)) {
            for (published in listOf(false, true)) {
                `when`(service.buildStatus(monday)).thenReturn(
                    BriefingBuildStatus(monday, false, published, count, count, 10, 5, emptyList(), emptyList()),
                )
                scheduler.resumeMissingEdition(monday, LocalTime.of(7, 15))
            }
        }
        verifyNoInteractions(jobs)
    }

    @Test
    fun `최종화 중 재시작한 날에는 오전 일곱 시 반에 마지막 완료본을 사용한다`() {
        val zone = ZoneId.of("Asia/Seoul")
        val completed = monday.atTime(5, 5).atZone(zone).toOffsetDateTime()
        val stored = BriefingEdition(monday, "검사용", pipelineGenerated = true).apply { lastVerifiedAt = completed }
        val response = BriefingResponse(
            1L, monday, true, EditorialState.AUTO_APPROVED, false, "", "", 9, 7, "오전 5:05",
            List(7) { mock(StoryResponse::class.java) },
        )
        val generator = mock(NewsBriefingGenerator::class.java)
        val editions = mock(BriefingEditionRepository::class.java)
        val subscriptions = mock(PushSubscriptionRepository::class.java)
        `when`(editions.findByBriefingDate(monday)).thenReturn(stored)
        `when`(service.latest()).thenReturn(response)
        `when`(service.buildStatus(monday)).thenReturn(BriefingBuildStatus(monday, false, true, 7, 4, 10, 5, emptyList(), emptyList()))
        `when`(subscriptions.findAllByActiveTrue()).thenReturn(emptyList())
        scheduler.resumeMissingEdition(monday, LocalTime.of(6, 0, 37))

        // Exercise the time gate with no recipients, database, or external provider.
        val push = WebPushService(
            subscriptions, service, generator, editions, mock(SubscriptionMetricsService::class.java),
            mock(PushDeliveryAttemptRepository::class.java), mock(ReaderPreferenceRepository::class.java),
            true, "", Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32) { 1 }),
            "https://example.invalid", "https://example.invalid", "06:00", 4,
        )
        try {
            val at = completed.withHour(7).withMinute(30)
            val early = at.minusMinutes(1)
            mockStatic(LocalDate::class.java, CALLS_REAL_METHODS).use { day ->
                day.`when`<LocalDate> { LocalDate.now(zone) }.thenReturn(monday)
                mockStatic(OffsetDateTime::class.java, CALLS_REAL_METHODS).use { time ->
                    time.`when`<OffsetDateTime> { OffsetDateTime.now(zone) }.thenReturn(early)
                    assertThat(push.deliverDueBriefings().status).isEqualTo("BRIEFING_FINALIZING")
                    time.`when`<OffsetDateTime> { OffsetDateTime.now(zone) }.thenReturn(at)
                    val result = push.deliverDueBriefings()
                    assertThat(result.status).isEqualTo("COMPLETED_WITH_DEADLINE_FALLBACK")
                    assertThat(result.delivered).isZero()
                }
            }
            verifyNoInteractions(jobs, generator)
            assertThat(stored.lastVerifiedAt).isEqualTo(completed)
        } finally {
            push.shutdownDeliveryExecutor()
        }
    }

    @Test
    fun `no startup collection at night before finalization on weekends or after the retry budget`() {
        for (time in listOf("00:00", "05:59", "13:00", "14:32", "23:59")) {
            scheduler.resumeMissingEdition(monday, LocalTime.parse(time))
        }
        for (days in 1L..2L) scheduler.resumeMissingEdition(monday.minusDays(days), LocalTime.of(7, 30))
        verifyNoInteractions(jobs, service)
    }
}
