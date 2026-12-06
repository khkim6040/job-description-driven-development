package demo.feature

import demo.feature.aggregate.EventClassifier
import demo.feature.aggregate.FeatureAggregator
import demo.feature.http.StatusServer
import demo.feature.kafka.ConsumerLoop
import demo.feature.kafka.EventSimulator
import demo.feature.pipeline.BatchProcessor
import demo.feature.pipeline.RedisFeatureWriter
import demo.feature.pipeline.SeedRunner
import java.net.InetAddress
import java.time.Duration
import java.time.Instant

private const val VERSION = "0.3.0"

fun main(args: Array<String>) {
    val config = PipelineConfig.fromEnv()
    when {
        args.contains("--help") || args.contains("-h") -> printUsage()
        args.contains("--seed-only") -> runSeedOnly(config)
        else -> runPipeline(config)
    }
}

/** Populates the feature store without Kafka, then exits. */
private fun runSeedOnly(config: PipelineConfig) {
    val logger = logger()
    val users = System.getenv("SEED_USERS")?.toIntOrNull() ?: 5_000
    logger("seed-only: writing $users synthetic users to ${config.redisHost}:${config.redisPort}")
    RedisFeatureWriter(config.redisHost, config.redisPort, config.featureTtlSeconds, Duration.ofMillis(config.redisTimeoutMs))
        .use { writer ->
            val summary = SeedRunner(writer, config.featureTtlSeconds, logger).run(users)
            logger("seed-only: ${summary.users} users written, TTL ${summary.ttlSeconds}s")
        }
}

private fun runPipeline(config: PipelineConfig) {
    val logger = logger()
    val node = runCatching { InetAddress.getLocalHost().hostName }.getOrDefault("unknown")
    logger(
        "starting v$VERSION: kafka=${config.kafkaBootstrapServers} topic=${config.topic} " +
            "redis=${config.redisHost}:${config.redisPort} ttl=${config.featureTtlSeconds}s",
    )

    val writer = RedisFeatureWriter(
        config.redisHost,
        config.redisPort,
        config.featureTtlSeconds,
        Duration.ofMillis(config.redisTimeoutMs),
    )
    val processor = BatchProcessor(
        classifier = EventClassifier(config.staleAfterMs, config.maxClockSkewMs),
        aggregator = FeatureAggregator(),
        writer = writer,
    )
    val state = RuntimeState()

    val simulator = if (config.simulator.enabled) {
        EventSimulator(config.kafkaBootstrapServers, config.topic, config.simulator, logger).also { it.start() }
    } else {
        null
    }

    val statusServer = StatusServer(
        port = config.httpPort,
        state = state,
        simulator = simulator,
        node = node,
        topic = config.topic,
        group = config.consumerGroup,
    )
    statusServer.start()
    logger("status on :${config.httpPort} (/healthz, /status, POST /simulate?count=&poison=)")

    val consumerLoop = ConsumerLoop(config, processor, state, logger)
    Runtime.getRuntime().addShutdownHook(
        Thread {
            logger("shutdown signal: stopping consumer and simulator")
            consumerLoop.stop()
            simulator?.stop()
            statusServer.stop()
            runCatching { writer.close() }
        },
    )

    try {
        consumerLoop.run()
    } finally {
        simulator?.close()
        statusServer.stop()
        runCatching { writer.close() }
        logger("stopped")
    }
}

private fun logger(): (String) -> Unit = { message ->
    println("${Instant.now()} feature-pipeline $message")
}

private fun printUsage() {
    println(
        """
        feature-pipeline $VERSION — consumes feed events, folds them per user, writes features to Redis.

        Usage:
          feature-pipeline            run the consumer (and the simulator when SIMULATOR_ENABLED=true)
          feature-pipeline --seed-only  write synthetic features to Redis and exit (no Kafka needed)

        Environment:
          KAFKA_BOOTSTRAP_SERVERS  default localhost:9092
          KAFKA_TOPIC              default feed.events
          KAFKA_GROUP              default feature-pipeline
          REDIS_HOST / REDIS_PORT  default localhost / 6379
          FEATURE_TTL_SECONDS      default 900
          SIMULATOR_ENABLED        default true
          SIMULATOR_EPS            default 300 events/s
          SIMULATOR_USERS          default 5000
          MAX_POLL_RECORDS         default 500
          PIPELINE_HTTP_PORT       default 8081
          SEED_USERS               users written by --seed-only (default 5000)
        """.trimIndent(),
    )
}
