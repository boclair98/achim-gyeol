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
}
