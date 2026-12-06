package com.example.mldataplatform.quality

import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicLongArray
import kotlin.math.ceil
import kotlin.math.round

/**
 * A fixed-size latency reservoir that answers "what is my p99.9 right now?" without pulling
 * in a metrics backend.
 *
 * Each record is one array store, so it is cheap enough to sit directly on the serving path.
 * A snapshot copies the window, sorts it, and reads the requested quantiles - O(n log n),
 * which is fine because it only runs when someone asks for metrics.
 */
class LatencyTracker(private val capacity: Int = 10_000) {

    init {
        require(capacity > 0) { "capacity must be positive" }
    }

    private val samples = AtomicLongArray(capacity)
    private val cursor = AtomicInteger(0)
    private val recorded = AtomicLong(0)

    fun record(nanos: Long) {
        val slot = cursor.getAndUpdate { (it + 1) % capacity }
        samples.set(slot, nanos)
        recorded.incrementAndGet()
    }

    fun snapshot(): LatencySnapshot {
        val size = minOf(recorded.get(), capacity.toLong()).toInt()
        if (size == 0) return LatencySnapshot.EMPTY

        val window = LongArray(size)
        var total = 0L
        for (i in 0 until size) {
            val value = samples.get(i)
            window[i] = value
            total += value
        }
        window.sort()

        return LatencySnapshot(
            count = recorded.get(),
            avgMs = round2((total.toDouble() / size) / NANOS_PER_MS),
            p50Ms = round2(quantile(window, 0.50) / NANOS_PER_MS),
            p99Ms = round2(quantile(window, 0.99) / NANOS_PER_MS),
            p999Ms = round2(quantile(window, 0.999) / NANOS_PER_MS),
            maxMs = round2(window[size - 1].toDouble() / NANOS_PER_MS),
        )
    }

    private fun quantile(sorted: LongArray, q: Double): Double {
        val index = (ceil(q * sorted.size).toInt() - 1).coerceIn(0, sorted.size - 1)
        return sorted[index].toDouble()
    }

    private fun round2(value: Double): Double = round(value * 100) / 100

    private companion object {
        const val NANOS_PER_MS = 1_000_000.0
    }
}

data class LatencySnapshot(
    val count: Long,
    val avgMs: Double,
    val p50Ms: Double,
    val p99Ms: Double,
    val p999Ms: Double,
    val maxMs: Double,
) {
    companion object {
        val EMPTY = LatencySnapshot(0, 0.0, 0.0, 0.0, 0.0, 0.0)
    }
}
