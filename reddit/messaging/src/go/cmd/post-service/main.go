// post-service answers POST /posts after sending one PostEvent to post-events and waiting for
// acks=all, so a 201 means every in-sync replica has the event. internal.AckLog records each
// produce call.
package main

import (
	"context"
	"log"
	"math/rand/v2"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	"reddit-messaging/gen"
	"reddit-messaging/internal"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	cl := internal.NewClient(kgo.ClientID("post-service"), kgo.DefaultProduceTopic("post-events"))
	defer cl.Close()
	schemaID := internal.SchemaID(ctx, "post-events-value")
	acks := internal.OpenAckLog("post-service")
	defer acks.Close()

	http.HandleFunc("POST /posts", func(w http.ResponseWriter, r *http.Request) {
		postID := strconv.FormatUint(rand.Uint64(), 36)
		value, err := internal.Encode(schemaID, 0, &gen.PostEvent{ // PostEvent is message 0
			PostId:          postID,
			AuthorId:        strconv.FormatUint(rand.Uint64N(1_000_000), 36),
			Subreddit:       "r/kafka",
			Title:           internal.Filler(60),
			Body:            internal.Filler(900), // ~1KB per record with the fields above
			CreatedAtUnixMs: time.Now().UnixMilli(),
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		start := time.Now()
		err = cl.ProduceSync(r.Context(), &kgo.Record{Key: []byte(postID), Value: value}).FirstErr()
		acks.Add(start, 1, err)
		if err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusCreated)
	})

	srv := &http.Server{Addr: ":8080"}
	done := make(chan struct{})
	go func() {
		<-ctx.Done()
		srv.Shutdown(context.Background())
		close(done)
	}()
	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
	<-done
}
