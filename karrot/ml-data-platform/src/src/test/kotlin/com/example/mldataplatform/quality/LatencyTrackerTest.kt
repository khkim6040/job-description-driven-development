package com.example.mldataplatform.quality

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class LatencyTrackerTest {

    @Test
    fun `empty tracker reports zeros`() {
        val snapshot = LatencyTracker(16).snapshot()

        assertEquals(LatencySnapshot.EMPTY, snapshot)
    }

    @Test
    fun `percentiles are computed over recorded samples`() {
        val tracker = LatencyTracker(1_000)
        for (ms in 1..1_000) {
            tracker.record(ms * 1_000_000L)
        }

        val snapshot = tracker.snapshot()

        assertEquals(1_000, snapshot.count)
        assertEquals(500.0, snapshot.p50Ms)
        assertEquals(990.0, snapshot.p99Ms)
        assertEquals(999.0, snapshot.p999Ms)
        assertEquals(1_000.0, snapshot.maxMs)
        assertEquals(500.5, snapshot.avgMs)
    }

    @Test
    fun `the window keeps only the most recent samples`() {
        val tracker = LatencyTracker(10)
        repeat(5) { tracker.record(1_000_000L) }
        repeat(10) { tracker.record(2_000_000L) }

        val snapshot = tracker.snapshot()

        assertEquals(15, snapshot.count)
        assertEquals(2.0, snapshot.p50Ms)
        assertEquals(2.0, snapshot.maxMs)
    }
}
