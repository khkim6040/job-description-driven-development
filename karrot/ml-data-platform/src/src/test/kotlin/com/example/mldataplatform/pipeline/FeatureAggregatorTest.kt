package com.example.mldataplatform.pipeline

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.domain.FeedEventType
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FeatureAggregatorTest {

    private val objectMapper = jacksonObjectMapper()
    private val props = DemoProperties()
    private val aggregator = FeatureAggregator(props, objectMapper)

    private fun event(
        userId: String = "u-1",
        itemId: String = "item-1",
        category: String = "fashion",
        type: FeedEventType = FeedEventType.IMPRESSION,
        eventTime: Long = 1_000L,
    ): String = objectMapper.writeValueAsString(
        mapOf(
            "userId" to userId,
            "itemId" to itemId,
            "category" to category,
            "type" to type.name,
            "eventTime" to eventTime,
        ),
    )

    @Test
    fun `folds many events of one user into a single delta`() {
        val result = aggregator.aggregate(
            listOf(
                event(type = FeedEventType.IMPRESSION, category = "fashion", eventTime = 1_000),
                event(type = FeedEventType.IMPRESSION, category = "fashion", eventTime = 1_100),
                event(type = FeedEventType.CLICK, category = "books", eventTime = 1_200),
                event(type = FeedEventType.HIDE, category = "books", eventTime = 1_300),
            ),
            now = 1_400,
        )

        assertEquals(4, result.eventsIn)
        assertEquals(1, result.distinctUsers)
        assertEquals(0, result.invalidEvents)

        val delta = result.deltas.single()
        assertEquals(2, delta.impressions)
        assertEquals(1, delta.clicks)
        assertEquals(1, delta.hides)
        assertEquals(1_200, delta.lastClickAt)
        assertEquals(1_300, delta.lastEventAt)
        assertEquals("books", delta.lastCategory)
        assertEquals(mapOf("fashion" to 2L, "books" to 2L), delta.categoryCounts)
    }

    @Test
    fun `counts unparseable and contract-violating payloads as invalid`() {
        val result = aggregator.aggregate(
            listOf(
                "not-json",
                event(userId = "", itemId = "item-1"),
                event(userId = "u-1", itemId = ""),
                event(userId = "u-1", category = ""),
                """{"userId":"u-1","itemId":"item-1","category":"fashion","type":"PURCHASE","eventTime":1000}""",
            ),
            now = 1_500,
        )

        assertEquals(5, result.eventsIn)
        assertEquals(5, result.invalidEvents)
        assertTrue(result.deltas.isEmpty())
    }

    @Test
    fun `late events are applied and counted as stale`() {
        val now = 1_000_000L
        val result = aggregator.aggregate(
            listOf(event(eventTime = now - props.quality.maxEventLagMs - 1)),
            now = now,
        )

        assertEquals(1, result.staleEvents)
        assertEquals(1, result.distinctUsers)
        assertTrue(result.processingLagSamplesMs.isEmpty())
    }

    @Test
    fun `events stamped too far in the future are dropped as clock skew`() {
        val now = 1_000_000L
        val result = aggregator.aggregate(
            listOf(event(eventTime = now + props.quality.maxClockSkewMs + 1)),
            now = now,
        )

        assertEquals(1, result.clockSkewEvents)
        assertTrue(result.deltas.isEmpty())
    }

    @Test
    fun `processing lag is sampled for in-budget events`() {
        val now = 1_000_000L
        val result = aggregator.aggregate(listOf(event(eventTime = now - 120)), now = now)

        assertEquals(listOf(120L), result.processingLagSamplesMs)
    }
}
