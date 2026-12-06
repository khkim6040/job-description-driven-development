package com.example.mldataplatform.api

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.producer.EventSimulator
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import reactor.core.publisher.Mono

/**
 * Writes into the event stream from outside the scheduler: single events for a demo, bulk
 * bursts and deliberately invalid payloads to exercise the data-quality counters.
 */
@RestController
@RequestMapping("/api/v1/events")
class EventController(
    private val simulator: EventSimulator,
    private val props: DemoProperties,
) {

    @PostMapping
    fun publish(@RequestBody event: com.example.mldataplatform.domain.FeedEvent): Mono<SimulatedEventsResponse> {
        if (event.category.isBlank()) {
            return Mono.error(ResponseStatusException(HttpStatus.BAD_REQUEST, "category must not be blank"))
        }
        simulator.publish(event)
        return Mono.just(SimulatedEventsResponse(published = 1, poison = false))
    }

    @PostMapping("/simulate")
    fun simulate(
        @RequestParam("count", defaultValue = "1000") count: Int,
        @RequestParam("poison", defaultValue = "false") poison: Boolean,
    ): Mono<SimulatedEventsResponse> {
        if (count !in 1..MAX_BURST) {
            return Mono.error(
                ResponseStatusException(HttpStatus.BAD_REQUEST, "count must be between 1 and $MAX_BURST"),
            )
        }
        val published = if (poison) simulator.publishPoison(count) else simulator.publishRandom(count)
        return Mono.just(SimulatedEventsResponse(published = published, poison = poison))
    }

    private companion object {
        const val MAX_BURST = 50_000
    }
}
