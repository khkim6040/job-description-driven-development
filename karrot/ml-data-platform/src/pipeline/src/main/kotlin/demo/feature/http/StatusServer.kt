package demo.feature.http

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import demo.feature.Json
import demo.feature.RuntimeState
import demo.feature.kafka.EventSimulator
import java.net.InetSocketAddress
import java.util.concurrent.Executors

/**
 * A dependency-free HTTP face for the pipeline: health for the container, status for a human,
 * and a burst endpoint so the demo can be driven without starting a separate producer.
 *
 * The JDK's HttpServer is enough for three routes; adding Spring to a 300-line consumer would
 * contradict the point of mirroring the posting's stack instead of a personal one.
 */
class StatusServer(
    private val port: Int,
    private val state: RuntimeState,
    private val simulator: EventSimulator?,
    private val node: String,
    private val topic: String,
    private val group: String,
) {
    private var server: HttpServer? = null

    /** Starts the server and returns the bound port (useful with port 0 in tests). */
    fun start(): Int {
        val http = HttpServer.create(InetSocketAddress(port), 0)
        http.createContext("/healthz") { exchange ->
            respond(exchange, 200, mapOf("status" to "UP"))
        }
        http.createContext("/status") { exchange ->
            respond(exchange, 200, state.snapshot(node, topic, group))
        }
        http.createContext("/simulate") { exchange ->
            handleSimulate(exchange)
        }
        http.executor = Executors.newFixedThreadPool(2)
        http.start()
        server = http
        return http.address.port
    }

    fun stop() {
        server?.stop(0)
        server = null
    }

    private fun handleSimulate(exchange: HttpExchange) {
        if (!exchange.requestMethod.equals("POST", ignoreCase = true)) {
            respond(exchange, 405, mapOf("error" to "POST required"))
            return
        }
        val simulator = simulator ?: run {
            respond(exchange, 503, mapOf("error" to "simulator disabled (SIMULATOR_ENABLED=false)"))
            return
        }
        val query = parseQuery(exchange.requestURI.query)
        val count = query["count"]?.toIntOrNull()?.coerceIn(1, 100_000) ?: 1_000
        val poison = query["poison"]?.toBoolean() ?: false
        val sent = simulator.publishBurst(count, poison)
        respond(exchange, 200, mapOf("published" to sent, "poison" to poison))
    }

    private fun parseQuery(raw: String?): Map<String, String> {
        if (raw.isNullOrBlank()) return emptyMap()
        return raw.split('&').mapNotNull { part ->
            val pieces = part.split('=', limit = 2)
            if (pieces.size == 2) pieces[0] to pieces[1] else null
        }.toMap()
    }

    private fun respond(exchange: HttpExchange, status: Int, body: Map<String, Any?>) {
        val bytes = Json.encode(body).toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }
}
