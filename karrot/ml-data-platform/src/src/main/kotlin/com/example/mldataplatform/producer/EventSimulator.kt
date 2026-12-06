package com.example.mldataplatform.producer

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.domain.FeedEvent
import com.example.mldataplatform.domain.FeedEventType
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.kafka.core.KafkaTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import java.util.concurrent.ThreadLocalRandom
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.LongAdder

/**
 * Synthetic upstream: stands in for the 100+ real event streams by publishing the same event
 * envelope at a configurable rate.
 *
 * The simulator exists so the pipeline can be exercised without a feed team behind it. It
 * publishes asynchronously and never blocks the scheduler thread on a broker round trip.
 */
@Component
class EventSimulator(
    private val kafkaTemplate: KafkaTemplate<String, String>,
    private val objectMapper: ObjectMapper,
    private val props: DemoProperties,
) {

    private val log = LoggerFactory.getLogger(javaClass)
    private val random = ThreadLocalRandom.current()
    private val published = LongAdder()
    private var lastFailureLogAt = AtomicLong(0)

    @Scheduled(fixedRate = 1_000)
    fun tick() {
        if (!props.simulator.enabled) return
        publishRandom(props.simulator.eventsPerSecond)
    }

    fun publishRandom(count: Int): Int {
        repeat(count) { publish(randomEvent()) }
        return count
    }

    /**
     * Publishes payloads that violate the contract on purpose (blank user id, unknown event
     * type). This is how the data-quality endpoint is demonstrated: bad data should be
     * counted and visible, never silently dropped.
     */
    fun publishPoison(count: Int): Int {
        val samples = listOf(
            """{"userId":"","itemId":"item-1","category":"fashion","type":"CLICK","eventTime":%d}""",
            """{"userId":"u-bad","itemId":"","category":"fashion","type":"IMPRESSION","eventTime":%d}""",
            """{"userId":"u-bad","itemId":"item-1","category":"","type":"HIDE","eventTime":%d}""",
            """{"userId":"u-bad","itemId":"item-1","category":"fashion","type":"PURCHASE","eventTime":%d}""",
        )
        val now = System.currentTimeMillis()
        repeat(count) { index ->
            val payload = samples[index % samples.size].format(now)
            kafkaTemplate.send(props.kafka.topic, "u-bad", payload)
                .whenComplete { _, error -> logFailure(error) }
            published.increment()
        }
        return count
    }

    fun publish(event: FeedEvent): FeedEvent {
        val payload = objectMapper.writeValueAsString(event)
        kafkaTemplate.send(props.kafka.topic, event.userId, payload)
            .whenComplete { _, error -> logFailure(error) }
        published.increment()
        return event
    }

    fun publishedCount(): Long = published.sum()

    fun randomEvent(now: Long = System.currentTimeMillis()): FeedEvent {
        val simulator = props.simulator
        val userId = "u-${random.nextInt(1, simulator.users + 1)}"
        val itemId = "item-${random.nextInt(1, simulator.items + 1)}"
        val category = simulator.categories[random.nextInt(simulator.categories.size)]
        val dice = random.nextDouble()
        val type = when {
            dice < simulator.clickRatio -> FeedEventType.CLICK
            dice < simulator.clickRatio + simulator.hideRatio -> FeedEventType.HIDE
            else -> FeedEventType.IMPRESSION
        }
        return FeedEvent(
            userId = userId,
            itemId = itemId,
            category = category,
            type = type,
            position = random.nextInt(0, 40),
            eventTime = now,
        )
    }

    private fun logFailure(error: Throwable?) {
        if (error == null) return
        val now = System.currentTimeMillis()
        val previous = lastFailureLogAt.get()
        // Publishing failures are almost always "broker not ready yet"; log at most once a minute.
        if (now - previous > 60_000 && lastFailureLogAt.compareAndSet(previous, now)) {
            log.warn("event publish failed (further failures suppressed for 60s): {}", error.message)
        }
    }
}
