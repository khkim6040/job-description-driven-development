// Command feature-serving is the Go + gRPC half of the demo: it answers feature lookups from
// Redis or DynamoDB (FEATURE_STORE) in one round trip per request (or per batch), optionally
// behind a fail-closed Redis rate limiter, and reports its own latency tail.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"runtime/metrics"
	"strconv"
	"syscall"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"

	"feature-serving/gen/fspb"
	"feature-serving/internal/ratelimit"
	"feature-serving/internal/server"
	"feature-serving/internal/store"
	"feature-serving/internal/telemetry"
)

func main() {
	var (
		healthcheck = flag.Bool("healthcheck", false, "dial the gRPC address, run a health check and exit")
		version     = flag.Bool("version", false, "print the build and exit")
	)
	flag.Parse()

	if *version {
		fmt.Println("feature-serving 0.2.0")
		return
	}

	grpcAddr := env("GRPC_ADDR", ":50051")
	if *healthcheck {
		os.Exit(runHealthcheck(grpcAddr))
	}

	logger := log.New(os.Stdout, "feature-serving ", log.LstdFlags|log.LUTC)
	metricsAddr := env("METRICS_ADDR", ":8080")

	var featureStore store.Store
	switch kind := env("FEATURE_STORE", "redis"); kind {
	case "redis":
		featureStore = store.NewRedis(store.RedisOptions{
			Addr:     env("REDIS_ADDR", "localhost:6379"),
			Password: os.Getenv("REDIS_PASSWORD"),
			PoolSize: envInt("REDIS_POOL_SIZE", 64),
			Timeout:  time.Duration(envInt("REDIS_TIMEOUT_MS", 500)) * time.Millisecond,
		})
	case "dynamodb":
		dynamoStore, err := store.NewDynamo(context.Background(), store.DynamoOptions{
			Endpoint: os.Getenv("DYNAMODB_ENDPOINT"),
			Table:    env("DYNAMODB_TABLE", store.DefaultFeaturesTable),
			MaxConns: envInt("DYNAMODB_MAX_CONNS", 128),
		})
		if err != nil {
			logger.Fatalf("dynamodb store: %v", err)
		}
		featureStore = dynamoStore
	default:
		logger.Fatalf("FEATURE_STORE must be redis or dynamodb, got %q", kind)
	}
	defer featureStore.Close()

	// RATE_LIMIT_PER_SECOND > 0 turns on the per-caller limiter; 0 keeps the original behaviour.
	var limiter *ratelimit.Limiter
	if perSecond := envInt("RATE_LIMIT_PER_SECOND", 0); perSecond > 0 {
		limiter = ratelimit.New(ratelimit.Options{
			Addr:      env("RATE_LIMIT_REDIS_ADDR", env("REDIS_ADDR", "localhost:6379")),
			PerSecond: int64(perSecond),
			Timeout:   time.Duration(envInt("RATE_LIMIT_TIMEOUT_MS", 10)) * time.Millisecond,
			PoolSize:  envInt("RATE_LIMIT_POOL_SIZE", 128),
		})
		defer limiter.Close()
	}

	startedAt := time.Now()
	tracker := telemetry.NewTracker(envInt("LATENCY_WINDOW", 20000), startedAt)
	service := server.New(featureStore, tracker, server.DefaultBudget(), envInt("MAX_BATCH_USERS", server.DefaultMaxBatchUsers), limiter)
	service.SlowLog = time.Duration(envInt("SLOW_LOG_MS", 0)) * time.Millisecond
	if service.SlowLog > 0 {
		go logSchedLatency(100 * time.Millisecond)
	}

	grpcServer := grpc.NewServer(
		grpc.MaxRecvMsgSize(4<<20),
		grpc.MaxSendMsgSize(8<<20),
	)
	fspb.RegisterFeatureStoreServiceServer(grpcServer, service)

	healthServer := health.NewServer()
	healthpb.RegisterHealthServer(grpcServer, healthServer)
	healthServer.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)
	// Reflection is on so grpcurl and k6 can discover the schema without a local .proto copy.
	reflection.Register(grpcServer)

	lis, err := net.Listen("tcp", grpcAddr)
	if err != nil {
		logger.Fatalf("listen %s: %v", grpcAddr, err)
	}

	metricsServer := &http.Server{
		Addr:              metricsAddr,
		Handler:           metricsHandler(service, featureStore, tracker, logger),
		ReadHeaderTimeout: 2 * time.Second,
	}
	go func() {
		logger.Printf("metrics on %s", metricsAddr)
		if err := metricsServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Fatalf("metrics server: %v", err)
		}
	}()

	go func() {
		logger.Printf("gRPC on %s (reflection enabled)", grpcAddr)
		if err := grpcServer.Serve(lis); err != nil {
			logger.Fatalf("grpc serve: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	logger.Println("shutting down")

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = metricsServer.Shutdown(ctx)
	grpcServer.GracefulStop()
}

// metricsHandler serves the same numbers as GetQualityMetrics, for humans and for a scrape.
func metricsHandler(service *server.Service, s store.Store, tracker *telemetry.Tracker, logger *log.Logger) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/metrics/prometheus", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		tracker.WritePrometheus(w)
	})
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if _, err := s.PipelineQuality(ctx); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "feature store unavailable"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("/metrics", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		pipeline, err := s.PipelineQuality(ctx)
		if err != nil {
			logger.Printf("quality read failed: %v", err)
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": err.Error()})
			return
		}
		report := service.ReportWith(pipeline)
		writeJSON(w, http.StatusOK, map[string]any{
			"status":        report.Status,
			"startedAt":     report.StartedAt,
			"uptimeSeconds": report.UptimeSeconds,
			"errors":        report.Errors,
			"incoming":      report.Incoming,
			"rejected":      report.Rejected,
			"serving": map[string]any{
				"single": report.Single,
				"batch":  report.Batch,
			},
			"pipeline": pipeline,
		})
	})
	return mux
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}

// runHealthcheck is how the container healthcheck knows the service can serve, not just that
// the process exists: it performs a real gRPC health call over the network.
func runHealthcheck(addr string) int {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, err := grpc.NewClient(addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		fmt.Fprintf(os.Stderr, "dial %s: %v\n", addr, err)
		return 1
	}
	defer conn.Close()
	resp, err := healthpb.NewHealthClient(conn).Check(ctx, &healthpb.HealthCheckRequest{})
	if err != nil {
		fmt.Fprintf(os.Stderr, "health check: %v\n", err)
		return 1
	}
	if resp.GetStatus() != healthpb.HealthCheckResponse_SERVING {
		fmt.Fprintf(os.Stderr, "not serving: %s\n", resp.GetStatus())
		return 1
	}
	return 0
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) int {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}

// logSchedLatency logs, every interval with any, how many goroutine wake-ups waited 1ms or more
// to get a CPU after becoming runnable (Go runtime's sampled /sched/latencies). Diagnosis only.
func logSchedLatency(every time.Duration) {
	sample := []metrics.Sample{{Name: "/sched/latencies:seconds"}}
	var prev []uint64
	for range time.Tick(every) {
		metrics.Read(sample)
		h := sample[0].Value.Float64Histogram()
		if prev != nil {
			var over1ms, over10ms uint64
			maxMs := 0.0
			for i, c := range h.Counts {
				d := c - prev[i]
				if d == 0 || h.Buckets[i] < 0.001 {
					continue
				}
				over1ms += d
				if h.Buckets[i] >= 0.01 {
					over10ms += d
				}
				maxMs = h.Buckets[i] * 1000
			}
			if over1ms > 0 {
				log.Printf("sched t_ms=%d over1ms=%d over10ms=%d max_ms=%.1f", time.Now().UnixMilli(), over1ms, over10ms, maxMs)
			}
		}
		prev = append(prev[:0], h.Counts...)
	}
}
