// feed-service answers GET /feed at once and queues two AnalyticsEvents in memory. One goroutine
// sends them to event-collector in batches of up to 100 events or every 100ms and waits for each
// answer; the handler drops events when the 10,000-event queue is full. The request path never
// waits on Kafka. Counters are on GET /metrics for Prometheus.
package main

import (
	"context"
	"fmt"
	"log"
	"math/rand/v2"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"

	"reddit-messaging/gen"
	"reddit-messaging/internal"
)

var dropped, sent, failed atomic.Int64

func main() {
	conn, err := grpc.NewClient(internal.Env("COLLECTOR", "dns:///event-collector:9090"),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
		grpc.WithDefaultServiceConfig(`{"loadBalancingConfig":[{"round_robin":{}}]}`))
	if err != nil {
		log.Fatal(err)
	}
	queue := make(chan *gen.AnalyticsEvent, 10_000)
	go send(gen.NewEventCollectorClient(conn), queue)

	http.HandleFunc("GET /feed", func(w http.ResponseWriter, r *http.Request) {
		for range 2 {
			select {
			case queue <- event():
			default:
				dropped.Add(1)
			}
		}
	})
	http.HandleFunc("GET /metrics", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, "feed_events_dropped_total %d\nfeed_events_sent_total %d\nfeed_events_failed_total %d\nfeed_queue_length %d\n",
			dropped.Load(), sent.Load(), failed.Load(), len(queue))
	})
	log.Fatal(http.ListenAndServe(":8080", nil))
}

func event() *gen.AnalyticsEvent {
	return &gen.AnalyticsEvent{
		EventType:        "post_impression",
		UserId:           strconv.FormatUint(rand.Uint64N(1_000_000), 36),
		PostId:           strconv.FormatUint(rand.Uint64(), 36),
		OccurredAtUnixMs: time.Now().UnixMilli(),
		Payload:          []byte(internal.Filler(950)), // ~1KB per record with the fields above
	}
}

// send ships the queue to event-collector one batch at a time.
func send(c gen.EventCollectorClient, queue <-chan *gen.AnalyticsEvent) {
	tick := time.NewTicker(100 * time.Millisecond)
	batch := make([]*gen.AnalyticsEvent, 0, 100)
	flush := func() {
		if len(batch) == 0 {
			return
		}
		if _, err := c.Collect(context.Background(), &gen.CollectRequest{Events: batch}); err != nil {
			failed.Add(int64(len(batch)))
			log.Printf("collect %d events: %v", len(batch), err)
		} else {
			sent.Add(int64(len(batch)))
		}
		batch = batch[:0]
	}
	for {
		select {
		case e := <-queue:
			if batch = append(batch, e); len(batch) == 100 {
				flush()
			}
		case <-tick.C:
			flush()
		}
	}
}
