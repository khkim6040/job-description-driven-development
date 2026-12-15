// shore is the audit record office on land: it stores every batch the ship sends and answers 200
// only after the batch is committed.
//
// A sequence number is stored once. The ship resends a batch whenever it did not hear the answer,
// including when shore had already stored it, so a resent record is skipped and counted.
// ponytail: skips by seq alone, without comparing content; a resend that differs from what is
// stored is experiment 02's question. One ship only: seq is unique across the whole table.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type record struct {
	Seq        int64           `json:"seq"`
	RecordedAt time.Time       `json:"recorded_at"`
	Event      json.RawMessage `json:"event"`
}

const schema = `create table if not exists evidence (
	id          bigserial primary key,
	seq         bigint      not null unique,
	recorded_at timestamptz not null,
	event       jsonb       not null,
	received_at timestamptz not null default clock_timestamp()
)`

func main() {
	ctx := context.Background()
	var pool *pgxpool.Pool
	for {
		var err error
		if pool, err = pgxpool.New(ctx, os.Getenv("DATABASE_URL")); err == nil {
			if _, err = pool.Exec(ctx, schema); err == nil {
				break
			}
			pool.Close()
		}
		log.Printf("waiting for PostgreSQL: %v", err)
		time.Sleep(2 * time.Second)
	}

	http.HandleFunc("POST /batches", func(w http.ResponseWriter, r *http.Request) {
		var seqs []int64
		var times []time.Time
		var events []string
		sc := bufio.NewScanner(http.MaxBytesReader(w, r.Body, 16<<20))
		sc.Buffer(nil, 1<<20)
		for sc.Scan() {
			var rec record
			if err := json.Unmarshal(sc.Bytes(), &rec); err != nil || rec.Seq < 1 {
				http.Error(w, "bad record", http.StatusBadRequest)
				return
			}
			seqs, times, events = append(seqs, rec.Seq), append(times, rec.RecordedAt), append(events, string(rec.Event))
		}
		if err := sc.Err(); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		// One statement, so the batch is stored whole or not at all.
		tag, err := pool.Exec(r.Context(), `insert into evidence (seq, recorded_at, event)
			select * from unnest($1::bigint[], $2::timestamptz[], $3::jsonb[]) on conflict (seq) do nothing`, seqs, times, events)
		if err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		if skipped := int64(len(seqs)) - tag.RowsAffected(); skipped > 0 {
			log.Printf("skipped %d of %d records already stored (batch seq %d..%d)", skipped, len(seqs), seqs[0], seqs[len(seqs)-1])
		}
		fmt.Fprintf(w, `{"stored":%d,"already_stored":%d}`, tag.RowsAffected(), int64(len(seqs))-tag.RowsAffected())
	})

	// What an auditor asks first: how many records, and is the numbering complete.
	http.HandleFunc("GET /evidence/summary", func(w http.ResponseWriter, r *http.Request) {
		var rows, distinct, lo, hi int64
		err := pool.QueryRow(r.Context(), `select count(*), count(distinct seq), coalesce(min(seq),0), coalesce(max(seq),0) from evidence`).Scan(&rows, &distinct, &lo, &hi)
		if err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		missing := int64(0)
		if distinct > 0 {
			missing = hi - lo + 1 - distinct
		}
		json.NewEncoder(w).Encode(map[string]int64{"rows": rows, "distinct_seq": distinct, "min_seq": lo, "max_seq": hi, "duplicates": rows - distinct, "missing_between_min_and_max": missing})
	})
	log.Fatal(http.ListenAndServe(":8080", nil))
}
