package kr.briefly.service

import kr.briefly.domain.NewsClaim
import kr.briefly.domain.NewsStory
import kr.briefly.domain.StoryCorrection
import kr.briefly.domain.VerificationStatus
import java.time.ZoneId

// Older editions retained the warning, but not the source snippets or the individual failed checks.
// Keep possible numbers distinct from an identified mismatch in a newly checked article.
private val candidateNumber = Regex("""(?:(?:약|최대|최소)\s*)?[+−-]?\d[\d,]*(?:[.·]\d+)?(?:\s*[조억만천백십](?:\s*\d+)?)?\s*(?:%[pP]?|포인트|위안|달러|엔|유로|원|명|가구|건|곳|개월|개국|개사|개교|개|대|표|시간|년|세대|세|살|월|일|주일|회|톤|배럴|$multiplierUnit)?""")

private fun NewsStory.hasLegacyFigureWarning() = uncertainty.orEmpty().contains(FIGURE_CAUTION)

private fun NewsStory.holdHeadline() =
    verificationStatus in setOf(VerificationStatus.CONFLICTING, VerificationStatus.SINGLE_SOURCE) ||
        (hasLegacyFigureWarning() && title.any(Char::isDigit)) ||
        (verificationStatus == VerificationStatus.DEVELOPING && uncertainty.orEmpty().endsWith(FIGURE_DETAIL_SUFFIX) &&
            (needsHeadlineContext(title) || title.endsWith(" 확인 중")))

internal fun NewsStory.usesClaimHeadline() = verificationStatus == VerificationStatus.DEVELOPING && holdHeadline()

private val sentenceBoundary = Regex("""(?<=[.!?。！？])[\s\p{Z}]+""")

// Corrections change the summary but keep the original evidence for the audit trail.
// A substring may omit a new qualifier or even match the end of a different amount.
internal fun NewsStory.currentClaims(corrected: Boolean): List<NewsClaim> {
    if (!corrected) return claims
    val current = summary.trim().split(sentenceBoundary).toSet()
    return claims.filter { it.statement.isNotBlank() && it.statement.trim() in current }
}

private fun NewsClaim.indexes() = sourceIndexes.split(',').mapNotNull { it.trim().toIntOrNull() }.distinct()

private fun NewsStory.independentIndexes(claim: NewsClaim) =
    claim.indexes().filter { it in sources.indices }.distinctBy { newsSourceFamily(sources[it].url) }

private fun NewsStory.citedIndexes(claim: NewsClaim): List<Int> {
    // When a legacy caution did not say which number failed, do not describe the
    // associated reports as independent confirmation of that numerical sentence.
    if (hasLegacyFigureWarning() && claim.statement.any(Char::isDigit)) return emptyList()
    return independentIndexes(claim)
}

internal fun NewsStory.directSources(claim: NewsClaim, available: List<SourceResponse>): List<SourceResponse> =
    citedIndexes(claim).mapNotNull(available::getOrNull)

// A secondary fact must not substitute for a missing lead. Keep articles
// with unresolved supporting details readable in the full edition.
internal fun NewsStory.isCoreCandidate(): Boolean {
    if (title.isBlank() || holdHeadline() || title.trimEnd().endsWith(" 확인 중") || needsHeadlineContext(title)) return false
    val first = claims.firstOrNull { it.displayOrder == 1 } ?: return false
    val review = figureReview()?.bySentence.orEmpty()
    fun supported(claim: NewsClaim) = claim.statement.isNotBlank() &&
        review[claim.displayOrder].isNullOrEmpty() && citedIndexes(claim).size >= 2
    if (!supported(first)) return false
    val headline = normalizedEditorialText(title)
    if (claims.any { it !== first && normalizedEditorialText(it.statement) == headline && !supported(it) }) return false
    return headlineFiguresAreCited(title, claims.asSequence().filter(::supported).map { it.statement })
}

internal fun NewsStory.supportsNotification(lead: StoryResponse): Boolean {
    if (title != lead.title || verificationStatus != lead.verificationStatus || !isCoreCandidate()) return false
    if (claims.size != lead.claims.size) return false
    return claims.indices.all { index ->
        val claim = claims[index]
        val expected = lead.claims[index]
        claim.statement == expected.statement &&
            citedIndexes(claim).map { sources[it].url } == expected.sources.map { it.url }
    }
}

internal fun NewsStory.readerPreview(): String? {
    val line = oneLineSummary?.takeIf(String::isNotBlank)
    // A legacy numerical lead must not bring an omitted headline back via a list preview.
    if (holdHeadline() || (hasLegacyFigureWarning() && line.orEmpty().any(Char::isDigit))) {
        val heading = publicTitle()
        return claims.firstOrNull {
            it.statement != heading && !needsHeadlineContext(it.statement) && citedIndexes(it).size >= 2
        }?.statement.orEmpty()
    }
    return line
}

private val topicWords = Regex("""[가-힣A-Za-z]{2,}(?:·[가-힣A-Za-z]{2,})*""")
private val headlineQualifiers = setOf(
    "최저", "최고", "최대", "최소", "돌입", "만에", "전망", "발표", "확정", "발생", "예정", "처리", "미처리",
    "신규", "추가", "대비", "상승", "하락", "증가", "감소", "이상", "이하", "미만", "초과", "달성", "돌파",
)
private val durationValue = Regex("""\d+\s*(?:시간|분간|일간|주간)""")
private val caseCount = Regex("""\d+\s*건""")
private val indirectStart = Regex(
    """^(?:(?:양측|그들|이에|그는|이는|이들은|당시|해당|이후|이번에도|이 가운데|이 중|이 같은|이 조치|양 정상|두 정상|연장 대상)""" +
        """(?:은|는|이|가|을|를|의|도|만|과|와|에|에서|으로|로|부터|까지|에는|에도|으로는|로는)?|""" +
        """이번 (?:연장|인하|인상|결정|조정|조치|합의|발표|회담|개편|변경|수사|조사|논의|지원|대책|회의)[은는이가로을를의도])""" +
        """(?=$|[\s,.:…·])""",
)

internal fun needsHeadlineContext(text: String) = indirectStart.containsMatchIn(text.trimStart())

// Last resort for a draft whose only corroborated sentence starts with
// a pronoun. Extract just a named subject, never the unverified predicate,
// figure, venue, or date. Abstain unless both sentences refer to it.
private val periodTopic = Regex("""^[가-힣A-Za-z·]+[이가은는] ([가-힣A-Za-z· ]{4,40})[을를] (?:\d{4}년 ?)?\d{1,2}월(?: ?\d{1,2}일)?까지 연장""")
private val meetingTopic = Regex("""^([가-힣]{2,8}) 정상[이은] .{0,100}회담[을이]""")

internal fun reviewTopic(first: String, context: String): String? {
    if (context.startsWith("이번 연장") || (context.startsWith("연장 대상") && needsHeadlineContext(context))) {
        val objectName = periodTopic.find(first)?.groupValues?.get(1) ?: return null
        return "$objectName, 연장 기한 확인 중"
    }
    if (context.startsWith("양 정상") && "회담" in context) {
        val name = meetingTopic.find(first)?.groupValues?.get(1) ?: return null
        if (name !in setOf("양국", "양측", "해당", "이들")) return "$name 정상회담, 일정 확인 중"
    }
    return null
}

// A number in an old headline cannot be assumed safe. Reuse topic terms only
// when they occur together in a single claim linked to independent reports.
private fun NewsStory.legacyTopicTitle(current: List<NewsClaim>): String? {
    val phrase = title.substringBefore('…').substringBefore("...")
    val actor = phrase.substringBefore(", ", "")
    val focus = phrase.substringAfter(", ").substringAfterLast(" 뒤 ").substringAfterLast(" 이후 ")
    val words = topicWords.findAll(candidateNumber.replace("$actor $focus", " "))
        .map { it.value }.filterNot { it in headlineQualifiers }.distinct().toList()
    if (words.isEmpty() || words.size > 5 || words.sumOf { it.length } < 4) return null
    val topic = words.joinToString(" ")
    val terms = words.flatMap { it.split('·') }
    val statement = current.firstOrNull { claim ->
        terms.all { it in claim.statement } && independentIndexes(claim).size >= 2
    }?.statement ?: return null
    val subject = if ("처리" in focus && "처리" in statement) "$topic 처리 여부" else "$topic 관련 보도"
    val label = when {
        durationValue.containsMatchIn(focus) -> "기간"
        caseCount.containsMatchIn(focus) -> "건수"
        else -> "수치"
    }
    return "$subject · $label 확인 중".takeIf { it.length <= 300 }
}

internal fun NewsStory.publicTitle(current: List<NewsClaim> = claims): String {
    if (!holdHeadline()) return title
    if (verificationStatus == VerificationStatus.DEVELOPING) {
        if (hasLegacyFigureWarning()) legacyTopicTitle(current)?.let { return it }
        // Removing just the number from a sentence can materially change its meaning.
        current.firstOrNull {
            it.statement.length in 1..300 &&
                !needsHeadlineContext(it.statement) && citedIndexes(it).size >= 2
        }?.let { return it.statement }
        if (!hasLegacyFigureWarning()) {
            val first = current.firstOrNull { it.displayOrder == 1 }?.statement
            if (first != null) current.firstNotNullOfOrNull {
                if (citedIndexes(it).size >= 2) reviewTopic(first, it.statement) else null
            }?.let { return it }
        }
    }
    return when (verificationStatus) {
        VerificationStatus.CONFLICTING -> "보도 내용이 엇갈리는 기사"
        VerificationStatus.SINGLE_SOURCE -> "한 곳에서만 보도한 기사"
        else -> "수치를 추가로 확인하는 기사"
    }
}

internal fun NewsStory.readerUncertainty(
    current: List<NewsClaim> = claims,
    review: FigureReview? = figureReview(),
): String? {
    val note = uncertainty.orEmpty().trim()
    if (hasLegacyFigureWarning()) {
        val candidates = sequenceOf(title, oneLineSummary, summary, backgroundContext, plainExplanation, whyItMatters, whatToWatch)
            .filterNotNull().flatMap { text -> candidateNumber.findAll(text).map { it.value.trim() } }.distinct().toList()
        val subject = if (candidates.isEmpty()) "본문의 수치" else candidates.joinToString(", ") { "‘$it’" }
        return sequenceOf(
            note.removeSuffix(FIGURE_CAUTION).trim(),
            "$subject 표현을 다시 대조해야 합니다. 당시 두 출처에서 값·단위·범위를 모두 확인하지 못했고, 어느 항목인지 개별 기록은 남아 있지 않습니다.",
        ).filter(String::isNotBlank).joinToString(" ")
    }
    if (note.isNotBlank()) return review?.note ?: note
    return when (verificationStatus) {
        VerificationStatus.VERIFIED -> null
        VerificationStatus.CONFLICTING -> "출처별 설명이 달라 확정하기 어렵습니다. 각 보도의 원문을 비교해 주세요."
        VerificationStatus.SINGLE_SOURCE -> "한 곳의 보도만 있어 다른 출처에서 같은 내용을 확인하지 못했습니다."
        VerificationStatus.DEVELOPING -> {
            val unsupported = current.firstOrNull { citedIndexes(it).size < 2 }
            val cited = current.flatMap { citedIndexes(it) }.distinct().map(sources::get)
            when {
                unsupported != null -> "‘${unsupported.statement}’ 문장에 연결된 독립 근거가 두 곳보다 적습니다."
                cited.size == 2 && cited.none { it.primarySource } ->
                    "두 매체가 보도한 내용이며 본문에 직접 인용한 1차 자료는 없습니다."
                else -> "기사 내용을 추가로 확인하고 있습니다. 문장별 근거와 원문을 함께 살펴보세요."
            }
        }
    }
}

internal fun StoryCorrection.toCorrectionResponse() = CorrectionResponse(
    correctedAt = createdAt.atZoneSameInstant(ZoneId.of("Asia/Seoul")).toOffsetDateTime().toString(),
    reason = reason,
    changes = listOf("정정 전 · $beforeText", "정정 후 · $afterText"),
)
