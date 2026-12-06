package com.example.mldataplatform.quality

import com.example.mldataplatform.pipeline.AggregationResult
import reactor.core.publisher.Mono

/**
 * Port the consumer uses to report pipeline health. Tests and alternative sinks (Prometheus,
 * Kafka, a logging pipeline) implement this without dragging Redis into the picture.
 */
fun interface PipelineQualitySink {
    fun recordPipeline(result: AggregationResult): Mono<Void>
}
