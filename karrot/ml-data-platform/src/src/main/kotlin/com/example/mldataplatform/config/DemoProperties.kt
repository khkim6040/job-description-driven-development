package com.example.mldataplatform.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * Every knob the demo exposes, bound from `application.yml` under the `demo` prefix.
 *
 * Defaults are duplicated here on purpose so unit tests can build the object without a
 * Spring context.
 */
@ConfigurationProperties(prefix = "demo")
data class DemoProperties(
    val kafka: Kafka = Kafka(),
    val featureStore: FeatureStore = FeatureStore(),
    val quality: Quality = Quality(),
    val simulator: Simulator = Simulator(),
    val serving: Serving = Serving(),
) {

    data class Kafka(
        val topic: String = "feed.events",
        val partitions: Int = 6,
        val replicas: Int = 1,
    )

    data class FeatureStore(
        val keyPrefix: String = "fs:user:",
        val ttlSeconds: Long = 900,
        val qualityKey: String = "fs:dq:counters",
    )

    data class Quality(
        /** An event older than this is still applied but counted as stale. */
        val maxEventLagMs: Long = 300_000,
        /** An event stamped more than this far in the future is dropped as clock skew. */
        val maxClockSkewMs: Long = 5_000,
        /** Invalid-event ratio above which the quality endpoint reports DEGRADED. */
        val degradedInvalidRate: Double = 0.05,
        /** The p99.9 budget the posting quotes. */
        val latencyBudgetMs: Double = 30.0,
        val sampleCapacity: Int = 20_000,
    )

    data class Simulator(
        val enabled: Boolean = true,
        val users: Int = 5_000,
        val items: Int = 2_000,
        val eventsPerSecond: Int = 300,
        val clickRatio: Double = 0.18,
        val hideRatio: Double = 0.02,
        val categories: List<String> = listOf(
            "fashion", "electronics", "furniture", "baby", "sports", "books",
            "beauty", "food", "pet", "auto", "living", "hobby",
        ),
    )

    data class Serving(
        /** How many feature lookups a single batch request may have in flight. */
        val batchConcurrency: Int = 64,
        val batchMaxSize: Int = 500,
    )
}
