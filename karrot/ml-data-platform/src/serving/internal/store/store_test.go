package store

import (
	"context"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func newTestStore(t *testing.T) (*RedisStore, *miniredis.Miniredis) {
	t.Helper()
	mr := miniredis.RunT(t)
	return NewRedis(RedisOptions{Addr: mr.Addr()}), mr
}

// seedUser writes the same fields feature_upsert.lua writes, so the reader is tested against
// the store's actual shape rather than a struct it invented.
func seedUser(t *testing.T, mr *miniredis.Miniredis, userID string, fields map[string]string) {
	t.Helper()
	for k, v := range fields {
		mr.HSet(UserKey(userID), k, v)
	}
}

func TestGetReadsTheServingProjection(t *testing.T) {
	s, mr := newTestStore(t)
	seedUser(t, mr, "u-42", map[string]string{
		"impressions":     "314",
		"clicks":          "57",
		"hides":           "3",
		"ctr":             "0.18152866242038216",
		"last_event_at":   "1764890123456",
		"last_click_at":   "1764890100000",
		"last_category":   "fashion",
		"updated_at":      "1764890123500",
		"cat:fashion":     "120",
		"cat:books":       "41",
		"cat:electronics": "41",
		"cat:toys":        "9",
	})

	view, err := s.Get(context.Background(), "u-42")
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if !view.Found {
		t.Fatal("expected a hit")
	}
	if view.Impressions != 314 || view.Clicks != 57 || view.Hides != 3 {
		t.Fatalf("counters: %+v", view)
	}
	if view.LastCategory != "fashion" || view.LastEventAt != 1764890123456 {
		t.Fatalf("recency fields: %+v", view)
	}
	// Top three only, ordered by count desc then name asc: books(41) < electronics(41) by name.
	if len(view.TopCategories) != 3 {
		t.Fatalf("expected 3 categories, got %d: %+v", len(view.TopCategories), view.TopCategories)
	}
	want := []CategoryCount{{"fashion", 120}, {"books", 41}, {"electronics", 41}}
	for i := range want {
		if view.TopCategories[i] != want[i] {
			t.Fatalf("category %d = %+v, want %+v", i, view.TopCategories[i], want[i])
		}
	}
}

func TestGetColdStartIsNotAnError(t *testing.T) {
	s, _ := newTestStore(t)
	view, err := s.Get(context.Background(), "never-seen")
	if err != nil {
		t.Fatalf("cold start returned an error: %v", err)
	}
	if view.Found {
		t.Fatal("expected found=false")
	}
	if view.UserID != "never-seen" || view.Impressions != 0 || len(view.TopCategories) != 0 {
		t.Fatalf("cold start view: %+v", view)
	}
}

func TestBatchGetPreservesRequestOrder(t *testing.T) {
	s, mr := newTestStore(t)
	seedUser(t, mr, "u-1", map[string]string{"impressions": "10", "clicks": "1"})
	seedUser(t, mr, "u-3", map[string]string{"impressions": "30", "clicks": "3"})

	ids := []string{"u-3", "u-2", "u-1"}
	views, err := s.BatchGet(context.Background(), ids)
	if err != nil {
		t.Fatalf("batch: %v", err)
	}
	if len(views) != 3 {
		t.Fatalf("expected 3 views, got %d", len(views))
	}
	if views[0].UserID != "u-3" || views[0].Impressions != 30 || !views[0].Found {
		t.Fatalf("slot 0: %+v", views[0])
	}
	if views[1].UserID != "u-2" || views[1].Found {
		t.Fatalf("slot 1 should be a miss: %+v", views[1])
	}
	if views[2].UserID != "u-1" || views[2].Impressions != 10 || !views[2].Found {
		t.Fatalf("slot 2: %+v", views[2])
	}
}

func TestBatchGetEmpty(t *testing.T) {
	s, _ := newTestStore(t)
	views, err := s.BatchGet(context.Background(), nil)
	if err != nil || views != nil {
		t.Fatalf("empty batch: views=%v err=%v", views, err)
	}
}

func TestPipelineQualityParsesCounters(t *testing.T) {
	s, mr := newTestStore(t)
	mr.HSet(QualityKey, "events_processed", "1000", "batches_processed", "4",
		"invalid_events", "25", "stale_events", "7", "clock_skew_events", "3",
		"users_created", "120", "last_batch_lag_ms", "12.5")

	q, err := s.PipelineQuality(context.Background())
	if err != nil {
		t.Fatalf("quality: %v", err)
	}
	if q.EventsProcessed != 1000 || q.InvalidEvents != 25 || q.UsersCreated != 120 {
		t.Fatalf("counters: %+v", q)
	}
	if q.InvalidRate != 0.025 {
		t.Fatalf("invalid rate = %v, want 0.025", q.InvalidRate)
	}
	if q.LastBatchLagMs != 12.5 {
		t.Fatalf("lag = %v", q.LastBatchLagMs)
	}
}

func TestPipelineQualityMissingHashIsZero(t *testing.T) {
	s, _ := newTestStore(t)
	q, err := s.PipelineQuality(context.Background())
	if err != nil {
		t.Fatalf("quality: %v", err)
	}
	if q.EventsProcessed != 0 || q.InvalidRate != 0 {
		t.Fatalf("expected zeros, got %+v", q)
	}
}

// The pipeline owns the write path, so the reader is verified against the pipeline's own Lua
// script: a field the writer stops writing, or a name it changes, fails here instead of in a
// silent all-zero response.
func TestLuaScriptContractWithPipeline(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	ctx := context.Background()

	script := readPipelineScript(t)
	created, err := rdb.Eval(ctx, script, []string{UserKey("u-7")},
		"5", "2", "1", // impressions, clicks, hides
		"1764890000000", "0", "fashion", // lastEventAt, lastClickAt, lastCategory
		"1764890000500", "900", // updatedAt, ttlSeconds
		"fashion", "3", "books", "2",
	).Int64()
	if err != nil {
		t.Fatalf("eval pipeline script: %v", err)
	}
	if created != 1 {
		t.Fatalf("first write should report created=1, got %d", created)
	}

	view, err := NewRedis(RedisOptions{Addr: mr.Addr()}).Get(ctx, "u-7")
	if err != nil {
		t.Fatalf("get after write: %v", err)
	}
	if !view.Found || view.Impressions != 5 || view.Clicks != 2 || view.Hides != 1 {
		t.Fatalf("counters after write: %+v", view)
	}
	if view.LastCategory != "fashion" || view.LastEventAt != 1764890000000 {
		t.Fatalf("recency after write: %+v", view)
	}
	if view.CTR < 0.39 || view.CTR > 0.41 {
		t.Fatalf("ctr = %v, want 2/5", view.CTR)
	}
	if len(view.TopCategories) != 2 || view.TopCategories[0].Category != "fashion" {
		t.Fatalf("categories after write: %+v", view.TopCategories)
	}

	// A second batch is additive and must not re-report the user as created.
	created, err = rdb.Eval(ctx, script, []string{UserKey("u-7")},
		"3", "0", "0", "1764890001000", "0", "books", "1764890001500", "900",
		"books", "1",
	).Int64()
	if err != nil {
		t.Fatalf("second eval: %v", err)
	}
	if created != 0 {
		t.Fatalf("second write should report created=0, got %d", created)
	}
	view, err = NewRedis(RedisOptions{Addr: mr.Addr()}).Get(ctx, "u-7")
	if err != nil {
		t.Fatalf("get after second write: %v", err)
	}
	if view.Impressions != 8 || view.LastCategory != "books" {
		t.Fatalf("after second write: %+v", view)
	}
}
