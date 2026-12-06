package demo.feature

import demo.feature.pipeline.BatchStats
import java.time.Instant

/**
 * What the health/status endpoint reports about this process. The authoritative data-quality
 * counters live in Redis (the serving service exposes them); this is the consumer's own view:
 * is it polling, how far behind is it, what was the last failure.
 */
class RuntimeState {
    @Volatile private var startedAt: Instant = Instant.now()
    @Volatile var batchesConsumed: Long = 0
        private set
    @Volatile var eventsConsumed: Long = 0
        private set
    @Volatile var lastLagMs: Long = 0
        private set
    @Volatile var lastBatchUsers: Int = 0
        private set
    @Volatile var lastBatchInvalid: Int = 0
        private set
    @Volatile var lastWriteMillis: Long = 0
        private set
    @Volatile var lastBatchAt: Instant? = null
        private set
    @Volatile var lastError: String? = null
        private set

    fun reset() {
        startedAt = Instant.now()
        lastError = null
    }

    @Synchronized
    fun onBatch(stats: BatchStats) {
        batchesConsumed++
        eventsConsumed += stats.received
        lastLagMs = stats.newestEventLagMs
        lastBatchUsers = stats.usersTouched
        lastBatchInvalid = stats.invalid
        lastWriteMillis = stats.writeMillis
        lastBatchAt = Instant.now()
    }

    @Synchronized
    fun onError(error: Throwable) {
        lastError = error.message ?: error.javaClass.simpleName
    }

    fun snapshot(node: String, topic: String, group: String): Map<String, Any?> = mapOf(
        "status" to if (lastError == null) "UP" else "DEGRADED",
        "node" to node,
        "startedAt" to startedAt.toString(),
        "topic" to topic,
        "consumerGroup" to group,
        "batchesConsumed" to batchesConsumed,
        "eventsConsumed" to eventsConsumed,
        "lastBatchAt" to lastBatchAt?.toString(),
        "lastBatchUsers" to lastBatchUsers,
        "lastBatchInvalid" to lastBatchInvalid,
        "lastWriteMillis" to lastWriteMillis,
        "lastProcessingLagMs" to lastLagMs,
        "lastError" to lastError,
    )
}
