package kr.briefly.repository

import jakarta.persistence.LockModeType
import kr.briefly.domain.Category
import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.FeedbackType
import kr.briefly.domain.NewsStory
import kr.briefly.domain.StoryFeedback
import kr.briefly.domain.PushSubscription
import kr.briefly.domain.SubscriptionMetricSnapshot
import kr.briefly.domain.EditorialAuditLog
import kr.briefly.domain.PushDeliveryAttempt
import kr.briefly.domain.ReaderEvent
import kr.briefly.domain.ReaderPreference
import kr.briefly.domain.StoryCorrection
import kr.briefly.domain.DeliveryState
import kr.briefly.domain.EditorialState
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.OffsetDateTime

interface BriefingEditionRepository : JpaRepository<BriefingEdition, Long> {
    fun findFirstByOrderByBriefingDateDesc(): BriefingEdition?
    fun findFirstByBriefingDateLessThanEqualOrderByBriefingDateDesc(date: LocalDate): BriefingEdition?
    fun findByBriefingDate(date: LocalDate): BriefingEdition?

    // Read only visibility and the headline actually used for the push. Do not
    // keep an entity, lock, or transaction open during the provider call.
    @Query("""
        select count(s) from NewsStory s join s.edition e
        where e.id = :id and e.briefingDate = :day and e.pipelineGenerated = true
          and (e.editorialState is null or e.editorialState in :states)
          and (s.editorialState is null or s.editorialState in :states)
          and (:leadId = 0 or exists (
              select h.id from NewsStory h where h.edition = e and h.id = :leadId and h.title = :headline
                and (h.editorialState is null or h.editorialState in :states)
                and not exists (select c.id from StoryCorrection c where c.storyId = h.id)
          ))
    """)
    fun countDispatchableStories(
        @Param("id") id: Long, @Param("day") day: LocalDate, @Param("states") states: Set<EditorialState>,
        @Param("leadId") leadId: Long, @Param("headline") headline: String,
    ): Long
    // Generation and editorial changes serialize on the same parent row.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from BriefingEdition e where e.briefingDate = :date")
    fun findForEditingByDate(@Param("date") date: LocalDate): BriefingEdition?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from BriefingEdition e where e.id = :id")
    fun findForEditingById(@Param("id") id: Long): BriefingEdition?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from BriefingEdition e where e.id = (select s.edition.id from NewsStory s where s.id = :storyId)")
    fun findForEditingByStoryId(@Param("storyId") storyId: Long): BriefingEdition?

    @Query("select count(a) from EditorialAuditLog a where a.targetType = 'STORY' and a.action = 'STORY_UPDATED' and a.targetId in :ids")
    fun countStoryEdits(@Param("ids") ids: Set<Long>): Long

    @Query("select count(a) from EditorialAuditLog a where a.targetType = 'EDITION' and a.action in ('EDITION_HELD', 'EDITORIAL_INCIDENT_DECLARED') and a.targetId = :id")
    fun countManualHolds(@Param("id") id: Long): Long

    fun findTop4ByBriefingDateLessThanAndPipelineGeneratedTrueOrderByBriefingDateDesc(date: LocalDate): List<BriefingEdition>

    @Query("select count(c) from StoryCorrection c where c.storyId in :ids")
    fun countCorrections(@Param("ids") ids: Set<Long>): Long
    @Query("""
        select e from BriefingEdition e
        where e.briefingDate <= :today and coalesce(e.pipelineGenerated, false) = :generated
          and (e.editorialState is null or e.editorialState in :publicStates)
          and (e.stories is empty or exists (
              select 1 from NewsStory s where s.edition = e
                and (s.editorialState is null or s.editorialState in :publicStates)
          ))
        order by e.briefingDate desc
    """)
    fun findReadable(
        @Param("today") today: LocalDate,
        @Param("generated") generated: Boolean,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<BriefingEdition>

    // Limit editions, not rows from a join with news_stories. The date is unique.
    @Query("""
        select e from BriefingEdition e
        where e.briefingDate < :beforeDate and e.pipelineGenerated = true
          and (e.editorialState is null or e.editorialState in :publicStates)
          and exists (
              select 1 from NewsStory s where s.edition = e
                and (s.editorialState is null or s.editorialState in :publicStates)
          )
        order by e.briefingDate desc
    """)
    fun findArchiveBefore(
        @Param("beforeDate") beforeDate: LocalDate,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<BriefingEdition>
}

interface NewsStoryRepository : JpaRepository<NewsStory, Long> {
    fun findAllByEdition_IdOrderByDisplayOrder(editionId: Long): List<NewsStory>

    // Only the proposed headline needs an evidence check. Fetch its claims in
    // this read and its ordered sources separately, without a Cartesian join.
    @Query("select s from NewsStory s left join fetch s.claims where s.id = :id")
    fun findForNotification(@Param("id") id: Long): NewsStory?

    // A literal substring match cannot turn '%' or '_' into wildcard operators.
    // Page on a unique pair even when many titles share the same publication date.
    @Query("""
        select s from NewsStory s join fetch s.edition e
        where e.pipelineGenerated = true
          and (e.editorialState is null or e.editorialState in :publicStates)
          and (s.editorialState is null or s.editorialState in :publicStates)
          and e.briefingDate between :fromDate and :throughDate
          and (e.briefingDate < :cursorDate or (e.briefingDate = :cursorDate and s.id < :cursorId))
          and s.category in :categories
          and (locate(lower(:q), lower(cast(function('regexp_replace', s.title, :spaces, '', 'g') as string(300)))) > 0
               or locate(:caution, s.uncertainty) > 0
               or (s.verificationStatus = kr.briefly.domain.VerificationStatus.DEVELOPING
                   and locate(:details, s.uncertainty) > 0)
               or s.verificationStatus in (kr.briefly.domain.VerificationStatus.CONFLICTING,
                                           kr.briefly.domain.VerificationStatus.SINGLE_SOURCE))
        order by e.briefingDate desc, s.id desc
    """)
    fun searchTitleCandidates(
        @Param("q") q: String,
        @Param("spaces") spaces: String,
        @Param("caution") caution: String,
        @Param("details") details: String,
        @Param("fromDate") fromDate: LocalDate,
        @Param("throughDate") throughDate: LocalDate,
        @Param("cursorDate") cursorDate: LocalDate,
        @Param("cursorId") cursorId: Long,
        @Param("categories") categories: Set<Category>,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<NewsStory>

    // Serialize duplicate submissions across app instances before testing for a prior write.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NewsStory s join fetch s.edition where s.id = :id")
    fun findForFeedback(@Param("id") id: Long): NewsStory?
}

interface StoryFeedbackRepository : JpaRepository<StoryFeedback, Long> {
    fun existsByStoryIdAndUserIdAndTypeAndDetail(storyId: Long, userId: String, type: FeedbackType, detail: String?): Boolean
    fun findAllByUserIdAndTypeInAndCreatedAtAfter(userId: String, types: Collection<FeedbackType>, cutoff: OffsetDateTime): List<StoryFeedback>
    fun deleteAllByStoryIdAndUserIdAndTypeIn(storyId: Long, userId: String, types: Collection<FeedbackType>)
    fun findAllByCreatedAtBefore(cutoff: OffsetDateTime): List<StoryFeedback>
    fun findAllByUserId(userId: String): List<StoryFeedback>
    fun deleteAllByUserId(userId: String)
}

interface PushSubscriptionRepository : JpaRepository<PushSubscription, Long> {
    fun findByEndpointHash(endpointHash: String): PushSubscription?
    fun findAllByActiveTrue(): List<PushSubscription>
    fun findAllByActiveFalseAndUpdatedAtBefore(cutoff: OffsetDateTime): List<PushSubscription>
    fun countByActiveTrue(): Long
    fun findAllByOwnerId(ownerId: String): List<PushSubscription>
    fun existsByOwnerIdAndActiveTrue(ownerId: String): Boolean

    // A legacy row may still say active after a delayed response. An explicit
    // withdrawal always takes precedence, even before that row is repaired.
    @Query("""
        select case when count(s) > 0 then true else false end from PushSubscription s
         where s.id = :id and s.ownerId = :ownerId and s.active = true and s.updatedAt = :registeredAt
           and not exists (select p.id from ReaderPreference p where p.ownerId = :ownerId and p.consent = false)
    """)
    fun canSendToRegistration(
        @Param("id") id: Long,
        @Param("ownerId") ownerId: String,
        @Param("registeredAt") registeredAt: OffsetDateTime,
    ): Boolean

    // Never merge the detached subscription captured before network I/O. Only
    // this registration can expire or receive delivery metadata from its response.
    @Modifying
    @Transactional
    @Query("""
        update PushSubscription s
           set s.lastSentAt = coalesce(:sentAt, s.lastSentAt),
               s.onboardingPreviewSentAt = coalesce(:welcomeAt, s.onboardingPreviewSentAt),
               s.lastError = :error,
               s.active = :active, s.updatedAt = :updatedAt
         where s.id = :id and s.ownerId = :ownerId and s.active = true and s.updatedAt = :registeredAt
    """)
    fun recordProviderResult(
        @Param("id") id: Long,
        @Param("ownerId") ownerId: String,
        @Param("registeredAt") registeredAt: OffsetDateTime,
        @Param("sentAt") sentAt: OffsetDateTime?,
        @Param("welcomeAt") welcomeAt: OffsetDateTime?,
        @Param("error") error: String?,
        @Param("active") active: Boolean,
        @Param("updatedAt") updatedAt: OffsetDateTime,
    ): Int
}

interface SubscriptionMetricSnapshotRepository : JpaRepository<SubscriptionMetricSnapshot, Long> {
    fun findFirstByOrderByCapturedAtDesc(): SubscriptionMetricSnapshot?
}

interface EditorialAuditLogRepository : JpaRepository<EditorialAuditLog, Long> {
    fun findTop100ByOrderByCreatedAtDesc(): List<EditorialAuditLog>
    fun existsByActionAndCreatedAtAfter(action: String, createdAt: OffsetDateTime): Boolean
}

interface StoryCorrectionRepository : JpaRepository<StoryCorrection, Long> {
    @Query("select distinct c.storyId from StoryCorrection c where c.storyId in :ids")
    fun correctedIds(@Param("ids") ids: Collection<Long>): Set<Long>

    fun findAllByStoryIdInOrderByCreatedAtDesc(storyIds: Collection<Long>): List<StoryCorrection>
    fun findTop100ByOrderByCreatedAtDesc(): List<StoryCorrection>
}

interface PushDeliveryAttemptRepository : JpaRepository<PushDeliveryAttempt, Long> {
    @Query("""
        select count(d) from PushDeliveryAttempt d, PushSubscription s
        where d.editionId = :edition and s.id = d.subscriptionId and d.state = :failed
          and d.attempts < :limit and s.active = true
          and (s.lastSentAt is null or s.lastSentAt < :start)
          and not exists (select p.id from ReaderPreference p where p.ownerId = s.ownerId and p.consent = false)
    """)
    fun countRetryable(
        @Param("edition") edition: Long, @Param("failed") failed: DeliveryState,
        @Param("limit") limit: Int, @Param("start") start: OffsetDateTime,
    ): Long
    fun findByEditionIdAndSubscriptionId(editionId: Long, subscriptionId: Long): PushDeliveryAttempt?
    /** Load the complete edition snapshot once before a push fan-out. */
    fun findAllByEditionId(editionId: Long): List<PushDeliveryAttempt>
    fun countByEditionIdAndState(editionId: Long, state: DeliveryState): Long
    fun findTop200ByOrderByCreatedAtDesc(): List<PushDeliveryAttempt>
    fun findAllByEditionIdAndState(editionId: Long, state: DeliveryState): List<PushDeliveryAttempt>
}

interface ReaderPreferenceRepository : JpaRepository<ReaderPreference, Long> {
    fun findByOwnerId(ownerId: String): ReaderPreference?
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from ReaderPreference p where p.ownerId = :ownerId")
    fun findForUpdateByOwnerId(@Param("ownerId") ownerId: String): ReaderPreference?
    fun deleteByOwnerId(ownerId: String)
}

interface ReaderEventRepository : JpaRepository<ReaderEvent, Long> {
    fun findAllByCreatedAtGreaterThanEqualAndCreatedAtLessThan(since: OffsetDateTime, until: OffsetDateTime): List<ReaderEvent>
    fun findAllByCreatedAtBefore(createdAt: OffsetDateTime): List<ReaderEvent>
    fun existsByTypeAndEditionIdAndStoryIdAndActorHash(type: kr.briefly.domain.ReaderEventType, editionId: Long, storyId: Long?, actorHash: String): Boolean
    fun existsByTypeAndEditionIdAndStoryIdAndEventKeyAndActorHash(type: kr.briefly.domain.ReaderEventType, editionId: Long, storyId: Long?, eventKey: String, actorHash: String): Boolean
    fun findAllByActorHash(actorHash: String): List<ReaderEvent>
    fun deleteAllByActorHash(actorHash: String)
}
