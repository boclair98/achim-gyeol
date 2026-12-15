package kr.briefly.service

import kr.briefly.domain.Category
import kr.briefly.integration.CollectedArticle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class CollectionAgendaTest {
    private fun reports(title: String, hostB: String = "b.example") = listOf("a.example", hostB)
        .mapIndexed { n, host -> CollectedArticle(title, title, "https://$host/event/$n",
            OffsetDateTime.parse("2026-12-03T14:00:00+09:00"), host) }

    @Test
    fun `same collection envelope offers each existing desk without adding search calls`() {
        assertThat(collectionAgenda.keys).containsExactlyInAnyOrderElementsOf(Category.entries)
        assertThat(collectionAgenda.values.flatten()).hasSize(100).doesNotHaveDuplicates()
        assertThat(collectionAgenda.getValue(Category.SOCIETY)).contains("학교 교육과정", "지역 응급의료", "농어촌 지역소멸")
        assertThat(collectionAgenda.getValue(Category.TECH)).contains("기초과학 연구")
        assertThat(collectionAgenda.getValue(Category.LIFE)).contains("생태계 멸종위기")
        assertThat(collectionAgenda.getValue(Category.CULTURE)).contains("문화유산 발굴")
    }

    @Test
    fun `two independent subject headlines resolve a tied search desk but do not outweigh stronger evidence`() {
        val hospital = reports("지역 응급 이송 기준 변경")
        val nonspecific = ArticleCluster(Category.POLICY, hospital, 300)
        val health = ArticleCluster(Category.SOCIETY, hospital, 300)
        assertThat(rankedCollectionClusters(listOf(nonspecific, health))).containsExactly(health, nonspecific)
        assertThat(rankedCollectionClusters(listOf(health, nonspecific.copy(rank = 350))).first().category)
            .isEqualTo(Category.POLICY)

        val repeats = reports("지역 응급 이송 기준 변경", hostB = "m.a.example")
        val original = nonspecific.copy(articles = repeats)
        assertThat(rankedCollectionClusters(listOf(original, health.copy(articles = repeats))).first()).isEqualTo(original)
    }

    @Test
    fun `incomplete budget round goes to strong evidence not a fixed political desk and exact ties rotate`() {
        val options = listOf(
            ArticleCluster(Category.POLICY, emptyList(), 340), ArticleCluster(Category.TECH, emptyList(), 610),
            ArticleCluster(Category.SOCIETY, emptyList(), 510),
        )
        assertThat(selectBalancedAiCandidates(options, 2, 2).map { it.category })
            .containsExactly(Category.TECH, Category.SOCIETY)
        val tied = options.map { it.copy(rank = 450) }
        val withLowerRanks = tied + ArticleCluster(Category.ECONOMY, emptyList(), 200)
        val winners = (0 until 9).map { rotation ->
            selectBalancedAiCandidates(withLowerRanks, 1, 1, tieRotation = rotation).single().category
        }
        assertThat(winners.groupingBy { it }.eachCount())
            .isEqualTo(mapOf(Category.POLICY to 3, Category.SOCIETY to 3, Category.TECH to 3))
        assertThat(selectBalancedAiCandidates(tied, 1, 1, tieRotation = 4))
            .isEqualTo(selectBalancedAiCandidates(tied.reversed(), 1, 1, tieRotation = 4))
    }

    @Test
    fun `two outlets can qualify a local service science or environment event without political or market terms`() {
        val clusterer = ArticleClusterer()
        for ((category, title) in listOf(Category.SOCIETY to "소아 응급 이송 체계 변경", Category.TECH to "외계행성 대기 관측 성공",
            Category.LIFE to "멸종위기 서식지 복원", Category.CULTURE to "조선 문화유산 발굴")) {
            assertThat(clusterer.cluster(category, reports(title))).hasSize(1)
            assertThat(clusterer.cluster(category, reports(title).take(1))).isEmpty()
        }
    }

    @Test
    fun `서로 다른 매체가 먼저 한 번씩 나오고 남은 자리는 매체 내 순서를 지켜 채운다`() {
        val paper = reports("공공데이터 개인정보 보호 조치").first()
        val first = paper.copy(originalUrl = "https://news.paper.co.kr/a?no=511")
        val second = paper.copy(originalUrl = "https://m.paper.co.kr/b")
        val third = paper.copy(originalUrl = "https://news.paper.co.kr/c")
        val other = paper.copy(originalUrl = "https://daily.example/post/1")
        val last = paper.copy(originalUrl = "https://stream.example/post/2")
        val articles = listOf(first, second, third, first.copy(originalUrl = first.originalUrl + "&utm_source=t"), other, last)
        val diversified = diversifyNewsOutlets(articles)
        assertThat(diversified).containsExactly(first, other, last, second, third)
        val selection = selectBalancedCoverageArticles(listOf(diversified), maxTotal = 3)
        assertThat(selection).containsExactly(first, other, last)
        assertThat(ArticleClusterer().cluster(Category.TECH, selection).single().articles).hasSize(3)
        assertThat(diversifyNewsOutlets(emptyList())).isEmpty()
    }

    @Test
    fun `한 매체의 반복이 실제 소수 매체 기사를 독립 출처처럼 보이게 하지 않는다`() {
        val same = reports("지역관광 활성화 정책", hostB = "m.a.example")
        assertThat(diversifyNewsOutlets(same)).containsExactlyElementsOf(same)
        assertThat(ArticleClusterer().cluster(Category.CULTURE, diversifyNewsOutlets(same))).isEmpty()
    }
}
