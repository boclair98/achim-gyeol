package kr.briefly.integration

import com.sun.net.httpserver.HttpServer
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.service.ArticleClusterer
import kr.briefly.service.BriefingCoveragePolicy
import kr.briefly.service.NewsBriefingGenerator
import kr.briefly.service.QualityGate
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.transaction.support.TransactionOperations
import java.net.InetSocketAddress
import java.time.LocalDate

class ProviderRecoveryTest {
    private val date = LocalDate.of(2026, 12, 15)
    private fun generator(provider: NewsProvider) = NewsBriefingGenerator(
        listOf(provider), mock(AiSummarizer::class.java), null, ArticleClusterer(), QualityGate(),
        BriefingCoveragePolicy(1, 1), mock(BriefingEditionRepository::class.java), TransactionOperations.withoutTransaction(),
    )

    @Test
    fun `회차가 바뀌면 장애와 빈 피드를 다시 보고 정상 피드는 같은 보도일에 한 번만 읽는다`() {
        val calls = mutableMapOf<String, Int>()
        val feeds = listOf("available", "offline", "empty").map {
            OfficialFeed(it, "https://$it.example/rss", setOf("society"))
        }
        val news = generator(OfficialRssNewsClient(feeds) { url ->
            val provider = feeds.single { it.url == url }.publisher
            val count = calls.merge(provider, 1, Int::plus)
            when {
                provider == "offline" && count == 1 -> error("통신 실패")
                provider == "empty" && count == 1 -> "<rss><channel/></rss>"
                else -> """<rss><channel><item><title>재난 안전 $provider</title>
                    <link>/test</link><pubDate>202612141501</pubDate></item></channel></rss>"""
            }.toByteArray()
        })
        assertThat(news.generate(date, force = true).collectedArticles).isOne()
        assertThat(calls.values).containsOnly(1)
        assertThat(news.generate(date, force = true).collectedArticles).isEqualTo(3)
        assertThat(news.generate(date, force = true).collectedArticles).isEqualTo(3)
        assertThat(calls).isEqualTo(mapOf("available" to 1, "offline" to 2, "empty" to 2))
        assertThat(news.generate(date.plusDays(1), force = true).collectedArticles).isZero()
        assertThat(news.generate(date, force = true).collectedArticles).isEqualTo(3)
        assertThat(calls["available"]).isEqualTo(3)
    }

    @Test
    fun `결과가 없는 해외 분야도 다음 수집에서 다시 조회하고 한 회차에서만 공유한다`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val queries = java.util.concurrent.ConcurrentHashMap<String, Int>()
        server.createContext("/api/v2/stories") { exchange ->
            queries.merge(exchange.requestURI.rawQuery, 1, Int::plus)
            val body = """{"success":true,"data":[]}""".toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
        try {
            val provider = GdeltNewsClient("test", "http://127.0.0.1:${server.address.port}", 3, 0.45, 30)
            val news = generator(provider)
            news.generate(date, force = true)
            assertThat(queries.values).isNotEmpty().containsOnly(1)
            news.generate(date, force = true)
            assertThat(queries.values).containsOnly(2)
            val filters = queries.size
            val zone = java.time.ZoneId.of("Asia/Seoul")
            provider.searchForDate("금리", date.minusDays(1), zone, display = 5)
            provider.searchForDate("금융", date.minusDays(1), zone, display = 5)
            assertThat(queries).hasSize(filters + 1)
            assertThat(queries.values.count { it == 1 }).isOne()
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `목록이 끝나기 전 응답 한도를 넘으면 길이 헤더와 무관하게 해당 응답 전체를 제외한다`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val limit = 4 * 1024 * 1024
        val normal = """{"items":[]}""".toByteArray()
        server.createContext("/search/v1/news") { exchange ->
            val type = exchange.requestURI.rawQuery
            val length = if (type.contains("chunked")) 0L else if (type.contains("plain")) normal.size.toLong() else limit + 1L
            exchange.responseHeaders.set("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, length)
            exchange.responseBody.use { body ->
                // The reader can close as soon as it detects an overlong response.
                try {
                    body.write(normal)
                    if (!type.contains("plain")) body.write(ByteArray(limit + 1 - normal.size) { 32 })
                } catch (_: java.io.IOException) {
                    check(!type.contains("plain"))
                }
            }
        }
        server.start()
        try {
            val client = NaverNewsClient("local", "fixture", "http://127.0.0.1:${server.address.port}")
            for (name in listOf("fixed", "chunked")) {
                assertThatThrownBy { client.search(name) }.hasMessageContaining("4 MiB")
            }
            assertThat(client.search("plain")).isEmpty()
        } finally {
            server.stop(0)
        }
    }
}
