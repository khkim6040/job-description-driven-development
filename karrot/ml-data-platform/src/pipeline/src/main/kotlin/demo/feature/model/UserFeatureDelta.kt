package demo.feature.model

/**
 * What one batch contributes to one user. Counters are deltas, not totals: the Redis Lua script
 * adds them, so a consumer never has to read a user's current value before writing.
 */
class UserFeatureDelta(val userId: String) {
    var impressions: Long = 0
        private set
    var clicks: Long = 0
        private set
    var hides: Long = 0
        private set
    var lastEventAt: Long = 0
        private set
    var lastClickAt: Long = 0
        private set
    var lastCategory: String = ""
        private set
    var events: Int = 0
        private set

    val categoryCounts: MutableMap<String, Long> = LinkedHashMap()

    fun record(event: FeedEvent) {
        events++
        when (event.type) {
            EventType.IMPRESSION -> impressions++
            EventType.CLICK -> clicks++
            EventType.HIDE -> hides++
            EventType.CATEGORY_VIEW -> Unit
        }
        if (event.eventTime >= lastEventAt) {
            lastEventAt = event.eventTime
            lastCategory = event.category
        }
        if (event.type == EventType.CLICK && event.eventTime >= lastClickAt) {
            lastClickAt = event.eventTime
        }
        categoryCounts.merge(event.category, 1L, Long::plus)
    }

    /**
     * Argument vector for feature_upsert.lua. The order is part of the contract with the Go
     * reader's field names; the order itself is documented in the Lua file.
     */
    fun toLuaArgs(writtenAtMs: Long, ttlSeconds: Long): Array<String> {
        val args = ArrayList<String>(8 + categoryCounts.size * 2)
        args.add(impressions.toString())
        args.add(clicks.toString())
        args.add(hides.toString())
        args.add(lastEventAt.toString())
        args.add(lastClickAt.toString())
        args.add(lastCategory)
        args.add(writtenAtMs.toString())
        args.add(ttlSeconds.toString())
        for ((category, count) in categoryCounts) {
            args.add(category)
            args.add(count.toString())
        }
        return args.toTypedArray()
    }

    companion object {
        fun userKey(userId: String): String = "fs:user:$userId"
    }
}
