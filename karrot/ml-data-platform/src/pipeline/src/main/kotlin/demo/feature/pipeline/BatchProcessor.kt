package demo.feature.pipeline

import demo.feature.aggregate.Classification
import demo.feature.aggregate.EventClassifier
import demo.feature.aggregate.FeatureAggregator
import demo.feature.model.FeedEvent
import kotlin.math.max

data class BatchStats(
    val received: Int,
    val invalid: Int,
    val stale: Int,
    val clockSkewed: Int,
    val usersTouched: Int,
    val usersCreated: Long,
    val newestEventLagMs: Long,
    val writeMillis: Long,
)

/**
 * Turns one poll of records into feature writes plus data-quality counters.
 *
 * This is the seam the tests use: it takes plain key/value pairs instead of Kafka records, so
 * the classify -> fold -> write -> account path can be checked without a broker, while
 * ConsumerLoop stays a thin poll/commit wrapper.
 */
class BatchProcessor(
    private val classifier: EventClassifier,
    private val aggregator: FeatureAggregator,
    private val writer: FeatureWriter,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    fun process(records: List<Pair<String, String>>): BatchStats {
        val now = clock()
        var invalid = 0
        var stale = 0
        var clockSkewed = 0
        val applicable = ArrayList<FeedEvent>(records.size)
        var newestEventTime = 0L

        for ((_, payload) in records) {
            when (val classification = classifier.classify(payload, now)) {
                is Classification.Usable -> {
                    applicable.add(classification.event)
                    newestEventTime = max(newestEventTime, classification.event.eventTime)
                }
                is Classification.Stale -> {
                    stale++
                    applicable.add(classification.event)
                    newestEventTime = max(newestEventTime, classification.event.eventTime)
                }
                is Classification.ClockSkewed -> clockSkewed++
                is Classification.Invalid -> invalid++
            }
        }

        val deltas = aggregator.fold(applicable)
        var created = 0L
        var writeMillis = 0L
        if (deltas.isNotEmpty()) {
            val started = System.nanoTime()
            created = writer.applyAll(deltas, now).usersCreated
            writeMillis = (System.nanoTime() - started) / 1_000_000
        }

        writer.addCounters(
            mapOf(
                "events_processed" to records.size.toLong(),
                "batches_processed" to 1L,
                "invalid_events" to invalid.toLong(),
                "stale_events" to stale.toLong(),
                "clock_skew_events" to clockSkewed.toLong(),
                "users_touched" to deltas.size.toLong(),
                "users_created" to created,
            ),
        )
        val lag = if (newestEventTime == 0L) 0L else max(0L, now - newestEventTime)
        writer.setGauges(mapOf("last_batch_lag_ms" to lag.toDouble()))

        return BatchStats(
            received = records.size,
            invalid = invalid,
            stale = stale,
            clockSkewed = clockSkewed,
            usersTouched = deltas.size,
            usersCreated = created,
            newestEventLagMs = lag,
            writeMillis = writeMillis,
        )
    }
}
