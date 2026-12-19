package kr.briefly.service

import kr.briefly.integration.AiFact
import kr.briefly.integration.CollectedArticle
import java.math.BigDecimal
import java.net.URI
import java.text.Normalizer
import java.util.Locale

private val trackingKeys = setOf("fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid", "igshid")

/** Keep article identifiers such as idxno, news_id and no; many publishers reuse one path. */
internal fun articleIdentity(rawUrl: String): String {
    val value = rawUrl.trim()
    val uri = runCatching { URI(value) }.getOrNull() ?: return value
    val scheme = uri.scheme?.lowercase(Locale.ROOT)
    val host = uri.host?.lowercase(Locale.ROOT)
    if (scheme !in setOf("http", "https") || host == null || uri.rawUserInfo != null) return value
    val query = uri.rawQuery?.split('&')?.filterNot { parameter ->
        val name = parameter.substringBefore('=').lowercase(Locale.ROOT)
        name.startsWith("utm_") || name in trackingKeys
    }?.filter(String::isNotEmpty)?.joinToString("&").orEmpty()
    return buildString {
        append(scheme).append("://").append(host)
        if (uri.port != -1 && !(scheme == "https" && uri.port == 443) && !(scheme == "http" && uri.port == 80)) {
            append(':').append(uri.port)
        }
        append(uri.rawPath.orEmpty().ifEmpty { "/" })
        if (query.isNotEmpty()) append('?').append(query)
    }
}

private val reportSpaces = Regex("""\s+""")

internal fun canCite(article: CollectedArticle): Boolean {
    if (article.originalUrl.length !in 1..1000 || article.publisher.length > 255) return false
    val uri = runCatching { URI(article.originalUrl) }.getOrNull() ?: return false
    return uri.host != null && uri.rawUserInfo == null &&
        (uri.scheme.equals("https", ignoreCase = true) || uri.scheme.equals("http", ignoreCase = true))
}

/** Keep the newest version from each outlet before choosing useful snippets.
 * Identical long copies on distinct hosts are one piece of evidence. A shared
 * headline or a short, formulaic description alone is insufficient to merge. */
internal fun distinctReports(articles: List<CollectedArticle>): List<CollectedArticle> {
    val copies = mutableSetOf<String>()
    return articles.asSequence()
        .filter(::canCite)
        .sortedByDescending(CollectedArticle::publishedAt)
        .distinctBy { newsSourceFamily(it.originalUrl) }
        .sortedWith(compareByDescending<CollectedArticle> { isPrimaryNewsSource(it.originalUrl) }
            .thenByDescending(CollectedArticle::editorialPriority)
            .thenByDescending { it.description.isNotBlank() && it.description.trim() != it.title.trim() })
        .filter { article ->
            val description = article.description.trim().replace(reportSpaces, " ")
            description.length < 60 || copies.add(article.title.trim().replace(reportSpaces, " ") + "\n" + description)
        }
        .toList()
}

private val evidenceWord = Regex("""[\p{L}\p{N}]{2,}""")

/** After corrections and duplicate checks, choose complementary reporting
 * within the existing six-source budget. Count each word only once; long
 * repetitions of a headline must not displace an independent explanation. */
internal fun selectArticleEvidence(independent: List<CollectedArticle>): List<CollectedArticle> {
    if (independent.size <= 6) return independent
    val remaining = independent.associateWith { article ->
        val titleWords = evidenceWord.findAll(article.title).map { it.value }.toSet()
        evidenceWord.findAll(article.description).map { it.value }.filterNot(titleWords::contains).toSet()
    }.toMutableMap()
    val covered = mutableSetOf<String>()
    return List(6) {
        val next = remaining.keys.maxWith(
            compareBy<CollectedArticle> { isPrimaryNewsSource(it.originalUrl) }
                .thenBy { remaining.getValue(it).count { word -> word !in covered }.coerceAtMost(40) }
                .thenBy(CollectedArticle::editorialPriority),
        )
        covered.addAll(remaining.getValue(next))
        remaining.remove(next)
        next
    }
}

internal data class CitedFact(val statement: String, val sourceIndexes: List<Int>)

private val sourceRef = Regex("""S[1-9]\d*""")

internal fun resolveCitedFacts(facts: List<AiFact>, articleCount: Int): List<CitedFact> = facts.map { fact ->
    val indexes = fact.sourceIds.mapNotNull { id ->
        if (!sourceRef.matches(id)) null else id.substring(1).toIntOrNull()?.takeIf { it in 1..articleCount }?.minus(1)
    }.distinct().sorted()
    CitedFact(fact.statement.trim(), indexes)
}

private const val amount = """\d+(?:,\d{3})*(?:\.\d+)?"""
private val numericFigure = Regex(
    """(?<![A-Za-z\p{N}.,+−-])([+−-]?$amount(?:\s*[조억만천](?:\s*$amount)?)*)(여?)\s*(%\s*[pP]|%\s*포인트|퍼센트\s*포인트|%|퍼센트|달러|원|명|가구|건|곳|개월|개|대|표|시간|년|세대|세|살|월|일(?!본)|주일|회|톤|배럴)(?![A-Za-z0-9])""",
)
private val amountPart = Regex("""($amount)\s*([조억만천]?)""")
private val magnitude = mapOf(
    "조" to BigDecimal("1000000000000"),
    "억" to BigDecimal("100000000"),
    "만" to BigDecimal("10000"),
    "천" to BigDecimal("1000"),
)
private enum class AmountQualifier { APPROXIMATE, AT_MOST, AT_LEAST, LESS_THAN, MORE_THAN }
private val precedingQualifier = Regex("""(?<![\p{L}\p{N}])(최대|최소|적어도|약|대략)[\p{Zs}\t]*$""")
private val followingQualifier = Regex("""^[\p{Zs}\t]*(?:[을를][\p{Zs}\t]*)?(이상|이하|미만|초과|가량|안팎|정도|내외|넘게|넘으면|넘는|밑돌|웃돌)""")
private fun qualifier(word: String?): AmountQualifier? = when (word) {
    "최대", "이하" -> AmountQualifier.AT_MOST
    "최소", "적어도", "이상" -> AmountQualifier.AT_LEAST
    "미만", "밑돌" -> AmountQualifier.LESS_THAN
    "초과", "넘게", "넘으면", "넘는", "웃돌" -> AmountQualifier.MORE_THAN
    "약", "대략", "가량", "안팎", "정도", "내외" -> AmountQualifier.APPROXIMATE
    else -> null
}
private data class Figure(val value: BigDecimal, val unit: String, val qualifiers: Set<AmountQualifier>)

private val compactDateBoundary = Regex("""(?<=\d[년월])(?=\d)""")
private val calendarDate = Regex("""(?<![\d.])(?:(\d{4})년[ \t]*)?(\d{1,2})월(?:[ \t]*(\d{1,2})일(?!본))?""")

// Preserve date pairs alongside individual units. A March 8 and an April 7
// in the same report cannot corroborate a March 7 deadline.
private fun calendarFigures(text: String) = buildSet {
    for (match in calendarDate.findAll(text)) {
        val (y, m, d) = match.destructured
        val year = y.toIntOrNull()
        val month = m.toInt()
        val day = d.toIntOrNull()
        if (year != null) add(Figure((year * 100 + month).toBigDecimal(), "년월", emptySet()))
        if (day != null) {
            add(Figure((month * 100 + day).toBigDecimal(), "월일", emptySet()))
            if (year != null) add(Figure((year * 10000 + month * 100 + day).toBigDecimal(), "년월일", emptySet()))
        }
    }
}

private fun figures(text: String): Set<Figure> {
    val normalized = Normalizer.normalize(text, Normalizer.Form.NFKC).replace(compactDateBoundary, " ")
    return calendarFigures(normalized) + numericFigure.findAll(normalized).mapNotNull { match ->
        val (amountText, approximate, rawUnit) = match.destructured
        val unit = when (val compact = rawUnit.replace(" ", "").lowercase(Locale.ROOT)) {
            "%", "퍼센트" -> "%"
            "%p", "%포인트", "퍼센트포인트" -> "%p"
            "살" -> "세"
            else -> compact
        }
        // A coarse expression like 5%대 is not asserting an exact 5.0%.
        if (unit == "%" && normalized.getOrNull(match.range.last + 1) == '대') return@mapNotNull null
        val absolute = amountPart.findAll(amountText).fold(BigDecimal.ZERO) { total, part ->
            val value = part.groupValues[1].replace(",", "").toBigDecimal()
            total + value * (magnitude[part.groupValues[2]] ?: BigDecimal.ONE)
        }
        val signed = if (amountText.startsWith('-') || amountText.startsWith('−')) -absolute else absolute
        // 100명 이하 and 최대 100명 describe a ceiling, not a confirmed headcount.
        // Keep both dimensions in phrases like "최대 약 100명"; don't cross sentences.
        var before = normalized.substring(maxOf(0, match.range.first - 24), match.range.first)
        var after = normalized.substring(match.range.last + 1, minOf(normalized.length, match.range.last + 25))
        val qualifiers = buildSet {
            if (approximate == "여") add(AmountQualifier.APPROXIMATE)
            while (true) {
                val word = precedingQualifier.find(before) ?: break
                qualifier(word.groupValues[1])?.let(::add)
                before = before.substring(0, word.range.first)
            }
            while (true) {
                val word = followingQualifier.find(after) ?: break
                qualifier(word.groupValues[1])?.let(::add)
                after = after.substring(word.range.last + 1)
            }
        }
        Figure(signed.stripTrailingZeros(), unit, qualifiers)
    }.toSet()
}

/**
 * A second check of reported numbers, not a substitute for reporting.
 * A number must be attached to a fact with matching snippets from two outlets.
 * An omitted snippet means inconclusive, never that the figure is false.
 */
internal fun headlineHasUnconfirmedFigure(
    title: String,
    lead: String,
    facts: List<CitedFact>,
    articles: List<CollectedArticle>,
): Boolean = hasUnconfirmedFigure(listOf(title, lead), facts, articles)

internal fun hasUnconfirmedFigure(
    passages: List<String>,
    facts: List<CitedFact>,
    articles: List<CollectedArticle>,
): Boolean {
    val targets = passages.flatMapTo(mutableSetOf(), ::figures)
    if (targets.isEmpty()) return false
    val figuresByFact = facts.map { fact -> figures(fact.statement) to fact.sourceIndexes }
    val figuresByArticle = articles.map { figures("${it.title}\n${it.description}") }
    return targets.any { figure ->
        // Two different claims may happen to use the same number and unit.
        // Never pool their independent citations to corroborate either claim.
        val matchingFacts = figuresByFact.filter { (stated, _) -> figure in stated }
        // We cannot tell which of two same-valued facts the headline means.
        // Keep the caution if either one lacks sufficient cited evidence.
        matchingFacts.isEmpty() || matchingFacts.any { (_, indexes) ->
            indexes.asSequence()
                .filter { index -> figure in figuresByArticle.getOrNull(index).orEmpty() }
                .map { index -> newsSourceFamily(articles[index].originalUrl) }
                .distinct().take(2).count() < 2
        }
    }
}

private const val CAUTION_LIMIT = 600
private const val FIGURE_CAUTION = "일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요."
private const val MORE_DETAILS = "자세한 내용은 원문에서 확인해 주세요."
private val endOfSentence = Regex("""[.!?。！？](?=\s|$)""")

internal fun evidenceCaution(original: String?, figureNeedsReview: Boolean): String? {
    val note = original.orEmpty().trim()
    val required = if (figureNeedsReview) FIGURE_CAUTION else ""
    val detail = if (figureNeedsReview) note.removeSuffix(FIGURE_CAUTION).trim() else note
    val full = "$detail $required".trim()
    if (full.length <= CAUTION_LIMIT) return full.ifBlank { null }

    // Keep whole sentences. Cutting off a limit, exception or negation can invert the meaning.
    val suffix = "$MORE_DETAILS $required".trim()
    val available = CAUTION_LIMIT - suffix.length - 1
    val end = endOfSentence.findAll(detail).takeWhile { it.range.last < available }.lastOrNull()
    return if (end == null) suffix else "${detail.take(end.range.last + 1)} $suffix"
}
