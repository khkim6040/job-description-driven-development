package com.example.mldataplatform.store

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.domain.CategoryCount
import com.example.mldataplatform.domain.UserFeatureDelta
import com.example.mldataplatform.domain.UserFeatureView
import org.slf4j.LoggerFactory
import org.springframework.core.io.ClassPathResource
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.data.redis.core.script.DefaultRedisScript
import org.springframework.stereotype.Component
import reactor.core.publisher.Flux
import reactor.core.publisher.Mono

/**
 * Redis-backed feature store.
 *
 * Write path: one Lua script per user per consumer batch (see `lua/feature_upsert.lua`) so a
 * whole batch costs O(distinct users) round trips and every field of a user is updated
 * atomically - no read/modify/write race between two consumer threads.
 *
 * Read path: a single HGETALL per user. The hash carries the precomputed CTR, the counter
 * fields and the per-category counters, so serving never fans out to a second lookup.
 */
@Component
class FeatureStore(
    private val redis: ReactiveStringRedisTemplate,
    private val props: DemoProperties,
) : FeatureWriter {

    private val log = LoggerFactory.getLogger(javaClass)
    private val hashOps = redis.opsForHash<String, String>()

    private val upsertScript = DefaultRedisScript<Long>().apply {
        setLocation(ClassPathResource("lua/feature_upsert.lua"))
        setResultType(Long::class.java)
    }

    fun key(userId: String): String = props.featureStore.keyPrefix + userId

    override fun applyAll(deltas: Collection<UserFeatureDelta>): Mono<Void> {
        if (deltas.isEmpty()) return Mono.empty()
        val updatedAt = System.currentTimeMillis().toString()
        return Flux.fromIterable(deltas)
            .flatMap({ delta -> apply(delta, updatedAt) }, props.serving.batchConcurrency)
            .then()
    }

    private fun apply(delta: UserFeatureDelta, updatedAt: String): Mono<Long> {
        val args = ArrayList<String>(9 + delta.categoryCounts.size * 2)
        args.add(delta.impressions.toString())
        args.add(delta.clicks.toString())
        args.add(delta.hides.toString())
        args.add(delta.lastEventAt.toString())
        args.add(delta.lastClickAt.toString())
        args.add(delta.lastCategory)
        args.add(props.featureStore.ttlSeconds.toString())
        args.add(updatedAt)
        delta.categoryCounts.forEach { (category, count) ->
            args.add(category)
            args.add(count.toString())
        }

        return redis.execute(upsertScript, listOf(key(delta.userId), props.featureStore.qualityKey), args)
            .next()
            .map { it ?: 0L }
            .onErrorResume { error ->
                // One poisoned key must not drop the rest of the batch; the quality counters
                // are the place where this shows up.
                log.warn("feature upsert failed for user {}: {}", delta.userId, error.message)
                Mono.just(0L)
            }
    }

    fun find(userId: String): Mono<UserFeatureView> =
        hashOps.entries(key(userId))
            .collectMap({ it.key }, { it.value })
            .map { fields -> toView(userId, fields) }
            .defaultIfEmpty(UserFeatureView(userId = userId, found = false))

    /**
     * Batch read. All lookups go out on the same multiplexed Lettuce connection with bounded
     * concurrency, so 500 users cost roughly one network round trip of wall time instead of
     * 500 sequential ones. Results keep the request order.
     */
    fun findBatch(userIds: List<String>): Mono<List<UserFeatureView>> {
        if (userIds.isEmpty()) return Mono.just(emptyList())
        return Flux.fromIterable(userIds.withIndex())
            .flatMap({ indexed -> find(indexed.value).map { view -> view to indexed.index } },
                props.serving.batchConcurrency)
            .sort(compareBy { it.second })
            .map { it.first }
            .collectList()
    }

    private fun toView(userId: String, fields: Map<String, String>): UserFeatureView {
        if (fields.isEmpty()) return UserFeatureView(userId = userId, found = false)

        val categories = fields.asSequence()
            .filter { it.key.startsWith(CATEGORY_PREFIX) }
            .map { CategoryCount(it.key.removePrefix(CATEGORY_PREFIX), it.value.toLongOrNull() ?: 0L) }
            .filter { it.count > 0 }
            .sortedByDescending { it.count }
            .take(TOP_CATEGORIES)
            .toList()

        return UserFeatureView(
            userId = userId,
            found = true,
            impressions = fields["impressions"]?.toLongOrNull() ?: 0L,
            clicks = fields["clicks"]?.toLongOrNull() ?: 0L,
            hides = fields["hides"]?.toLongOrNull() ?: 0L,
            ctr = fields["ctr"]?.toDoubleOrNull() ?: 0.0,
            lastEventAt = fields["last_event_at"]?.toLongOrNull(),
            lastClickAt = fields["last_click_at"]?.toLongOrNull(),
            lastCategory = fields["last_category"],
            topCategories = categories,
            updatedAt = fields["updated_at"]?.toLongOrNull(),
        )
    }

    private companion object {
        const val CATEGORY_PREFIX = "cat:"
        const val TOP_CATEGORIES = 3
    }
}
