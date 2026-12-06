package demo.feature.pipeline

import demo.feature.aggregate.FeatureAggregator
import demo.feature.model.EventType
import demo.feature.model.FeedEvent
import kotlin.math.max

/**
 * Writes a synthetic feature set straight to the store, without Kafka.
 *
 * Why this exists: the serving service and the k6 scenario need a populated feature store, and
 * bringing up a broker is not always possible (no Docker on the build machine, for example).
 * Seeding goes through the same [FeatureWriter] and the same Lua script as the stream pipeline,
 * so a load test still exercises the real write contract — it just skips the transport.
 */
class SeedRunner(
    private val writer: FeatureWriter,
    private val ttlSeconds: Long,
    private val log: (String) -> Unit = {},
) {
    fun run(users: Int, categories: List<String> = defaultCategories): SeedSummary {
        require(users > 0) { "users must be positive" }
        val aggregator = FeatureAggregator()
        var written = 0
        var chunkStart = 1
        val chunkSize = 500
        while (chunkStart <= users) {
            val chunkEnd = (chunkStart + chunkSize - 1).coerceAtMost(users)
            val events = ArrayList<FeedEvent>((chunkEnd - chunkStart + 1) * 8)
            for (i in chunkStart..chunkEnd) {
                events.addAll(eventsFor(i, categories))
            }
            val deltas = aggregator.fold(events)
            writer.applyAll(deltas, System.currentTimeMillis())
            written += deltas.size
            log("seeded $written/$users users")
            chunkStart = chunkEnd + 1
        }
        return SeedSummary(users = written, ttlSeconds = ttlSeconds)
    }

    /**
     * Deterministic per user so a re-run produces the same numbers: a load test wants a stable
     * hit/miss mix, not a new distribution every time.
     */
    private fun eventsFor(userIndex: Int, categories: List<String>): List<FeedEvent> {
        val now = System.currentTimeMillis()
        val impressions = 20 + (userIndex * 37) % 180
        val clicks = impressions / max(1, 4 + userIndex % 6)
        val primary = categories[userIndex % categories.size]
        val secondary = categories[(userIndex * 3 + 1) % categories.size]
        val events = ArrayList<FeedEvent>(impressions + clicks + 2)

        repeat(impressions) { n ->
            events.add(
                event(
                    id = "seed-imp-$userIndex-$n",
                    userId = "u-$userIndex",
                    category = if (n % 3 == 0) secondary else primary,
                    type = EventType.IMPRESSION,
                    position = n % 50,
                    time = now - (impressions - n) * 1_000L,
                ),
            )
        }
        repeat(clicks) { n ->
            events.add(
                event(
                    id = "seed-clk-$userIndex-$n",
                    userId = "u-$userIndex",
                    category = primary,
                    type = EventType.CLICK,
                    position = n % 50,
                    time = now - (clicks - n) * 500L,
                ),
            )
        }
        if (userIndex % 7 == 0) {
            events.add(event("seed-hide-$userIndex", "u-$userIndex", secondary, EventType.HIDE, 1, now))
        }
        if (userIndex % 5 == 0) {
            events.add(event("seed-cat-$userIndex", "u-$userIndex", primary, EventType.CATEGORY_VIEW, 0, now))
        }
        return events
    }

    private fun event(
        id: String,
        userId: String,
        category: String,
        type: EventType,
        position: Int,
        time: Long,
    ) = FeedEvent(
        eventId = id,
        userId = userId,
        itemId = "item-${(position % 500) + 1}",
        category = category,
        type = type,
        position = position,
        eventTime = time,
    )

    companion object {
        val defaultCategories = listOf(
            "fashion", "books", "electronics", "food", "furniture", "sports", "beauty", "kids",
        )
    }
}

data class SeedSummary(val users: Int, val ttlSeconds: Long)
