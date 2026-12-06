package com.example.mldataplatform.quality

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.pipeline.AggregationResult
import org.slf4j.LoggerFactory
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.stereotype.Component
import reactor.core.publisher.Flux
import reactor.core.publisher.Mono
import java.util.concurrent.atomic.LongAdder

/**
 * Data-quality accounting for the pipeline and the serving path.
 *
 * Two kinds of numbers live here on purpose:
 *  - counters that must survive a restart (events in, invalid, stale, clock skew, users),
 *    which are persisted to a Redis hash, and
 *  - rolling latency windows, which are process-local because they describe this instance
 *    only and are reset when it restarts.
 *
 * The endpoint that exposes them is what an on-call engineer would look at first when a
 * feature goes missing or a tail-latency alerts fires.
 */
@Component
class DataQualityMonitor(
    private val redis: ReactiveStringRedisTemplate,
    private val props: DemoProperties,
) : PipelineQualitySink {

    private val log = LoggerFactory.getLogger(javaClass)

    private val servingLatency = LatencyTracker(props.quality.sampleCapacity)
    private val batchLatency = LatencyTracker(props.quality.sampleCapacity)
    private val pipelineLatency = LatencyTracker(props.quality.sampleCapacity)

    private val servingRequests = LongAdder()
    private val servingHits = LongAdder()
    private val batchRequests = LongAdder()
    private val batchUsers = LongAdder()
    private val batchesProcessed = LongAdder()
    private val eventsProcessed = LongAdder()
    private val startedAt = System.currentTimeMillis()

    fun recordServingLatency(nanos: Long, hit: Boolean) {
        servingRequests.increment()
        if (hit) servingHits.increment()
        servingLatency.record(nanos)
    }

    fun recordBatchLatency(nanos: Long, users: Int) {
        batchRequests.increment()
        batchUsers.add(users.toLong())
        batchLatency.record(nanos)
    }

    /** Records a consumer batch and persists its durable counters. Returns when the write is done. */
    override fun recordPipeline(result: AggregationResult): Mono<Void> {
        batchesProcessed.increment()
        eventsProcessed.add(result.eventsIn.toLong())
        result.processingLagSamplesMs.forEach { pipelineLatency.record(it * 1_000_000) }

        val counters = linkedMapOf<String, Long>(
            "events_processed" to result.eventsIn.toLong(),
            "batches_processed" to 1L,
            "invalid_events" to result.invalidEvents.toLong(),
            "stale_events" to result.staleEvents.toLong(),
            "clock_skew_events" to result.clockSkewEvents.toLong(),
            "users_touched" to result.distinctUsers.toLong(),
        ).filterValues { it > 0 }

        if (counters.isEmpty()) return Mono.empty()

        val hashOps = redis.opsForHash<String, String>()
        return Flux.fromIterable(counters.entries)
            .flatMap { entry -> hashOps.increment(props.featureStore.qualityKey, entry.key, entry.value) }
            .then()
            .onErrorResume { error ->
                log.warn("failed to persist data-quality counters: {}", error.message)
                Mono.empty()
            }
    }

    fun report(): Mono<QualityReport> {
        val hashOps = redis.opsForHash<String, String>()
        return hashOps.entries(props.featureStore.qualityKey)
            .collectMap({ it.key }, { it.value })
            .defaultIfEmpty(emptyMap())
            .onErrorResume { error ->
                log.warn("failed to read data-quality counters: {}", error.message)
                Mono.just(emptyMap())
            }
            .map { counters -> buildReport(counters) }
    }

    private fun buildReport(counters: Map<String, String>): QualityReport {
        // Prefer the durable counters; the process-local ones only stand in when the hash
        // could not be read (Redis hiccup) so the endpoint still answers.
        val persisted = counters.containsKey("events_processed")
        val processed = if (persisted) counters.long("events_processed") else eventsProcessed.sum()
        val invalid = counters.long("invalid_events")
        val stale = counters.long("stale_events")
        val skew = counters.long("clock_skew_events")
        val users = counters.long("users")

        val invalidRate = if (processed + invalid == 0L) 0.0 else invalid.toDouble() / (processed + invalid)
        val serving = servingLatency.snapshot()
        val pipeline = pipelineLatency.snapshot()
        val uptimeSeconds = (System.currentTimeMillis() - startedAt) / 1000.0
        val requests = servingRequests.sum()

        val degradedReasons = buildList {
            if (invalidRate > props.quality.degradedInvalidRate) {
                add("invalid event rate ${"%.2f".format(invalidRate * 100)}% exceeds " +
                    "${"%.2f".format(props.quality.degradedInvalidRate * 100)}%")
            }
            if (serving.count > 0 && serving.p999Ms > props.quality.latencyBudgetMs) {
                add("serving p99.9 ${serving.p999Ms}ms exceeds the ${props.quality.latencyBudgetMs}ms budget")
            }
        }

        return QualityReport(
            status = if (degradedReasons.isEmpty()) "OK" else "DEGRADED",
            reasons = degradedReasons,
            pipeline = PipelineQuality(
                eventsProcessed = processed,
                batches = counters.long("batches_processed"),
                invalidEvents = invalid,
                staleEvents = stale,
                clockSkewEvents = skew,
                usersTouched = counters.long("users_touched"),
                invalidRate = round4(invalidRate),
                processingLag = pipeline,
            ),
            serving = ServingQuality(
                requests = requests,
                hits = servingHits.sum(),
                hitRate = if (requests == 0L) 0.0 else round4(servingHits.sum().toDouble() / requests),
                // Average since process start, not an instantaneous rate.
                avgRpsSinceStart = if (uptimeSeconds <= 0) 0.0 else round4(requests / uptimeSeconds),
                latency = serving,
                budgetMs = props.quality.latencyBudgetMs,
                batch = BatchQuality(
                    requests = batchRequests.sum(),
                    usersServed = batchUsers.sum(),
                    latency = batchLatency.snapshot(),
                ),
            ),
            store = StoreQuality(
                keys = users,
                ttlSeconds = props.featureStore.ttlSeconds,
                keyPrefix = props.featureStore.keyPrefix,
            ),
            uptimeSeconds = round4(uptimeSeconds),
        )
    }

    private fun Map<String, String>.long(key: String): Long = this[key]?.toLongOrNull() ?: 0L

    private fun round4(value: Double): Double = kotlin.math.round(value * 10_000) / 10_000
}

data class QualityReport(
    val status: String,
    val reasons: List<String>,
    val pipeline: PipelineQuality,
    val serving: ServingQuality,
    val store: StoreQuality,
    val uptimeSeconds: Double,
)

data class PipelineQuality(
    val eventsProcessed: Long,
    val batches: Long,
    val invalidEvents: Long,
    val staleEvents: Long,
    val clockSkewEvents: Long,
    val usersTouched: Long,
    val invalidRate: Double,
    val processingLag: LatencySnapshot,
)

data class ServingQuality(
    val requests: Long,
    val hits: Long,
    val hitRate: Double,
    val avgRpsSinceStart: Double,
    val latency: LatencySnapshot,
    val budgetMs: Double,
    val batch: BatchQuality,
)

data class BatchQuality(
    val requests: Long,
    val usersServed: Long,
    val latency: LatencySnapshot,
)

data class StoreQuality(
    val keys: Long,
    val ttlSeconds: Long,
    val keyPrefix: String,
)
