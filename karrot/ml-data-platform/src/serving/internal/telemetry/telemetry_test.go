package telemetry

import (
	"strings"
	"testing"
	"time"
)

func TestWindowPercentilesNearestRank(t *testing.T) {
	w := NewWindow(1000)
	for i := 1; i <= 100; i++ {
		w.Observe(float64(i))
	}
	lat := w.Snapshot()
	if lat.Samples != 100 {
		t.Fatalf("samples = %d", lat.Samples)
	}
	if lat.P50 != 50 {
		t.Fatalf("p50 = %v, want 50", lat.P50)
	}
	if lat.P99 != 99 {
		t.Fatalf("p99 = %v, want 99", lat.P99)
	}
	if lat.P999 != 100 {
		t.Fatalf("p99.9 = %v, want 100 (the slowest sample)", lat.P999)
	}
	if lat.Max != 100 {
		t.Fatalf("max = %v", lat.Max)
	}
}

func TestWindowKeepsOnlyTheNewestSamples(t *testing.T) {
	w := NewWindow(10)
	for i := 0; i < 10; i++ {
		w.Observe(1)
	}
	for i := 0; i < 10; i++ {
		w.Observe(100)
	}
	lat := w.Snapshot()
	if lat.Samples != 10 {
		t.Fatalf("samples = %d, want the window size", lat.Samples)
	}
	if lat.P50 != 100 || lat.Max != 100 {
		t.Fatalf("window did not roll over: %+v", lat)
	}
}

func TestWindowEmpty(t *testing.T) {
	lat := NewWindow(5).Snapshot()
	if lat.Samples != 0 || lat.P50 != 0 || lat.Max != 0 {
		t.Fatalf("empty window: %+v", lat)
	}
}

func TestTrackerCountsHitsAndMisses(t *testing.T) {
	tracker := NewTracker(100, time.Now())
	tracker.ObserveSingle(2*time.Millisecond, true)
	tracker.ObserveSingle(4*time.Millisecond, false)
	tracker.ObserveBatch(9*time.Millisecond, 18, 2)
	tracker.ObserveError()

	report := tracker.Report("OK")
	if report.Single.Requests != 2 || report.Single.Hits != 1 || report.Single.Misses != 1 {
		t.Fatalf("single: %+v", report.Single)
	}
	if report.Batch.Requests != 1 || report.Batch.Hits != 18 || report.Batch.Misses != 2 {
		t.Fatalf("batch: %+v", report.Batch)
	}
	if report.Errors != 1 {
		t.Fatalf("errors = %d", report.Errors)
	}
	if report.Single.Latency.Samples != 2 {
		t.Fatalf("latency samples = %d", report.Single.Latency.Samples)
	}
}

func TestPrometheusCounters(t *testing.T) {
	tracker := NewTracker(10, time.Now())
	tracker.ObserveIncoming()
	tracker.ObserveIncoming()
	tracker.ObserveRejected(false)
	var out strings.Builder
	tracker.WritePrometheus(&out)
	for _, line := range []string{
		"feature_serving_requests_total 2\n",
		"feature_serving_rejections_total{reason=\"limiter_unavailable\"} 1\n",
		"feature_serving_rejections_total{reason=\"rate_limited\"} 0\n",
	} {
		if !strings.Contains(out.String(), line) {
			t.Fatalf("missing %q in:\n%s", line, out.String())
		}
	}
}
