package demo.feature.kafka

import demo.feature.PipelineConfig
import demo.feature.RuntimeState
import demo.feature.pipeline.BatchProcessor
import org.apache.kafka.clients.consumer.ConsumerConfig
import org.apache.kafka.clients.consumer.KafkaConsumer
import org.apache.kafka.clients.consumer.OffsetAndMetadata
import org.apache.kafka.common.errors.WakeupException
import org.apache.kafka.common.serialization.StringDeserializer
import java.time.Duration
import java.util.Properties
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Poll -> classify -> fold -> write -> commit.
 *
 * Offsets commit after the Redis write, which is at-least-once: a crash in between replays the
 * batch, and because the counters are additive that replay double-counts. architecture.md says
 * so out loud rather than pretending the demo is exactly-once.
 */
class ConsumerLoop(
    private val config: PipelineConfig,
    private val processor: BatchProcessor,
    private val state: RuntimeState,
    private val logger: (String) -> Unit,
) {
    private val running = AtomicBoolean(true)

    @Volatile
    private var consumer: KafkaConsumer<String, String>? = null

    fun run() {
        val consumer = KafkaConsumer<String, String>(consumerProperties(config))
        this.consumer = consumer
        try {
            consumer.subscribe(listOf(config.topic))
            logger("consuming ${config.topic} as group ${config.consumerGroup}")
            var lastLog = System.currentTimeMillis()
            while (running.get()) {
                val records = consumer.poll(Duration.ofMillis(500))
                if (records.isEmpty) continue

                val batch = records.map { it.key() to it.value() }
                try {
                    val stats = processor.process(batch)
                    // Commit after the write: a rebalance cannot hand this partition to a
                    // consumer that has not seen the offsets, and a crash replays instead of losing.
                    consumer.commitSync(
                        records.partitions().associateWith { partition ->
                            OffsetAndMetadata(consumer.position(partition))
                        },
                    )
                    state.onBatch(stats)
                } catch (e: WakeupException) {
                    throw e
                } catch (e: Exception) {
                    state.onError(e)
                    logger("batch failed (${records.count()} records): ${e.message}")
                    // No commit: the next poll re-delivers the batch. A poison record that
                    // always fails would loop here; the demo's failure story is in architecture.md.
                    sleepQuietly(200)
                }

                val now = System.currentTimeMillis()
                if (now - lastLog > 10_000) {
                    logger(
                        "batches=${state.batchesConsumed} events=${state.eventsConsumed} " +
                            "lastUsers=${state.lastBatchUsers} lagMs=${state.lastLagMs} " +
                            "writeMs=${state.lastWriteMillis}",
                    )
                    lastLog = now
                }
            }
        } catch (e: WakeupException) {
            // stop() was called; falling through closes the consumer.
        } finally {
            runCatching { consumer.close(Duration.ofSeconds(5)) }
            this.consumer = null
            logger("consumer closed")
        }
    }

    fun stop() {
        running.set(false)
        consumer?.wakeup()
    }

    private fun sleepQuietly(millis: Long) {
        try {
            Thread.sleep(millis)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
        }
    }

    companion object {
        fun consumerProperties(config: PipelineConfig): Properties = Properties().apply {
            put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, config.kafkaBootstrapServers)
            put(ConsumerConfig.GROUP_ID_CONFIG, config.consumerGroup)
            put(ConsumerConfig.CLIENT_ID_CONFIG, "feature-pipeline-consumer")
            put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java.name)
            put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer::class.java.name)
            put(ConsumerConfig.MAX_POLL_RECORDS_CONFIG, config.maxPollRecords)
            put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, "false")
            put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest")
            put(ConsumerConfig.SESSION_TIMEOUT_MS_CONFIG, "10000")
        }
    }
}
