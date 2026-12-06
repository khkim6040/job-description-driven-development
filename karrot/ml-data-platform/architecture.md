# Architecture — from the posting to a running system

This document is the reasoning behind [`README.md`](README.md): what the posting describes, what
this demo substitutes, where the 30ms budget actually goes, and what would break first at
100K requests per second.

Source posting: [Software Engineer, Backend - 피드 (ML Data Platform)](https://about.daangn.com/jobs/6652141003/).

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

The rest of the posting (Data Quality monitoring, embedding pipelines, Vertex AI, Dataflow) follows
from those: freshness needs streaming, width needs a feature store, and a system on the critical
path of every feed request needs quality and latency observability.

## 2. Spec-to-local mapping

| Posting (production) | This demo | What the substitution preserves | What it loses |
| --- | --- | --- | --- |
| Kafka + GCP Pub/Sub, 100+ streams | Redpanda, one topic `feed.events`, 6 partitions | Kafka wire protocol, partitions, consumer groups, keyed ordering, at-least-once | multi-tenant stream isolation, per-stream schemas, Pub/Sub's push model, cross-region replication |
| Feature store (DynamoDB as source of truth, Redis as the low-latency layer) | Redis hashes only | the read shape: one key, one round trip, precomputed aggregates | durability (Redis is the only copy here), offline/online consistency, backfill |
| Kotlin + Go services over gRPC | Kotlin/Spring WebFlux over HTTP+JSON | reactive, non-blocking request handling; bounded concurrency | protobuf encoding cost (~2-5x smaller payloads), streaming, strict schema |
| Beam / Dataflow streaming jobs | in-process micro-batch aggregation in the consumer | windowing at batch granularity, per-user folding before the write | exactly-once state, event-time windows, late-arrival handling at scale, checkpointing |
| 100K rps, p99.9 ≤ 30ms | k6 thresholds `p(99)<30`, `p(99.9)<50` on a laptop-sized rate | the measurement method and the tail-sensitive design | the actual fleet behaviour (LB, multi-AZ, connection reuse at 100K rps) |
| Vertex AI embeddings, model inference | not reproduced | — | everything about ML serving |
| Data Quality monitoring system | counters + rolling latency windows + `/api/v1/quality/metrics` | the questions an on-call engineer asks: is data arriving, is it valid, is it fresh, is serving slow | alert routing, windowed aggregation, dashboards, anomaly detection |

The substitution that matters most: **the read path keeps its shape**. Every choice in the serving
code is about producing one answer from one key without a second hop, because that is what the
30ms figure constrains.

## 3. System diagram

```mermaid
flowchart LR
  subgraph up["Upstream (simulated)"]
    SIM["EventSimulator<br/>@Scheduled, 300 events/s"]
    EVAPI["POST /api/v1/events<br/>POST /api/v1/events/simulate"]
  end

  SIM -- "JSON, key = userId" --> RP[("Redpanda<br/>feed.events · 6 partitions")]
  EVAPI -- "JSON, key = userId" --> RP

  subgraph svc["feature-service · Kotlin / Spring WebFlux / Java 21"]
    CON["Batch Kafka listener<br/>max 500 records/poll · 3 threads"]
    AGG["FeatureAggregator<br/>fold per user + DQ classification"]
    FS["FeatureStore<br/>Lua upsert, 1 call per user"]
    QM["DataQualityMonitor<br/>counters + rolling percentiles"]
    SRV["Serving controller<br/>single / batch / quality"]
  end

  RP --> CON --> AGG --> FS
  AGG --> QM
  FS -- "EVALSHA" --> RD[("Redis 7<br/>fs:user:&lt;id&gt; · TTL 15m<br/>fs:dq:counters")]
  RD -- "HGETALL" --> SRV
  FS -- "HINCRBY users" --> RD
  K6["k6<br/>single + batch scenarios"] --> SRV
  SRV --> QM
```

### Write path, step by step

1. **Produce.** The simulator stamps an event with `eventTime = now` and publishes it keyed by
   `userId` (not `eventId`), so all events for one user land in one partition and are consumed in
   order.
2. **Poll.** `spring.kafka.listener.type=batch` gives the listener up to 500 records per poll; three
   consumer threads (one per partition, up to six) work in parallel.
3. **Classify.** `FeatureAggregator` parses each payload and sorts it into four buckets: usable,
   invalid (unparseable, blank id, empty category, unknown type), clock-skewed (stamped more than
   5s in the future — dropped, because it would poison `last_event_at`), and stale (older than
   5 minutes — counted, but still applied, because late data still improves a feature).
4. **Fold.** All usable events for one user collapse into a single `UserFeatureDelta`: counters,
   latest timestamps, latest category, and per-category counts. A 500-event poll touching 480 users
   becomes 480 writes, not 500.
5. **Upsert.** One `EVALSHA` per user updates every field atomically — counters via `HINCRBY`,
   timestamps via a max-guarded `HSET`, per-category counters under `cat:<name>`, the derived CTR,
   `updated_at`, and the TTL. Two consumer threads writing the same user cannot interleave
   read-modify-write, because the script is atomic on the Redis side. `users` in the quality hash
   increments only when a key is created.
6. **Account.** The batch's counters (events in, invalid, stale, skew, users touched) are
   incremented in `fs:dq:counters` and the batch's processing lag is folded into a rolling window.

### Read path, step by step

1. `GET /api/v1/features/{userId}` → one `HGETALL fs:user:<userId>`. Nothing else is contacted.
2. Fields map to `UserFeatureView`; `cat:*` fields are sorted and truncated to the top three.
3. A miss returns `found=false` and zeroed features with HTTP 200. **Decision:** the recommender
   should degrade to defaults for a cold user, not fail a feed request because a feature is absent.
   A 404 would push cold-start handling into every caller.
4. Batch reads issue all `HGETALL`s concurrently on the shared multiplexed connection, bounded by
   `batch-concurrency` (64), then re-sort into request order. 500 users ≈ 500 commands in flight,
   one round-trip worth of wall time.

Latency is measured twice on purpose: the controller records the interval from entry to result
(server-side service time), while k6 records end-to-end. The difference is transport and client
overhead; both are exposed so a regression can be attributed.

## 4. Storage model

```
fs:user:<userId>        HASH   TTL 900s
  impressions           314
  clicks                57
  hides                 3
  ctr                   0.1815      <- derived on write, so reads never compute
  last_event_at         1764890123456
  last_click_at         1764890100000
  last_category         fashion
  cat:fashion           120
  cat:books             41
  updated_at            1764890123500

fs:dq:counters          HASH   no TTL
  events_processed, batches_processed, invalid_events, stale_events,
  clock_skew_events, users_touched, users
```

Why a hash and not one key per feature: a single `HGETALL` returns the whole projection in one
round trip, and small hashes are stored as a `listpack`, so 12–16 fields cost roughly 500–800 bytes
including key overhead. At 21M users that is ~11–17 GB of data — which is why the real system keeps
DynamoDB as the durable store and Redis as the hot layer, while this demo keeps only the hot layer
and says so.

Why not store 1,000 features in the same hash: `HGETALL` cost grows with field count, and the
serving path only needs the model's input projection. Past a few dozen fields the right shape is
two keys — a compact serving projection (possibly a single serialized blob) and a wide training
copy — or a server-side function that returns only the requested fields.

TTL 900s is a recency window, not a memory policy: it drops users who stop producing events, so the
store self-limits, at the cost of a cold start when they return. `allkeys-lru` on the Redis side is
a second safety net.

## 5. Where the 30ms goes

A p99.9 budget is spent mostly on *queueing*, not on work. A plausible single-region breakdown for
one read:

| Stage | p50 | p99.9 | Notes |
| --- | --- | --- | --- |
| Client → LB → pod (TLS, keep-alive) | 0.5–2 ms | 2–5 ms | connection reuse dominates; TLS handshakes must be amortised |
| Netty decode + route + validation | 0.1 ms | 0.5 ms | no blocking allowed on the event loop |
| Redis `HGETALL` (same AZ) | 0.2–0.5 ms | 1–3 ms | at saturation the p99.9 is queueing on the Redis thread, not network |
| Response encode + write | 0.1 ms | 0.5 ms | payload is ~400 bytes of JSON; protobuf would halve it |
| JVM tail (GC, safepoint, allocation) | ~0 | 0.5–1 ms | ZGC keeps pauses sub-millisecond at these heap sizes |
| **Sum** | **~1–3 ms** | **~5–10 ms** | the remaining headroom is for jitter, retries and neighbours |

So 30ms is not hard because the work is slow — it is hard because at 100K rps a shared resource
(one Redis shard, a connection pool, a GC, an OS run queue) accumulates a queue, and the p99.9 is
exactly the request that arrived when the queue was longest. Three consequences drive the design
here:

- **No fan-out.** One key per request. Every additional dependency multiplies tail probabilities:
  five dependencies each at p99.9 10ms do not give a 10ms p99.9 request.
- **No synchronous cross-service call.** A DynamoDB read in the serving path would add a
  millisecond-scale, independently-jittered term.
- **Bounded concurrency everywhere.** Batch fan-out and Redis writes are gated; an unbounded
  `flatMap` converts a slow dependency into an outage.

This demo cannot prove the production number: Docker Desktop adds milliseconds and the rates are
laptop-sized. What it can show is the shape of the distribution and where a regression appears.

## 6. Bottlenecks and scaling

### 6.1 Redis is the first wall

- `HGETALL` on a 12-field hash costs roughly 10–20µs of Redis CPU, so one shard sustains on the
  order of 30–60K lookups/s at a safe CPU level. 100K rps therefore needs at least 3–4 shards (or
  replica reads) before headroom, not one big instance.
- At 100K rps with ~700-byte values, Redis also moves ~70 MB/s of network egress.
- **Hot keys** are the sharper problem: a globally popular user or a celebrity category counter
  concentrates traffic on one shard and, with Lua, serialises on one key. Mitigations, in order of
  cost: an in-process L1 cache with a 1–2s TTL in the recommender fleet, read replicas, and
  sharding a hot user's features into sub-keys.
- **Write amplification from Lua**: the script blocks the shard for its duration (~20–40µs). At
  100K upserts/s that is 2–4 seconds of Redis CPU per second — i.e. already several shards, which
  is why production pipelines aggregate harder (longer windows, fewer, larger writes).

### 6.2 Kafka partitions and consumer throughput

- Throughput is capped by partitions ÷ consumers: 6 partitions with 3 threads means 3 idle
  partitions' worth of capacity unused (this demo trades that for simplicity).
- A 500-record poll with 480 distinct users costs 480 `EVALSHA`s ≈ 15–20ms of Redis time. To absorb
  100K events/s you would need ~200 such polls per second, i.e. ~100K upserts/s — the consumer
  becomes the Redis load generator. Real systems reduce this with larger windows (aggregate 5s of
  events per user instead of 500 records) and by sharding the write path the same way Redis is
  sharded.
- Keying by `userId` keeps per-user order but can skew partitions if a few users generate
  disproportionate traffic; uniform distribution is an assumption worth measuring.

### 6.3 Producer side

The simulator publishes in a tight loop from one scheduler thread. Real throughput needs batching
(`batch-size`, `linger-ms`), compression (lz4 is enabled), and multiple producer instances. At
100K events/s, per-record acks are not affordable; `acks=1` here is a deliberate demo trade-off.

### 6.4 JVM and the runtime

- ZGC keeps pauses sub-millisecond; a G1 full GC would surface directly in p99.9.
- Everything on the serving path is non-blocking; only Kafka listener threads block (on Redis), so
  a slow Redis cannot starve the Netty event loops.
- `MaxRAMPercentage=75` avoids the container being OOM-killed by its own heap.

### 6.5 Backpressure and failure modes

- Kafka lag is the buffer: if the consumer falls behind, features go stale rather than requests
  failing. The stale-event counter and processing-lag window make that visible — which is the whole
  point of the quality endpoint.
- A Redis timeout (500ms configured) fails the request. At 100K rps the correct behaviour is
  fail-fast plus a fallback to defaults or a local cache, not a retry storm.
- Consumer rebalances pause partitions; p99 and lag both spike. Production needs cooperative
  sticky assignment and tuned `max.poll.interval.ms`.

### 6.6 Data semantics worth stating

- **At-least-once**: offsets commit after the batch write, so a crash between write and commit
  re-applies events. Counters (`impressions`, `clicks`, `cat:*`) are not idempotent here and would
  double-count. Production fixes this with idempotency on `eventId` (a bounded SETNX window) or by
  writing offset-scoped deltas.
- **No dedupe across sources**: 100+ streams can report the same action twice; a schema-level
  `eventId` and a dedupe window belong upstream.
- **Cumulative counters** in `/quality/metrics` are convenient for a demo but wrong for alerting:
  production alerts on rates over a window (Prometheus counters + `rate()`), not on totals.
- **Event time vs processing time**: a lag spike is measured here as `now - eventTime` at
  processing. With out-of-order arrival, that conflates source delay and pipeline delay; a real
  pipeline separates them with watermarks.

## 7. Capacity math for the real system

Rough numbers, to show the order of magnitude (not measurements):

| Dimension | Estimate |
| --- | --- |
| Feature memory (21M users × ~0.7KB) | ~15GB in Redis; ~200–400GB if all 1,000 features were materialised as text (hence DynamoDB + Redis projection) |
| Serving fan-out | 100K rps × 1 read = 100K ops/s → 3–4 Redis shards at ~50% CPU, plus replicas for reads |
| Egress | ~70MB/s at 100K rps with 700B responses |
| Ingest | 100K events/s × ~300B = ~30MB/s; 6–24 partitions depending on per-partition consumer budget |
| Writer load | at 100K events/s with 2% distinct-user ratio per batch, ~2K upserts/s — comfortable for Redis; the constraint is consumer CPU |

## 8. What is deliberately missing

- gRPC/protobuf and schema registry (JSON here, because it is inspectable with `curl`).
- DynamoDB as the durable store, dual writes, and online/offline consistency.
- GCP Pub/Sub, BigQuery, Beam/Dataflow, Vertex AI embeddings.
- 100+ input streams and their per-source schema evolution.
- Multi-AZ, multi-region, autoscaling, Kubernetes manifests, service mesh.
- Authentication/authorisation and per-tenant quotas.
- Windowed alerting, dashboards, tracing.

Each of these is a subsystem, not a line of code; the demo keeps the parts that explain the
latency and throughput story.

## 9. Productionising checklist

If this were to leave the laptop:

1. Move the source of truth to DynamoDB; Redis becomes cache-aside with a rebuild path.
2. Split topics per upstream service and add a schema registry; keep `userId` as the partition key.
3. Replace JSON with protobuf/gRPC for the serving API; keep HTTP for debugging only.
4. Replace the per-batch window with a stateful streaming window (Beam/Flink) so writes are fewer
   and larger, and late data is handled by watermarks.
5. Add idempotency (event-id dedupe window) before counters are trusted.
6. Export metrics to Prometheus (counters as monotonic totals, latency as histograms), alert on
   rates, and add tracing to see which hop owns the tail.
7. Load-shed: per-endpoint concurrency limiters and a fallback path when Redis degrades.
8. Run the k6 scenarios in CI against a staging cluster with production-like rates, tracking p99.9
   as a build-breaking signal.

## 10. Decision register

| Decision | Alternative | Why this one |
| --- | --- | --- |
| One hash per user, `HGETALL` | one key per feature (pipeline of `MGET`) | one round trip for the whole projection; field count stays small |
| Lua script for the upsert | `MULTI/EXEC` or separate `HINCRBY`s | atomic across fields, derived CTR in the same call, fewer round trips |
| Fold in memory before writing | write per event | 10–100x fewer Redis calls at realistic batch sizes |
| Cold start returns 200 + defaults | 404 | the recommender's fallback belongs in the caller's normal path, not an error path |
| Stale events applied but counted | drop stale events | late data still improves a feature; the counter makes the quality cost visible |
| Batch listener (500 records) | record-at-a-time | amortises poll and Redis round trips |
| Pipeline depends on `FeatureWriter` / `PipelineQualitySink` ports | depend on the concrete store and monitor | the consumer wiring is testable against an embedded broker with no Redis, and another store can be swapped in without touching the pipeline |
| Server-side percentiles | only k6 | separates service time from transport time; works when only the endpoint is reachable |
| JSON over HTTP | gRPC/protobuf | inspectability for a demo; called out as the first production change |
