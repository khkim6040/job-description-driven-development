package demo.feature.pipeline

import demo.feature.aggregate.EventClassifier
import demo.feature.aggregate.FeatureAggregator
import demo.feature.model.UserFeatureDelta
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Records what the processor asked the store to do, without a Redis server. */
class RecordingWriter : FeatureWriter {
    val batches = mutableListOf<Map<String, UserFeatureDelta>>()
    val counters = mutableMapOf<String, Long>()
    val gauges = mutableMapOf<String, Double>()
    private var failNext = false

    fun failOnce() {
        failNext = true
    }

    override fun applyAll(deltas: Map<String, UserFeatureDelta>, writtenAtMs: Long): WriteResult {
        if (failNext) {
            failNext = false
            throw IllegalStateException("redis unavailable")
        }
        batches.add(deltas)
        return WriteResult(deltas.size, deltas.size.toLong())
    }

    override fun addCounters(fields: Map<String, Long>) {
        for ((field, amount) in fields) counters.merge(field, amount, Long::plus)
    }

    override fun setGauges(fields: Map<String, Double>) {
        gauges.putAll(fields)
    }

    override fun close() = Unit
}

class BatchProcessorTest {

    private val now = 1_764_890_000_000L

    private fun processor(writer: RecordingWriter): BatchProcessor = BatchProcessor(
        classifier = EventClassifier(staleAfterMs = 300_000, maxClockSkewMs = 5_000),
        aggregator = FeatureAggregator(),
        writer = writer,
        clock = { now },
    )

    private fun usable(userId: String, type: String = "IMPRESSION", category: String = "fashion") =
        """{"eventId":"e-$userId-$type","userId":"$userId","category":"$category","type":"$type","eventTime":$now}"""

    @Test
    fun `separates invalid, stale and skewed events and writes the rest`() {
        val writer = RecordingWriter()
        val records = listOf(
            "u-1" to usable("u-1"),
            "u-1" to usable("u-1", "CLICK", "books"),
            "u-2" to usable("u-2"),
            "broken" to """{"eventId":"x"}""",
            "broken" to """not json""",
            "old" to """{"eventId":"e-old","userId":"u-3","category":"food","type":"IMPRESSION","eventTime":${now - 600_000}}""",
            "future" to """{"eventId":"e-future","userId":"u-4","category":"food","type":"IMPRESSION","eventTime":${now + 60_000}}""",
        )

        val stats = processor(writer).process(records)

        assertEquals(7, stats.received)
        assertEquals(2, stats.invalid)
        assertEquals(1, stats.stale)
        assertEquals(1, stats.clockSkewed)
        assertEquals(3, stats.usersTouched, "u-1, u-2 and the stale user u-3")

        val written = writer.batches.single()
        assertTrue(written.containsKey("u-1"))
        assertTrue(written.containsKey("u-3"), "a stale event still improves a feature")
        assertTrue(!written.containsKey("u-4"), "a clock-skewed event would poison last_event_at")

        assertEquals(7, writer.counters["events_processed"])
        assertEquals(1, writer.counters["batches_processed"])
        assertEquals(2, writer.counters["invalid_events"])
        assertEquals(1, writer.counters["stale_events"])
        assertEquals(1, writer.counters["clock_skew_events"])
        assertEquals(3, writer.counters["users_touched"])
        assertEquals(3, writer.counters["users_created"])
        assertEquals(0.0, writer.gauges["last_batch_lag_ms"])
    }

    @Test
    fun `an all-invalid batch still accounts for itself and writes nothing`() {
        val writer = RecordingWriter()
        val stats = processor(writer).process(listOf("x" to """{"eventId":"x"}""", "y" to "[]"))

        assertEquals(2, stats.invalid)
        assertEquals(0, stats.usersTouched)
        assertTrue(writer.batches.isEmpty(), "no users means no EVALSHA")
        assertEquals(2, writer.counters["events_processed"])
    }

    @Test
    fun `processing lag is measured from the newest event in the batch`() {
        val writer = RecordingWriter()
        processor(writer).process(
            listOf(
                "u-1" to """{"eventId":"e1","userId":"u-1","category":"fashion","type":"IMPRESSION","eventTime":${now - 4_000}}""",
                "u-2" to """{"eventId":"e2","userId":"u-2","category":"fashion","type":"IMPRESSION","eventTime":${now - 1_500}}""",
            ),
        )
        assertEquals(1_500.0, writer.gauges["last_batch_lag_ms"])
    }
}
