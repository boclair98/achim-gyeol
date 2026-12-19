package kr.briefly.integration

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class KoreanBriefingValidationTest {
    @Test
    fun `득점으로 끝나는 문장과 소수점 날짜를 해치지 않고 출처별 원고 경계를 지킨다`() {
        val sourceIds = listOf("S1", "S2")
        val lines = listOf(
            "한국의 최종 스코어는 3대2." to "대표팀은 결승에 진출했다.",
            "대회 첫 경기는 2026. 12. 18." to "결승선에서 두 선수의 기록 차이는 0.25초였다.",
        )
        for ((first, second) in lines) {
            val story = validSummary().copy(
                oneLineSummary = first,
                summary = "$first $second",
                keyFacts = listOf(AiFact(first, sourceIds), AiFact(second, sourceIds)),
                backgroundContext = "", plainExplanation = "", whyItMatters = "", whatToWatch = "",
            )
            assertThat(story.prepareCandidate()).isEqualTo(story)
            assertThatThrownBy {
                story.copy(summary = "$first $first", keyFacts = List(2) { AiFact(first, sourceIds) }).prepareCandidate()
            }.hasMessageContaining("반복")
        }
    }

    @Test
    fun `같은 문장의 반복이나 끝에 붙은 예외를 잘라야 하는 원고는 발행 후보에서 뺀다`() {
        val repeated = validSummary().copy(summary = "요금 지원이 확대된다. 요금 지원이 확대된다.")
        assertThatThrownBy { repeated.prepareCandidate() }.hasMessageContaining("반복")
        for (copy in listOf("신청한다.신청한다.", "신청한다!!\n신청한다.", "신청한다. 지급한다. 신청한다.")) {
            assertThatThrownBy { validSummary().copy(summary = copy).prepareCandidate() }.hasMessageContaining("반복")
        }
        val oversized = validSummary().copy(whyItMatters = "시범 운영 지역은 ".repeat(100) + "대상에서 제외된다.")
        assertThatThrownBy { oversized.prepareCandidate() }.hasMessageContaining("길이")
        val different = validSummary().copy(summary = "신청은 5월부터 가능하다. 지원금은 6월부터 지급한다.")
        assertThat(different.prepareCandidate().summary).isEqualTo(different.summary)
    }

    @Test
    fun `같은 사건의 근거가 하나뿐인 제외 후보는 다른 일정으로 본문을 채우지 않아도 된다`() {
        val thin = validSummary().copy(
            title = "시립도서관 휴관 결정",
            oneLineSummary = "시립도서관이 휴관을 결정했다.",
            summary = "",
            keyFacts = listOf(AiFact("시립도서관이 휴관을 결정했다.", listOf("S1", "S2"))),
            recommendedForMorningBriefing = false,
            importanceReason = "다른 보도 내용은 시장의 출장 일정으로, 휴관과의 관련성이 확인되지 않는다.",
            backgroundContext = "", plainExplanation = "", whyItMatters = "", whatToWatch = "", uncertainty = null,
        )
        assertThat(thin.prepareCandidate()).isEqualTo(thin)
        assertThat(thin.copy(keyFacts = emptyList()).prepareCandidate().keyFacts).isEmpty()
        assertThatThrownBy { thin.copy(recommendedForMorningBriefing = true).prepareCandidate() }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { thin.copy(importanceReason = "").prepareCandidate() }
            .isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `해외 기사도 모든 독자 노출 필드를 한국어로 작성해야 한다`() {
        val summary = validSummary().copy(summary = "Global markets fell after the announcement.")

        assertThatThrownBy { requireKoreanBriefing(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("한국어")
    }

    @Test
    fun `고유명사와 약어가 섞인 한국어 요약은 허용한다`() {
        val summary = validSummary().copy(
            title = "미 연준, 기준금리 동결",
            summary = "미국 연방준비제도(Fed)는 기준금리를 동결했습니다. 복수의 출처는 물가와 고용 지표를 더 확인하겠다는 설명을 전했습니다. 향후 결정 시점은 아직 확정되지 않았습니다.",
        )

        requireKoreanBriefing(summary)
        requireBriefingContentShape(summary)
    }

    @Test
    fun `선택 설명이 없어도 확인된 핵심은 남고 실제로 적은 설명은 한국어 검증을 받는다`() {
        val thin = validSummary().copy(backgroundContext = "", plainExplanation = "", whyItMatters = "", whatToWatch = "")
        requireKoreanBriefing(thin)
        requireBriefingContentShape(thin)
        assertThatThrownBy { requireKoreanBriefing(thin.copy(backgroundContext = "Applications open next year.")) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { requireKoreanBriefing(thin.copy(summary = "")) }
            .isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `선택 영역의 완전한 중복만 생략하고 수치 조건 인용 불확실성은 보존한다`() {
        val result = "시청은 시범 노선을 3.5km로 늘렸다."
        val scope = "이번 변경은 야간 노선에만 적용된다."
        val original = validSummary().copy(
            oneLineSummary = "시범 구간이 야간에 늘어난다.", summary = "$result $scope",
            backgroundContext = "$scope   $result", plainExplanation = result,
            whyItMatters = "$scope 주간 운행 구간은 1.5km로 유지된다.",
            whatToWatch = "주간 구간을 3.5km로 늘릴지는 아직 정해지지 않았다.",
            uncertainty = "운영 종료일은 발표되지 않았다.",
        )

        val edited = original.withoutRepeatedOptionalDetails()

        assertThat(edited).isEqualTo(original.copy(backgroundContext = "", plainExplanation = ""))
        requireKoreanBriefing(edited)
        requireBriefingContentShape(edited)
    }

    @Test
    fun `한 줄 요약은 60자를 넘길 수 없다`() {
        val summary = validSummary().copy(oneLineSummary = "가".repeat(61))

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("60자")
    }

    @Test
    fun `한 줄 요약에는 줄바꿈을 넣을 수 없다`() {
        val summary = validSummary().copy(
            oneLineSummary = "정부가 정책을 발표했습니다\n세부 기준은 추후 공개됩니다",
        )

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("줄바꿈")
    }

    @Test
    fun `한 줄 요약에는 두 문장을 넣을 수 없다`() {
        val summary = validSummary().copy(
            oneLineSummary = "정부가 정책을 발표했습니다. 세부 기준은 추후 공개됩니다.",
        )

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("한 문장")
    }

    @Test
    fun `상세 요약은 최소 두 문장이어야 한다`() {
        val summary = validSummary().copy(summary = "정부가 새로운 정책을 발표했습니다.")

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("최소 두 문장")
    }

    @Test
    fun `상단 문구를 상세 필드에 그대로 반복할 수 없다`() {
        val base = validSummary()
        val summary = base.copy(backgroundContext = "  ${base.oneLineSummary}  ")

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("반복")
    }

    @Test
    fun `상세 필드의 결합 분량은 한 줄 요약보다 길어야 한다`() {
        val summary = validSummary().copy(
            oneLineSummary = "중요한 변화가 확인돼 후속 발표를 계속 살펴봐야 합니다.",
            summary = "가. 나.",
            backgroundContext = "다",
            plainExplanation = "라",
            whyItMatters = "마",
            whatToWatch = "바",
        )

        assertThatThrownBy { requireBriefingContentShape(summary) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("결합 분량")
    }

    private fun validSummary() = AiSummary(
        title = "주요 정책 변화가 발표됐습니다",
        oneLineSummary = "복수의 출처가 같은 정책 변화를 확인했습니다.",
        summary = "정부가 새로운 정책을 발표했습니다. 복수의 출처는 적용 대상과 발표 시점을 같은 내용으로 전했습니다. 구체적인 시행 기준은 후속 발표가 필요한 상태입니다.",
        whyItMatters = "생활과 비용에 영향을 줄 수 있어 적용 대상을 확인해야 합니다.",
        whatToWatch = "후속 시행계획 발표를 확인해야 합니다.",
        keyFacts = listOf(
            AiFact("정책 발표 사실은 두 출처에서 확인됐습니다.", listOf("S1", "S2")),
            AiFact("시행 시점은 아직 확정되지 않았습니다.", listOf("S1", "S2")),
        ),
        uncertainty = "세부 적용 기준은 아직 공개되지 않았습니다.",
        sourcesConflict = false,
        importanceScore = 80,
        recommendedForMorningBriefing = true,
        importanceReason = "많은 사람의 생활에 영향을 줄 수 있는 변화입니다.",
        backgroundContext = "이 정책을 담당하는 기관이 적용 대상을 정합니다. 세부 기준은 후속 시행계획에서 확정됩니다.",
        plainExplanation = "지원 대상에 포함되면 신청 방식이 달라질 수 있습니다. 지급 시점은 추가 발표를 확인해야 합니다.",
    )
}
