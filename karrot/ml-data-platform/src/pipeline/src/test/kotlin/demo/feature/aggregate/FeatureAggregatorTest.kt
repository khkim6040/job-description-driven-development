package demo.feature.aggregate

import demo.feature.model.EventType
import demo.feature.model.FeedEvent
import demo.feature.model.UserFeatureDelta
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class FeatureAggregatorTest {

    private fun event(userId: String, type: EventType, category: String, time: Long) = FeedEvent(
        eventId = "e-$userId-$time-$category",
        userId = userId,
        itemId = "item-1",
        category = category,
        type = type,
        position = 1,
        eventTime = time,
    )

    @Test
    fun `folds many events into one delta per user`() {
        val events = listOf(
            event("u-1", EventType.IMPRESSION, "fashion", 1_000),
            event("u-1", EventType.IMPRESSION, "fashion", 1_100),
            event("u-1", EventType.CLICK, "books", 1_200),
            event("u-2", EventType.IMPRESSION, "food", 1_000),
            event("u-2", EventType.HIDE, "food", 1_050),
        )

        val deltas = FeatureAggregator().fold(events)

        assertEquals(2, deltas.size)
        val first = deltas.getValue("u-1")
        assertEquals(2, first.impressions)
        assertEquals(1, first.clicks)
        assertEquals(0, first.hides)
        assertEquals(1_200, first.lastEventAt)
        assertEquals(1_200, first.lastClickAt)
        assertEquals("books", first.lastCategory)
        assertEquals(2, first.categoryCounts["fashion"])
        assertEquals(1, first.categoryCounts["books"])

        val second = deltas.getValue("u-2")
        assertEquals(1, second.impressions)
        assertEquals(1, second.hides)
        assertEquals(0, second.clicks)
        assertEquals(0, second.lastClickAt, "a hide is not a click")
    }

    @Test
    fun `an older event does not overwrite the newest category`() {
        val delta = UserFeatureDelta("u-1")
        delta.record(event("u-1", EventType.IMPRESSION, "fashion", 2_000))
        delta.record(event("u-1", EventType.CLICK, "books", 1_500))

        assertEquals("fashion", delta.lastCategory)
        assertEquals(2_000, delta.lastEventAt)
        assertEquals(1_500, delta.lastClickAt, "the click timestamp still records the click")
    }

    @Test
    fun `lua arguments follow the script contract`() {
        val delta = UserFeatureDelta("u-42")
        delta.record(event("u-42", EventType.IMPRESSION, "fashion", 1_000))
        delta.record(event("u-42", EventType.CLICK, "fashion", 1_100))

        val args = delta.toLuaArgs(writtenAtMs = 1_200, ttlSeconds = 900)

        assertEquals(
            listOf("1", "1", "0", "1100", "1100", "fashion", "1200", "900", "fashion", "2"),
            args.toList(),
        )
        assertTrue(UserFeatureDelta.userKey("u-42") == "fs:user:u-42")
    }
}
