package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestAppendBatchReopenLimit(t *testing.T) {
	path := filepath.Join(t.TempDir(), "evidence.log")
	s, err := openStore(path, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 5; i++ {
		if seq, err := s.append([]byte(`{"a": 1}`)); err != nil || seq != uint64(i) {
			t.Fatalf("append %d: seq=%d err=%v", i, seq, err)
		}
	}
	body, n, next := s.batch(0, 3)
	if n != 3 || strings.Count(string(body), "\n") != 3 || !strings.HasPrefix(string(body), `{"seq":1,`) {
		t.Fatalf("first batch: n=%d body=%q", n, body)
	}
	body, n, end := s.batch(next, 3)
	if n != 2 || !strings.HasPrefix(string(body), `{"seq":4,`) {
		t.Fatalf("second batch: n=%d body=%q", n, body)
	}
	if _, n, _ := s.batch(end, 3); n != 0 {
		t.Fatalf("batch past the end returned %d records", n)
	}

	re, err := openStore(path, end+10)
	if err != nil {
		t.Fatal(err)
	}
	if seq, size := re.state(); seq != 5 || size != end {
		t.Fatalf("reopen: seq=%d size=%d want 5 %d", seq, size, end)
	}
	if _, err := re.append([]byte(`{"a":1}`)); err != errFull {
		t.Fatalf("append over the limit: %v", err)
	}
}

// A power cut can leave half a line at the end of the file. It was never acknowledged, so reopening
// must drop it: appending after it would produce one invalid line that shore rejects forever.
func TestReopenDropsTornLastLine(t *testing.T) {
	path := filepath.Join(t.TempDir(), "evidence.log")
	s, err := openStore(path, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.append([]byte(`{"a":1}`)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.f.WriteString(`{"seq":2,"recorded_at":"2026`); err != nil {
		t.Fatal(err)
	}

	re, err := openStore(path, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if seq, err := re.append([]byte(`{"a":2}`)); err != nil || seq != 2 {
		t.Fatalf("append after reopen: seq=%d err=%v", seq, err)
	}
	body, n, _ := re.batch(0, 10)
	if n != 2 {
		t.Fatalf("batch: n=%d want 2", n)
	}
	for _, line := range strings.Split(strings.TrimSpace(string(body)), "\n") {
		if !json.Valid([]byte(line)) {
			t.Fatalf("invalid line: %s", line)
		}
	}
}
