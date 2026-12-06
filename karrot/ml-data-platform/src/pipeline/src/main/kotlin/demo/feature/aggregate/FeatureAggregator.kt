package demo.feature.aggregate

import demo.feature.model.FeedEvent
import demo.feature.model.UserFeatureDelta

/**
 * Folds a batch's events into one delta per user. A 500-record poll touching 480 users becomes
 * 480 Redis writes instead of 500, and a poll where one heavy user has 60 events becomes one
 * write for that user.
 */
class FeatureAggregator {
    fun fold(events: Iterable<FeedEvent>): Map<String, UserFeatureDelta> {
        val byUser = LinkedHashMap<String, UserFeatureDelta>()
        for (event in events) {
            byUser.getOrPut(event.userId) { UserFeatureDelta(event.userId) }.record(event)
        }
        return byUser
    }
}
