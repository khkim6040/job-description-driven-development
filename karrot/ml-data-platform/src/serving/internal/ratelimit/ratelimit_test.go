package ratelimit

import (
	"context"
	"errors"
	"net"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
)

func TestLimitPerCallerPerSecond(t *testing.T) {
	mr := miniredis.RunT(t)
	l := New(Options{Addr: mr.Addr(), PerSecond: 2, Timeout: 100 * time.Millisecond, PoolSize: 4})
	defer l.Close()
	l.now = func() time.Time { return time.Unix(1_700_000_000, 0) }

	ctx := context.Background()
	for i := 0; i < 2; i++ {
		if err := l.Allow(ctx, "svc-a"); err != nil {
			t.Fatalf("request %d: %v", i, err)
		}
	}
	if err := l.Allow(ctx, "svc-a"); !errors.Is(err, ErrLimited) {
		t.Fatalf("third request in the same second: got %v, want ErrLimited", err)
	}
	if err := l.Allow(ctx, "svc-b"); err != nil {
		t.Fatalf("other caller shares no budget: %v", err)
	}
	l.now = func() time.Time { return time.Unix(1_700_000_001, 0) }
	if err := l.Allow(ctx, "svc-a"); err != nil {
		t.Fatalf("next second starts a new window: %v", err)
	}
}

// A server that accepts connections but never answers is the docker-pause case: the check must
// fail closed within the timeout, without go-redis retries stretching it.
func TestUnresponsiveRedisFailsClosedWithinTimeout(t *testing.T) {
	lis, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer lis.Close()
	go func() {
		for {
			conn, err := lis.Accept()
			if err != nil {
				return
			}
			defer conn.Close() // hold it open, never reply
		}
	}()

	l := New(Options{Addr: lis.Addr().String(), PerSecond: 100, Timeout: 10 * time.Millisecond, PoolSize: 4})
	defer l.Close()
	start := time.Now()
	err = l.Allow(context.Background(), "svc-a")
	elapsed := time.Since(start)
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("got %v, want ErrUnavailable", err)
	}
	if elapsed > 30*time.Millisecond {
		t.Fatalf("check took %v; a 10ms timeout must not be stretched by retries", elapsed)
	}
}
