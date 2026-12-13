package internal

import (
	"bytes"
	"testing"

	"google.golang.org/protobuf/proto"

	"reddit-messaging/gen"
)

// The header must be what Confluent's deserializer (ml-features) expects: magic 0, big-endian
// schema ID, then the zigzag-varint message index array ([1] -> 0x02 0x02).
func TestEncodeDecode(t *testing.T) {
	in := &gen.AnalyticsEvent{EventType: "post_impression", Payload: []byte(Filler(950))}
	b, err := Encode(7, 1, in)
	if err != nil {
		t.Fatal(err)
	}
	if want := []byte{0, 0, 0, 0, 7, 2, 2}; !bytes.HasPrefix(b, want) {
		t.Fatalf("header % x, want % x", b[:7], want)
	}
	out := &gen.AnalyticsEvent{}
	if err := Decode(b, out); err != nil || !proto.Equal(in, out) {
		t.Fatalf("round trip: %v", err)
	}
}
