package com.example.mldataplatform.api

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.domain.UserFeatureView
import com.example.mldataplatform.quality.DataQualityMonitor
import com.example.mldataplatform.store.FeatureStore
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import reactor.core.publisher.Mono
import kotlin.math.round

/**
 * Feature serving API.
 *
 * A miss is not an error: the response carries `found = false` and zeroed features so the
 * recommender can fall back to defaults instead of turning a cold-start user into a 5xx. That
 * is a deliberate serving decision - the read path is on the critical path of every feed
 * request.
 */
@RestController
@RequestMapping("/api/v1")
class FeatureController(
    private val featureStore: FeatureStore,
    private val quality: DataQualityMonitor,
    private val props: DemoProperties,
) {

    @GetMapping("/features/{userId}")
    fun getFeature(@PathVariable("userId") userId: String): Mono<UserFeatureView> {
        val started = System.nanoTime()
        return featureStore.find(userId)
            .doOnNext { view -> quality.recordServingLatency(System.nanoTime() - started, view.found) }
    }

    @PostMapping("/features/batch")
    fun getFeatures(@RequestBody request: BatchFeatureRequest): Mono<BatchFeatureResponse> {
        val userIds = request.userIds.asSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
            .toList()

        if (userIds.isEmpty()) {
            return Mono.error(ResponseStatusException(HttpStatus.BAD_REQUEST, "userIds must contain at least one id"))
        }
        if (userIds.size > props.serving.batchMaxSize) {
            return Mono.error(
                ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "at most ${props.serving.batchMaxSize} userIds per request, got ${userIds.size}",
                ),
            )
        }

        val started = System.nanoTime()
        return featureStore.findBatch(userIds)
            .map { views ->
                val elapsedNanos = System.nanoTime() - started
                quality.recordBatchLatency(elapsedNanos, views.size)
                BatchFeatureResponse(
                    requested = userIds.size,
                    found = views.count { it.found },
                    tookMs = round(elapsedNanos / 10_000.0) / 100,
                    features = views,
                )
            }
    }
}
