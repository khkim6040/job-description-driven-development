// Package server implements the gRPC surface: single and batch feature reads plus the quality
// report. Every RPC is one store round trip (single) or one pipeline (batch) — no fan-out.
package server

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http/httptrace"
	"strings"
	"sync/atomic"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	"feature-serving/gen/fspb"
	"feature-serving/internal/ratelimit"
	"feature-serving/internal/store"
	"feature-serving/internal/telemetry"
)

// CallerHeader is the gRPC metadata key that names the calling service for rate limiting.
const CallerHeader = "x-caller-id"

// DefaultMaxBatchUsers is the batch size a recommender page needs. Anything above it is a
// caller bug, not a bigger request: a 10,000-user batch would hold one connection for a
// millisecond-scale time and make the tail of every other request worse.
const DefaultMaxBatchUsers = 500

// Budget decides when the service calls itself DEGRADED. The defaults are the posting's own
// numbers, so the quality endpoint and the k6 thresholds tell the same story.
type Budget struct {
	P999BudgetMs         float64
	InvalidRateBudget    float64
	MinSamplesForLatency int64
}

// DefaultBudget is the posting's serving budget plus a data-quality threshold this demo chose.
func DefaultBudget() Budget {
	return Budget{
		P999BudgetMs:         30,
		InvalidRateBudget:    0.05,
		MinSamplesForLatency: 100,
	}
}

// Service is the gRPC implementation.
type Service struct {
	fspb.UnimplementedFeatureStoreServiceServer

	store    store.Store
	tracker  *telemetry.Tracker
	budget   Budget
	maxBatch int
	limiter  *ratelimit.Limiter // nil: no rate limiting

	// SlowLog > 0 logs every GetFeatures that took at least this long inside the handler, split
	// into rate-limit check and store read, with the caller's x-request-id (diagnosis only).
	SlowLog time.Duration
}

// New wires the service to a store, a tracker and an optional rate limiter.
func New(s store.Store, tracker *telemetry.Tracker, budget Budget, maxBatch int, limiter *ratelimit.Limiter) *Service {
	if maxBatch <= 0 {
		maxBatch = DefaultMaxBatchUsers
	}
	return &Service{
		store:    s,
		tracker:  tracker,
		budget:   budget,
		maxBatch: maxBatch,
		limiter:  limiter,
	}
}

// admit asks the rate limiter, per calling service, before the feature store is read. A
// limiter that cannot answer rejects the request (fail-closed, experiment 01).
func (s *Service) admit(ctx context.Context) error {
	if s.limiter == nil {
		return nil
	}
	err := s.limiter.Allow(ctx, callerID(ctx))
	switch {
	case err == nil:
		return nil
	case errors.Is(err, ratelimit.ErrLimited):
		s.tracker.ObserveRejected(true)
		return status.Error(codes.ResourceExhausted, "rate limit exceeded")
	default:
		s.tracker.ObserveRejected(false)
		return status.Error(codes.Unavailable, "rate limiter unavailable")
	}
}

func callerID(ctx context.Context) string {
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if v := md.Get(CallerHeader); len(v) > 0 && v[0] != "" {
			return v[0]
		}
	}
	return "unknown"
}

// GetFeatures serves one user. A cold start is a successful response with found=false.
func (s *Service) GetFeatures(ctx context.Context, req *fspb.GetFeaturesRequest) (*fspb.GetFeaturesResponse, error) {
	start := time.Now()
	s.tracker.ObserveIncoming()
	userID := strings.TrimSpace(req.GetUserId())
	if userID == "" {
		return nil, status.Error(codes.InvalidArgument, "user_id is required")
	}
	if err := s.admit(ctx); err != nil {
		s.logSlow(ctx, start, time.Since(start), 0, nil, "rejected")
		return nil, err
	}
	admitted := time.Since(start)

	var trace *storeTrace
	if s.SlowLog > 0 {
		ctx, trace = withStoreTrace(ctx)
	}
	view, err := s.store.Get(ctx, userID)
	elapsed := time.Since(start)
	if err != nil {
		s.tracker.ObserveError()
		s.tracker.ObserveSingle(elapsed, false)
		s.logSlow(ctx, start, admitted, elapsed-admitted, trace, "error")
		return nil, status.Errorf(codes.Unavailable, "feature store lookup failed: %v", err)
	}

	s.tracker.ObserveSingle(elapsed, view.Found)
	s.logSlow(ctx, start, admitted, elapsed-admitted, trace, "ok")
	return &fspb.GetFeaturesResponse{Features: toProto(view)}, nil
}

func (s *Service) logSlow(ctx context.Context, start time.Time, limiter, store time.Duration, trace *storeTrace, outcome string) {
	if s.SlowLog <= 0 || limiter+store < s.SlowLog {
		return
	}
	id := ""
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if v := md.Get("x-request-id"); len(v) > 0 {
			id = v[0]
		}
	}
	attempt := ""
	if trace != nil && trace.attempts.Load() > 0 {
		ms := func(from, to *atomic.Int64) float64 { return float64(to.Load()-from.Load()) / 1e6 }
		attempt = fmt.Sprintf(" attempts=%d reused=%t conn_wait_ms=%.2f ttfb_ms=%.2f",
			trace.attempts.Load(), trace.reused.Load(), ms(&trace.getConn, &trace.gotConn), ms(&trace.wrote, &trace.firstByte))
	}
	log.Printf("slow id=%s start_ms=%d limiter_ms=%.2f store_ms=%.2f outcome=%s%s",
		id, start.UnixMilli(), float64(limiter.Microseconds())/1000, float64(store.Microseconds())/1000, outcome, attempt)
}

// storeTrace times the last HTTP attempt of a store read (DynamoDB): waiting for a pooled
// connection, and request written to first response byte. The hooks run on several goroutines.
type storeTrace struct {
	getConn, gotConn, wrote, firstByte atomic.Int64
	reused                             atomic.Bool
	attempts                           atomic.Int32
}

func withStoreTrace(ctx context.Context) (context.Context, *storeTrace) {
	t := &storeTrace{}
	now := func() int64 { return time.Now().UnixNano() }
	return httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{
		GetConn:              func(string) { t.attempts.Add(1); t.getConn.Store(now()) },
		GotConn:              func(info httptrace.GotConnInfo) { t.gotConn.Store(now()); t.reused.Store(info.Reused) },
		WroteRequest:         func(httptrace.WroteRequestInfo) { t.wrote.Store(now()) },
		GotFirstResponseByte: func() { t.firstByte.Store(now()) },
	}), t
}

// BatchGetFeatures serves up to maxBatch users, preserving request order. Missing users come
// back as found=false in their slot so the caller can align results by index.
func (s *Service) BatchGetFeatures(ctx context.Context, req *fspb.BatchGetFeaturesRequest) (*fspb.BatchGetFeaturesResponse, error) {
	start := time.Now()
	s.tracker.ObserveIncoming()
	userIDs := req.GetUserIds()
	if len(userIDs) == 0 {
		return nil, status.Error(codes.InvalidArgument, "user_ids must not be empty")
	}
	if len(userIDs) > s.maxBatch {
		return nil, status.Errorf(codes.InvalidArgument, "batch size %d exceeds the limit of %d", len(userIDs), s.maxBatch)
	}
	for i, id := range userIDs {
		if strings.TrimSpace(id) == "" {
			return nil, status.Errorf(codes.InvalidArgument, "user_ids[%d] is empty", i)
		}
	}
	if err := s.admit(ctx); err != nil {
		return nil, err
	}

	views, err := s.store.BatchGet(ctx, userIDs)
	elapsed := time.Since(start)
	if err != nil {
		s.tracker.ObserveError()
		s.tracker.ObserveBatch(elapsed, 0, len(userIDs))
		return nil, status.Errorf(codes.Unavailable, "feature store batch lookup failed: %v", err)
	}

	hits := 0
	out := make([]*fspb.UserFeatures, len(views))
	for i, view := range views {
		if view.Found {
			hits++
		}
		out[i] = toProto(view)
	}
	s.tracker.ObserveBatch(elapsed, hits, len(views)-hits)
	return &fspb.BatchGetFeaturesResponse{Features: out}, nil
}

// GetQualityMetrics merges the service's own latency windows with the pipeline's data-quality
// counters read from the feature store.
func (s *Service) GetQualityMetrics(ctx context.Context, _ *fspb.GetQualityMetricsRequest) (*fspb.GetQualityMetricsResponse, error) {
	pipeline, err := s.store.PipelineQuality(ctx)
	if err != nil {
		s.tracker.ObserveError()
		return nil, status.Errorf(codes.Unavailable, "quality counters unavailable: %v", err)
	}
	report := s.ReportWith(pipeline)
	return &fspb.GetQualityMetricsResponse{
		Status: report.Status,
		SingleRead: &fspb.EndpointQuality{
			Requests: report.Single.Requests,
			Hits:     report.Single.Hits,
			Misses:   report.Single.Misses,
			Latency: &fspb.LatencySnapshot{
				P50Ms:   report.Single.Latency.P50,
				P99Ms:   report.Single.Latency.P99,
				P99_9Ms: report.Single.Latency.P999,
				MaxMs:   report.Single.Latency.Max,
				Samples: report.Single.Latency.Samples,
			},
		},
		BatchRead: &fspb.EndpointQuality{
			Requests: report.Batch.Requests,
			Hits:     report.Batch.Hits,
			Misses:   report.Batch.Misses,
			Latency: &fspb.LatencySnapshot{
				P50Ms:   report.Batch.Latency.P50,
				P99Ms:   report.Batch.Latency.P99,
				P99_9Ms: report.Batch.Latency.P999,
				MaxMs:   report.Batch.Latency.Max,
				Samples: report.Batch.Latency.Samples,
			},
		},
		Pipeline: &fspb.PipelineQuality{
			EventsProcessed:  pipeline.EventsProcessed,
			BatchesProcessed: pipeline.BatchesProcessed,
			InvalidEvents:    pipeline.InvalidEvents,
			StaleEvents:      pipeline.StaleEvents,
			ClockSkewEvents:  pipeline.ClockSkewEvents,
			UsersCreated:     pipeline.UsersCreated,
			InvalidRate:      pipeline.InvalidRate,
			LastBatchLagMs:   pipeline.LastBatchLagMs,
		},
		UptimeSeconds: report.UptimeSeconds,
		Errors:        report.Errors,
	}, nil
}

// Report reads the pipeline counters and renders the quality report. Callers that already have
// the counters (the quality RPC, the metrics handler) use ReportWith to avoid a second read.
func (s *Service) Report(ctx context.Context) telemetry.Report {
	pipeline, err := s.store.PipelineQuality(ctx)
	if err != nil {
		s.tracker.ObserveError()
	}
	return s.ReportWith(pipeline)
}

// ReportWith decides OK/DEGRADED from a report plus the pipeline counters. The rule is
// deliberately blunt: the service is degraded if its own p99.9 broke the 30ms budget (with enough
// samples to mean something) or if the pipeline is feeding it mostly-invalid events.
func (s *Service) ReportWith(pipeline store.PipelineQuality) telemetry.Report {
	latency := s.tracker.SingleLatency()
	status := "OK"
	if latency.Samples >= s.budget.MinSamplesForLatency && latency.P999 > s.budget.P999BudgetMs {
		status = "DEGRADED"
	}
	if pipeline.EventsProcessed > 0 && pipeline.InvalidRate > s.budget.InvalidRateBudget {
		status = "DEGRADED"
	}
	return s.tracker.Report(status)
}

func toProto(view store.FeatureView) *fspb.UserFeatures {
	categories := make([]*fspb.CategoryCount, 0, len(view.TopCategories))
	for _, c := range view.TopCategories {
		categories = append(categories, &fspb.CategoryCount{Category: c.Category, Count: c.Count})
	}
	source := "miss"
	if view.Found {
		source = view.Source
	}
	return &fspb.UserFeatures{
		UserId:        view.UserID,
		Found:         view.Found,
		Impressions:   view.Impressions,
		Clicks:        view.Clicks,
		Hides:         view.Hides,
		Ctr:           view.CTR,
		LastEventAt:   view.LastEventAt,
		LastClickAt:   view.LastClickAt,
		LastCategory:  view.LastCategory,
		TopCategories: categories,
		UpdatedAt:     view.UpdatedAt,
		ServedAt:      time.Now().UnixMilli(),
		Source:        source,
	}
}
