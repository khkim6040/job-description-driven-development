package com.example.mldataplatform.store

import com.example.mldataplatform.domain.UserFeatureDelta
import reactor.core.publisher.Mono

/**
 * Port the write side of the pipeline depends on. Keeping the pipeline behind an interface
 * means the consumer wiring can be tested without Redis, and a different store (DynamoDB,
 * another cache) can be swapped in by implementing this.
 */
fun interface FeatureWriter {
    fun applyAll(deltas: Collection<UserFeatureDelta>): Mono<Void>
}
