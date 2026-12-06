package demo.feature.model

import demo.feature.aggregate.Classification
import demo.feature.aggregate.EventClassifier
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

class FeedEventTest {

    private val valid =
        """{"eventId":"e-1","userId":"u-1","itemId":"item-7","category":"fashion","type":"CLICK","position":12,"eventTime":1764890000000}"""

    @Test
    fun `parses a valid payload`() {
        val event = FeedEvent.fromJson(valid)!!
        assertEquals("u-1", event.userId)
        assertEquals(EventType.CLICK, event.type)
        assertEquals(12, event.position)
        assertEquals(1764890000000, event.eventTime)
    }

    @Test
    fun `rejects payloads that break the contract`() {
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","category":"fashion","type":"CLICK","eventTime":1}"""))
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","userId":" ","category":"fashion","type":"CLICK","eventTime":1}"""))
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","userId":"u-1","category":"fashion","type":"SCROLL","eventTime":1}"""))
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","userId":"u-1","category":"","type":"CLICK","eventTime":1}"""))
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","userId":"u-1","category":"fashion","type":"CLICK","eventTime":0}"""))
        assertNull(FeedEvent.fromJson("""{"eventId":"e-1","userId":"u-1","category":"fashion","type":"CLICK","eventTime":1,"position":-3}"""))
        assertNull(FeedEvent.fromJson("""{oops"""))
    }

    @Test
    fun `classifies usable, stale, clock skewed and invalid`() {
        val classifier = EventClassifier(staleAfterMs = 300_000, maxClockSkewMs = 5_000)
        val now = 1764890000000

        val usable = classifier.classify(valid, now)
        assertIs<Classification.Usable>(usable)

        val closeEnough = classifier.classify(valid, now + 4_000)
        assertIs<Classification.Usable>(closeEnough)

        val future = classifier.classify(valid, now - 10_000)
        assertIs<Classification.ClockSkewed>(future)

        val stale = classifier.classify(valid, now + 400_000)
        assertIs<Classification.Stale>(stale)

        val invalid = classifier.classify("""{"eventId":"e-1"}""", now)
        assertIs<Classification.Invalid>(invalid)
    }
}
