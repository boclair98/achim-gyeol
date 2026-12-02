package kr.briefly.web

import kr.briefly.service.*
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.*
import java.time.LocalDate
import java.time.ZoneId

class GenerationRecoveryTest {
    private val today = LocalDate.now(ZoneId.of("Asia/Seoul"))
    private val service = mock(BriefingService::class.java)
    private val jobs = mock(MorningGenerationJob::class.java)
    private val push = mock(WebPushService::class.java)
    private val controller = GenerationController(jobs, service, push, mock(SubscriptionMetricsService::class.java), AdminAuthorizer("local-test"))

    private fun published(count: Int) {
        `when`(service.buildStatus(today)).thenReturn(BriefingBuildStatus(today, false, true, count, minOf(1, count), 10, 5, emptyList(), emptyList()))
    }

    @Test
    fun `공개 가능한 빈 공지도 생성 요청에서는 재사용하지 않는다`() {
        published(0)
        `when`(jobs.start(today, false)).thenReturn(GenerationJobSnapshot(GenerationJobState.RUNNING, today))
        assertThat(controller.generate("local-test").state).isEqualTo(GenerationJobState.RUNNING)
        verify(jobs).start(today, false)
        verifyNoInteractions(push)
    }

    @Test
    fun `빈 공지의 기존 발송 결과를 보존하며 일반 작업으로 기사를 복구한다`() {
        published(0)
        val delivery = PushDeliverySummary("NO_DUE_SUBSCRIPTIONS", 0, 0, 0, 0, "")
        `when`(push.deliverDueBriefings()).thenReturn(delivery)
        `when`(jobs.start(today, false)).thenReturn(GenerationJobSnapshot(GenerationJobState.RUNNING, today))
        val reply = controller.runMorning("local-test")
        assertThat(reply.generationStarted).isTrue()
        assertThat(reply.delivery).isEqualTo(delivery)
        assertThat(reply.generationJob.state).isEqualTo(GenerationJobState.RUNNING)
        verify(jobs).start(today, false)
        verify(push).deliverDueBriefings()
    }

    @Test
    fun `기사가 한 건만 있어도 커버리지 목표와 무관하게 재생성하지 않는다`() {
        published(1)
        val snapshot = GenerationJobSnapshot(GenerationJobState.COMPLETED, today)
        `when`(jobs.status()).thenReturn(snapshot)
        `when`(push.deliverDueBriefings()).thenReturn(PushDeliverySummary("OK", 0, 0, 0, 0, ""))
        assertThat(controller.generate("local-test")).isEqualTo(snapshot)
        assertThat(controller.runMorning("local-test").generationStarted).isFalse()
        verify(jobs, never()).start(today, false)
        verify(push).deliverDueBriefings()
    }
}
