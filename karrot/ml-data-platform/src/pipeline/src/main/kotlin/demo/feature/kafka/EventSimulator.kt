package demo.feature.kafka

import demo.feature.SimulatorConfig
import demo.feature.model.EventType
import demo.feature.model.FeedEvent
import org.apache.kafka.clients.producer.KafkaProducer
import org.apache.kafka.clients.producer.ProducerConfig
import org.apache.kafka.clients.producer.ProducerRecord
import org.apache.kafka.common.serialization.StringSerializer
import java.time.Duration
import java.util.Properties
import java.util.concurrent.ThreadLocalRandom
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Stands in for the upstream services that publish into the posting's 100+ streams.
 *
 * Events are keyed by userId, never by eventId: every event for a user must land in the same
 * partition so the consumer folds them in order and last_category means something.
 */
class EventSimulator(
    private val kafkaBootstrapServers: String,
    private val topic: String,
    private val config: SimulatorConfig,
    private val logger: (String) -> Unit,
) : AutoCloseable {

    private val producer = KafkaProducer<String, String>(producerProperties(kafkaBootstrapServers))
    private val running = AtomicBoolean(false)
    private val published = AtomicLong(0)
    private var thread: Thread? = null

    val categories = listOf(
        "fashion", "books", "electronics", "food", "furniture", "sports", "beauty", "kids",
        "plants", "hobbies",
    )

    fun start() {
        if (thread != null) return
        running.set(true)
        thread = Thread({ publishLoop() }, "event-simulator").apply {
            isDaemon = true
            start()
        }
        logger("simulator publishing ${config.eventsPerSecond} events/s across ${config.users} users")
    }

    fun stop() {
        running.set(false)
        thread?.join(2_000)
        thread = null
    }

    /** Publishes a burst synchronously enough for the caller to observe it in /status. */
    fun publishBurst(count: Int, poison: Boolean): Int {
        var sent = 0
        repeat(count) {
            publishOne(poison && it % 5 == 0)
            sent++
        }
        producer.flush()
        return sent
    }

    fun publishedCount(): Long = published.get()

    override fun close() {
        stop()
        runCatching { producer.flush() }
        runCatching { producer.close(Duration.ofSeconds(5)) }
    }

    private fun publishLoop() {
        val tickMillis = 100L
        val perTick = (config.eventsPerSecond * tickMillis / 1000).coerceAtLeast(1)
        while (running.get()) {
            val started = System.currentTimeMillis()
            repeat(perTick.toInt()) { publishOne(false) }
            val elapsed = System.currentTimeMillis() - started
            if (elapsed < tickMillis) Thread.sleep(tickMillis - elapsed)
        }
    }

    private fun publishOne(poison: Boolean) {
        val random = ThreadLocalRandom.current()
        val userId = "u-${random.nextInt(1, config.users + 1)}"
        val payload = if (poison) poisonPayload(userId, random.nextInt(1, 1000)) else event(userId, random).toJson()
        producer.send(ProducerRecord(topic, userId, payload))
        published.incrementAndGet()
    }

    private fun event(userId: String, random: ThreadLocalRandom): FeedEvent {
        val roll = random.nextInt(100)
        val type = when {
            roll < 70 -> EventType.IMPRESSION
            roll < 86 -> EventType.CLICK
            roll < 91 -> EventType.HIDE
            else -> EventType.CATEGORY_VIEW
        }
        return FeedEvent(
            eventId = "e-${random.nextLong(1, Long.MAX_VALUE)}",
            userId = userId,
            itemId = "item-${random.nextInt(1, 5_000)}",
            category = categories[random.nextInt(categories.size)],
            type = type,
            position = random.nextInt(0, 100),
            eventTime = System.currentTimeMillis(),
        )
    }

    /** Payloads that violate the contract, so the invalid counter has something to count. */
    private fun poisonPayload(userId: String, n: Int): String = when (n % 5) {
        0 -> """{"eventId":"bad-$n","category":"fashion","type":"CLICK","eventTime":${System.currentTimeMillis()}}"""
        1 -> """{"eventId":"bad-$n","userId":"","category":"fashion","type":"CLICK","eventTime":${System.currentTimeMillis()}}"""
        2 -> """{"eventId":"bad-$n","userId":"$userId","category":"fashion","type":"SCROLL","eventTime":${System.currentTimeMillis()}}"""
        3 -> """{"eventId":"bad-$n","userId":"$userId","category":"","type":"CLICK","eventTime":${System.currentTimeMillis()}}"""
        else -> """{"eventId":"bad-$n","userId":"$userId","category":"fashion","type":"CLICK","eventTime" """
    }

    companion object {
        fun producerProperties(bootstrapServers: String): Properties = Properties().apply {
            put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers)
            put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java.name)
            put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer::class.java.name)
            put(ProducerConfig.CLIENT_ID_CONFIG, "feature-pipeline-simulator")
            put(ProducerConfig.ACKS_CONFIG, "1")
            put(ProducerConfig.LINGER_MS_CONFIG, "5")
            put(ProducerConfig.BATCH_SIZE_CONFIG, "16384")
            put(ProducerConfig.COMPRESSION_TYPE_CONFIG, "lz4")
            put(ProducerConfig.MAX_IN_FLIGHT_REQUESTS_PER_CONNECTION, "5")
        }
    }
}
