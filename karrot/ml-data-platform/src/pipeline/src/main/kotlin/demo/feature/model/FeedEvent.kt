package demo.feature.model

import demo.feature.Json
import demo.feature.JsonValue

enum class EventType {
    IMPRESSION,
    CLICK,
    HIDE,
    CATEGORY_VIEW;

    companion object {
        fun parse(raw: String?): EventType? {
            if (raw == null) return null
            return entries.firstOrNull { it.name == raw.uppercase() }
        }
    }
}

/**
 * One row of the event stream the pipeline consumes.
 *
 * The envelope is flat and fixed: every upstream service in the posting's 100+ streams has to
 * map onto this shape, which is why a payload that does not satisfies the contract is counted
 * as invalid rather than guessed at.
 */
data class FeedEvent(
    val eventId: String,
    val userId: String,
    val itemId: String,
    val category: String,
    val type: EventType,
    val position: Int,
    val eventTime: Long,
) {
    fun toJson(): String = Json.encode(
        mapOf(
            "eventId" to eventId,
            "userId" to userId,
            "itemId" to itemId,
            "category" to category,
            "type" to type.name,
            "position" to position,
            "eventTime" to eventTime,
        ),
    )

    companion object {
        /** Returns null when the payload does not satisfy the event contract. */
        fun fromJson(payload: String): FeedEvent? = Json.parseObject(payload)?.let { fromFields(it) }

        fun fromFields(fields: Map<String, JsonValue>): FeedEvent? {
            val eventId = fields.text("eventId") ?: return null
            val userId = fields.text("userId") ?: return null
            val category = fields.text("category") ?: return null
            val type = EventType.parse(fields.text("type")) ?: return null
            val eventTime = fields.long("eventTime") ?: return null
            if (eventId.isBlank() || userId.isBlank() || category.isBlank()) return null
            if (eventTime <= 0) return null
            val position = fields.long("position")?.toInt() ?: 0
            if (position < 0) return null
            return FeedEvent(
                eventId = eventId,
                userId = userId,
                itemId = fields.text("itemId") ?: "",
                category = category,
                type = type,
                position = position,
                eventTime = eventTime,
            )
        }

        private fun Map<String, JsonValue>.text(name: String): String? =
            (this[name] as? JsonValue.Text)?.value

        private fun Map<String, JsonValue>.long(name: String): Long? =
            (this[name] as? JsonValue.Number)?.value?.toLong()
    }
}
