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

### 6.1 The Compose stack (Runs C–E, 2026-12-06)

Everything in `docker-compose.yml`, unchanged, including k6 from the `loadtest` profile.

- Host: Apple M4 Pro, Docker Desktop 29.2.1; the Linux VM has **12 CPUs and 7.65 GiB**.
- **k6 runs inside the same VM** and at high rates is the largest CPU consumer there, so the
  numbers below include a load generator competing with the system it measures.
- CPU figures are one `docker stats` sample taken 20s (Run C: 60s) into a run.

**Run C — default scenario, stream on** (`docker compose --profile loadtest run --rm k6`: 2 min,
400 single reads/s plus 20 batch requests/s of 20 users, simulator at 300 events/s throughout):

| Path | med | p99 | p99.9 | max |
| --- | --- | --- | --- | --- |
| `GetFeatures`, end-to-end (k6) | 0.44 ms | 2.66 ms | 9.26 ms | 31.8 ms |
| `GetFeatures`, server-side window (last 20,000 samples) | 0.14 ms | 1.39 ms | 6.01 ms | 25.5 ms |
| `BatchGetFeatures`, 20 users, end-to-end (k6) | 0.80 ms | 3.10 ms | 8.79 ms | 19.9 ms |
| `BatchGetFeatures`, server-side window | 0.31 ms | 1.20 ms | 4.96 ms | 10.0 ms |

100,804 checks passed, 0 failed; the `p(99.9)<30` thresholds passed. The pipeline kept up the
whole time: ~30 users per poll, each write under 1 ms, processing lag 7 ms, no errors, and
`feed.events` had 6 partitions. CPU: serving 18%, k6 27%, Kafka 5%, pipeline 4%, Redis 4%.

**Run D — finding the knee.** Same stack and stream, 20 batch requests/s, single-read rate stepped
up, 40s per run. Each rate ran once in a first pass and three more times (40K twice); ranges cover
every run at that rate.

| Single reads/s | Runs | `GetFeatures` med | p99 | p99.9 | Batch p99.9 | Runs with single p99.9 ≥ 30 ms | CPU: serving / Redis / k6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2,000 | 4 | 0.21–0.28 ms | 1.3–3.2 ms | 4.3–15.9 ms | 6.6–12.1 ms | 0 | 45% / 5% / 55% |
| 5,000 | 4 | 0.21–0.25 ms | 1.1–21.8 ms | 10.1–**214** ms | 6.6–**232** ms | 1 | 90% / 10% / 110% |
| 10,000 | 4 | 0.27–0.31 ms | 3.9–9.3 ms | 13.1–**37.1** ms | 14.5–**31.9** ms | 1 | 171% / 18% / 249% |
| 20,000 | 4 | 0.35–0.42 ms | 5.4–8.8 ms | 13.0–23.4 ms | 14.7–**43.1** ms | 0 | 330% / 29% / 369% |
| 40,000 | 2 | 0.89–1.01 ms | 16.6–18.2 ms | 27.7–29.2 ms | 20.3–35.3 ms | 0 (at the edge) | ~345% / ~48% / ~545% |

How to read it:

- **The median barely moves until 40K; the tail is what breaks.** Up to 20K reads/s the server
  answers in a third of a millisecond. At 40K the median doubles, p99 jumps to 16–18 ms and k6
  stops reaching its target rate (2–3% of iterations dropped): that is the knee on this host.
- **p99.9 is decided by rare stalls, not by load.** The one 5,000/s run at 214 ms and the one
  10,000/s run at 37 ms were both first-pass runs; three repeats at each rate stayed under 20 ms.
  A 40s run at 5,000/s has 200,000 samples, so p99.9 is the 200th slowest request, and a single
  ~200 ms pause of the VM or the load generator covers far more than 200 requests. One run never
  settles a p99.9 claim.
- **Batch tails fail first.** A 20-user batch spends one Redis pipeline but waits for the slowest
  of 20 replies; it crossed 30 ms in 5 of 18 runs where single reads crossed it in 2.
- **Redis is not the limit here.** One Redis thread served ~40K `HGETALL`/s at ~48% CPU, which
  agrees with architecture.md's estimate of 30–60K lookups/s per shard at a safe CPU level.

**Run E — data-quality path.** `POST /simulate?count=500&poison=true` sends one malformed event in
five, and the counters moved by exactly that (+100 invalid). Pushing the cumulative invalid rate
past the 5% budget (100,000-event poison burst, the endpoint's per-call cap) turned both
`/metrics` and `GetQualityMetrics` to `DEGRADED` at an invalid rate of 5.03%.

### 6.2 Earlier runs without Docker (Runs A–B)

These two runs were made before the Compose stack had ever been started, on a host with **no
Docker**; each service ran from its own toolchain instead:

- Redis → [`miniredis`](https://github.com/alicebob/miniredis) (an in-process Redis-protocol
  server, also used by the Go tests). It executes the pipeline's real Lua script.
- Kafka → **Apache Kafka 3.7.1 in KRaft mode** run directly, single broker, 6 partitions.
- Host: 2 vCPU, Linux container. k6 v0.54.0, Go 1.22.10, Temurin 21.0.13.1.
- The k6 thresholds were `p(99)<30` and `p(99.9)<50` at the time; they are now `p(99.9)<30`.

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

What none of the runs exercised: a load generator on a separate machine, Redis under its 512 MB
memory cap (5,000 users is a few MB), consumer rebalances or broker restarts under load, and any
multi-host behaviour. Run D's knee is one VM's knee with k6 inside it, not a per-pod capacity.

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
