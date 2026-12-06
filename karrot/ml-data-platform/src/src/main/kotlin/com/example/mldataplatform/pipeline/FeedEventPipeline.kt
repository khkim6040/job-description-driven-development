package com.example.mldataplatform.pipeline

import com.example.mldataplatform.quality.PipelineQualitySink
import com.example.mldataplatform.store.FeatureWriter
import org.apache.kafka.clients.consumer.ConsumerRecord
import org.slf4j.LoggerFactory
import org.springframework.kafka.annotation.KafkaListener
import org.springframework.stereotype.Component
import java.time.Duration

/**
 * Near-real-time feature pipeline: consume a batch, fold it in memory, write one atomic
 * upsert per distinct user, then record data-quality counters.
 *
 * Spring Boot is configured with `spring.kafka.listener.type=batch`, so this method receives
 * up to `max-poll-records` records per invocation and offsets are acknowledged once the batch
 * has been written (at-least-once).
 */
@Component
class FeedEventPipeline(
    private val aggregator: FeatureAggregator,
    private val featureStore: FeatureWriter,
    private val quality: PipelineQualitySink,
) {

    private val log = LoggerFactory.getLogger(javaClass)
    private var lastBatchLogAt = 0L

    @KafkaListener(topics = ["\${demo.kafka.topic}"])
    fun onBatch(records: List<ConsumerRecord<String, String>>) {
        if (records.isEmpty()) return

        val result = aggregator.aggregate(records.map { it.value() })
        featureStore.applyAll(result.deltas)
            .then(quality.recordPipeline(result))
            .block(Duration.ofSeconds(10))

        val now = System.currentTimeMillis()
        if (log.isDebugEnabled || now - lastBatchLogAt > 10_000) {
            lastBatchLogAt = now
            log.info(
                "batch applied: events={} users={} invalid={} stale={} skew={}",
                result.eventsIn,
                result.distinctUsers,
                result.invalidEvents,
                result.staleEvents,
                result.clockSkewEvents,
            )
        }
    }
}
