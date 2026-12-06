package demo.feature.http

import demo.feature.Json
import demo.feature.JsonValue
import demo.feature.RuntimeState
import demo.feature.pipeline.BatchStats
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class StatusServerTest {

    private var server: StatusServer? = null
    private val client = HttpClient.newHttpClient()

    @AfterTest
    fun tearDown() {
        server?.stop()
    }

    private fun start(simulator: demo.feature.kafka.EventSimulator? = null): Int {
        val state = RuntimeState()
        state.onBatch(
            BatchStats(
                received = 500, invalid = 4, stale = 2, clockSkewed = 1,
                usersTouched = 420, usersCreated = 400, newestEventLagMs = 15, writeMillis = 12,
            ),
        )
        val http = StatusServer(
            port = 0,
            state = state,
            simulator = simulator,
            node = "test-node",
            topic = "feed.events",
            group = "feature-pipeline",
        )
        server = http
        return http.start()
    }

    private fun get(port: Int, path: String): HttpResponse<String> =
        client.send(
            HttpRequest.newBuilder(URI("http://127.0.0.1:$port$path")).GET().build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    @Test
    fun `healthz reports up`() {
        val port = start()
        val response = get(port, "/healthz")
        assertEquals(200, response.statusCode())
        assertTrue(response.body().contains("UP"))
    }

    @Test
    fun `status reports consumer progress`() {
        val port = start()
        val body = Json.parseObject(get(port, "/status").body())!!
        assertEquals("UP", (body["status"] as JsonValue.Text).value)
        assertEquals(1.0, (body["batchesConsumed"] as JsonValue.Number).value)
        assertEquals(500.0, (body["eventsConsumed"] as JsonValue.Number).value)
        assertEquals(15.0, (body["lastProcessingLagMs"] as JsonValue.Number).value)
        assertEquals("test-node", (body["node"] as JsonValue.Text).value)
    }

    @Test
    fun `simulate without a simulator answers 503`() {
        val port = start(simulator = null)
        val request = HttpRequest.newBuilder(URI("http://127.0.0.1:$port/simulate?count=10"))
            .POST(HttpRequest.BodyPublishers.noBody())
            .build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofString())
        assertEquals(503, response.statusCode())
    }

    @Test
    fun `simulate requires POST`() {
        val port = start()
        assertEquals(405, get(port, "/simulate?count=10").statusCode())
    }
}
