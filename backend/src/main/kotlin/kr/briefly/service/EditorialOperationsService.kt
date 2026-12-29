package kr.briefly.service

import kr.briefly.domain.*
import kr.briefly.repository.*
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.HexFormat

data class EditorialStoryItem(
    val id: Long,
    val order: Int,
    val category: String,
    val title: String,
    val oneLineSummary: String?,
    val summary: String,
    val whyItMatters: String,
    val whatToWatch: String?,
    val uncertainty: String?,
    val verificationStatus: VerificationStatus,
    val qualityScore: Int,
    val editorialState: EditorialState,
    val claims: Int,
    val sources: Int,
    val publiclyReadable: Boolean = false,
    val requiresCorrection: Boolean = false,
    val draftEvidence: List<ClaimResponse>? = null,
)

// The generator can replace every child under an unchanged edition ID.
// Include the evidence as well as the text. Lengths keep field boundaries
// unambiguous even if an editor pastes punctuation or line breaks.
internal fun BriefingEdition.revision(): String {
    val content = buildString {
        fun fields(vararg values: Any?) {
            for (value in values) {
                val text = value?.toString()
                append(text?.length ?: -1).append(':').append(text.orEmpty())
            }
        }
        fields(id, briefingDate, editorialState, pipelineGenerated, lastVerifiedAt.toInstant(), lead)
        for (story in stories.sortedBy { it.id }) {
            fields(story.id, story.displayOrder, story.category, story.title, story.oneLineSummary, story.summary,
                story.whyItMatters, story.whatToWatch, story.uncertainty, story.backgroundContext, story.plainExplanation,
                story.imageUrl, story.imagePublisher, story.verificationStatus, story.qualityScore, story.editorialState,
                story.claims.size, story.sources.size)
            story.claims.forEach { fields(it.displayOrder, it.statement, it.sourceIndexes) }
            story.sources.forEach { fields(it.id, it.publisher, it.url, it.publishedAt.toInstant(), it.primarySource) }
        }
    }
    return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.encodeToByteArray()))
}

// An edited, verified draft must not inherit the evidence of a different
// sentence. Only permit complete, independently sourced statements in order.
private fun supportedSummary(text: String, statements: List<String>): Boolean {
    var remaining = text
    for (statement in statements) {
        if (remaining == statement) return true
        if (remaining.startsWith(statement) && remaining.getOrNull(statement.length)?.isWhitespace() == true) {
            remaining = remaining.substring(statement.length).trimStart()
        }
    }
    return false
}

data class EditorialQueue(
    val editionId: Long,
    val briefingDate: String,
    val state: EditorialState,
    val approvedAt: OffsetDateTime?,
    val stories: List<EditorialStoryItem>,
    val revision: String,
)

data class EditorialStoryUpdate(
    val title: String? = null,
    val oneLineSummary: String? = null,
    val summary: String? = null,
    val whyItMatters: String? = null,
    val whatToWatch: String? = null,
    val uncertainty: String? = null,
    val state: EditorialState? = null,
    val expectedBefore: String? = null,
    val expectedState: EditorialState? = null,
    val expectedRevision: String? = null,
)

data class CorrectionInput(
    val afterText: String,
    val reason: String,
    val expectedBefore: String? = null,
    val expectedRevision: String? = null,
)
private val discoveryFeatureEventKeys = setOf("deep_briefing", "custom_topics", "team_digest")
data class OperationMetric(
    val activeSubscriptions: Int,
    val uniqueReaders30d: Int,
    val returningReaders30d: Int,
    val loyalReaders7d: Int,
    val loyalReaders14d: Int,
    val loyalReaders30d: Int,
    val averageActiveDays30d: Double,
    val opens30d: Int,
    val completed30d: Int,
    val sourceOpens30d: Int,
    val shares30d: Int,
    val premiumIntent30d: Int,
    val premiumFeatureVotes30d: Map<String, Int>,
    val recentDelivered: Long,
    val recentFailed: Long,
)

@Service
class EditorialOperationsService(
    private val editionRepository: BriefingEditionRepository,
    private val storyRepository: NewsStoryRepository,
    private val auditRepository: EditorialAuditLogRepository,
    private val correctionRepository: StoryCorrectionRepository,
    private val eventRepository: ReaderEventRepository,
    private val deliveryRepository: PushDeliveryAttemptRepository,
    private val pushRepository: PushSubscriptionRepository,
) {
    private val seoul = ZoneId.of("Asia/Seoul")
    private val publicStates = setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED)

    private fun NewsStory.publiclyReadable() = edition.pipelineGenerated == true &&
        !edition.briefingDate.isAfter(LocalDate.now(seoul)) &&
        (edition.editorialState ?: EditorialState.AUTO_APPROVED) in publicStates &&
        (editorialState ?: EditorialState.AUTO_APPROVED) in publicStates

    // A hold hides a published story, but does not turn it back into a draft.
    // REVIEW at edition level is the human gate before first publication.
    private fun NewsStory.requiresCorrection() = edition.pipelineGenerated == true &&
        !edition.briefingDate.isAfter(LocalDate.now(seoul)) && edition.editorialState != EditorialState.REVIEW

    private fun NewsStory.draftEvidence(): List<ClaimResponse>? {
        if (edition.pipelineGenerated != true || verificationStatus != VerificationStatus.VERIFIED) return null
        val reports = sources.map { SourceResponse(it.publisher, it.url, it.publishedAt.toString(), it.primarySource) }
        return claims.sortedBy { it.displayOrder }.mapNotNull { claim ->
            val cited = directSources(claim, reports)
            val text = claim.statement.trim()
            if (cited.size < 2 || text.isEmpty() || needsHeadlineContext(text)) null else ClaimResponse(text, cited)
        }
    }

    private fun NewsStory.editorialItem() = EditorialStoryItem(
        id = requireNotNull(id), order = displayOrder, category = category.name,
        title = title, oneLineSummary = oneLineSummary, summary = summary,
        whyItMatters = whyItMatters, whatToWatch = whatToWatch, uncertainty = uncertainty,
        verificationStatus = verificationStatus, qualityScore = qualityScore,
        editorialState = editorialState ?: EditorialState.AUTO_APPROVED,
        claims = claims.size, sources = sources.size, publiclyReadable = publiclyReadable(),
        requiresCorrection = requiresCorrection(),
        draftEvidence = draftEvidence(),
    )

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    fun queue(): EditorialQueue {
        val edition = editionRepository.findFirstByBriefingDateLessThanEqualOrderByBriefingDateDesc(LocalDate.now(seoul))
            ?: error("브리핑이 없습니다")
        return queueFor(edition)
    }

    private fun queueFor(edition: BriefingEdition): EditorialQueue {
        return EditorialQueue(
            editionId = requireNotNull(edition.id),
            briefingDate = edition.briefingDate.toString(),
            state = edition.editorialState ?: EditorialState.AUTO_APPROVED,
            approvedAt = edition.approvedAt,
            stories = edition.stories.map { it.editorialItem() },
            revision = edition.revision(),
        )
    }

    private fun storyForEditing(storyId: Long) =
        editionRepository.findForEditingByStoryId(storyId)?.stories?.firstOrNull { it.id == storyId }
            ?: error("뉴스를 찾을 수 없습니다")

    @Transactional
    fun updateStory(storyId: Long, input: EditorialStoryUpdate, actor: String): EditorialStoryItem {
        val story = storyForEditing(storyId)
        require(actor.isNotBlank() && actor.length <= 80)
        if ((input.expectedRevision != null && input.expectedRevision != story.edition.revision()) ||
            (input.expectedBefore != null && input.expectedBefore != story.summary) ||
            (input.expectedState != null && input.expectedState != (story.editorialState ?: EditorialState.AUTO_APPROVED))) {
            throw OperationConflict()
        }
        val title = input.title?.trim()?.also { require(it.length in 1..300) }
        val summary = input.summary?.trim()?.also { require(it.length in 1..1200) }
        val short = input.oneLineSummary?.trim()?.also { require(it.length <= 400) }
        val why = input.whyItMatters?.trim()?.also { require(it.length <= 700) }
        val watch = input.whatToWatch?.trim()?.also { require(it.length <= 500) }
        val caution = input.uncertainty?.trim()?.also { require(it.length <= 600) }
        // Status changes from older consoles can include all unchanged fields.
        // A published correction must go through the endpoint that keeps its history.
        val protectedCopy = story.requiresCorrection()
        if (protectedCopy) {
            require((title == null || title == story.title) && (summary == null || summary == story.summary) &&
                (short == null || short == story.oneLineSummary.orEmpty()) &&
                (why == null || why == story.whyItMatters) && (watch == null || watch == story.whatToWatch.orEmpty()) &&
                (caution == null || caution == story.uncertainty.orEmpty()))
        }
        if (!protectedCopy) story.draftEvidence()?.let { evidence ->
            val statements = evidence.map { it.statement }
            require(title == null || title == story.title || title in statements)
            require(short.isNullOrBlank() || short == story.oneLineSummary || short in statements)
            require(summary == null || summary == story.summary || supportedSummary(summary, statements))
        }
        input.state?.let { requested ->
            require(requested != EditorialState.PUBLISHED) { "뉴스 단위로 발행 완료 상태를 지정할 수 없습니다" }
            require(requested != EditorialState.AUTO_APPROVED || (story.editorialState ?: EditorialState.AUTO_APPROVED) == requested) {
                "편집 작업으로 자동 승인 상태를 지정할 수 없습니다"
            }
            if (requested == EditorialState.APPROVED) {
                require(story.verificationStatus == VerificationStatus.VERIFIED && story.claims.isNotEmpty()) {
                    "문장 근거가 있는 검증 완료 뉴스만 승인할 수 있습니다"
                }
            }
        }
        val before = "${story.title} | ${story.summary}"
        if (!protectedCopy) {
            title?.let { story.title = it }
            short?.let { story.oneLineSummary = it.ifBlank { null } }
            summary?.let { story.summary = it }
            why?.let { story.whyItMatters = it }
            watch?.let { story.whatToWatch = it.ifBlank { null } }
            caution?.let { story.uncertainty = it.ifBlank { null } }
        }
        input.state?.let { story.editorialState = it }
        storyRepository.save(story)
        audit("STORY_UPDATED", "STORY", storyId, actor, "before=${before.take(420)}; state=${story.editorialState}")
        return story.editorialItem()
    }

    private fun editionForAction(editionId: Long, actor: String, expectedState: EditorialState?): BriefingEdition {
        require(actor.isNotBlank() && actor.length <= 80)
        val edition = editionRepository.findForEditingById(editionId) ?: error("브리핑을 찾을 수 없습니다")
        val state = edition.editorialState ?: EditorialState.AUTO_APPROVED
        if (expectedState != null && expectedState != state) throw OperationConflict()
        return edition
    }

    @Transactional
    fun approveEdition(editionId: Long, actor: String, expectedState: EditorialState?, expectedRevision: String?): EditorialQueue {
        val edition = editionForAction(editionId, actor, expectedState)
        if (expectedRevision == null || expectedRevision != edition.revision()) throw OperationConflict()
        require(edition.stories.isNotEmpty()) { "승인할 뉴스가 없습니다" }
        require(edition.stories.none { (it.editorialState ?: EditorialState.AUTO_APPROVED) in setOf(EditorialState.HELD, EditorialState.REVIEW) }) { "검토 또는 보류 중인 뉴스가 있습니다" }
        require(edition.stories.all { it.verificationStatus == VerificationStatus.VERIFIED && it.claims.isNotEmpty() }) { "근거 검증을 통과하지 못한 뉴스가 있습니다" }
        edition.editorialState = EditorialState.APPROVED
        edition.approvedAt = OffsetDateTime.now()
        edition.approvedBy = actor.trim()
        edition.stories.forEach { it.editorialState = EditorialState.APPROVED }
        editionRepository.save(edition)
        audit("EDITION_APPROVED", "EDITION", editionId, actor, "stories=${edition.stories.size}")
        return queueFor(edition)
    }

    @Transactional
    fun holdEdition(editionId: Long, actor: String, reason: String, expectedState: EditorialState? = null): EditorialQueue {
        require(reason.trim().length <= 800 && (expectedState == null || reason.isNotBlank()))
        val edition = editionForAction(editionId, actor, expectedState)
        edition.editorialState = EditorialState.HELD
        edition.approvedAt = null
        edition.approvedBy = null
        editionRepository.save(edition)
        audit("EDITION_HELD", "EDITION", editionId, actor, reason.trim())
        return queueFor(edition)
    }

    @Transactional
    fun declareIncident(editionId: Long, actor: String, reason: String, expectedState: EditorialState? = null): EditorialQueue {
        require(reason.trim().length in 10..800) { "사고 내용과 중단 이유를 10~800자로 입력해 주세요" }
        val edition = editionForAction(editionId, actor, expectedState)
        edition.editorialState = EditorialState.HELD
        edition.approvedAt = null
        edition.approvedBy = null
        edition.stories.forEach { it.editorialState = EditorialState.HELD }
        editionRepository.save(edition)
        audit("EDITORIAL_INCIDENT_DECLARED", "EDITION", editionId, actor, reason.trim())
        return queueFor(edition)
    }

    @Transactional
    fun correct(storyId: Long, input: CorrectionInput, actor: String): StoryCorrection {
        require(input.afterText.trim().length in 1..1200 && input.reason.trim().length in 1..500) {
            "정정 내용은 1,200자, 이유는 500자 이내로 입력해 주세요."
        }
        val story = storyForEditing(storyId)
        val before = story.summary
        require(actor.isNotBlank() && actor.length <= 80)
        require(story.requiresCorrection()) { "발행 전 원고는 근거를 확인한 뒤 기사 검수에서 수정해 주세요." }
        if (input.expectedBefore != null && input.expectedBefore != before) throw OperationConflict()
        if (input.expectedRevision != null && input.expectedRevision != story.edition.revision()) throw OperationConflict()
        require(before != input.afterText.trim()) { "기존 내용과 정정 내용이 같습니다" }
        story.summary = input.afterText.trim()
        story.oneLineSummary = null
        storyRepository.save(story)
        val correction = correctionRepository.save(StoryCorrection(storyId, before, story.summary, input.reason.trim(), actor.take(80)))
        audit("STORY_CORRECTED", "STORY", storyId, actor, input.reason.take(800))
        return correction
    }

    @Transactional(readOnly = true)
    fun metrics(): OperationMetric {
        val today = LocalDate.now(seoul)
        val since = today.minusDays(29).atStartOfDay(seoul).toOffsetDateTime()
        val until = today.plusDays(1).atStartOfDay(seoul).toOffsetDateTime()
        val events = eventRepository.findAllByCreatedAtGreaterThanEqualAndCreatedAtLessThan(since, until)
        val activeDaysByReader = events.asSequence()
            .filter { it.type == ReaderEventType.BRIEFING_OPEN }
            .groupBy(ReaderEvent::actorHash)
            .mapValues { (_, readerEvents) ->
                readerEvents.map { it.createdAt.atZoneSameInstant(seoul).toLocalDate() }.toSet()
            }
        fun activeReaders(window: Long, minimum: Int): Int {
            val start = today.minusDays(window - 1)
            return activeDaysByReader.values.count { days -> days.count { !it.isBefore(start) } >= minimum }
        }
        val latestEdition = editionRepository.findFirstByBriefingDateLessThanEqualOrderByBriefingDateDesc(today)
        val editionId = latestEdition?.id
        val premiumFeatureVotes = events.asSequence()
            .filter { it.type == ReaderEventType.PREMIUM_FEATURE_VOTE }
            .mapNotNull { it.eventKey?.trim()?.takeIf(String::isNotBlank) }
            .groupingBy { it }
            .eachCount()
            .toSortedMap()
        return OperationMetric(
            activeSubscriptions = pushRepository.countByActiveTrue().toInt(),
            uniqueReaders30d = activeDaysByReader.size,
            returningReaders30d = activeReaders(30, 2),
            loyalReaders7d = activeReaders(7, 5),
            loyalReaders14d = activeReaders(14, 10),
            loyalReaders30d = activeReaders(30, 20),
            averageActiveDays30d = activeDaysByReader.values.map { it.size }.takeIf { it.isNotEmpty() }
                ?.average()?.let { kotlin.math.round(it * 10) / 10.0 } ?: 0.0,
            opens30d = events.count { it.type == ReaderEventType.BRIEFING_OPEN },
            completed30d = events.count { it.type == ReaderEventType.COMPLETE },
            sourceOpens30d = events.count { it.type == ReaderEventType.SOURCE_OPEN },
            shares30d = events.count { it.type == ReaderEventType.SHARE },
            premiumIntent30d = events.count { it.type == ReaderEventType.PREMIUM_INTENT },
            premiumFeatureVotes30d = premiumFeatureVotes,
            recentDelivered = editionId?.let { deliveryRepository.countByEditionIdAndState(it, DeliveryState.DELIVERED) } ?: 0,
            recentFailed = editionId?.let { deliveryRepository.countByEditionIdAndState(it, DeliveryState.FAILED) } ?: 0,
        )
    }

    @Transactional(readOnly = true) fun audits() = auditRepository.findTop100ByOrderByCreatedAtDesc()
    @Transactional(readOnly = true) fun corrections() = correctionRepository.findTop100ByOrderByCreatedAtDesc()
    @Transactional(readOnly = true) fun deliveries() = deliveryRepository.findTop200ByOrderByCreatedAtDesc()

    private fun audit(action: String, targetType: String, targetId: Long, actor: String, detail: String?) {
        auditRepository.save(EditorialAuditLog(action, targetType, targetId, actor.take(80), detail?.take(1000)))
    }
}

@Service
class ReaderExperienceService(
    private val preferenceRepository: ReaderPreferenceRepository,
    private val eventRepository: ReaderEventRepository,
    private val feedbackRepository: StoryFeedbackRepository,
    private val pushRepository: PushSubscriptionRepository,
    private val subscriptionMetricsService: SubscriptionMetricsService,
) {
    data class PreferenceExport(val categories: List<String>, val digestSize: String, val consent: Boolean, val updatedAt: OffsetDateTime)
    data class SubscriptionExport(val active: Boolean, val timezone: String, val deliveryTime: String, val createdAt: OffsetDateTime, val updatedAt: OffsetDateTime, val lastSentAt: OffsetDateTime?)
    data class FeedbackExport(val storyId: Long, val type: FeedbackType, val detail: String?, val createdAt: OffsetDateTime)
    data class EventExport(val type: ReaderEventType, val editionId: Long, val storyId: Long?, val eventKey: String?, val createdAt: OffsetDateTime)
    data class ReaderDataExport(val exportedAt: OffsetDateTime, val preferences: PreferenceExport?, val subscriptions: List<SubscriptionExport>, val feedback: List<FeedbackExport>, val events: List<EventExport>)
    data class ReaderDataDeletion(val deletedPreferences: Int, val deletedSubscriptions: Int, val deletedFeedback: Int, val deletedEvents: Int)

    @Transactional(readOnly = true)
    fun preferences(ownerId: String): ReaderPreference =
        preferenceRepository.findByOwnerId(ownerId) ?: initialPreferences(ownerId)

    private fun initialPreferences(ownerId: String) =
        ReaderPreference(ownerId, consent = pushRepository.existsByOwnerIdAndActiveTrue(ownerId))

    @Transactional
    fun savePreferences(ownerId: String, categories: Set<String>, digestSize: String, consent: Boolean?): ReaderPreference {
        require(digestSize in setOf("compact", "standard", "deep")) { "브리핑 분량이 올바르지 않습니다" }
        val allowed = setOf("정책", "경제", "금융", "사회", "국제", "테크", "생활", "문화", "스포츠", "e스포츠")
        val selected = categories.intersect(allowed)
        require(selected.isNotEmpty()) { "관심 분야를 한 개 이상 선택해 주세요" }
        val preference = preferenceRepository.findForUpdateByOwnerId(ownerId) ?: initialPreferences(ownerId)
        preference.categories = selected.sorted().joinToString(",")
        preference.digestSize = digestSize
        preference.weekdays = allDeliveryWeekdaysValue
        if (consent != null) preference.consent = consent
        preference.updatedAt = OffsetDateTime.now()
        val saved = preferenceRepository.save(preference)
        if (consent == false) {
            val active = pushRepository.findAllByOwnerId(ownerId).filter { it.active }
            active.forEach { subscription ->
                subscription.active = false
                subscription.updatedAt = OffsetDateTime.now()
            }
            if (active.isNotEmpty()) {
                pushRepository.saveAll(active)
                subscriptionMetricsService.recordIfChanged("PREFERENCE_CONSENT_WITHDRAWN")
            }
        }
        return saved
    }

    @Transactional
    fun recordEvent(ownerId: String, type: ReaderEventType, editionId: Long, storyId: Long?, eventKey: String? = null) {
        val actorHash = ownerHash(ownerId)
        val normalizedEventKey = eventKey?.trim()?.takeIf(String::isNotBlank)?.take(80)
        if (type == ReaderEventType.PREMIUM_INTENT && normalizedEventKey != "discovery_card") return
        if (type == ReaderEventType.PREMIUM_FEATURE_VOTE && normalizedEventKey !in discoveryFeatureEventKeys) return
        val alreadyRecorded = if (normalizedEventKey == null) {
            eventRepository.existsByTypeAndEditionIdAndStoryIdAndActorHash(type, editionId, storyId, actorHash)
        } else {
            eventRepository.existsByTypeAndEditionIdAndStoryIdAndEventKeyAndActorHash(type, editionId, storyId, normalizedEventKey, actorHash)
        }
        if (alreadyRecorded) return
        eventRepository.save(ReaderEvent(type = type, editionId = editionId, storyId = storyId, actorHash = actorHash, eventKey = normalizedEventKey))
    }

    @Transactional(readOnly = true)
    fun exportData(ownerId: String): ReaderDataExport {
        val preference = preferenceRepository.findByOwnerId(ownerId)?.let {
            PreferenceExport(it.categories.split(',').filter(String::isNotBlank), it.digestSize, it.consent, it.updatedAt)
        }
        val subscriptions = pushRepository.findAllByOwnerId(ownerId).map {
            SubscriptionExport(it.active, it.timezone, "%02d:%02d".format(it.deliveryHour, it.deliveryMinute), it.createdAt, it.updatedAt, it.lastSentAt)
        }
        val feedback = feedbackRepository.findAllByUserId(ownerId).map { FeedbackExport(it.storyId, it.type, it.detail, it.createdAt) }
        val events = eventRepository.findAllByActorHash(ownerHash(ownerId)).map { EventExport(it.type, it.editionId, it.storyId, it.eventKey, it.createdAt) }
        return ReaderDataExport(OffsetDateTime.now(), preference, subscriptions, feedback, events)
    }

    @Transactional
    fun deleteData(ownerId: String): ReaderDataDeletion {
        val preferences = if (preferenceRepository.findForUpdateByOwnerId(ownerId) != null) 1 else 0
        val subscriptions = pushRepository.findAllByOwnerId(ownerId)
        val feedback = feedbackRepository.findAllByUserId(ownerId)
        val events = eventRepository.findAllByActorHash(ownerHash(ownerId))
        if (subscriptions.isNotEmpty()) pushRepository.deleteAllInBatch(subscriptions)
        if (preferences > 0) preferenceRepository.deleteByOwnerId(ownerId)
        if (feedback.isNotEmpty()) feedbackRepository.deleteAllByUserId(ownerId)
        if (events.isNotEmpty()) eventRepository.deleteAllByActorHash(ownerHash(ownerId))
        if (subscriptions.isNotEmpty()) subscriptionMetricsService.recordIfChanged("READER_DATA_DELETED")
        return ReaderDataDeletion(preferences, subscriptions.size, feedback.size, events.size)
    }

    private fun ownerHash(ownerId: String): String = MessageDigest.getInstance("SHA-256")
        .digest(ownerId.toByteArray(StandardCharsets.UTF_8)).joinToString("") { "%02x".format(it) }
}
