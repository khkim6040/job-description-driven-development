# karrot / ml-data-platform

> Source posting: **Software Engineer, Backend - 피드 (ML Data Platform)** —
> [about.daangn.com/jobs/6652141003](https://about.daangn.com/jobs/6652141003/)
> Archived in [jd.md](jd.md) on 2026-12-06, with the full posting text.
> This is an independent, local reconstruction of the system that posting describes. It is not
> affiliated with Karrot, contains no company code, and runs entirely on synthetic data.

The posting describes a recommendation *serving* platform — 21M MAU, 100K+ requests per second
answered in under 30ms at p99.9, fed by 100+ near-real-time event streams that land 1,000+
features in a feature store — and it names the stack it is built from: `Go, gRPC, Redis, AWS
DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery` and `Kotlin, Python, Apache Beam, GCP Dataflow, GCP
Vertex AI`.

This folder rebuilds the load-bearing parts of that system in the posting's own languages:

- **`src/serving/` — Go + gRPC**: the read path. One `HGETALL` per user (or one pipeline per
  batch), reflection enabled, its own p50/p99/p99.9 windows, and a quality RPC that merges
  serving latency with the pipeline's data-quality counters.
- **`src/pipeline/` — Kotlin**: the write path. A Kafka producer stands in for upstream services,
  a consumer folds each poll per user, and one Lua script per user updates Redis atomically. No
  Spring, no WebFlux — `kafka-clients` and `lettuce-core`, which is what the posting's Kotlin
  half needs.

Start with [jd.md](jd.md) if you want the posting itself, or [architecture.md](architecture.md) if
you want the reasoning. This README is about running it and reading the numbers.

---

## 1. What the posting asks for

| Requirement in the posting | Local demo equivalent |
| --- | --- |
| 21M MAU recommendation serving | 5,000 simulated users (configurable), same key-per-user access pattern |
| 100K+ rps, p99.9 ≤ 30ms | Go gRPC serving + k6 gRPC threshold `p(99.9)<30` at a laptop-sized rate |
| 100+ Kafka / GCP Pub/Sub streams | One `feed.events` topic in Apache Kafka (single KRaft node), fed by a Kotlin simulator standing in for upstream services |
| 1,000+ features via a feature store | 4 counters, CTR, recency timestamps and per-category counters per user, served from one Redis hash |
| Near-real-time pipelines (Kafka, Beam/Dataflow) | Kotlin consumer: classify → fold per user → one atomic Lua upsert per user → commit offsets |
| Data Quality monitoring | Invalid / stale / clock-skew counters and processing lag written by the pipeline, served by `GetQualityMetrics` and `/metrics` |
| Stack: `Go, gRPC, Redis, DynamoDB, Kafka, Pub/Sub, BigQuery` / `Kotlin, Python, Beam, Dataflow, Vertex AI` | Go + gRPC (`src/serving`), Kotlin (`src/pipeline`), Redis, Apache Kafka. DynamoDB, Pub/Sub, BigQuery, Beam/Dataflow and Vertex AI are mapped, not reproduced — see [architecture.md §2](architecture.md#2-spec-to-local-mapping) |

Full mapping table, including what each substitution loses: [architecture.md §2](architecture.md#2-spec-to-local-mapping).

## 2. Architecture at a glance

```
 Kotlin simulator              Kafka (KRaft)               Kotlin pipeline                Redis 7
 (or POST :8081/simulate)  feed.events (6 partitions)   poll 500 records →              fs:user:<id> hash
        │                          │                    classify → fold per user →       (TTL 15m)
        └──────────────────────────┴───────────────────► one EVALSHA per user ─────────► fs:dq:counters
                                                         + DQ counters
                                                                 │
   k6 (k6/net/grpc) ──────────► Go gRPC :50051 ──── HGETALL / pipeline ──────────────────┘
                                 FeatureStoreService      │
                                 (one round trip)         └──► p50/p99/p99.9 windows, :8080/metrics
```

Two processes, two languages, one contract: the protobuf in
[`src/serving/proto/feature_store.proto`](src/serving/proto/feature_store.proto) for the read path,
and the Redis hash layout in
[`src/pipeline/src/main/resources/lua/feature_upsert.lua`](src/pipeline/src/main/resources/lua/feature_upsert.lua)
for the hand-off between them.

## 3. Quick start

Prerequisites: Docker with Compose v2. About 3 GB of RAM for the stack (Kafka 512 MB heap,
Redis 512 MB, two JVMs).

```bash
cd karrot/ml-data-platform

# Go serving + Kotlin pipeline + Kafka + Redis
docker compose up -d --build
docker compose ps

# the pipeline starts its simulator at 300 events/s; features appear within seconds
curl -s localhost:8080/healthz
curl -s localhost:8080/metrics | jq '{status, pipeline, single: .serving.single}'
```

Query the gRPC API (reflection is on, so no local proto file is needed):

```bash
# grpcurl ships as a container if you do not have it installed
docker run --rm --network host fullstorydev/grpcurl -plaintext \
  -d '{"user_id":"u-42"}' localhost:50051 featurestore.v1.FeatureStoreService/GetFeatures

docker run --rm --network host fullstorydev/grpcurl -plaintext \
  -d '{"user_ids":["u-1","u-2","u-3"]}' localhost:50051 featurestore.v1.FeatureStoreService/BatchGetFeatures

docker run --rm --network host fullstorydev/grpcurl -plaintext \
  localhost:50051 featurestore.v1.FeatureStoreService/GetQualityMetrics
```

Drive the stream or corrupt it:

```bash
# push 5,000 more events through the pipeline
curl -s -X POST 'localhost:8081/simulate?count=5000&poison=false'
# push invalid payloads and watch the quality counters move
curl -s -X POST 'localhost:8081/simulate?count=500&poison=true'
curl -s localhost:8080/metrics | jq '.pipeline.invalidRate, .status'

# what the consumer itself thinks: batches, events, lag, last error
curl -s localhost:8081/status | jq
```

Stop everything with `docker compose down`. Kafka keeps no volume, so the next `up` starts from an
empty topic.

No broker needed if you only want to load-test the read path:

```bash
docker compose --profile loadtest run --rm feature-seed   # 5,000 users via the real Lua script
docker compose --profile loadtest run --rm k6             # gRPC load test with the posting's SLO
```

## 4. API

`featurestore.v1.FeatureStoreService` (see
[proto/feature_store.proto](src/serving/proto/feature_store.proto)):

| RPC | Purpose |
| --- | --- |
| `GetFeatures(GetFeaturesRequest) → GetFeaturesResponse` | One user. A cold user returns `found=false` with zeroed fields — not an error — so a missing feature never fails a feed request. |
| `BatchGetFeatures(BatchGetFeaturesRequest) → BatchGetFeaturesResponse` | Up to 500 users, results in request order, one Redis pipeline. |
| `GetQualityMetrics(GetQualityMetricsRequest) → GetQualityMetricsResponse` | Serving p50/p99/p99.9 per endpoint plus the pipeline's data-quality counters, and `OK`/`DEGRADED`. |

`POST /simulate` and `GET /status` / `GET /healthz` live on the **pipeline** (`:8081`); `GET
/metrics` and `GET /healthz` live on the **serving** service (`:8080`). They are HTTP only because
they are operator endpoints, not part of the model's contract.

A served feature (JSON view of `UserFeatures`):

```json
{
  "userId": "u-42", "found": true, "source": "redis",
  "impressions": 314, "clicks": 57, "hides": 3, "ctr": 0.181529,
  "lastEventAt": 1764890123456, "lastClickAt": 1764890100000, "lastCategory": "fashion",
  "topCategories": [{"category": "fashion", "count": 120}, {"category": "books", "count": 41}],
  "updatedAt": 1764890123500, "servedAt": 1764890123570
}
```

The event the pipeline consumes (`POST /simulate` produces the same envelope):

```json
{
  "eventId": "e-123", "userId": "u-42", "itemId": "item-7", "category": "fashion",
  "type": "IMPRESSION | CLICK | HIDE | CATEGORY_VIEW",
  "position": 12, "eventTime": 1764890000000
}
```

## 5. Verifying the 30ms budget with k6

[`loadtest/k6-script.js`](loadtest/k6-script.js) uses k6's built-in `k6/net/grpc` module — no
extra binary or extension — and encodes the posting's SLA, "p99.9 기준 30ms 이하", as thresholds.
It is the same 30ms budget `GetQualityMetrics` uses to report `DEGRADED`, so k6 and the server
cannot disagree about a pass:

```js
'thresholds': {
  'grpc_req_duration{endpoint:features_single}': ['p(99.9)<30'],
  'grpc_req_duration{endpoint:features_batch}':  ['p(99.9)<30'],
  'checks': ['rate>0.99'],
}
```

```bash
# through compose
docker compose --profile loadtest run --rm k6

# or locally (k6 v0.54+)
k6 run loadtest/k6-script.js
k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js
```

While it runs, watch the server side:

```bash
watch -n 2 "curl -s localhost:8080/metrics | jq '{status, single: .serving.single.latencyMs, batch: .serving.batch.latencyMs, pipeline: {lag: .pipeline.lastBatchLagMs, invalidRate: .pipeline.invalidRate}}'"
```

How to read the result:

- **p99.9 must be read with the sample count.** A 20-second run at 300 rps gives ~6,000 single
  reads, so p99.9 is the 6th slowest request — enough to see a tail, not enough to prove one.
  Raise `DURATION` and `SINGLE_RPS` before drawing conclusions.
- **Two measurements, two meanings.** k6's `grpc_req_duration` is end-to-end (client → gRPC →
  Go → Redis). The service's own windows start inside the handler, so the difference is transport,
  protobuf and client overhead.
- **A failing threshold is information.** Compare the single-read tail with the batch tail and the
  pipeline lag: a rising p99 with flat lag points at the read path (Redis, GC, scheduler), a rising
  lag with flat p99 points at consumer throughput.
- **Docker Desktop and shared CI runners add milliseconds** the posting's bare-metal fleet does
  not have. Treat absolute numbers as a shape.

## 6. Measured runs

Both runs below were made on the machine that built this repository. It has **no Docker**, so the
Compose stack was not started; each service was run from its own toolchain instead:

- Redis → [`miniredis`](https://github.com/alicebob/miniredis) (an in-process Redis-protocol
  server, also used by the Go tests). It executes the pipeline's real Lua script.
- Redpanda → **Apache Kafka 3.7.1 in KRaft mode**, single broker, 6 partitions.
- Host: 2 vCPU, Linux container. k6 v0.54.0, Go 1.22.10, Temurin 21.0.13.1.

**Run A — read path only** (`--seed-only` wrote 5,000 users through the real Lua script in under a
second, then k6 drove the Go server for 20s at 300 single reads/s and 15 batch requests/s of 20
users — 6,000 single reads and 301 batches, all hits):

| Path | med | p99 | p99.9 | max |
| --- | --- | --- | --- | --- |
| `GetFeatures`, end-to-end (k6) | 0.49 ms | 1.6–1.8 ms | 5.7–7.2 ms | 10 ms |
| `GetFeatures`, server-side window (last run) | 0.14 ms | 0.70 ms | 3.13 ms | 6.4 ms |
| `BatchGetFeatures`, 20 users, end-to-end (k6) | 1.1 ms | 2.0–4.4 ms | 6.1–7.2 ms | 7.4 ms |
| `BatchGetFeatures`, server-side window (last run) | 0.59 ms | 2.48 ms | 6.23 ms | 6.2 ms |

12,602–12,604 checks passed per run, zero failed; all four latency thresholds passed in every
run. Ranges are across three runs on the same container: the tail moves with the host's
scheduling, and the gap between the k6 number and the server-side number is transport, protobuf
and client overhead.

**Run B — full stream** (Kafka + Kotlin simulator at 300 events/s + Kotlin consumer + Go server,
10s of k6 at the same rates, all on the same 2 vCPUs):

- Pipeline at 20s: 75 batches, 5,490 events consumed, ~30 users per batch, last write 23 ms, last
  processing lag 66 ms, no errors.
- `GetQualityMetrics` read the same counters out of Redis: `eventsProcessed` 5,970,
  `batchesProcessed` 91, `usersCreated` (then named `usersTracked`) 3,482, `invalidRate` 0, `lastBatchLagMs` 57.
- k6: `GetFeatures` med 0.49 ms, p99 9.4 ms, p99.9 19.6 ms, max 22.3 ms;
  `BatchGetFeatures` p99 12.8 ms, p99.9 21.3 ms. All thresholds passed, 6,302 checks passed.
  (A previous run of the same script landed at p99.9 17.5 ms single / 13.4 ms batch.)

Run B's tail is 2.5–3× Run A's because the simulator, the consumer JVM and the Go server were
competing for the same two cores; that is the honest reading of a single-machine test, not a
property of gRPC. Neither run reproduces the posting's 100K rps: what they show is that the path
has the intended shape and that the tail is measurable and attributable.

What was **not** exercised: the Compose images themselves (no Docker), Redpanda, the Redis container
limits, Docker networking, and any multi-host behaviour.

## 7. What is real here, and what is not

Real:

- the language split the posting names: Go + gRPC for serving, Kotlin for the streaming pipeline;
- the read path shape — one Redis round trip per request (single) or per batch (pipelined), no
  fan-out, no cross-service call, cold start as `found=false`;
- micro-batching and per-user folding before the write, with at-least-once offset commits;
- atomic per-user upserts via a Lua script shared with the demo's contract test, so the writer and
  the reader cannot drift apart silently;
- bounded batch size and a bounded connection pool;
- data-quality accounting that survives a process restart (counters live in Redis) plus an
  in-process latency window that does not;
- the same numbers visible to k6, to the service's own metrics and to the quality RPC.

Simulated or omitted: every number in the posting (21M users, 100K rps, 100+ streams, 1,000+
features), DynamoDB as the durable store, Pub/Sub, BigQuery, Beam/Dataflow, the embedding pipeline,
Vertex AI, and multi-AZ deployment. See [architecture.md §12](architecture.md#12-what-is-deliberately-missing).

## 8. Layout

| Path | Contents |
| --- | --- |
| `jd.md` | Posting archive: URL, archive date, original text, stack extraction |
| `README.md` | This file: run instructions, API, k6 usage, measured runs |
| `architecture.md` | Spec-to-demo mapping, diagrams, latency budget, bottlenecks, scaling |
| `docker-compose.yml` | Kafka, Redis, feature-pipeline, feature-serving, optional seed + k6 |
| `src/serving/` | Go module: `cmd/server`, `proto/`, generated `gen/fspb`, `internal/{store,server,telemetry}` |
| `src/serving/internal/store` | Redis reads (single + pipelined batch) and the Lua contract test |
| `src/serving/internal/telemetry` | Rolling percentile windows and request/hit counters |
| `src/pipeline/` | Gradle project: pure Kotlin, `kafka-clients` + `lettuce-core` |
| `src/pipeline/…/aggregate` | Event classification (usable/stale/skewed/invalid) and per-user fold |
| `src/pipeline/…/pipeline` | Batch processor, Redis writer (Lua), seed runner |
| `src/pipeline/…/kafka` | Simulator producer and consumer loop |
| `src/pipeline/…/http` | JDK HttpServer: `/healthz`, `/status`, `POST /simulate` |
| `src/pipeline/src/main/resources/lua/feature_upsert.lua` | Atomic per-user feature update (single source of truth for the hash layout) |
| `loadtest/k6-script.js` | Two gRPC scenarios with the posting's thresholds |

## 9. Tuning

Serving (`feature-serving`):

| Variable | Default | Effect |
| --- | --- | --- |
| `GRPC_ADDR` | `:50051` | gRPC listen address |
| `METRICS_ADDR` | `:8080` | `/metrics`, `/healthz` |
| `REDIS_ADDR` | `localhost:6379` | Feature store |
| `REDIS_POOL_SIZE` | `64` | Connections in flight from this pod |
| `REDIS_TIMEOUT_MS` | `500` | Fail-fast deadline for a Redis command |
| `LATENCY_WINDOW` | `20000` | Samples kept per endpoint for percentiles |
| `MAX_BATCH_USERS` | `500` | Batch size above which the request is rejected |

Pipeline (`feature-pipeline`):

| Variable | Default | Effect |
| --- | --- | --- |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | Broker address |
| `KAFKA_TOPIC` | `feed.events` | Input topic |
| `KAFKA_GROUP` | `feature-pipeline` | Consumer group |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Feature store |
| `FEATURE_TTL_SECONDS` | `900` | Recency window on each user hash |
| `STALE_AFTER_MS` | `300000` | Older than this is counted stale (still applied) |
| `MAX_CLOCK_SKEW_MS` | `5000` | Further in the future is dropped |
| `MAX_POLL_RECORDS` | `500` | Records per fold |
| `SIMULATOR_ENABLED` | `true` | Turn synthetic traffic off when you drive the API yourself |
| `SIMULATOR_EPS` | `300` | Events per second |
| `SIMULATOR_USERS` | `5000` | Simulated user pool (k6's `USER_POOL` should match) |
| `PIPELINE_HTTP_PORT` | `8081` | Status/simulate endpoints |
| `SEED_USERS` | `5000` | Users written by `--seed-only` |

## 10. Tests

```bash
# Go: store reads, the Lua contract with the Kotlin writer, percentile math, gRPC service
cd src/serving
go test ./...
go vet ./...

# Kotlin: JSON codec, classification, folding, batch accounting, seed runner, status server
cd src/pipeline
./gradlew test          # 21 tests, no broker and no Redis required
./gradlew installDist   # build/install/feature-pipeline/bin/feature-pipeline
```

The tests are aimed at the parts where a bug is silent rather than loud:

- the **Lua contract test** (`internal/store`) runs the pipeline's own `feature_upsert.lua` against
  an in-process Redis-protocol server and reads the result back through the Go store, so a renamed
  field or a dropped counter fails `go test` instead of producing an all-zero response;
- the classifier tests pin the four buckets, because a misclassified stale event quietly corrupts
  recency while a misclassified future event poisons it;
- the batch-processor tests assert that an all-invalid batch still accounts for itself and writes
  nothing;
- the gRPC tests run over an in-memory listener, covering the generated stubs, the service and the
  store together.

## 11. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `feature-pipeline` restarts, logs mention `Connection refused` to `kafka:29092` | Broker still starting | The compose healthcheck gates it; if you changed it, give Kafka ~20s |
| Every feature returns `found=false` | Simulator disabled, or the consumer has not caught up | `curl :8081/status` for `batchesConsumed`/`lastProcessingLagMs`; check `docker compose logs feature-pipeline` |
| `invalidRate` climbing | `poison=true` bursts you sent | Harmless; counters are cumulative — restart Redis or `FLUSHDB` to reset |
| k6 fails the p99 threshold immediately | Laptop is cold / Docker VM has 2 vCPU | Re-run once warmed, or lower `SINGLE_RPS` and compare shapes |
| `go test ./...` fails with "pipeline Lua script not found" | Tests run outside the repository checkout | Run them from `src/serving` inside the repo; the contract test needs the Kotlin source |
| k6 cannot resolve `feature-serving` | Running k6 outside compose | Pass `-e GRPC_ADDR=localhost:50051` |
