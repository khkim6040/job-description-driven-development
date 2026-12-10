// Package internal is what the Go services share: the Kafka client, the Schema Registry wire
// format, the consumer loop and the per-call produce log.
package internal

import (
	"context"
	"encoding/csv"
	"log"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"
	"github.com/twmb/franz-go/pkg/sr"
	"google.golang.org/protobuf/proto"
)

// Env returns the environment variable key, or def when it is unset.
func Env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// NewClient returns a franz-go client with the library defaults (acks=all, idempotent writes, one
// produce request in flight per broker, snappy, 10s produce timeout, unlimited retries, no
// delivery timeout) plus opts.
func NewClient(opts ...kgo.Opt) *kgo.Client {
	seeds := kgo.SeedBrokers(strings.Split(Env("KAFKA_BOOTSTRAP", "messaging-kafka-bootstrap:9092"), ",")...)
	cl, err := kgo.NewClient(append([]kgo.Opt{seeds}, opts...)...)
	if err != nil {
		log.Fatal(err)
	}
	return cl
}

// SchemaID returns the ID of the latest schema registered under subject.
func SchemaID(ctx context.Context, subject string) int {
	cl, err := sr.NewClient(sr.URLs(Env("SCHEMA_REGISTRY_URL", "http://schema-registry:8081")))
	if err != nil {
		log.Fatal(err)
	}
	s, err := cl.SchemaByVersion(ctx, subject, -1)
	if err != nil {
		log.Fatalf("schema %s: %v", subject, err)
	}
	return s.ID
}

// Encode returns m in the Confluent wire format: magic byte, schema ID, the message's index in
// events.proto, then the protobuf bytes.
func Encode(schemaID, index int, m proto.Message) ([]byte, error) {
	var h sr.ConfluentHeader
	b, err := h.AppendEncode(nil, schemaID, []int{index})
	if err != nil {
		return nil, err
	}
	return proto.MarshalOptions{}.MarshalAppend(b, m)
}

// Decode strips the wire-format header from b and unmarshals the rest into m.
func Decode(b []byte, m proto.Message) error {
	var h sr.ConfluentHeader
	_, b, err := h.DecodeID(b)
	if err != nil {
		return err
	}
	if _, b, err = h.DecodeIndex(b, 2); err != nil {
		return err
	}
	return proto.Unmarshal(b, m)
}

// Consume reads topic in consumer group group and decodes every record into m. It does nothing
// else, so the group's lag shows only how fast records reach it.
func Consume(topic, group string, m proto.Message) {
	cl := NewClient(kgo.ClientID(group), kgo.ConsumerGroup(group), kgo.ConsumeTopics(topic))
	for {
		fs := cl.PollFetches(context.Background())
		fs.EachError(func(t string, p int32, err error) { log.Printf("fetch %s/%d: %v", t, p, err) })
		fs.EachRecord(func(r *kgo.Record) {
			if err := Decode(r.Value, m); err != nil {
				log.Printf("decode %s/%d@%d: %v", r.Topic, r.Partition, r.Offset, err)
			}
		})
	}
}

// Filler returns n random capital letters, the payload kafka-producer-perf-test uses, so the
// services' records compress no better than the background load's.
func Filler(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = 'A' + byte(rand.IntN(26))
	}
	return string(b)
}

// AckLog writes one CSV line per produce call to $RUN_DIR/<name>-<hostname>.csv: when the call
// started, how long it took to return, how many records it carried, and its error if it failed.
type AckLog struct {
	mu sync.Mutex
	f  *os.File
	w  *csv.Writer
}

// OpenAckLog creates the log and flushes it every second.
func OpenAckLog(name string) *AckLog {
	dir := Env("RUN_DIR", "/runs/adhoc")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatal(err)
	}
	host, _ := os.Hostname()
	f, err := os.Create(filepath.Join(dir, name+"-"+host+".csv"))
	if err != nil {
		log.Fatal(err)
	}
	l := &AckLog{f: f, w: csv.NewWriter(f)}
	l.w.Write([]string{"start_unix_us", "latency_us", "records", "error"})
	go func() {
		for range time.Tick(time.Second) {
			l.mu.Lock()
			l.w.Flush()
			l.mu.Unlock()
		}
	}()
	return l
}

// Add logs one produce call that started at start and has just returned err.
func (l *AckLog) Add(start time.Time, records int, err error) {
	latency := time.Since(start)
	msg := ""
	if err != nil {
		msg = err.Error()
	}
	l.mu.Lock()
	l.w.Write([]string{
		strconv.FormatInt(start.UnixMicro(), 10), strconv.FormatInt(latency.Microseconds(), 10),
		strconv.Itoa(records), msg,
	})
	l.mu.Unlock()
}

// Close flushes and closes the file.
func (l *AckLog) Close() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.w.Flush()
	l.f.Close()
}
