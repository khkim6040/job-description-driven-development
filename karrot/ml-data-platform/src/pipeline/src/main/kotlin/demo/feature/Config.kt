package demo.feature

/** Everything the pipeline reads from the environment, resolved once at startup. */
data class PipelineConfig(
    val kafkaBootstrapServers: String,
    val topic: String,
    val consumerGroup: String,
    val redisHost: String,
    val redisPort: Int,
    val redisTimeoutMs: Long,
    val featureTtlSeconds: Long,
    val staleAfterMs: Long,
    val maxClockSkewMs: Long,
    val maxPollRecords: Int,
    val httpPort: Int,
    val simulator: SimulatorConfig,
) {
    companion object {
        fun fromEnv(env: Map<String, String> = System.getenv()): PipelineConfig = PipelineConfig(
            kafkaBootstrapServers = env["KAFKA_BOOTSTRAP_SERVERS"] ?: "localhost:9092",
            topic = env["KAFKA_TOPIC"] ?: "feed.events",
            consumerGroup = env["KAFKA_GROUP"] ?: "feature-pipeline",
            redisHost = env["REDIS_HOST"] ?: "localhost",
            redisPort = env.int("REDIS_PORT", 6379),
            redisTimeoutMs = env.long("REDIS_TIMEOUT_MS", 500),
            featureTtlSeconds = env.long("FEATURE_TTL_SECONDS", 900),
            staleAfterMs = env.long("STALE_AFTER_MS", 300_000),
            maxClockSkewMs = env.long("MAX_CLOCK_SKEW_MS", 5_000),
            maxPollRecords = env.int("MAX_POLL_RECORDS", 500),
            httpPort = env.int("PIPELINE_HTTP_PORT", 8081),
            simulator = SimulatorConfig(
                enabled = env["SIMULATOR_ENABLED"]?.lowercase() != "false",
                eventsPerSecond = env.int("SIMULATOR_EPS", 300),
                users = env.int("SIMULATOR_USERS", 5000),
                poisonRate = env["SIMULATOR_POISON_RATE"]?.toDoubleOrNull() ?: 0.0,
            ),
        )

        private fun Map<String, String>.int(key: String, fallback: Int): Int =
            this[key]?.toIntOrNull() ?: fallback

        private fun Map<String, String>.long(key: String, fallback: Long): Long =
            this[key]?.toLongOrNull() ?: fallback
    }
}

data class SimulatorConfig(
    val enabled: Boolean,
    val eventsPerSecond: Int,
    val users: Int,
    val poisonRate: Double,
)
