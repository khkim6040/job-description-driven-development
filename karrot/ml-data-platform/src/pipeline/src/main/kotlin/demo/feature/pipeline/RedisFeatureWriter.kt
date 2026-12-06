package demo.feature.pipeline

import demo.feature.model.UserFeatureDelta
import io.lettuce.core.ClientOptions
import io.lettuce.core.LettuceFutures
import io.lettuce.core.RedisClient
import io.lettuce.core.RedisCommandExecutionException
import io.lettuce.core.RedisFuture
import io.lettuce.core.RedisURI
import io.lettuce.core.ScriptOutputType
import io.lettuce.core.TimeoutOptions
import io.lettuce.core.api.StatefulRedisConnection
import io.lettuce.core.api.async.RedisAsyncCommands
import io.lettuce.core.protocol.ProtocolVersion
import java.time.Duration
import java.util.concurrent.TimeUnit

/**
 * Writes feature deltas into Redis with the pipeline's Lua script.
 *
 * Two properties matter:
 *  - every user is one EVALSHA, so a batch of 480 users is 480 pipelined commands on one
 *    connection rather than 480 round trips;
 *  - the script is atomic per user, so two consumer threads that happen to own the same user
 *    cannot interleave a read-modify-write.
 *
 * RESP2 is selected explicitly: the demo targets Redis 7 and RESP2 is the protocol every
 * managed Redis speaks, including the local stand-ins used in tests.
 */
class RedisFeatureWriter(
    host: String,
    port: Int,
    private val ttlSeconds: Long,
    private val timeout: Duration = Duration.ofMillis(500),
    private val qualityKey: String = QUALITY_KEY,
) : FeatureWriter {

    private val client: RedisClient
    private val connection: StatefulRedisConnection<String, String>
    private val commands: RedisAsyncCommands<String, String>

    @Volatile
    private var scriptSha: String

    init {
        val uri = RedisURI.Builder.redis(host, port).build()
        client = RedisClient.create(uri)
        client.options = ClientOptions.builder()
            .protocolVersion(ProtocolVersion.RESP2)
            .autoReconnect(true)
            .timeoutOptions(TimeoutOptions.builder().fixedTimeout(timeout).build())
            .build()
        connection = client.connect()
        commands = connection.async()
        scriptSha = loadScript()
    }

    override fun applyAll(deltas: Map<String, UserFeatureDelta>, writtenAtMs: Long): WriteResult {
        if (deltas.isEmpty()) return WriteResult(0, 0)
        val created = try {
            awaitScripts(deltas, writtenAtMs)
        } catch (e: Exception) {
            // A Redis restart forgets loaded scripts; reload once instead of losing the batch.
            if (isNoScript(e)) {
                scriptSha = loadScript()
                awaitScripts(deltas, writtenAtMs)
            } else {
                throw e
            }
        }
        return WriteResult(deltas.size, created)
    }

    override fun addCounters(fields: Map<String, Long>) {
        if (fields.isEmpty()) return
        val futures = fields.map { (field, amount) -> commands.hincrby(qualityKey, field, amount) }
        await(futures)
    }

    override fun setGauges(fields: Map<String, Double>) {
        if (fields.isEmpty()) return
        await(listOf(commands.hset(qualityKey, fields.mapValues { it.value.toString() })))
    }

    override fun close() {
        runCatching { connection.close() }
        runCatching { client.shutdown() }
    }

    private fun awaitScripts(deltas: Map<String, UserFeatureDelta>, writtenAtMs: Long): Long {
        val futures = deltas.values.map { delta ->
            commands.evalsha<Long>(
                scriptSha,
                ScriptOutputType.INTEGER,
                arrayOf(UserFeatureDelta.userKey(delta.userId)),
                *delta.toLuaArgs(writtenAtMs, ttlSeconds),
            )
        }
        await(futures)
        var created = 0L
        for (future in futures) {
            created += future.get()
        }
        return created
    }

    /** Waits for every command in the pipeline, then surfaces the first real failure. */
    private fun await(futures: List<RedisFuture<*>>) {
        val completed = LettuceFutures.awaitAll(
            timeout.toMillis(),
            TimeUnit.MILLISECONDS,
            *futures.toTypedArray(),
        )
        if (!completed) {
            throw IllegalStateException("Redis pipeline did not complete within ${timeout.toMillis()}ms")
        }
    }

    private fun loadScript(): String {
        val script = javaClass.classLoader.getResourceAsStream(SCRIPT_RESOURCE)?.bufferedReader()?.use { it.readText() }
            ?: error("$SCRIPT_RESOURCE is missing from the classpath")
        return commands.scriptLoad(script).get(timeout.toMillis(), TimeUnit.MILLISECONDS)
    }

    private fun isNoScript(error: Throwable): Boolean {
        var current: Throwable? = error
        while (current != null) {
            if (current is RedisCommandExecutionException && current.message?.contains("NOSCRIPT") == true) {
                return true
            }
            current = current.cause
        }
        return false
    }

    companion object {
        const val SCRIPT_RESOURCE = "lua/feature_upsert.lua"
        const val QUALITY_KEY = "fs:dq:counters"
    }
}
