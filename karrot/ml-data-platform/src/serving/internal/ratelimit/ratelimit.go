// Package ratelimit counts requests per calling service in Redis and fails closed: when Redis
// does not answer within the timeout, the request is rejected rather than let through, so the
// backends the limit protects never see unlimited load (experiment 01's design decision).
package ratelimit

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

var (
	// ErrLimited means the caller is over its per-second budget.
	ErrLimited = errors.New("rate limit exceeded")
	// ErrUnavailable means the limiter could not decide in time; the request is rejected.
	ErrUnavailable = errors.New("rate limiter unavailable")
)

// Options configures the limiter.
type Options struct {
	Addr      string
	PerSecond int64
	// Timeout bounds the whole check: waiting for a pooled connection, dialing, writing and
	// reading. It is enforced as a context deadline, so no phase can stretch it.
	Timeout  time.Duration
	PoolSize int
}

// Limiter is a fixed one-second window counter per caller: key rl:<caller>:<unix second>.
type Limiter struct {
	rdb       *redis.Client
	perSecond int64
	timeout   time.Duration
	now       func() time.Time
}

// New builds a limiter with its own Redis client.
func New(opts Options) *Limiter {
	return &Limiter{
		rdb: redis.NewClient(&redis.Options{
			Addr:         opts.Addr,
			PoolSize:     opts.PoolSize,
			DialTimeout:  opts.Timeout,
			ReadTimeout:  opts.Timeout,
			WriteTimeout: opts.Timeout,
			PoolTimeout:  opts.Timeout,
			// go-redis retries read timeouts by default (3 retries, 8–512ms backoff): with only
			// ReadTimeout at 10ms, one check against an unresponsive server took ~180ms. Allow's
			// context deadline is what caps the check; -1 also makes one check one attempt.
			MaxRetries:            -1,
			ContextTimeoutEnabled: true,
		}),
		perSecond: opts.PerSecond,
		timeout:   opts.Timeout,
		now:       time.Now,
	}
}

// Allow counts one request for caller. It returns nil, ErrLimited or ErrUnavailable.
func (l *Limiter) Allow(ctx context.Context, caller string) error {
	ctx, cancel := context.WithTimeout(ctx, l.timeout)
	defer cancel()
	key := fmt.Sprintf("rl:%s:%d", caller, l.now().Unix())
	pipe := l.rdb.Pipeline()
	count := pipe.Incr(ctx, key)
	pipe.Expire(ctx, key, 2*time.Second)
	if _, err := pipe.Exec(ctx); err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if count.Val() > l.perSecond {
		return ErrLimited
	}
	return nil
}

// Close releases the pool.
func (l *Limiter) Close() error { return l.rdb.Close() }
