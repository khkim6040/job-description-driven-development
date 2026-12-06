package com.example.mldataplatform.pipeline

import com.example.mldataplatform.domain.UserFeatureDelta
import com.example.mldataplatform.quality.PipelineQualitySink
import com.example.mldataplatform.store.FeatureWriter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.kafka.core.KafkaTemplate
import org.springframework.kafka.test.context.EmbeddedKafka
import reactor.core.publisher.Mono
import java.time.Duration
import java.util.Collections

/**
 * Wires the real Kafka listener, the real batch container and the real aggregator against an
 * embedded broker, and substitutes only the two outbound ports (feature writer, quality sink).
 *
 * This is the test a compile check cannot replace: it fails if the batch container rejects the
 * listener signature or the payload cannot be deserialized.
 */
@Tag("integration")
@SpringBootTest(
    properties = [
        "spring.kafka.bootstrap-servers=\${spring.embedded.kafka.brokers}",
        "spring.kafka.consumer.auto-offset-reset=earliest",
        "demo.simulator.enabled=false",
    ],
)
@EmbeddedKafka(partitions = 1, topics = ["feed.events"], kraft = true)
class FeedEventPipelineIntegrationTest {

    @Autowired
    private lateinit var kafkaTemplate: KafkaTemplate<String, String>

    @Autowired
    private lateinit var recordingWriter: RecordingFeatureWriter

    @Test
    fun `consumes a batch, folds it per user and writes the feature store`() {
        val now = System.currentTimeMillis()
        repeat(4) { index ->
            val userId = "u-it-${index % 2}"
            kafkaTemplate.send(
                "feed.events",
                userId,
                """{"userId":"$userId","itemId":"item-1","category":"fashion","type":"IMPRESSION","eventTime":$now}""",
            )
        }

        // The batch container buffers briefly and may split these records across two polls.
        val deltas = recordingWriter.awaitUsers(2, Duration.ofSeconds(20))

        assertTrue(deltas.isNotEmpty(), "the pipeline should have written at least one delta")
        assertEquals(setOf("u-it-0", "u-it-1"), deltas.map { it.userId }.toSet())
        assertTrue(deltas.all { it.impressions >= 1 })
    }

    @TestConfiguration
    class Fakes {

        @Bean
        @Primary
        fun recordingFeatureWriter(): RecordingFeatureWriter = RecordingFeatureWriter()

        @Bean
        @Primary
        fun recordingQualitySink(): PipelineQualitySink = PipelineQualitySink { Mono.empty() }
    }
}

/** Records what the pipeline tried to persist so the test can assert on the folded deltas. */
class RecordingFeatureWriter : FeatureWriter {

    private val seen = Collections.synchronizedList(mutableListOf<UserFeatureDelta>())

    override fun applyAll(deltas: Collection<UserFeatureDelta>): Mono<Void> {
        seen.addAll(deltas)
        return Mono.empty()
    }

    /** Waits until at least [users] distinct users were written, or the timeout expires. */
    fun awaitUsers(users: Int, timeout: Duration): List<UserFeatureDelta> {
        val deadline = System.nanoTime() + timeout.toNanos()
        while (System.nanoTime() < deadline) {
            val snapshot = synchronized(seen) { seen.toList() }
            if (snapshot.map { it.userId }.distinct().size >= users) return snapshot
            Thread.sleep(50)
        }
        return synchronized(seen) { seen.toList() }
    }
}
