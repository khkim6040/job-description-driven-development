package server

import (
	"context"
	"net"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"

	"feature-serving/gen/fspb"
	"feature-serving/internal/ratelimit"
	"feature-serving/internal/store"
	"feature-serving/internal/telemetry"
)

// newTestClient runs the real gRPC server over an in-memory listener, so the test exercises
// the generated stubs, the service and the store together without a network port.
func newTestClient(t *testing.T) (fspb.FeatureStoreServiceClient, *miniredis.Miniredis) {
	t.Helper()
	mr := miniredis.RunT(t)
	redisStore := store.NewRedis(store.RedisOptions{Addr: mr.Addr()})
	tracker := telemetry.NewTracker(1000, time.Now())
	service := New(redisStore, tracker, DefaultBudget(), 3, nil)

	lis := bufconn.Listen(1 << 20)
	grpcServer := grpc.NewServer()
	fspb.RegisterFeatureStoreServiceServer(grpcServer, service)
	go func() { _ = grpcServer.Serve(lis) }()
	t.Cleanup(grpcServer.Stop)

	conn, err := grpc.NewClient("passthrough:///bufnet",
		grpc.WithContextDialer(func(ctx context.Context, _ string) (net.Conn, error) {
			return lis.DialContext(ctx)
		}),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return fspb.NewFeatureStoreServiceClient(conn), mr
}

func TestGetFeaturesHitAndMiss(t *testing.T) {
	client, mr := newTestClient(t)
	mr.HSet(store.UserKey("u-1"), "impressions", "100", "clicks", "20", "ctr", "0.2",
		"last_event_at", "1764890000000", "last_category", "fashion", "cat:fashion", "40")

	ctx := context.Background()
	hit, err := client.GetFeatures(ctx, &fspb.GetFeaturesRequest{UserId: "u-1"})
	if err != nil {
		t.Fatalf("hit: %v", err)
	}
	if !hit.GetFeatures().GetFound() || hit.GetFeatures().GetSource() != "redis" {
		t.Fatalf("hit response: %+v", hit.GetFeatures())
	}
	if hit.GetFeatures().GetImpressions() != 100 || hit.GetFeatures().GetCtr() != 0.2 {
		t.Fatalf("hit fields: %+v", hit.GetFeatures())
	}
	if hit.GetFeatures().GetServedAt() == 0 {
		t.Fatal("served_at must be stamped")
	}

	miss, err := client.GetFeatures(ctx, &fspb.GetFeaturesRequest{UserId: "u-404"})
	if err != nil {
		t.Fatalf("cold start must not error: %v", err)
	}
	if miss.GetFeatures().GetFound() || miss.GetFeatures().GetSource() != "miss" {
		t.Fatalf("cold start response: %+v", miss.GetFeatures())
	}
}

func TestGetFeaturesRejectsEmptyUserID(t *testing.T) {
	client, _ := newTestClient(t)
	_, err := client.GetFeatures(context.Background(), &fspb.GetFeaturesRequest{UserId: "  "})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("expected InvalidArgument, got %v", err)
	}
}

func TestBatchPreservesOrderAndLimitsSize(t *testing.T) {
	client, mr := newTestClient(t)
	mr.HSet(store.UserKey("u-2"), "impressions", "7", "clicks", "1")
	ctx := context.Background()

	resp, err := client.BatchGetFeatures(ctx, &fspb.BatchGetFeaturesRequest{UserIds: []string{"u-1", "u-2"}})
	if err != nil {
		t.Fatalf("batch: %v", err)
	}
	if len(resp.GetFeatures()) != 2 {
		t.Fatalf("got %d features", len(resp.GetFeatures()))
	}
	if resp.GetFeatures()[0].GetUserId() != "u-1" || resp.GetFeatures()[0].GetFound() {
		t.Fatalf("slot 0: %+v", resp.GetFeatures()[0])
	}
	if resp.GetFeatures()[1].GetUserId() != "u-2" || resp.GetFeatures()[1].GetImpressions() != 7 {
		t.Fatalf("slot 1: %+v", resp.GetFeatures()[1])
	}

	// The test service is built with maxBatch=3.
	if _, err := client.BatchGetFeatures(ctx, &fspb.BatchGetFeaturesRequest{
		UserIds: []string{"a", "b", "c", "d"},
	}); status.Code(err) != codes.InvalidArgument {
		t.Fatalf("expected InvalidArgument above the batch limit, got %v", err)
	}
	if _, err := client.BatchGetFeatures(ctx, &fspb.BatchGetFeaturesRequest{}); status.Code(err) != codes.InvalidArgument {
		t.Fatalf("expected InvalidArgument for an empty batch, got %v", err)
	}
}

func TestQualityMetricsMergeServingAndPipeline(t *testing.T) {
	client, mr := newTestClient(t)
	ctx := context.Background()
	for i := 0; i < 5; i++ {
		if _, err := client.GetFeatures(ctx, &fspb.GetFeaturesRequest{UserId: "u-1"}); err != nil {
			t.Fatalf("prime: %v", err)
		}
	}
	mr.HSet(store.QualityKey, "events_processed", "1000", "invalid_events", "10",
		"stale_events", "2", "clock_skew_events", "1", "users_created", "300", "last_batch_lag_ms", "8")

	quality, err := client.GetQualityMetrics(ctx, &fspb.GetQualityMetricsRequest{})
	if err != nil {
		t.Fatalf("quality: %v", err)
	}
	if quality.GetSingleRead().GetRequests() != 5 {
		t.Fatalf("single requests = %d", quality.GetSingleRead().GetRequests())
	}
	if quality.GetSingleRead().GetLatency().GetSamples() != 5 {
		t.Fatalf("latency samples = %d", quality.GetSingleRead().GetLatency().GetSamples())
	}
	if quality.GetPipeline().GetEventsProcessed() != 1000 || quality.GetPipeline().GetInvalidRate() != 0.01 {
		t.Fatalf("pipeline: %+v", quality.GetPipeline())
	}
	if quality.GetStatus() != "OK" {
		t.Fatalf("status = %q", quality.GetStatus())
	}
}

func TestQualityMetricsDegradeOnInvalidData(t *testing.T) {
	client, mr := newTestClient(t)
	mr.HSet(store.QualityKey, "events_processed", "100", "invalid_events", "40")

	quality, err := client.GetQualityMetrics(context.Background(), &fspb.GetQualityMetricsRequest{})
	if err != nil {
		t.Fatalf("quality: %v", err)
	}
	if quality.GetStatus() != "DEGRADED" {
		t.Fatalf("status = %q, want DEGRADED", quality.GetStatus())
	}
}

// The limiter sits in front of the store: over budget is RESOURCE_EXHAUSTED, a limiter that
// cannot answer is UNAVAILABLE (fail-closed), and both are counted as rejections.
func TestRateLimiterRejectsOverBudgetAndFailsClosed(t *testing.T) {
	mr := miniredis.RunT(t)
	limiter := ratelimit.New(ratelimit.Options{Addr: mr.Addr(), PerSecond: 1, Timeout: 50 * time.Millisecond, PoolSize: 2})
	defer limiter.Close()
	tracker := telemetry.NewTracker(100, time.Now())
	service := New(store.NewRedis(store.RedisOptions{Addr: mr.Addr()}), tracker, DefaultBudget(), 3, limiter)

	ctx := metadata.NewIncomingContext(context.Background(), metadata.Pairs(CallerHeader, "svc-a"))
	if _, err := service.GetFeatures(ctx, &fspb.GetFeaturesRequest{UserId: "u-1"}); err != nil {
		t.Fatalf("first request within budget: %v", err)
	}
	_, err := service.GetFeatures(ctx, &fspb.GetFeaturesRequest{UserId: "u-1"})
	if status.Code(err) != codes.ResourceExhausted {
		t.Fatalf("over budget: got %v, want ResourceExhausted", err)
	}

	mr.Close()
	_, err = service.BatchGetFeatures(ctx, &fspb.BatchGetFeaturesRequest{UserIds: []string{"u-1"}})
	if status.Code(err) != codes.Unavailable {
		t.Fatalf("limiter down: got %v, want Unavailable", err)
	}
	report := tracker.Report("OK")
	if report.Incoming != 3 || report.Rejected.RateLimited != 1 || report.Rejected.LimiterUnavailable != 1 {
		t.Fatalf("counters: %+v", report)
	}
}
