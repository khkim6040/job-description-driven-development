package com.example.mldataplatform.pipeline

import com.example.mldataplatform.config.DemoProperties
import com.example.mldataplatform.domain.FeedEvent
import com.example.mldataplatform.domain.FeedEventType
import com.example.mldataplatform.domain.UserFeatureDelta
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Component
import kotlin.math.max

/** Outcome of folding one consumer batch: feature deltas plus what quality checks saw. */
data class AggregationResult(
    val deltas: Collection<UserFeatureDelta>,
    val eventsIn: Int,
    val invalidEvents: Int,
    val staleEvents: Int,
    val clockSkewEvents: Int,
    val processingLagSamplesMs: List<Long>,
) {
    val distinctUsers: Int get() = deltas.size
}

/**
 * Folds a batch of raw event payloads into one delta per user.
 *
 * Doing this in memory before touching Redis turns N `HINCRBY`s per event into one Lua call
 * per user per batch, which is the difference between "one round trip per event" and
 * "one round trip per user per poll" at 100K events/s.
 *
 * Quality decisions made here:
 *  - unparseable payload / blank ids / empty category -> invalid, dropped;
 *  - event stamped too far in the future -> clock skew, dropped (it would poison last_*);
 *  - event older than the lag budget -> stale, still applied (late data is better than no
 *    data for a feature store) and counted.
 */
@Component
class FeatureAggregator(
    private val props: DemoProperties,
    private val objectMapper: ObjectMapper,
) {

    fun aggregate(rawEvents: List<String>, now: Long = System.currentTimeMillis()): AggregationResult {
        var invalid = 0
        var stale = 0
        var clockSkew = 0
        val lagSamples = ArrayList<Long>(rawEvents.size)
        val deltas = HashMap<String, UserFeatureDelta>(rawEvents.size * 2)

        for (raw in rawEvents) {
            val event = parse(raw)
            if (event == null) {
                invalid++
                continue
            }
            if (event.userId.isBlank() || event.itemId.isBlank() || event.category.isBlank()) {
                invalid++
                continue
            }
            val age = now - event.eventTime
            if (age < -props.quality.maxClockSkewMs) {
                clockSkew++
                continue
            }
            if (age > props.quality.maxEventLagMs) {
                stale++
            } else {
                lagSamples.add(max(age, 0L))
            }
            deltas[event.userId] = fold(deltas[event.userId], event)
        }

        return AggregationResult(
            deltas = deltas.values,
            eventsIn = rawEvents.size,
            invalidEvents = invalid,
            staleEvents = stale,
            clockSkewEvents = clockSkew,
            processingLagSamplesMs = lagSamples,
        )
    }

    private fun parse(raw: String): FeedEvent? = try {
        objectMapper.readValue(raw, FeedEvent::class.java)
    } catch (_: Exception) {
        null
    }

    private fun fold(current: UserFeatureDelta?, event: FeedEvent): UserFeatureDelta {
        val base = current ?: UserFeatureDelta(userId = event.userId)
        val categories = base.categoryCounts.toMutableMap()
        categories.merge(event.category, 1L, Long::plus)

        val newer = event.eventTime >= base.lastEventAt
        return base.copy(
            impressions = base.impressions + if (event.type == FeedEventType.IMPRESSION) 1 else 0,
            clicks = base.clicks + if (event.type == FeedEventType.CLICK) 1 else 0,
            hides = base.hides + if (event.type == FeedEventType.HIDE) 1 else 0,
            lastEventAt = max(base.lastEventAt, event.eventTime),
            lastClickAt = if (event.type == FeedEventType.CLICK) {
                max(base.lastClickAt, event.eventTime)
            } else {
                base.lastClickAt
            },
            lastCategory = if (newer) event.category else base.lastCategory,
            categoryCounts = categories,
        )
    }
}
