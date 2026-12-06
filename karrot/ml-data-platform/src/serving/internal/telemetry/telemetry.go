// Package telemetry keeps the numbers the service reports about itself: rolling latency
// percentiles per endpoint plus request/hit counters. The window is in-process on purpose —
// a serving pod reports its own tail, and an external scrape aggregates across pods later.
package telemetry

import (
	"fmt"
	"io"
	"math"
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

// Latency is a percentile snapshot in milliseconds.
type Latency struct {
	P50     float64 `json:"p50"`
	P99     float64 `json:"p99"`
	P999    float64 `json:"p99_9"`
	Max     float64 `json:"max"`
	Samples int64   `json:"samples"`
}

// Endpoint is the per-RPC view.
type Endpoint struct {
	Requests int64   `json:"requests"`
	Hits     int64   `json:"hits"`
	Misses   int64   `json:"misses"`
	Latency  Latency `json:"latencyMs"`
}

// Rejected counts requests turned away before the feature store was read.
type Rejected struct {
	RateLimited        int64 `json:"rateLimited"`
	LimiterUnavailable int64 `json:"limiterUnavailable"`
}

// Report is what the HTTP metrics endpoint and the gRPC quality RPC expose.
type Report struct {
	Status        string   `json:"status"`
	StartedAt     string   `json:"startedAt"`
	UptimeSeconds int64    `json:"uptimeSeconds"`
	Errors        int64    `json:"errors"`
	Incoming      int64    `json:"incoming"`
	Rejected      Rejected `json:"rejected"`
	Single        Endpoint `json:"single"`
	Batch         Endpoint `json:"batch"`
}

// Window is a fixed-size ring of samples. It is the same idea as a histogram with exact
// percentiles: bounded memory, no bucket-boundary error, at the cost of reporting the tail of
// the last N requests rather than of all time.
type Window struct {
	mu     sync.Mutex
	values []float64
	next   int
	filled int
}

// NewWindow allocates a window. 20,000 samples is a few hundred KB and covers a minute of
// traffic at 300 rps — enough to see a p99.9 without holding the process's whole history.
func NewWindow(size int) *Window {
	if size <= 0 {
		size = 1
	}
	return &Window{values: make([]float64, size)}
}

// Observe records one latency sample in milliseconds.
func (w *Window) Observe(ms float64) {
	w.mu.Lock()
	w.values[w.next] = ms
	w.next = (w.next + 1) % len(w.values)
	if w.filled < len(w.values) {
		w.filled++
	}
	w.mu.Unlock()
}

// Snapshot computes percentiles with the nearest-rank method: p99.9 is the ceil(0.999*N)-th
// smallest sample. With few samples that is simply the slowest request, which is the honest
// reading — a 500-sample run cannot say anything about a 0.1% tail.
func (w *Window) Snapshot() Latency {
	w.mu.Lock()
	n := w.filled
	samples := make([]float64, n)
	if n < len(w.values) {
		copy(samples, w.values[:n])
	} else {
		copy(samples, w.values)
	}
	w.mu.Unlock()
	if n == 0 {
		return Latency{}
	}
	sort.Float64s(samples)
	return Latency{
		P50:     percentile(samples, 0.50),
		P99:     percentile(samples, 0.99),
		P999:    percentile(samples, 0.999),
		Max:     samples[n-1],
		Samples: int64(n),
	}
}

func percentile(sorted []float64, q float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	idx := int(math.Ceil(q*float64(len(sorted)))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(sorted) {
		idx = len(sorted) - 1
	}
	return sorted[idx]
}

// Tracker aggregates per-endpoint counters and windows. All methods are safe for concurrent
// use: gRPC serves every RPC on its own goroutine.
type Tracker struct {
	startedAt time.Time
	single    *Window
	batch     *Window

	singleRequests atomic.Int64
	singleHits     atomic.Int64
	singleMisses   atomic.Int64
	batchRequests  atomic.Int64
	batchHits      atomic.Int64
	batchMisses    atomic.Int64
	errors         atomic.Int64

	incoming            atomic.Int64
	rejectedLimited     atomic.Int64
	rejectedUnavailable atomic.Int64
}

// NewTracker builds a tracker with equal-sized windows for single and batch reads.
func NewTracker(windowSize int, startedAt time.Time) *Tracker {
	return &Tracker{
		startedAt: startedAt,
		single:    NewWindow(windowSize),
		batch:     NewWindow(windowSize),
	}
}

// ObserveSingle records one GetFeatures call and whether it was a store hit.
func (t *Tracker) ObserveSingle(d time.Duration, hit bool) {
	t.singleRequests.Add(1)
	if hit {
		t.singleHits.Add(1)
	} else {
		t.singleMisses.Add(1)
	}
	t.single.Observe(float64(d.Microseconds()) / 1000.0)
}

// ObserveBatch records one BatchGetFeatures call. Its latency is for the whole batch, not per
// user, because that is what the caller waits for.
func (t *Tracker) ObserveBatch(d time.Duration, hits, misses int) {
	t.batchRequests.Add(1)
	t.batchHits.Add(int64(hits))
	t.batchMisses.Add(int64(misses))
	t.batch.Observe(float64(d.Microseconds()) / 1000.0)
}

// ObserveError counts a failed lookup. Errors are counted separately from misses: a miss is a
// cold-start user, an error is the store not answering.
func (t *Tracker) ObserveError() { t.errors.Add(1) }

// ObserveIncoming counts every request that reaches a feature RPC, rejected or not.
func (t *Tracker) ObserveIncoming() { t.incoming.Add(1) }

// ObserveRejected counts a request the rate limiter turned away: over budget, or the limiter
// could not decide in time.
func (t *Tracker) ObserveRejected(overBudget bool) {
	if overBudget {
		t.rejectedLimited.Add(1)
	} else {
		t.rejectedUnavailable.Add(1)
	}
}

// WritePrometheus renders the counters in the Prometheus text format for the alert rules.
// Latency stays out: percentiles are measured exactly by the JSON window and by k6.
func (t *Tracker) WritePrometheus(w io.Writer) {
	fmt.Fprintf(w, "# TYPE feature_serving_requests_total counter\n")
	fmt.Fprintf(w, "feature_serving_requests_total %d\n", t.incoming.Load())
	fmt.Fprintf(w, "# TYPE feature_serving_rejections_total counter\n")
	fmt.Fprintf(w, "feature_serving_rejections_total{reason=\"rate_limited\"} %d\n", t.rejectedLimited.Load())
	fmt.Fprintf(w, "feature_serving_rejections_total{reason=\"limiter_unavailable\"} %d\n", t.rejectedUnavailable.Load())
}

// Report renders the current snapshot. status is supplied by the caller because "healthy"
// depends on the service's own SLO budgets, not on this package.
func (t *Tracker) Report(status string) Report {
	singleLatency := t.single.Snapshot()
	batchLatency := t.batch.Snapshot()
	return Report{
		Status:        status,
		StartedAt:     t.startedAt.UTC().Format(time.RFC3339),
		UptimeSeconds: int64(time.Since(t.startedAt).Seconds()),
		Errors:        t.errors.Load(),
		Incoming:      t.incoming.Load(),
		Rejected: Rejected{
			RateLimited:        t.rejectedLimited.Load(),
			LimiterUnavailable: t.rejectedUnavailable.Load(),
		},
		Single: Endpoint{
			Requests: t.singleRequests.Load(),
			Hits:     t.singleHits.Load(),
			Misses:   t.singleMisses.Load(),
			Latency:  singleLatency,
		},
		Batch: Endpoint{
			Requests: t.batchRequests.Load(),
			Hits:     t.batchHits.Load(),
			Misses:   t.batchMisses.Load(),
			Latency:  batchLatency,
		},
	}
}

// SingleLatency exposes the single-read window for the status decision.
func (t *Tracker) SingleLatency() Latency {
	return t.single.Snapshot()
}
