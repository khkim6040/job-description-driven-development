package com.example.mldataplatform.domain

import java.util.UUID

/**
 * The single event contract shared by every upstream feed surface in this demo.
 *
 * In the real platform each source service owns its own schema (and 100+ streams exist);
 * here one flat envelope is enough to exercise the pipeline.
 */
enum class FeedEventType {
    /** A feed card was rendered for the user. */
    IMPRESSION,

    /** The user opened the card. */
    CLICK,

    /** The user explicitly hid/dismissed the card. */
    HIDE,

    /** The user browsed a category page (no item involved). */
    CATEGORY_VIEW,
}

data class FeedEvent(
    val eventId: String = UUID.randomUUID().toString(),
    val userId: String,
    val itemId: String,
    val category: String,
    val type: FeedEventType,
    val position: Int = 0,
    /** Epoch millis, stamped by the producer at the moment the action happened. */
    val eventTime: Long = System.currentTimeMillis(),
)

/** One user's feature deltas folded from a single consumer batch. */
data class UserFeatureDelta(
    val userId: String,
    val impressions: Long = 0,
    val clicks: Long = 0,
    val hides: Long = 0,
    val lastEventAt: Long = 0,
    val lastClickAt: Long = 0,
    val lastCategory: String = "",
    val categoryCounts: Map<String, Long> = emptyMap(),
)

data class CategoryCount(val category: String, val count: Long)

/**
 * What the serving path returns for one user. `found = false` means the feature store has
 * no entry yet (cold start) - the caller is expected to fall back to defaults rather than
 * fail the request.
 */
data class UserFeatureView(
    val userId: String,
    val found: Boolean,
    val impressions: Long = 0,
    val clicks: Long = 0,
    val hides: Long = 0,
    val ctr: Double = 0.0,
    val lastEventAt: Long? = null,
    val lastClickAt: Long? = null,
    val lastCategory: String? = null,
    val topCategories: List<CategoryCount> = emptyList(),
    val updatedAt: Long? = null,
    val servedAt: Long = System.currentTimeMillis(),
)
