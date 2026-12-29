package kr.briefly.integration

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import org.springframework.web.util.HtmlUtils
import org.w3c.dom.Element
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.io.ByteArrayInputStream
import java.net.URI
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.ResolverStyle
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import javax.xml.parsers.DocumentBuilderFactory

private data class GdeltRequest(val date: LocalDate, val categories: String, val limit: Int)

@Component
@ConditionalOnExpression(
    "T(org.springframework.util.StringUtils).hasText('\${app.news.gdelt.api-key:}') && \${app.news.gdelt.enabled:true}",
)
class GdeltNewsClient(
    @Value("\${app.news.gdelt.api-key}") private val apiKey: String,
    @Value("\${app.news.gdelt.base-url:https://gdeltcloud.com}") baseUrl: String,
    @Value("\${app.news.gdelt.minimum-article-count:3}") private val minimumArticleCount: Int,
    @Value("\${app.news.gdelt.minimum-significance:0.45}") private val minimumSignificance: Double,
    @Value("\${app.news.gdelt.read-timeout-seconds:30}") readTimeoutSeconds: Long,
) : NewsProvider {
    private val mapper = jacksonObjectMapper()
    private val client = RestClient.builder()
        .baseUrl(baseUrl)
        .defaultHeader("Authorization", "Bearer $apiKey")
        .requestFactory(SimpleClientHttpRequestFactory().apply {
            setConnectTimeout(Duration.ofSeconds(10))
            setReadTimeout(Duration.ofSeconds(readTimeoutSeconds.coerceIn(10, 90)))
        })
        .build()
    private val cache = ConcurrentHashMap<GdeltRequest, List<CollectedArticle>>()

    override fun beginCollection(coverageDate: LocalDate) {
        cache.entries.removeIf { it.key.date != coverageDate || it.value.isEmpty() }
    }

    override fun search(query: String, display: Int, start: Int): List<CollectedArticle> {
        val zone = ZoneId.of("Asia/Seoul")
        return searchForDate(query, LocalDate.now(zone).minusDays(1), zone, display, start)
    }

    override fun searchForDate(
        query: String,
        coverageDate: LocalDate,
        zone: ZoneId,
        display: Int,
        start: Int,
    ): List<CollectedArticle> {
        if (start > 1) return emptyList()
        val categories = categoriesFor(query) ?: return emptyList()
        // Finance and economy use the same provider filter.
        val key = GdeltRequest(coverageDate, categories, display.coerceIn(1, 100))
        return try {
            cache.computeIfAbsent(key) { fetchImportantStories(it, zone) }
        } catch (failure: Exception) {
            // Keep one warning per profile without retrying for every search term.
            cache.putIfAbsent(key, emptyList())
            throw failure
        }
    }

    private fun fetchImportantStories(
        request: GdeltRequest,
        zone: ZoneId,
    ): List<CollectedArticle> {
        val coverageDate = request.date
        val response = client.get().uri {
            it.path("/api/v2/stories")
                .queryParam("date", coverageDate)
                .queryParam("category", request.categories)
                .queryParam("article_count_min", minimumArticleCount.coerceAtLeast(2))
                .queryParam("confidence_profile", "balanced")
                .queryParam("collapse_duplicates", true)
                .queryParam("sort", "significance")
                .queryParam("limit", request.limit)
                .build()
        }.readNewsBody()
        if (response.isEmpty()) return emptyList()
        val root = mapper.readTree(response)
        if (!root.path("success").asBoolean(false)) return emptyList()

        return root.path("data").flatMap { story ->
            val significance = story.path("metrics").path("significance").asDouble(0.0)
            val articleCount = story.path("metrics").path("article_count").asInt(0)
            if (significance < minimumSignificance.coerceIn(0.0, 1.0) || articleCount < minimumArticleCount) {
                return@flatMap emptyList()
            }
            val storyDate = runCatching { LocalDate.parse(story.path("story_date").asText().take(10)) }
                .getOrNull() ?: return@flatMap emptyList()
            if (storyDate != coverageDate) return@flatMap emptyList()
            val storyTitle = story.path("title").asText().trim()
            if (storyTitle.isBlank()) return@flatMap emptyList()
            val geo = story.path("geo").path("country").asText().trim()
            val category = story.path("category").asText().trim()
            val linkedEvents = story.path("linked_events").mapNotNull { it.path("title").asText().trim().takeIf(String::isNotBlank) }
                .take(3)
                .joinToString("; ")
            val descriptionPrefix = buildString {
                append(storyTitle)
                if (geo.isNotBlank()) append(" | 발생 지역: ").append(geo)
                if (category.isNotBlank()) append(" | 분류: ").append(category)
                if (linkedEvents.isNotBlank()) append(" | 연결 사건: ").append(linkedEvents)
                append(" | [수집 메타데이터] 여러 매체 보도 ").append(articleCount)
                append("건, GDELT 중요도 ").append(String.format("%.2f", significance))
            }
            val publishedAt = coverageDate.atTime(12, 0).atZone(zone).toOffsetDateTime()
            story.path("top_articles")
                .mapNotNull { article ->
                    val url = article.path("url").asText().trim()
                    val domain = article.path("domain").asText().trim().ifBlank { publisherFrom(url) }
                    val articleTitle = article.path("title").asText().trim()
                    val imageUrl = sequenceOf(
                        article.path("image_url").asText(), article.path("image").asText(),
                        story.path("image_url").asText(), story.path("social_image").asText(),
                    ).map { it.trim() }.firstOrNull { it.isNotBlank() }
                    if (url.isBlank() || articleTitle.isBlank()) null else CollectedArticle(
                        title = storyTitle,
                        description = "$descriptionPrefix | 개별 보도 제목: $articleTitle",
                        originalUrl = url,
                        publishedAt = publishedAt,
                        publisher = domain,
                        editorialPriority = (significance * 100).toInt().coerceIn(0, 100),
                        imageUrl = imageUrl,
                    )
                }
                .distinctBy { publisherFrom(it.originalUrl) }
                .take(6)
                .takeIf { it.size >= 3 }
                .orEmpty()
        }.distinctBy(CollectedArticle::originalUrl)
    }

    private fun categoriesFor(query: String): String? = when {
        listOf("국제", "외교", "안보", "미국", "중국", "일본", "유럽", "전쟁", "휴전", "제재", "정상회담", "선거", "중동", "우크라이나", "러시아", "국제기구", "기후 협약", "북한", "한반도", "아시아", "태평양")
            .any(query::contains) ->
            "POLITICAL,ECONOMIC,CORPORATE,TECHNOLOGY,INFRASTRUCTURE,ENVIRONMENT,HEALTH,INFORMATION," +
                "Battles,Protests,Riots,Explosions/Remote violence,Violence against civilians,Strategic developments"
        listOf(
            "금융", "금융위원회", "금융감독원", "한국은행", "은행", "대출", "가계부채", "증시", "환율", "보험", "연금",
            "가상자산", "코인", "ETF", "공모주", "배당", "채권", "개인신용", "부동산PF", "금융시장", "금리", "물가",
            "부동산", "기업", "실적", "수출", "고용", "소비", "스타트업", "투자", "인수", "제조업", "무역",
            "관세", "공급망", "자동차", "조선", "반도체",
        ).any(query::contains) -> "ECONOMIC,CORPORATE"
        listOf("AI", "인공지능", "반도체", "배터리", "보안", "해킹", "과학", "우주", "바이오", "플랫폼", "모빌리티", "로봇", "양자컴퓨팅", "생성형", "클라우드", "데이터센터", "통신", "5G", "6G", "디지털 전환")
            .any(query::contains) -> "TECHNOLOGY,INFORMATION,INFRASTRUCTURE"
        listOf("사건", "사고", "재난", "법원", "수사", "의료", "보건", "교육", "노동", "교통", "안전", "저출생", "고령화", "인구", "소비자", "생활법률", "장애인", "돌봄", "임대차", "지역사회")
            .any(query::contains) ->
            "CRIME,HEALTH,DEMOGRAPHIC,INFRASTRUCTURE,ENVIRONMENT,Violence against civilians,Protests"
        listOf("날씨", "식품", "리콜", "건강", "질병", "주거", "요금", "환경", "기후", "여행", "재난 안전", "시험", "자격증", "커리어", "워라밸", "육아", "반려동물", "식음료", "생활용품")
            .any(query::contains) -> "HEALTH,ENVIRONMENT,INFRASTRUCTURE,DEMOGRAPHIC"
        listOf("프로야구", "축구", "농구", "배구", "국가대표", "올림픽", "월드컵", "스포츠", "경기 결과", "이적", "부상", "테니스", "골프", "격투기", "기록", "우승", "결승", "프로스포츠", "메달")
            .any(query::contains) -> "SPORTS"
        listOf("LCK", "e스포츠", "리그오브레전드", "발로란트", "오버워치", "PUBG", "배틀그라운드", "MSI", "월즈", "게임 업데이트", "패치", "스트리머")
            .any(query::contains) -> "SPORTS,TECHNOLOGY"
        listOf("영화", "드라마", "음악", "공연", "출판", "전시", "방송", "콘텐츠", "문화재", "웹툰", "애니", "패션", "유명인", "K팝", "저작권", "글로벌 투어")
            .any(query::contains) -> "ENTERTAINMENT,CULTURE"
        listOf("정부", "정책", "국회", "법안", "복지", "대통령", "국무회의", "세제", "예산", "지방자치", "행정", "공공기관", "청년", "연금", "규제")
            .any(query::contains) -> "POLITICAL,ECONOMIC,DEMOGRAPHIC"
        else -> null
    }

    private fun publisherFrom(url: String): String = runCatching {
        URI(url).host?.lowercase()?.removePrefix("www.")
    }.getOrNull().orEmpty().ifBlank { "해외 원문" }
}

internal data class OfficialFeed(
    val publisher: String,
    val url: String,
    val profiles: Set<String>,
    val matchTopic: Boolean = true,
)

internal val officialFeeds = listOf(
    OfficialFeed("한국은행", "https://www.bok.or.kr/portal/bbs/B0000552/news.rss?menuNo=200690", setOf("economy", "finance")),
    OfficialFeed("국가데이터처", "https://mods.go.kr/menu.es?mid=a10301010000&act=rss", setOf("economy", "finance", "society")),
    OfficialFeed("질병관리청", "https://www.kdca.go.kr/kdcaBbs/kdca/41/rssList.do?row=50", setOf("society", "life", "tech")),
    OfficialFeed("행정안전부", "https://www.mois.go.kr/gpms/view/jsp/rss/rss.jsp?ctxCd=1012", setOf("policy", "society", "life", "tech")),
    OfficialFeed("보건복지부", "https://www.mohw.go.kr/rss/board.es?mid=a10503000000&bid=0027", setOf("policy", "society", "life", "tech")),
    OfficialFeed("문화체육관광부", "https://www.mcst.go.kr/common/rss/press.jsp", setOf("culture", "sports", "esports")),
)

private fun rssFetcher(readTimeoutSeconds: Long): (String) -> ByteArray {
    val client = RestClient.builder()
        .requestFactory(SimpleClientHttpRequestFactory().apply {
            setConnectTimeout(Duration.ofSeconds(10))
            setReadTimeout(Duration.ofSeconds(readTimeoutSeconds.coerceIn(10, 60)))
        })
        .build()
    // Some XML endpoints omit the HTTP charset. Let the XML parser apply
    // the declaration (or the XML default) instead of a Latin-1 text fallback.
    return { url -> client.get().uri(URI(url)).readNewsBody() }
}

/**
 * 기관별 RSS 주소는 운영 환경에서 추가할 수 있도록 열어 둔다.
 * 형식: publisher|url|profile1,profile2;publisher|url|profile3
 * 예: 통계청|https://example.go.kr/rss|society,policy
 */
private fun parseExtraFeeds(raw: String): List<OfficialFeed> = raw
    .split(';')
    .mapNotNull { entry ->
        val parts = entry.trim().split('|', limit = 3)
        if (parts.size != 3) return@mapNotNull null
        val publisher = parts[0].trim()
        val url = parts[1].trim()
        val profiles = parts[2].split(',').map(String::trim).filter(String::isNotBlank).toSet()
        if (publisher.isBlank() || url.isBlank() || profiles.isEmpty() || !url.startsWith("https://")) null
        else OfficialFeed(publisher, url, profiles, matchTopic = false)
    }

@Component
@ConditionalOnProperty(name = ["app.news.official-rss.enabled"], havingValue = "true", matchIfMissing = true)
class OfficialRssNewsClient internal constructor(
    private val feeds: List<OfficialFeed>,
    private val fetch: (String) -> ByteArray,
) : NewsProvider {
    @Autowired
    constructor(
        @Value("\${app.news.official-rss.read-timeout-seconds:20}") readTimeoutSeconds: Long,
        @Value("\${app.news.official-rss.extra-feeds:}") extraFeeds: String,
    ) : this(officialFeeds + parseExtraFeeds(extraFeeds), rssFetcher(readTimeoutSeconds))

    private val log = LoggerFactory.getLogger(javaClass)
    private val cache = ConcurrentHashMap<Pair<LocalDate, OfficialFeed>, List<CollectedArticle>>()

    override fun beginCollection(coverageDate: LocalDate) {
        // A failed agency should not invalidate other agencies' usable reports.
        cache.entries.removeIf { it.key.first != coverageDate || it.value.isEmpty() }
    }

    override fun search(query: String, display: Int, start: Int): List<CollectedArticle> {
        val zone = ZoneId.of("Asia/Seoul")
        return searchForDate(query, LocalDate.now(zone).minusDays(1), zone, display, start)
    }

    override fun searchForDate(
        query: String,
        coverageDate: LocalDate,
        zone: ZoneId,
        display: Int,
        start: Int,
    ): List<CollectedArticle> {
        if (start > 1) return emptyList()
        val profile = profileFor(query) ?: return emptyList()
        val terms = query.split(' ').filter { it.length >= 2 }
        val matches = feeds.filter { profile in it.profiles }
            .map { feed ->
                val articles = cache.computeIfAbsent(coverageDate to feed) { fetchFeed(feed, coverageDate, zone) }
                // A ministry publishes on many subjects. Never offer its entire feed
                // to every query. Explicitly configured feeds keep their profile contract.
                articles.filter { article ->
                    !feed.matchTopic || terms.any { term ->
                        article.title.contains(term, ignoreCase = true) || article.description.contains(term, ignoreCase = true)
                    }
                }
            }
        // Reserve a turn for each matching feed before truncating a long list.
        return (0 until (matches.maxOfOrNull { it.size } ?: 0)).asSequence()
            .flatMap { index -> matches.mapNotNull { it.getOrNull(index) } }
            .distinctBy(CollectedArticle::originalUrl)
            .take(display.coerceIn(1, 100))
            .toList()
    }

    private fun fetchFeed(feed: OfficialFeed, coverageDate: LocalDate, zone: ZoneId): List<CollectedArticle> = runCatching {
        val xml = fetch(feed.url)
        if (xml.isEmpty()) return emptyList()
        val factory = DocumentBuilderFactory.newInstance().apply {
            isNamespaceAware = true
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            setFeature("http://xml.org/sax/features/external-general-entities", false)
            setFeature("http://xml.org/sax/features/external-parameter-entities", false)
            setAttribute("http://javax.xml.XMLConstants/property/accessExternalDTD", "")
            setAttribute("http://javax.xml.XMLConstants/property/accessExternalSchema", "")
        }
        val document = factory.newDocumentBuilder().parse(ByteArrayInputStream(xml))
        val items = document.getElementsByTagName("item")
        (0 until items.length).mapNotNull { index ->
            val item = items.item(index) as? Element ?: return@mapNotNull null
            val publishedAt = parsePublishedAt(item.childText("pubDate").ifBlank { item.childText("date") }, zone)
                ?: return@mapNotNull null
            if (publishedAt.atZoneSameInstant(zone).toLocalDate() != coverageDate) return@mapNotNull null
            val url = articleLink(feed.url, item.childText("link")) ?: return@mapNotNull null
            val title = item.childText("title").cleanHtml()
            if (title.isBlank()) return@mapNotNull null
            CollectedArticle(
                title = title,
                description = item.articleEvidence(title),
                originalUrl = url,
                publishedAt = publishedAt,
                publisher = feed.publisher,
                editorialPriority = 95,
                imageUrl = item.representativeImageUrl(feed.url),
            )
        }
    }.getOrElse { cause ->
        log.warn("Official feed unavailable: publisher={}, error={}", feed.publisher, cause.javaClass.simpleName)
        emptyList()
    }

    // The feed publisher and priority are also attached to the returned article.
    // A missing link must not resolve to the feed itself or confer that trust on another site.
    private fun articleLink(feedUrl: String, raw: String): String? = runCatching {
        val reference = raw.trim()
        if (reference.isEmpty() || reference.startsWith('#')) return null
        val origin = URI(feedUrl)
        val link = origin.resolve(reference)
        val host = link.host?.lowercase()?.removePrefix("www.") ?: return null
        if (link.rawUserInfo != null || link.scheme !in setOf("http", "https") || link == origin ||
            host != origin.host.lowercase().removePrefix("www.")) return null
        // The ministry's RSS still emits HTTP, but these articles have an HTTPS endpoint.
        if (host == "mcst.go.kr") link.toString().replaceFirst("http://", "https://") else link.toString()
    }.getOrNull()

    private fun profileFor(query: String): String? = when {
        listOf("e스포츠", "리그오브레전드", "MSI").any(query::contains) -> "esports"
        listOf("스포츠", "선수단", "국가대표", "월드컵", "국제대회", "프로야구", "축구", "프로농구", "프로배구", "테니스")
            .any(query::contains) -> "sports"
        listOf("영화", "음악", "출판", "방송", "문화", "웹툰", "문학", "공연", "미술관", "관광")
            .any(query::contains) -> "culture"
        listOf("인공지능", "공공데이터", "개인정보", "임상시험").any(query::contains) -> "tech"
        listOf("응급", "1인가구", "경찰", "재난 안전", "저출생", "고령화", "공공병원", "인권", "산업재해", "장애인", "돌봄", "지역소멸", "소방")
            .any(query::contains) -> "society"
        listOf("대피", "경보", "기상특보", "단수", "피해구제", "예방접종", "대중교통")
            .any(query::contains) -> "life"
        listOf("금융", "퇴직연금", "한국은행", "은행", "대출", "가계부채", "증시", "환율")
            .any(query::contains) -> "finance"
        listOf("금리", "물가", "환율", "증시", "금융", "부동산", "가계대출", "기업", "실적", "수출", "고용", "소비")
            .any(query::contains) -> "economy"
        listOf("의료", "보건", "건강", "질병", "감염", "식품", "리콜")
            .any(query::contains) -> if (query.contains("건강") || query.contains("질병") || query.contains("식품")) "life" else "society"
        listOf("정부", "정책", "국회", "법안", "복지", "노동", "주거", "교육", "대통령", "국무회의")
            .any(query::contains) -> "policy"
        else -> null
    }

    private val koreanRss = DateTimeFormatter.ofPattern("EEE, d M'월' uuuu HH:mm:ss 'KST'", Locale.KOREAN)
        .withResolverStyle(ResolverStyle.STRICT)
    private val compactRss = DateTimeFormatter.ofPattern("uuuuMMddHHmm").withResolverStyle(ResolverStyle.STRICT)

    private fun parsePublishedAt(value: String, zone: ZoneId): OffsetDateTime? {
        val raw = value.trim()
        if (raw.isEmpty()) return null
        // A partial or malformed timestamp isn't evidence of a noon publication.
        return runCatching {
            when {
                raw.endsWith(" KST") && raw.contains('월') ->
                    LocalDateTime.parse(raw, koreanRss).atOffset(ZoneOffset.ofHours(9))
                raw.contains(',') -> ZonedDateTime.parse(
                    raw.replace(" KST", " +0900"), DateTimeFormatter.RFC_1123_DATE_TIME,
                ).toOffsetDateTime()
                raw.length == 12 && raw.all(Char::isDigit) ->
                    LocalDateTime.parse(raw, compactRss).atZone(zone).toOffsetDateTime()
                raw.getOrNull(10) == ' ' -> LocalDateTime.parse(raw.replace(' ', 'T')).atZone(zone).toOffsetDateTime()
                else -> OffsetDateTime.parse(raw)
            }
        }.getOrNull()
    }

    // Use only text already supplied by this feed. Do not fetch the article,
    // linked media or external HTML resources as a side effect of selection.
    private val hiddenBlocks = Regex("""(?is)<(script|style|noscript)\b[^>]*>.*?</\1\s*>""")
    private val sentenceEnd = Regex("""[.!?。！？][”’"']?(?=\s|$)""")

    private fun Element.articleEvidence(title: String): String = (0 until childNodes.length).asSequence()
        .mapNotNull { childNodes.item(it) as? Element }
        .filter { node ->
            node.localName == "description" || node.localName == "summary" ||
                (node.localName == "encoded" && node.namespaceURI == "http://purl.org/rss/1.0/modules/content/")
        }
        .map { it.textContent.cleanHtml() }
        .filterNot { it == "EMPTY_CLOB()" || it == title }
        .mapNotNull { passage ->
            if (passage.length <= 1400) passage else {
                // Never turn a long exception or negation into a bare assertion.
                sentenceEnd.findAll(passage).takeWhile { it.range.last < 1400 }.lastOrNull()
                    ?.let { passage.take(it.range.last + 1) }
            }
        }
        .maxByOrNull(String::length).orEmpty()

    private fun Element.childText(localName: String): String = childTexts(localName).firstOrNull().orEmpty()

    private fun Element.childTexts(localName: String): List<String> = (0 until childNodes.length).mapNotNull { index ->
        childNodes.item(index).takeIf { it.localName == localName || it.nodeName.substringAfter(':') == localName }?.textContent
    }

    private fun Element.representativeImageUrl(feedUrl: String): String? {
        val mediaCandidates = listOf("content", "thumbnail").flatMap { localName ->
            val nodes = getElementsByTagNameNS("*", localName)
            (0 until nodes.length).mapNotNull { index ->
                (nodes.item(index) as? Element)?.getAttribute("url")?.trim()?.takeIf(String::isNotBlank)
            }
        }
        val enclosures = getElementsByTagName("enclosure")
        val enclosureCandidates = (0 until enclosures.length).mapNotNull { index ->
            val enclosure = enclosures.item(index) as? Element ?: return@mapNotNull null
            val type = enclosure.getAttribute("type").lowercase()
            enclosure.getAttribute("url").trim().takeIf { it.isNotBlank() && type.startsWith("image/") }
        }
        return (mediaCandidates + enclosureCandidates).firstNotNullOfOrNull { candidate ->
            runCatching { URI(feedUrl).resolve(candidate).toString() }.getOrNull()
        }
    }

    private fun String.cleanHtml(): String = HtmlUtils.htmlUnescape(
        HtmlUtils.htmlUnescape(this).replace(hiddenBlocks, " ").replace(Regex("<[^>]+>"), " "),
    )
        .replace(Regex("\\s+"), " ")
        .trim()
}

