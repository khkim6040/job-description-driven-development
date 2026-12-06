# karrot / ml-data-platform

> Source posting: **Software Engineer, Backend - 피드 (ML Data Platform)** — [about.daangn.com/jobs/6652141003](https://about.daangn.com/jobs/6652141003/)
> This is an independent, local reconstruction of the system that posting describes. It is not
> affiliated with Karrot, contains no company code, and runs entirely on synthetic data.

The posting describes a recommendation *serving* platform: 21M MAU, 100K+ requests per second
answered in under 30ms at p99.9, fed by 100+ near-real-time event streams that land 1,000+
features in a feature store. This folder rebuilds the load-bearing parts of that system in three
containers so the design can be run, broken and measured on one machine.

- **[architecture.md](architecture.md)** — spec-to-demo mapping, diagrams, latency budget,
  bottleneck and scaling analysis. Read this first if you want the reasoning rather than the
  commands.
- This README — how to run it and what the numbers mean.

---

## 1. What the posting asks for

| Requirement in the posting | Local demo equivalent |
| --- | --- |
| 21M MAU recommendation serving | 5,000 simulated users (configurable), same key-per-user access pattern |
| 100K+ rps, p99.9 ≤ 30ms | Reactive read path + k6 thresholds `p(99)<30`, `p(99.9)<50` at a laptop-sized rate |
| 100+ Kafka / GCP Pub/Sub streams | One `feed.events` topic in Redpanda, fed by a simulator standing in for upstream services |
| 1,000+ features served via a feature store | 4 counters, CTR, recency timestamps and per-category counters per user, served from Redis hashes |
| Near-real-time pipelines (Kafka, Beam/Dataflow) | Batch Kafka listener → in-memory micro-batch fold → one atomic Lua upsert per user |
| Data Quality monitoring | Invalid / stale / clock-skew counters, processing-lag window, serving p99.9, `GET /api/v1/quality/metrics` |
| Stack: Kotlin, Go, gRPC, Redis, DynamoDB, Kafka, Pub/Sub, BigQuery | Kotlin + Spring WebFlux, Redis, Redpanda (Kafka API). Go/gRPC/DynamoDB/BigQuery are discussed in architecture.md, not reproduced |

Full mapping table, including what each substitution loses: [architecture.md §2](architecture.md#2-spec-to-local-mapping).

## 2. Architecture at a glance

```
 simulator / POST /events          Redpanda                  feature-service                    Redis 7
 ─────────────────────►  feed.events (6 partitions)  ──►  batch listener (3 threads)  ──►  fs:user:<id> hash
                              │                          ├─ fold batch per user              (TTL 15m)
                              │                          ├─ data-quality checks
                              │                          └─ one Lua upsert per user
                              │                                     │
        k6 ───────────────────┴──────────────►  GET /api/v1/features/{userId}  ──► HGETALL
                                                POST /api/v1/features/batch
                                                GET  /api/v1/quality/metrics
```

The full diagram, with the production equivalents drawn in: [architecture.md §3](architecture.md#3-system-diagram).

## 3. Quick start

Prerequisites: Docker with Compose v2. About 2.5 GB of RAM for the stack (Redpanda 1 GB,
feature-service 1 GB, Redis capped at 1 GB).

```bash
cd karrot/ml-data-platform

# build the Kotlin service and start Redpanda + Redis + feature-service
docker compose up -d --build

# wait until the service reports healthy
docker compose ps
curl -s localhost:8080/api/v1/quality/metrics | jq '.status'
```

The simulator starts automatically at 300 events/s across 5,000 users, so features appear within
a second or two.

```bash
# a single feature lookup ("cold start" users simply return found=false)
curl -s localhost:8080/api/v1/features/u-42 | jq

# batch lookup, the shape a recommender actually calls
curl -s -X POST localhost:8080/api/v1/features/batch \
  -H 'Content-Type: application/json' \
  -d '{"userIds":["u-1","u-2","u-3"]}' | jq '.found, .tookMs'

# push a burst of events yourself
curl -s -X POST "localhost:8080/api/v1/events/simulate?count=5000" | jq

# push invalid events and watch the quality counters move
curl -s -X POST "localhost:8080/api/v1/events/simulate?count=20&poison=true" | jq
curl -s localhost:8080/api/v1/quality/metrics | jq '.pipeline.invalidEvents, .status'
```

Stop everything with `docker compose down` (add `-v` to drop the Redpanda volume).

## 4. API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/features/{userId}` | Single-user features. Returns `found=false` with zeroed fields for a user the store has never seen — a cold start is not a 5xx. |
| `POST` | `/api/v1/features/batch` | Up to 500 users per call, results in request order. Fan-out is bounded by `demo.serving.batch-concurrency`. |
| `GET` | `/api/v1/quality/metrics` | Pipeline counters, processing lag, serving p50/p99/p99.9, hit rate, `OK`/`DEGRADED`. |
| `POST` | `/api/v1/events` | Publish one `FeedEvent` (same envelope the simulator produces). |
| `POST` | `/api/v1/events/simulate?count=N&poison=false` | Publish a burst of synthetic events; `poison=true` sends contract-violating payloads. |

`FeedEvent`:

```json
{
  "eventId": "…", "userId": "u-42", "itemId": "item-7", "category": "fashion",
  "type": "IMPRESSION | CLICK | HIDE | CATEGORY_VIEW",
  "position": 12, "eventTime": 1764890000000
}
```

A served feature looks like:

```json
{
  "userId": "u-42", "found": true,
  "impressions": 314, "clicks": 57, "hides": 3, "ctr": 0.1815,
  "lastEventAt": 1764890123456, "lastClickAt": 1764890100000, "lastCategory": "fashion",
  "topCategories": [{"category": "fashion", "count": 120}, {"category": "books", "count": 41}],
  "updatedAt": 1764890123500, "servedAt": 1764890123570
}
```

## 5. Verifying the 30ms budget with k6

The thresholds in [`loadtest/k6-script.js`](loadtest/k6-script.js) encode the posting's SLA:

```js
'http_req_duration{endpoint:features_single}': ['p(99)<30', 'p(99.9)<50']
```

Run it either through the compose profile (no local k6 needed):

```bash
docker compose --profile loadtest run --rm k6
```

or against a locally installed k6:

```bash
cd karrot/ml-data-platform
k6 run loadtest/k6-script.js
# heavier: 2,000 single reads/s + 40 batches/s for 5 minutes
k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js
```

While it runs, watch the server side in parallel:

```bash
watch -n 2 "curl -s localhost:8080/api/v1/quality/metrics | jq '{status, serving: .serving.latency, batch: .serving.batch.latency, pipeline: {lag: .pipeline.processingLag, invalidRate: .pipeline.invalidRate}}'"
```

How to read the result:

- **p99.9 must be read with the sample count.** A 2-minute run at 500 rps gives ~60,000 single
  reads, so p99.9 is the 60th slowest request — enough to see a tail, not enough to prove one.
  Raise `DURATION` and `SINGLE_RPS` before drawing conclusions.
- **Two measurements, two meanings.** k6's `http_req_duration` is end-to-end (client → HTTP →
  JVM → Redis). The service's own `serving.latency` starts after the request reaches the
  controller, so the difference between them is transport and client overhead.
- **A failing threshold is information.** Compare `serving.latency` with `serving.batch.latency`
  and the pipeline lag: a rising p99 with flat lag points at the read path (Redis or GC), a
  rising lag with flat p99 points at consumer throughput.
- **Docker Desktop on macOS/Windows adds milliseconds the posting's bare-metal fleet does not
  have.** Treat the absolute numbers as a shape, not as the production number.

The service also keeps the same percentiles internally (a 20,000-sample rolling window), so
`/api/v1/quality/metrics` alone is enough to tell whether the tail is in the service.

### A measured run

The numbers below are from this repository, but **not** from the Compose stack: the machine used
to build it had no Docker, so the service ran as `java -jar` against a local Redis 6.2 on a 2-vCPU
container with Kafka disabled. That measures the read path; the write path was not exercised.

Load: 300 single reads/s + 10 batch requests/s (20 users each) for 20 seconds — 6,001 single reads
and 201 batch reads, zero failed requests, 100% of checks passed.

| Path | p50 | p90 | p99 | p99.9 | max |
| --- | --- | --- | --- | --- | --- |
| Single read, end-to-end (k6) | — | 2.5 ms | 9.2 ms | 26.2 ms | 43.6 ms |
| Single read, server-side | 0.27 ms | — | 4.3 ms | 14.8 ms | 27.8 ms |
| Batch read (20 users), end-to-end (k6) | — | — | — | 10.5 ms at p95 | 38.9 ms |
| Batch read, server-side | 0.89 ms | — | 16.7 ms | 27.1 ms | 31.0 ms |

Both k6 thresholds (`p(99)<30`, `p(99.9)<50`) passed, and the service's own p99.9 (14.8 ms) stayed
inside the 30 ms budget, so `/quality/metrics` reported `OK`. Repeated runs on the same shared
container landed between 16.8 ms and 26.2 ms at p99.9 end-to-end — the tail is dominated by the
host's scheduling, which is exactly why the posting's number needs a production-shaped fleet to
mean anything. Treat this as "the path is real and the tail is measurable", not as a benchmark.

## 6. What is real here, and what is not

Real:

- the read path shape (one Redis hash read per user, no fan-out, no cross-service call),
- micro-batching and per-user aggregation before the write,
- atomic per-user upserts via a Lua script (no read-modify-write races between consumers),
- data-quality accounting that survives a restart (counters in Redis) and a rolling latency
  window that does not,
- bounded fan-out for batch reads and backpressure through concurrency limits,
- at-least-once consumption with the duplicate-counting caveat spelled out in architecture.md.

Simulated or omitted: every number in the posting (21M users, 100K rps, 100+ streams, 1,000+
features), DynamoDB as the durable store, gRPC, Pub/Sub, BigQuery/Beam, the embedding pipeline,
and multi-AZ deployment. See [architecture.md §8](architecture.md#8-what-is-deliberately-missing).

## 7. Layout

| Path | Contents |
| --- | --- |
| `README.md` | This file: run instructions, API, k6 usage |
| `architecture.md` | Spec-to-demo mapping, diagrams, latency budget, bottlenecks, scaling |
| `docker-compose.yml` | Redpanda, Redis, feature-service, optional k6 |
| `src/` | Gradle project: Kotlin 1.9.25, Spring Boot 3.3.5, WebFlux, Java 21 |
| `src/src/main/kotlin/…/producer` | Event simulator (scheduled + on-demand bursts) |
| `src/src/main/kotlin/…/pipeline` | Batch consumer, in-memory aggregation, quality checks |
| `src/src/main/kotlin/…/store` | Reactive Redis feature store + Lua upsert |
| `src/src/main/kotlin/…/api` | Serving, event and quality endpoints |
| `src/src/main/kotlin/…/quality` | Data-quality counters and latency percentile tracker |
| `src/src/main/resources/lua/feature_upsert.lua` | Atomic per-user feature update |
| `loadtest/k6-script.js` | Single and batch read scenarios with SLA thresholds |

## 8. Tuning

Everything is an environment variable on the feature-service container:

| Variable | Default | Effect |
| --- | --- | --- |
| `SIMULATOR_ENABLED` | `true` | Turn synthetic traffic off when you drive the API yourself |
| `SIMULATOR_EPS` | `300` | Events published per second |
| `SIMULATOR_USERS` | `5000` | Size of the simulated user pool (k6's `USER_POOL` should match) |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | Broker address |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Feature store address |

Deeper knobs live under `demo.*` in
[`src/src/main/resources/application.yml`](src/src/main/resources/application.yml)
(TTL, lag and clock-skew limits, batch concurrency, Kafka partitions, consumer concurrency).

## 9. Tests

```bash
cd src
./gradlew test                  # unit tests: aggregation, quality classification, percentiles
./gradlew test -Pintegration    # adds the embedded-Kafka pipeline test (starts a broker, ~20s)
./gradlew bootJar               # builds build/libs/feature-service-0.1.0.jar
```

the unit tests cover the parts where a bug is silent: how a batch folds into per-user deltas, how
invalid/stale/future events are classified, and whether the percentile tracker reports the
quantiles it claims. The opt-in integration test runs the real batch listener against an embedded
broker, so a listener signature or payload the container rejects fails the build instead of the
demo.

## 10. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `feature-service` restarts, logs mention `Connection refused` to `redpanda:29092` | Broker still starting | `docker compose up -d` waits for the healthcheck; if you changed it, give Redpanda ~20s |
| Every feature returns `found=false` | Simulator disabled, or consumer group has not caught up | Check `docker compose logs feature-service \| grep 'batch applied'` |
| k6 fails the p99 threshold immediately | Laptop is cold / Docker VM has 2 vCPU | Re-run once warmed, or lower `SINGLE_RPS` and compare shapes |
| `invalidRate` climbing | `poison=true` bursts you sent | Harmless; counters are cumulative, reset the Redis key or restart Redis |
