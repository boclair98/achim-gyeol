package kr.briefly.service

import org.junit.jupiter.api.Test
import org.mockito.Mockito.*
import java.time.LocalDate
import java.time.LocalTime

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
    fun `no startup collection at night before finalization on weekends or after the retry budget`() {
        for (time in listOf("00:00", "05:59", "13:00", "14:32", "23:59")) {
            scheduler.resumeMissingEdition(monday, LocalTime.parse(time))
        }
        for (days in 1L..2L) scheduler.resumeMissingEdition(monday.minusDays(days), LocalTime.of(7, 30))
        verifyNoInteractions(jobs, service)
    }
}
