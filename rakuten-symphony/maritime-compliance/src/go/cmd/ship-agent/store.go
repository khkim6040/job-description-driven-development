package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"sync"
	"time"
)

var errFull = errors.New("evidence disk limit reached")

// store is the onboard evidence log: one append-only file, one JSON line per record, numbered
// from 1 in the order the collector received them.
type store struct {
	mu    sync.Mutex
	f     *os.File
	seq   uint64
	size  int64
	limit int64
}

func openStore(path string, limit int64) (*store, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o600)
	if err != nil {
		return nil, err
	}
	s := &store{f: f, limit: limit}
	r := bufio.NewReader(f)
	for {
		line, err := r.ReadBytes('\n')
		if err != nil {
			break // a torn last line is not counted; the next append follows it
		}
		s.seq++
		s.size += int64(len(line))
	}
	return s, nil
}

// append numbers the event, writes it and fsyncs before returning.
func (s *store) append(event []byte) (uint64, error) {
	var compact bytes.Buffer
	if err := json.Compact(&compact, event); err != nil {
		return 0, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	line := fmt.Sprintf(`{"seq":%d,"recorded_at":"%s","event":%s}`+"\n", s.seq+1, time.Now().UTC().Format(time.RFC3339Nano), compact.Bytes())
	if s.size+int64(len(line)) > s.limit {
		return 0, errFull
	}
	if _, err := s.f.WriteString(line); err != nil {
		return 0, err
	}
	if err := s.f.Sync(); err != nil {
		return 0, err
	}
	s.seq++
	s.size += int64(len(line))
	return s.seq, nil
}

func (s *store) state() (seq uint64, size int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.seq, s.size
}

// batch returns up to max whole records starting at byte offset, and the offset after them.
func (s *store) batch(offset int64, max int) (body []byte, n int, next int64) {
	_, size := s.state()
	r := bufio.NewReader(io.NewSectionReader(s.f, offset, size-offset))
	next = offset
	for n < max {
		line, err := r.ReadBytes('\n')
		if err != nil {
			break
		}
		body = append(body, line...)
		next += int64(len(line))
		n++
	}
	return body, n, next
}
