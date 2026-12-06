# Architecture — from the posting to a running system

This document is the reasoning behind [`README.md`](README.md): what the posting describes, what
this demo substitutes, where the 30ms budget actually goes, and what would break first at
100K requests per second.

Source posting: [Software Engineer, Backend - 피드 (ML Data Platform)](https://about.daangn.com/jobs/6652141003/),
archived in [`jd.md`](jd.md) on 2026-12-06.

---

## 1. What the posting describes

The team owns the data plane behind Karrot's feed recommendations: it produces, stores and serves
the features a recommender consumes. Four numbers carry the architecture:

| Number | Meaning | Architectural consequence |
| --- | --- | --- |
| 21M MAU | user cardinality | the store is measured in tens of GB, and per-user keys dominate memory |
| 100K+ rps at p99.9 ≤ 30ms | serving throughput and tail | no fan-out on the read path; every extra dependency multiplies the tail |
| 100+ event streams (Kafka, Pub/Sub) | ingestion breadth | per-source isolation, schema ownership, near-real-time (not batch) freshness |
| 1,000+ features per user | feature width | features cannot all be read per request; the serving path reads a compact projection |

The posting also names two stacks, and the split is not cosmetic:

- serving and storage-heavy paths: `Go, gRPC, Redis, AWS DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery`
- pipeline and ML paths: `Kotlin, Python, Apache Beam, GCP Dataflow, GCP Vertex AI`

A reconstruction that put the serving path in Kotlin/Spring would be a demo of the author's
preferences, not of this system. This one keeps the split: **Go + gRPC answers requests, Kotlin
builds features.**

## 2. Spec-to-local mapping

| Posting (production) | This demo | What the substitution preserves | What it loses |
| --- | --- | --- | --- |
| Kafka + GCP Pub/Sub, 100+ streams | Apache Kafka (single KRaft node), one topic `feed.events`, 6 partitions | the broker itself, partitions, consumer groups, keyed ordering, at-least-once | multi-tenant stream isolation, per-stream schemas, Pub/Sub's push model, cross-region replication |
| Kotlin/Go services over gRPC | Go gRPC service (`src/serving`) + Kotlin pipeline (`src/pipeline`) | the language split, protobuf on the read path, one binary per role | gRPC streaming RPCs, interceptors, deadlines propagated across services, service mesh |
| Feature store (DynamoDB as source of truth, Redis as the low-latency layer) | Redis hashes only | the read shape: one key, one round trip, precomputed aggregates | durability (Redis is the only copy here), offline/online consistency, backfill |
| Beam / Dataflow streaming jobs | in-process fold in the Kotlin consumer | windowing at batch granularity, per-user folding before the write | exactly-once state, event-time windows, late-arrival handling at scale, checkpointing |
| 100+ streams → 1,000+ features | 10 categories × 4 event types → ~15 fields per user | the shape of "many inputs, one per-user projection" | feature count, per-source schema ownership, embedding features |
| 100K rps, p99.9 ≤ 30ms | k6 gRPC threshold `p(99.9)<30` at a laptop-sized rate | the measurement method and the tail-sensitive design | fleet behaviour (LB, multi-AZ, connection reuse at 100K rps) |
| Data Quality monitoring system | counters in Redis + processing-lag gauge + serving latency windows, exposed by `GetQualityMetrics` | the questions an on-call engineer asks: is data arriving, is it valid, is it fresh, is serving slow | alert routing, windowed aggregation, dashboards, anomaly detection |
| BigQuery (offline analysis) | not reproduced | — | everything about the offline path |
| Vertex AI embeddings, model inference | not reproduced | — | everything about ML serving |
| Python (analysis/offline jobs) | not reproduced | — | — |

The rows marked "not reproduced" are scope cuts, not things a laptop cannot run: DynamoDB Local,
the Pub/Sub and BigQuery emulators and Beam's DirectRunner all run locally (Vertex AI has no local
form). This demo spends its budget on the serving and ingestion path the 30ms figure constrains;
§15 lists DynamoDB as the first thing to add.

The substitution that matters most: **the read path keeps its shape**. Every choice in the Go
service is about producing one answer from one key without a second hop, because that is what the
30ms figure constrains.

## 3. Why the two languages, and the line between them

The split follows the posting, and it also happens to be the right shape:

| Concern | Owner | Why |
| --- | --- | --- |
| Request handling, percentile accounting, proto schema | Go | a small static binary, predictable GC pauses (sub-millisecond at these heaps), no warm-up before the first request |
| Stream consumption, per-user folding, Lua upserts | Kotlin | Kafka client maturity, concise collection code, and the posting's own choice for pipeline work |
| The hash layout | one Lua script in the Kotlin module | a single source of truth for the write contract; the Go reader is tested against that exact file |

The line between them is deliberately narrow: **the Redis hash and the protobuf**. They do not
share a process, a deployment or a language runtime, so there is no hidden coupling to drift. The
Go test suite loads the pipeline's Lua script and asserts the reader understands what it writes;
that test is the substitute for a shared type system.

## 4. System diagram

```mermaid
flowchart LR
  subgraph up["Upstream (simulated)"]
    SIM["Kotlin EventSimulator<br/>300 events/s, key = userId"]
    API["POST /simulate?count=&poison="]
  end

  SIM -- "JSON, key = userId" --> RP[("Kafka (KRaft)<br/>feed.events · 6 partitions")]
  API -- "JSON, key = userId" --> RP

  subgraph pipe["feature-pipeline · Kotlin / kafka-clients / lettuce"]
    CON["KafkaConsumer<br/>max 500 records/poll"]
    CLS["EventClassifier<br/>usable / stale / skewed / invalid"]
    AGG["FeatureAggregator<br/>fold per user"]
    WR["RedisFeatureWriter<br/>1 EVALSHA per user"]
    ST["StatusServer<br/>/healthz /status /simulate"]
  end

  RP --> CON --> CLS --> AGG --> WR
  AGG --> ST
  WR -- "EVALSHA feature_upsert.lua" --> RD[("Redis 7<br/>fs:user:&lt;id&gt; · TTL 15m<br/>fs:dq:counters")]

  subgraph srv["feature-serving · Go / grpc-go"]
    G["FeatureStoreService<br/>GetFeatures · BatchGetFeatures · GetQualityMetrics"]
    T["telemetry<br/>rolling p50/p99/p99.9"]
    H["/metrics /healthz<br/>:8080"]
  end

  RD -- "HGETALL / pipeline HGETALL" --> G
  G --> T --> H
  K6["k6 · k6/net/grpc"] -- "protobuf" --> G
```

## 5. The read path, step by step

1. `GetFeatures` validates `user_id` and issues exactly one `HGETALL fs:user:<id>`.
2. The hash is mapped to `UserFeatures`; `cat:*` fields are sorted (count desc, name asc) and
   truncated to the top three, so responses are deterministic.
3. A miss returns `found=false`, `source="miss"` and zeroed counters with gRPC `OK`.
   **Decision:** the recommender should degrade to defaults for a cold user, not fail a feed
   request because a feature is absent. A `NOT_FOUND` would push cold-start handling into every
   caller and turn a data gap into an availability event.
4. `BatchGetFeatures` validates every id, enforces `MAX_BATCH_USERS` (500), then sends every
   `HGETALL` in one pipelined round trip and re-assembles by index. Twenty users cost one round
   trip, not twenty; 500 users cost one round trip and ~500 commands of Redis CPU.
5. Each call is timed inside the handler and recorded in a fixed-size window per endpoint
   (20,000 samples), alongside hit/miss counters. The window is a sample count, not a time span:
   at 400 reads/s it covers the last 50s, at 40K reads/s only the last half second, so the
   `DEGRADED` decision gets twitchier as load grows. Percentiles use nearest-rank, so p99.9 means the
   `ceil(0.999·N)`-th slowest sample in the window.
6. `GetQualityMetrics` merges those windows with the pipeline counters read from
   `fs:dq:counters`, and decides `OK`/`DEGRADED` from two budgets: p99.9 > 30ms (only once 100+
   samples exist) or invalid rate > 5%.

Why a hash per user and not one key per feature: a single `HGETALL` returns the whole projection in
one round trip, and small hashes are stored as a `listpack`, so ~15 fields cost roughly 600–900
bytes including key overhead. The alternative — `MGET` over 15 keys — costs one round trip too but
15 commands and 15 keys' worth of bookkeeping.

Why not store 1,000 features in the same hash: `HGETALL` cost grows with field count, and the
serving path only needs the model's input projection. Past a few dozen fields the right shape is
two keys — a compact serving projection (possibly one serialized blob) and a wide training copy —
or a server-side function returning only the requested fields. The demo keeps the compact
projection and says so.

## 6. The write path, step by step

1. **Produce.** The Kotlin simulator stamps `eventTime = now` and publishes keyed by `userId` (not
   `eventId`), so all events for a user land in one partition and are consumed in order. At 300
   events/s it publishes in 100ms ticks with `acks=1`, `linger.ms=5`, lz4 compression.
2. **Poll.** `KafkaConsumer` with `max.poll.records=500`, auto-commit off, `auto.offset.reset=earliest`.
3. **Classify.** `EventClassifier` sorts each payload into four buckets:
   - *usable* — applied;
   - *invalid* — not parseable or contract-violating (blank user, unknown type, empty category,
     non-positive timestamp, negative position): dropped and counted;
   - *clock-skewed* — more than 5s in the future: dropped and counted, because it would poison
     `last_event_at`;
   - *stale* — older than 5 minutes: counted **and applied**, because late data still improves a
     feature more than missing data does.
4. **Fold.** All applicable events for one user collapse into a single `UserFeatureDelta` — counter
   deltas, newest timestamps, newest category, per-category counts. A 500-record poll touching 380
   users becomes 380 writes, not 500.
5. **Upsert.** One `EVALSHA` per user, all issued on one Lettuce connection before awaiting any
   reply (pipelined). The Lua script increments counters, max-guards timestamps, writes
   `last_category`, increments `cat:<name>`, derives `ctr`, sets `updated_at` and refreshes the
   TTL — atomically. Two consumers that somehow own the same user cannot interleave a
   read-modify-write. The script returns `1` when it created the hash, so the writer sums "new
   users" without an extra read.
6. **Account.** The batch's counters go to `fs:dq:counters` with one `HINCRBY` per field, and the
   newest event's age is written as `last_batch_lag_ms`.
7. **Commit.** Offsets are committed after the write. A crash in between replays the batch; the
   counters are additive and therefore double-count. That is at-least-once, stated rather than
   hidden (see §11).

## 7. Storage model

```
fs:user:<userId>        HASH   TTL 900s
  impressions           314
  clicks                57
  hides                 3
  ctr                   0.181529      <- derived on write, so reads never compute
  last_event_at         1764890123456
  last_click_at         1764890100000
  last_category         fashion
  cat:fashion           120
  cat:books             41
  updated_at            1764890123500

fs:dq:counters          HASH   no TTL
  events_processed, batches_processed, invalid_events, stale_events,
  clock_skew_events, users_touched, users_created, last_batch_lag_ms
```

TTL 900s is a recency window, not a memory policy: it drops users who stop producing events, so
the store self-limits, at the cost of a cold start when they return. `allkeys-lru` with a 512MB cap
in the Compose file is a second safety net — it will evict rather than OOM, which is the right
failure for a cache-shaped store.

## 8. The contract between the two languages

The hand-off is two artifacts, both committed and both tested:

| Artifact | Written by | Read by | Guarded by |
| --- | --- | --- | --- |
| `feature_upsert.lua` + hash field names | Kotlin pipeline | Go serving | `TestLuaScriptContractWithPipeline` in `src/serving/internal/store` |
| `feature_store.proto` | this repo | k6, grpcurl, any client | code generated at build time and committed under `src/serving/gen`; reflection on the server |

The contract test is the important one: it loads the pipeline's own Lua file, executes it against an
in-process Redis-protocol server, and then asserts the Go reader sees the counters, timestamps, CTR
and categories it expects. Rename a field on one side and `go test ./...` fails instead of the
service quietly returning zeros in production.

The protobuf is proto3 with `found` as an explicit boolean rather than relying on field presence:
proto3 scalars have no presence, and "the user has zero impressions" must be distinguishable from
"we have never seen this user". Field numbers are the compatibility surface; adding fields is free,
renaming is not.

## 9. Where the 30ms goes

A p99.9 budget is spent mostly on *queueing*, not on work. A plausible single-region breakdown for
one Go gRPC read (figures are estimates, not measurements from this demo):

| Stage | p50 | p99.9 | Notes |
| --- | --- | --- | --- |
| Client → LB → pod (HTTP/2, keep-alive) | 0.3–1.5 ms | 1–4 ms | connection reuse dominates; a new TCP+TLS handshake cannot fit |
| gRPC decode (protobuf) | 0.02–0.05 ms | 0.1 ms | ~100–200 bytes on the wire, far cheaper than JSON |
| Redis `HGETALL` (same AZ) | 0.2–0.5 ms | 1–3 ms | at saturation the p99.9 is queueing on the Redis thread, not the network |
| Go handler + encode + write | 0.02–0.1 ms | 0.3 ms | no GC pause expected at these allocation rates; the window shows it if one happens |
| **Sum** | **~0.5–2 ms** | **~3–8 ms** | the rest of the budget is jitter, retries and neighbours |

Two consequences drive the design:

- **No fan-out.** One key per request. Five dependencies each at p99.9 10ms do not give a 10ms
  p99.9 request; they give a request whose tail is the sum of five tails.
- **Bounded concurrency everywhere.** Batch size is capped, the Redis pool is capped, the batch
  pipeline is one connection. An unbounded fan-out converts a slow dependency into an outage.

Why Go rather than the JVM on this path: no warm-up before the first request, no JIT profile that
shifts after a deploy, and a GC whose pauses are measured in tens of microseconds at this heap
size. Run B in the README shows the cost when a JVM *is* sharing the box: the same handler's p99.9
went from ~5ms to ~20ms while a Kafka pipeline JVM competed for two cores — the tail tracked
scheduling, not the code.

## 10. Bottlenecks and scaling

### 10.1 Redis is the first wall

- `HGETALL` on a 15-field hash costs roughly 10–20µs of Redis CPU, so one shard sustains on the
  order of 30–60K lookups/s at a safe CPU level. 100K rps therefore needs at least 3–4 shards (or
  replica reads) before headroom, not one big instance. README §6.1 (Run D) measured Redis at
  ~48% CPU while serving ~40K `HGETALL`/s, i.e. ~12µs each — inside that range.
- At 100K rps with ~800-byte values, Redis also moves ~80MB/s of network egress.
- **Hot keys** are the sharper problem: a globally popular user or a celebrity category counter
  concentrates traffic on one shard, and Lua serialises on one key. Mitigations, in order of cost:
  an in-process L1 cache with a 1–2s TTL in the recommender fleet, read replicas, and sharding a
  hot user's features into sub-keys.
- **Write amplification from Lua**: the script blocks the shard for its duration (~20–40µs). At
  100K upserts/s that is 2–4 seconds of Redis CPU per second — several shards — which is why real
  pipelines aggregate harder (longer windows, fewer, larger writes).

### 10.2 Kafka partitions and consumer throughput

- Throughput is capped by partitions ÷ consumers. Six partitions with one consumer is one core of
  folding plus one core of Lua; adding consumers means adding partitions first.
- A 500-record poll with ~380 distinct users costs ~380 `EVALSHA`s ≈ 10–20ms of Redis time (an
  estimate: at the simulator's 300 events/s a poll carries ~30 users and the measured write takes
  under 1ms, so the Compose runs never produce a 500-record poll). To absorb 100K events/s you would need ~200 such
  polls per second, i.e. ~75K upserts/s: the consumer becomes the Redis load generator. Real
  systems reduce this with longer aggregation windows and by sharding the write path the same way
  Redis is sharded.
- Keying by `userId` keeps per-user order but can skew partitions if a few users generate
  disproportionate traffic; uniform distribution is an assumption worth measuring.

### 10.3 Producer side

The simulator publishes from one thread in 100ms ticks. Real throughput needs batching, compression
and multiple producer instances. At 100K events/s, per-record acks are not affordable; `acks=1`
here is a deliberate demo trade-off.

### 10.4 Backpressure and failure modes

- Kafka lag is the buffer: if the consumer falls behind, features go stale rather than requests
  failing. The stale counter and `last_batch_lag_ms` make that visible — which is the point of the
  quality endpoint.
- A Redis timeout (500ms configured) fails the request with `UNAVAILABLE`. At 100K rps the correct
  behaviour is fail-fast plus a fallback to defaults or a local cache, not a retry storm.
- A consumer rebalance pauses partitions; lag and p99 both spike. Production needs cooperative
  sticky assignment and a tuned `max.poll.interval.ms`.
- A Redis restart forgets loaded scripts; the writer catches `NOSCRIPT`, reloads once and retries
  the batch rather than dropping it.

## 11. Data semantics worth stating

- **At-least-once.** Offsets commit after the write, so a crash in between re-applies events.
  Counters (`impressions`, `clicks`, `cat:*`) are not idempotent and will double-count. Production
  fixes this with idempotency on `eventId` (a bounded `SETNX` window) or offset-scoped deltas.
- **No dedupe across sources.** 100+ streams can report the same action twice; a schema-level
  `eventId` and a dedupe window belong upstream.
- **Cumulative counters** are convenient for a demo but wrong for alerting: production alerts on
  rates over a window (Prometheus counters + `rate()`), not on totals.
- **Event time vs processing time.** Lag is measured as `now - newest eventTime` in the batch.
  With out-of-order arrival that conflates source delay and pipeline delay; a real pipeline
  separates them with watermarks.
- **Last category wins by arrival order.** Events are keyed by user, so the newest event per
  partition is the newest event per user; a replay of an older batch cannot move timestamps
  backwards because the Lua script max-guards them.
- **`last_category` is not max-guarded.** It is written by the newest arriving event, which is the
  right rule while partitioning guarantees order, and the wrong rule if that ever stops being true.

## 12. What is deliberately missing

- gRPC streaming RPCs, interceptors, deadlines propagated across services, and a service mesh.
- DynamoDB as the durable store, dual writes, and online/offline consistency.
- GCP Pub/Sub, BigQuery, Beam/Dataflow, Vertex AI embeddings.
- 100+ input streams, per-source schemas and their evolution, schema registry.
- Multi-AZ, multi-region, autoscaling, Kubernetes manifests.
- Authentication/authorisation and per-tenant quotas.
- Windowed alerting, dashboards, tracing.
- Exactly-once semantics, event-id dedupe, watermarking.

Each of these is a subsystem, not a line of code; the demo keeps the parts that explain the latency
and throughput story.

## 13. Capacity math for the real system

Rough numbers, to show the order of magnitude (estimates, not measurements):

| Dimension | Estimate |
| --- | --- |
| Feature memory (21M users × ~0.8KB) | ~17GB in Redis; ~200–400GB if all 1,000 features were materialised as text (hence DynamoDB + a Redis projection) |
| Serving fan-out | 100K rps × 1 read = 100K ops/s → 3–4 Redis shards at ~50% CPU, plus replicas for reads |
| Egress | ~80MB/s at 100K rps with 800B responses |
| Ingest | 100K events/s × ~250B = ~25MB/s; 6–24 partitions depending on per-partition consumer budget |
| Writer load | at 100K events/s with a 2% distinct-user ratio per batch, ~2K upserts/s — comfortable for Redis; the constraint is consumer CPU |
| gRPC pods | measured (README §6.1, Run D): one Go container reached its knee at ~40K single reads/s using ~3.5 cores, with p99.9 at 28–29ms and k6 sharing the VM. Running pods at half that for headroom, ~100K rps needs on the order of 5–10 such pods; a fleet's LB, network and noisy neighbours will push that up, which is an estimate this demo cannot measure |

## 14. Decision register

| Decision | Alternative | Why this one |
| --- | --- | --- |
| Go for serving, Kotlin for the pipeline | one language everywhere | the posting names both, and the split matches their strengths: static binary and predictable tail vs. Kafka/collection ergonomics |
| One hash per user, `HGETALL` | one key per feature (`MGET`) | one round trip for the whole projection; field count stays small |
| `found=false` on a cold start | `NOT_FOUND` status | a data gap must not become an availability event for the recommender |
| Lua script for the upsert | `MULTI/EXEC` or separate `HINCRBY`s | atomic across all fields, derived CTR computed server-side, creation reported in one call |
| Pipelined `HGETALL` for batches | concurrent goroutines per user | one round trip, bounded pool usage, deterministic ordering |
| Fixed-size latency window | Prometheus histograms | exact percentiles with no bucket error, in-process; histograms belong in a real deployment |
| Offsets committed after the write | commit before, or async | at-least-once with a replay window instead of silent loss |
| Stale events applied, skewed dropped | drop both | late data still improves a feature; future data corrupts recency |
| `--seed-only` writes through the real Lua script | a `redis-cli` fixture | the load test then exercises the real write contract, not a fixture that can drift |
| JDK HttpServer for operator routes | Spring Boot | the posting's Kotlin is pipeline code; adding a web framework would fake the stack |

## 15. Productionising checklist

If this were to leave the laptop:

1. Move the source of truth to DynamoDB; Redis becomes cache-aside with a rebuild path.
2. Split topics per upstream service and add a schema registry; keep `userId` as the partition key.
3. Keep protobuf/gRPC for serving; add deadlines, retries with budgets, and interceptors for
   tracing.
4. Replace the per-batch window with a stateful streaming window (Beam/Flink) so writes are fewer
   and larger, and late data is handled by watermarks.
5. Add idempotency (event-id dedupe window) before counters are trusted.
6. Export metrics to Prometheus (counters as monotonic totals, latency as histograms), alert on
   rates, and add tracing to see which hop owns the tail.
7. Load-shed: per-endpoint concurrency limiters and a fallback path when Redis degrades.
8. Run the k6 gRPC scenarios in CI against a staging cluster with production-like rates, tracking
   p99.9 as a build-breaking signal.
