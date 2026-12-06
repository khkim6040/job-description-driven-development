package com.example.mldataplatform

import com.example.mldataplatform.config.DemoProperties
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.runApplication
import org.springframework.scheduling.annotation.EnableScheduling

/**
 * Local reconstruction of the serving + near-real-time feature pipeline described in the
 * Karrot "Software Engineer, Backend - Feed (ML Data Platform)" posting.
 *
 * The demo keeps the load-bearing shapes of the real system (stream in, aggregate, feature
 * store, low-latency read path, data-quality accounting) and replaces the managed pieces
 * (Kafka/Pub/Sub, DynamoDB feature store, gRPC) with local equivalents.
 */
@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(DemoProperties::class)
class FeatureServiceApplication

fun main(args: Array<String>) {
    runApplication<FeatureServiceApplication>(*args)
}
