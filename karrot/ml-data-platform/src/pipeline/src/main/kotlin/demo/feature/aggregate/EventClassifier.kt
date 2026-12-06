package demo.feature.aggregate

import demo.feature.model.FeedEvent

/**
 * Sorts each payload into one of four buckets. The distinction matters more than it looks:
 *
 * - invalid: the event cannot be trusted and is dropped and counted;
 * - clock-skewed: stamped in the future, dropped because it would poison last_event_at;
 * - stale: older than the freshness window but still counted and applied, because late data
 *   still improves a feature more than missing data does;
 * - usable: applied normally.
 */
sealed interface Classification {
    data class Usable(val event: FeedEvent) : Classification
    data class Stale(val event: FeedEvent) : Classification
    data class ClockSkewed(val event: FeedEvent) : Classification
    data class Invalid(val reason: String) : Classification
}

class EventClassifier(
    private val staleAfterMs: Long,
    private val maxClockSkewMs: Long,
) {
    fun classify(payload: String, nowMs: Long = System.currentTimeMillis()): Classification {
        val event = FeedEvent.fromJson(payload)
            ?: return Classification.Invalid("payload does not match the event contract")
        val age = nowMs - event.eventTime
        if (age < -maxClockSkewMs) return Classification.ClockSkewed(event)
        if (age > staleAfterMs) return Classification.Stale(event)
        return Classification.Usable(event)
    }
}
