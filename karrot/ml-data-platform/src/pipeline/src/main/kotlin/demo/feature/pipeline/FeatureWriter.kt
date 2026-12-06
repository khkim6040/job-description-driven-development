package demo.feature.pipeline

import demo.feature.model.UserFeatureDelta

data class WriteResult(val usersWritten: Int, val usersCreated: Long)

/**
 * The pipeline's only output. Kept as an interface so the batch processor can be tested without
 * a Redis server, and so a second backend (DynamoDB, the posting's source of truth) could be
 * added without touching the fold logic.
 */
interface FeatureWriter : AutoCloseable {
    /** Applies every user's delta; returns how many hashes were created by this call. */
    fun applyAll(deltas: Map<String, UserFeatureDelta>, writtenAtMs: Long): WriteResult

    /** Adds data-quality counters (monotonic totals) to the store. */
    fun addCounters(fields: Map<String, Long>)

    /** Sets gauge-style fields, such as the newest batch's processing lag. */
    fun setGauges(fields: Map<String, Double>)
}
