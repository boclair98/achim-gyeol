package kr.briefly.integration

import kr.briefly.domain.Category
import kr.briefly.service.ArticleClusterer
import kr.briefly.service.collectionAgenda
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneId

class OfficialRssNewsClientTest {
    private val date = LocalDate.of(2026, 12, 14)
    private val zone = ZoneId.of("Asia/Seoul")

    private fun item(title: String, timestamp: String, url: String, description: String = "") = """
        <item>
          <title><![CDATA[$title]]></title><link><![CDATA[$url]]></link>
          <pubDate>$timestamp</pubDate><description><![CDATA[$description]]></description>
        </item>
    """.trimIndent()

    private fun rss(vararg items: String) = "<rss><channel>${items.joinToString("")}</channel></rss>".toByteArray()

    @Test
    fun `추가 호출 없이 완결된 본문을 고르고 긴 예외 문장은 중간에서 자르지 않는다`() {
        val feed = OfficialFeed("기관", "https://agency.example/rss", setOf("society"))
        val opening = "주말에도 응급실이 문을 연다. 평일과 달리 예약이 필요하지 않다."
        val short = "야간 진료는 기존과 같다."
        val tail = "검토 중인 대상은 ".repeat(160) + "포함하지 않는다."
        fun entry(id: String, content: String) = item("지역 응급 진료", "202612141501", "/$id", short)
            .replace("</item>", "$content</item>")
        var calls = 0
        val client = OfficialRssNewsClient(listOf(feed)) {
            calls++
            rss(
                entry("body", """<content:encoded xmlns:content="http://purl.org/rss/1.0/modules/content/"><![CDATA[
                    <script>가짜 보도</script><p>$opening</p><p>$tail</p>]]></content:encoded>"""),
                entry("alternative", "<summary>$opening</summary>"),
                entry("incomplete", "<description>$tail</description>"),
                entry("unrelated", """<other:encoded xmlns:other="urn:other">$opening</other:encoded>"""),
            )
        }
        val rows = client.searchForDate("지역 응급 진료", date, zone)
        assertThat(calls).isOne()
        assertThat(rows.associate { it.originalUrl.substringAfterLast('/') to it.description }).isEqualTo(
            mapOf("body" to opening, "alternative" to opening, "incomplete" to short, "unrelated" to short),
        )
    }

    @Test
    fun `기본 피드 여섯 곳을 날짜당 한 번만 읽고 기관마다 다른 시각과 본문 표기를 정리한다`() {
        val calls = mutableListOf<String>()
        val client = OfficialRssNewsClient(officialFeeds) { url ->
            calls.add(url)
            when {
                "mods.go.kr" in url -> rss(item("퇴직연금 통계", "202612141501", "/board.es?bid=43&list_no=92"))
                "kdcaBbs" in url -> rss(item("감염병 예방접종 변경", "2026-12-14 12:00:00.0", "/bbs/kdca/41/91",
                    "&lt;p class=&#034;heading&#034;&gt;방문 전 보건소&amp;middot;병원 예약&lt;/p&gt;"))
                "mcst.go.kr" in url -> rss(item("지역관광 계획", "Mon, 14 Dec 2026 10:12:53 KST",
                    "http://www.mcst.go.kr/web/press.jsp?seq=12", "EMPTY_CLOB()"))
                "mois.go.kr" in url -> rss(
                    item("재난 안전 대책", "월, 14 12월 2026 08:00:00 KST", "/press/1"),
                    item("재난 안전 점검", "MON, 14 DEC 2026 06:00:00 KST", "/press/2"),
                )
                "bok.or.kr" in url -> rss(item("한국은행 금리", "Mon, 14 Dec 2026 13:22:00 +0900", "/news"))
                "mohw.go.kr" in url -> rss(item("지역 응급의료 확대", "Sun, 13 Dec 2026 15:00:00 GMT", "/news"))
                else -> error("예상하지 않은 기본 피드")
            }
        }
        val byDesk = collectionAgenda.mapValues { (_, queries) ->
            queries.flatMap { client.searchForDate(it, date, zone) }.distinctBy(CollectedArticle::originalUrl)
        }
        assertThat(calls).hasSize(6).doesNotHaveDuplicates()
        val stories = byDesk.values.flatten().distinctBy(CollectedArticle::originalUrl)
        assertThat(stories).hasSize(7)
        assertThat(stories).allSatisfy { assertThat(it.publishedAt.atZoneSameInstant(zone).toLocalDate()).isEqualTo(date) }
        assertThat(stories.single { it.publisher == "국가데이터처" }.publishedAt.toString()).isEqualTo("2026-12-14T15:01+09:00")
        val health = stories.single { it.publisher == "질병관리청" }
        assertThat(health.originalUrl).isEqualTo("https://www.kdca.go.kr/bbs/kdca/41/91")
        assertThat(health.description).isEqualTo("방문 전 보건소·병원 예약")
        val tourism = byDesk.getValue(Category.CULTURE).single()
        assertThat(tourism.description).isEmpty()
        assertThat(tourism.originalUrl).isEqualTo("https://www.mcst.go.kr/web/press.jsp?seq=12")
        assertThat(byDesk.getValue(Category.SPORTS)).isEmpty()
        assertThat(client.searchForDate("한국은행 금리", date, zone, start = 101)).isEmpty()
        assertThat(calls).hasSize(6)
    }

    @Test
    fun `날짜만 있거나 시각이 깨진 자료와 다른 날짜 및 잘못된 출처를 채택하지 않는다`() {
        val feed = OfficialFeed("기관", "https://agency.example/rss", setOf("society"))
        fun report(time: String, link: String) = item("재난 안전", time, link)
        val time = "2026-12-14T14:59:59Z"
        val client = OfficialRssNewsClient(listOf(feed)) {
            rss(
                report("2026-12-14", "/date-only"), report("2026-12-14 25:00:00", "/bad-hour"),
                report("발표 2026-12-14 시각 미정", "/not-a-date"), report("2026-12-14T15:00:00Z", "/next-day"),
                report("2026-12-13T14:59:59Z", "/previous-day"), report(time, ""), report(time, "#top"),
                report(time, "mailto:no-reply@example.org"), report(time, "https://other.example/article"),
                report(time, "https://somebody@agency.example/link"), report(time, "https://agency.example/rss"),
                report(time, "/published"),
            )
        }
        val articles = client.searchForDate("재난 안전", date, zone)
        assertThat(articles.map(CollectedArticle::originalUrl)).containsExactly("https://agency.example/published")
    }

    @Test
    fun `한 기관이 실패해도 다른 기관의 같은 주제부터 차례로 제공하고 실제 기사와 묶는다`() {
        val inputs = listOf("down", "one", "two").map { OfficialFeed(it, "https://$it.example/rss", setOf("society")) }
        val time = "2026-12-14 12:00:00"
        val title = "지역 응급의료 이송 기준 변경"
        val client = OfficialRssNewsClient(inputs) { url ->
            if ("down" in url) error("응답 없음")
            rss(
                item("해외 미술품 전시", time, "/art"),
                item(title, time, "/new"),
                item("지역 응급의료 지원", time, "/second"),
            )
        }
        val candidates = client.searchForDate("지역 응급의료", date, zone, display = 2)
        assertThat(candidates.map(CollectedArticle::publisher)).containsExactly("one", "two")
        assertThat(candidates.map(CollectedArticle::title)).containsOnly(title)
        val official = candidates.first()
        val clusterer = ArticleClusterer()
        assertThat(clusterer.cluster(Category.SOCIETY, listOf(official))).isEmpty()
        val paper = official.copy(originalUrl = "https://daily.example/article", publisher = "일간지", editorialPriority = 0)
        assertThat(clusterer.cluster(Category.SOCIETY, listOf(official, paper))).hasSize(1)
    }
}
