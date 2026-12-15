// ship-agent is the onboard server: the collector that numbers audit records and writes them to
// disk, and the forwarder that sends them to shore in batches.
//
// The forwarder sends one request at a time, in sequence order, and moves its position only after
// shore answers 200. A batch that fails or times out is sent again unchanged after RETRY_SECONDS.
package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"sync/atomic"
	"time"
)

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func envInt(k string, d int64) int64 {
	v, err := strconv.ParseInt(os.Getenv(k), 10, 64)
	if err != nil {
		return d
	}
	return v
}

func main() {
	dataDir := env("DATA_DIR", "/data")
	shoreURL := env("SHORE_URL", "http://toxiproxy.link:8080/batches")
	batchMax := int(envInt("BATCH_MAX", 2000))
	flush := time.Duration(envInt("FLUSH_SECONDS", 1)) * time.Second
	retry := time.Duration(envInt("RETRY_SECONDS", 5)) * time.Second
	client := &http.Client{Timeout: time.Duration(envInt("REQUEST_TIMEOUT_SECONDS", 120)) * time.Second}

	s, err := openStore(dataDir+"/evidence.log", envInt("DISK_LIMIT_BYTES", 10<<30))
	if err != nil {
		log.Fatal(err)
	}
	var ackedSeq, retries, rejected, sentBytes atomic.Int64

	// Position of the next record to send: "<byte offset> <seq>", rewritten after every 200.
	posPath := dataDir + "/acked"
	var offset int64
	if b, err := os.ReadFile(posPath); err == nil {
		var seq int64
		fmt.Sscan(string(b), &offset, &seq)
		ackedSeq.Store(seq)
	}

	go func() {
		for {
			body, n, next := s.batch(offset, batchMax)
			if n == 0 {
				time.Sleep(flush)
				continue
			}
			for {
				sentBytes.Add(int64(len(body)))
				resp, err := client.Post(shoreURL, "application/x-ndjson", bytes.NewReader(body))
				if err == nil {
					io.Copy(io.Discard, resp.Body)
					resp.Body.Close()
					if resp.StatusCode == http.StatusOK {
						break
					}
					err = errors.New(resp.Status)
				}
				retries.Add(1)
				log.Printf("batch of %d from seq %d failed: %v", n, ackedSeq.Load()+1, err)
				time.Sleep(retry)
			}
			offset = next
			seq := ackedSeq.Add(int64(n))
			tmp := posPath + ".tmp"
			if err := os.WriteFile(tmp, fmt.Appendf(nil, "%d %d", offset, seq), 0o600); err == nil {
				os.Rename(tmp, posPath)
			}
			if n < batchMax {
				time.Sleep(flush)
			}
		}
	}()

	go func() {
		os.MkdirAll(env("RUN_DIR", "."), 0o755)
		out, err := os.Create(env("RUN_DIR", ".") + "/ship.csv")
		if err != nil {
			log.Fatal(err)
		}
		fmt.Fprintln(out, "ts,written_seq,acked_seq,disk_bytes,retries,rejected,sent_body_bytes")
		for now := range time.Tick(time.Second) {
			seq, size := s.state()
			fmt.Fprintf(out, "%.3f,%d,%d,%d,%d,%d,%d\n", float64(now.UnixMilli())/1000, seq, ackedSeq.Load(), size, retries.Load(), rejected.Load(), sentBytes.Load())
		}
	}()

	http.HandleFunc("POST /events", func(w http.ResponseWriter, r *http.Request) {
		event, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		seq, err := s.append(event)
		switch {
		case errors.Is(err, errFull):
			rejected.Add(1)
			http.Error(w, err.Error(), http.StatusInsufficientStorage)
		case err != nil:
			http.Error(w, err.Error(), http.StatusBadRequest)
		default:
			fmt.Fprintf(w, `{"seq":%d}`, seq)
		}
	})
	log.Fatal(http.ListenAndServe(":8080", nil))
}
