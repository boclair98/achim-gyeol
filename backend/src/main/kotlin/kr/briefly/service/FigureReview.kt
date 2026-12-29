package kr.briefly.service

import kr.briefly.domain.NewsStory

// Stored checks refer to a draft, including fields the editor may have
// replaced. Associate only named body positions with the reader's text.
internal data class FigureReview(val note: String, val bySentence: Map<Int, List<String>>)

private const val checkedField = """(?:제목|첫 문장|본문 \d+번째 문장|요약|쉬운 설명|배경|영향|다음 확인 사항)\([^()]+\)"""
private val draftChecks = Regex("""(?:^| )((?:$checkedField, )*$checkedField)(?: 외 (\d+)곳)?$""")
private val condition = Regex("""(?:약|최대|최소|미만|초과)(?: (?:약|최대|최소|미만|초과))*""")
private val datePart = Regex("""(?:\d{4}년|\d{1,2}[월일])""")
private val zeroPadding = Regex("""(?<!\d)0(?=\d[월일])""")
private val won = Regex("""([+-]?\d{5,})원""")

// No rounding. A single won above a threshold must remain visible.
private fun readingValue(raw: String): String {
    val amount = won.matchEntire(raw)?.groupValues?.get(1)
        ?: return zeroPadding.replace(raw, "")
    val digits = amount.removePrefix("+").removePrefix("-")
    val scale = when {
        digits.endsWith("000000000000") -> 12
        digits.endsWith("00000000") -> 8
        digits.endsWith("0000") && digits.length <= 8 -> 4
        else -> 0
    }
    val unit = when (scale) {
        12 -> "조 원"
        8 -> "억 원"
        4 -> "만 원"
        else -> "원"
    }
    val sign = amount.dropLast(digits.length)
    return sign + digits.dropLast(scale).reversed().chunked(3).joinToString(",").reversed() + unit
}

private fun reviewValues(raw: String): List<String> {
    val labels = mutableListOf<String>()
    for (part in raw.split(" · ")) {
        if (labels.isEmpty() || !condition.matches(part)) {
            labels += readingValue(part)
            continue
        }
        var value = labels.removeLast()
        for (word in part.split(' ')) value = when (word) {
            "미만", "초과" -> "$value $word"
            else -> "$word $value"
        }
        labels += value
    }
    return labels.distinct()
}

// The checker deliberately records the whole date and its parts. Shrink
// the presentation only within the same passage. Never pair separate dates.
private fun dateFragments(label: String): Set<String> {
    val parts = label.split(" ")
    if (parts.size < 2 || !parts.all(datePart::matches)) return emptySet()
    return buildSet {
        addAll(parts)
        if (parts.size == 3) {
            add(parts.take(2).joinToString(" "))
            add(parts.takeLast(2).joinToString(" "))
        }
    }
}

internal fun NewsStory.figureReview(): FigureReview? {
    val note = uncertainty.orEmpty().trim()
    if (!note.endsWith(FIGURE_DETAIL_SUFFIX)) return null
    val original = note.removeSuffix(FIGURE_DETAIL_SUFFIX)
    val checks = draftChecks.find(original) ?: return null
    val body = mutableMapOf<Int, List<String>>()
    val displayed = linkedSetOf<String>()
    val draft = linkedSetOf<String>()
    for (field in checks.groupValues[1].split(", ")) {
        val name = field.substringBefore('(')
        val values = reviewValues(field.substringAfter('(').dropLast(1))
        val nested = values.flatMapTo(mutableSetOf(), ::dateFragments)
        val labels = values.filterNot(nested::contains)
        if (name == "제목" || name == "첫 문장") draft.addAll(labels) else displayed.addAll(labels)
        if (name.startsWith("본문 ")) {
            val index = name.substringAfter("본문 ").substringBefore("번째").toIntOrNull() ?: continue
            body[index] = labels
        }
    }
    // A shorter date in the discarded headline may repeat a fuller body date.
    val fragments = (displayed + draft).flatMapTo(mutableSetOf(), ::dateFragments)
    val labels = (displayed + draft.filterNot(fragments::contains)).joinToString(", ") { "‘$it’" }
    if (labels.isEmpty()) return null
    val detail = "두 매체의 기사 제목과 요약만으로는 ${labels}의 값과 조건을 모두 확인하지 못했습니다."
    val more = checks.groupValues[2].takeIf(String::isNotEmpty)?.let { "이 밖에 ${it}곳도 확인이 필요합니다." }
    val reason = listOfNotNull(original.take(checks.range.first).trim(), detail, more).filter(String::isNotBlank)
    return FigureReview(reason.joinToString(" "), body)
}
