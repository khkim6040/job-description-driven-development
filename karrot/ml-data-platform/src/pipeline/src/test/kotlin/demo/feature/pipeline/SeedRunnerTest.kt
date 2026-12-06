package demo.feature.pipeline

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class SeedRunnerTest {

    @Test
    fun `writes every user through the real writer interface`() {
        val writer = RecordingWriter()
        val summary = SeedRunner(writer, ttlSeconds = 900).run(users = 1_200)

        assertEquals(1_200, summary.users)
        assertEquals(3, writer.batches.size, "chunks of 500, 500 and 200")
        val allUsers = writer.batches.flatMap { it.keys }
        assertEquals(1_200, allUsers.size)
        assertEquals(1_200, allUsers.toSet().size, "no user is written twice")
    }

    @Test
    fun `is deterministic so a re-run produces the same distribution`() {
        val first = RecordingWriter()
        val second = RecordingWriter()
        SeedRunner(first, 900).run(users = 50)
        SeedRunner(second, 900).run(users = 50)

        val firstUser = first.batches.first().getValue("u-1")
        val again = second.batches.first().getValue("u-1")
        assertEquals(firstUser.impressions, again.impressions)
        assertEquals(firstUser.clicks, again.clicks)
        assertEquals(firstUser.categoryCounts, again.categoryCounts)
        assertTrue(firstUser.impressions > 0)
    }

    @Test
    fun `seeded users carry clicks and a category mix`() {
        val writer = RecordingWriter()
        SeedRunner(writer, 900).run(users = 10, categories = listOf("fashion", "books"))
        val user = writer.batches.first().getValue("u-3")

        assertTrue(user.impressions > 0)
        assertTrue(user.categoryCounts.keys.all { it in setOf("fashion", "books") })
        assertTrue(user.events >= user.impressions + user.clicks, "every impression and click is one event")
    }
}
