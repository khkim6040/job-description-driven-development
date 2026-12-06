// Package store is the read side of the feature store: one Redis key per user, no fan-out.
package store

import (
	"context"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	// UserKeyPrefix is shared with the Kotlin pipeline (see RedisFeatureWriter.kt).
	UserKeyPrefix = "fs:user:"
	// QualityKey is the hash the pipeline keeps its data-quality counters in.
	QualityKey      = "fs:dq:counters"
	maxTopCategores = 3
)

// CategoryCount is one entry of a user's per-category counter.
type CategoryCount struct {
	Category string
	Count    int64
}

// FeatureView is the serving projection read out of the store. Found=false is a cold start,
// not an error: the recommender falls back to defaults instead of failing the feed request.
type FeatureView struct {
	UserID        string
	Found         bool
	Impressions   int64
	Clicks        int64
	Hides         int64
	CTR           float64
	LastEventAt   int64
	LastClickAt   int64
	LastCategory  string
	TopCategories []CategoryCount
	UpdatedAt     int64
	// Source names the store that answered ("redis" or "dynamodb"); empty on a miss.
	Source string
}

// PipelineQuality mirrors the counters the Kotlin pipeline writes into QualityKey.
type PipelineQuality struct {
	EventsProcessed  int64   `json:"eventsProcessed"`
	BatchesProcessed int64   `json:"batchesProcessed"`
	InvalidEvents    int64   `json:"invalidEvents"`
	StaleEvents      int64   `json:"staleEvents"`
	ClockSkewEvents  int64   `json:"clockSkewEvents"`
	UsersCreated     int64   `json:"usersCreated"`
	InvalidRate      float64 `json:"invalidRate"`
	LastBatchLagMs   float64 `json:"lastBatchLagMs"`
}

// Store is what the gRPC service needs from the feature store.
type Store interface {
	Get(ctx context.Context, userID string) (FeatureView, error)
	BatchGet(ctx context.Context, userIDs []string) ([]FeatureView, error)
	PipelineQuality(ctx context.Context) (PipelineQuality, error)
	Close() error
}

// RedisStore reads Redis hashes written by the Kotlin pipeline.
type RedisStore struct {
	rdb *redis.Client
}

// RedisOptions configures the client. A serving process holds one connection pool.
type RedisOptions struct {
	Addr     string
	Password string
	DB       int
	PoolSize int
	Timeout  time.Duration
}

// NewRedis builds the store. The pool size bounds how many lookups can be in flight from one
// pod; batch reads use a single pipeline, so they consume one connection regardless of size.
func NewRedis(opts RedisOptions) *RedisStore {
	poolSize := opts.PoolSize
	if poolSize <= 0 {
		poolSize = 64
	}
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 500 * time.Millisecond
	}
	rdb := redis.NewClient(&redis.Options{
		Addr:         opts.Addr,
		Password:     opts.Password,
		DB:           opts.DB,
		PoolSize:     poolSize,
		DialTimeout:  timeout,
		ReadTimeout:  timeout,
		WriteTimeout: timeout,
		PoolTimeout:  timeout,
	})
	return &RedisStore{rdb: rdb}
}

// UserKey is the key the pipeline writes and this service reads.
func UserKey(userID string) string { return UserKeyPrefix + userID }

// Get reads one user's projection with a single HGETALL.
func (s *RedisStore) Get(ctx context.Context, userID string) (FeatureView, error) {
	fields, err := s.rdb.HGetAll(ctx, UserKey(userID)).Result()
	if err != nil {
		return FeatureView{}, fmt.Errorf("hgetall %s: %w", UserKey(userID), err)
	}
	if len(fields) == 0 {
		return FeatureView{UserID: userID}, nil
	}
	return viewFromFields(userID, fields), nil
}

// BatchGet reads many users in one round trip. A pipeline sends every HGETALL before reading
// any reply, so N users cost one network round trip instead of N.
func (s *RedisStore) BatchGet(ctx context.Context, userIDs []string) ([]FeatureView, error) {
	if len(userIDs) == 0 {
		return nil, nil
	}
	pipe := s.rdb.Pipeline()
	cmds := make([]*redis.MapStringStringCmd, len(userIDs))
	for i, id := range userIDs {
		cmds[i] = pipe.HGetAll(ctx, UserKey(id))
	}
	if _, err := pipe.Exec(ctx); err != nil && err != redis.Nil {
		return nil, fmt.Errorf("pipeline hgetall: %w", err)
	}
	views := make([]FeatureView, len(userIDs))
	for i, cmd := range cmds {
		fields, err := cmd.Result()
		if err != nil && err != redis.Nil {
			return nil, fmt.Errorf("hgetall %s: %w", UserKey(userIDs[i]), err)
		}
		if len(fields) == 0 {
			views[i] = FeatureView{UserID: userIDs[i]}
			continue
		}
		views[i] = viewFromFields(userIDs[i], fields)
	}
	return views, nil
}

// PipelineQuality reads the counters the ingestion pipeline keeps. A missing hash means the
// pipeline has not written anything yet, which is reported as zeros rather than an error.
func (s *RedisStore) PipelineQuality(ctx context.Context) (PipelineQuality, error) {
	fields, err := s.rdb.HGetAll(ctx, QualityKey).Result()
	if err != nil {
		return PipelineQuality{}, fmt.Errorf("hgetall %s: %w", QualityKey, err)
	}
	q := PipelineQuality{
		EventsProcessed:  parseInt(fields["events_processed"]),
		BatchesProcessed: parseInt(fields["batches_processed"]),
		InvalidEvents:    parseInt(fields["invalid_events"]),
		StaleEvents:      parseInt(fields["stale_events"]),
		ClockSkewEvents:  parseInt(fields["clock_skew_events"]),
		UsersCreated:     parseInt(fields["users_created"]),
		LastBatchLagMs:   parseFloat(fields["last_batch_lag_ms"]),
	}
	if q.EventsProcessed > 0 {
		q.InvalidRate = float64(q.InvalidEvents) / float64(q.EventsProcessed)
	}
	return q, nil
}

// Close releases the pool.
func (s *RedisStore) Close() error { return s.rdb.Close() }

// viewFromFields maps the hash written by feature_upsert.lua into the serving projection.
func viewFromFields(userID string, fields map[string]string) FeatureView {
	view := FeatureView{
		UserID:       userID,
		Found:        true,
		Impressions:  parseInt(fields["impressions"]),
		Clicks:       parseInt(fields["clicks"]),
		Hides:        parseInt(fields["hides"]),
		CTR:          parseFloat(fields["ctr"]),
		LastEventAt:  parseInt(fields["last_event_at"]),
		LastClickAt:  parseInt(fields["last_click_at"]),
		LastCategory: fields["last_category"],
		UpdatedAt:    parseInt(fields["updated_at"]),
		Source:       "redis",
	}
	categories := make([]CategoryCount, 0, len(fields))
	for name, raw := range fields {
		if !strings.HasPrefix(name, "cat:") {
			continue
		}
		categories = append(categories, CategoryCount{
			Category: strings.TrimPrefix(name, "cat:"),
			Count:    parseInt(raw),
		})
	}
	view.TopCategories = topCategories(categories)
	return view
}

// topCategories orders by count descending, then name, so ties do not make responses flaky,
// and keeps the first three.
func topCategories(categories []CategoryCount) []CategoryCount {
	sort.Slice(categories, func(i, j int) bool {
		if categories[i].Count != categories[j].Count {
			return categories[i].Count > categories[j].Count
		}
		return categories[i].Category < categories[j].Category
	})
	if len(categories) > maxTopCategores {
		categories = categories[:maxTopCategores]
	}
	return categories
}

func parseInt(raw string) int64 {
	if raw == "" {
		return 0
	}
	// Redis stores integers as decimal strings, but be tolerant of a float written by a script.
	if v, err := strconv.ParseInt(raw, 10, 64); err == nil {
		return v
	}
	if f, err := strconv.ParseFloat(raw, 64); err == nil {
		return int64(f)
	}
	return 0
}

func parseFloat(raw string) float64 {
	if raw == "" {
		return 0
	}
	f, err := strconv.ParseFloat(raw, 64)
	if err != nil {
		return 0
	}
	return f
}
