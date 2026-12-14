# Architecture — Reddit's messaging layer, rebuilt on a laptop

This note maps the messaging layer described in [jd.md](jd.md) to the local system that the
experiments in [`experiments/`](experiments/) run against. The topology was agreed in
[experiment 01](experiments/01-when-one-messaging-component-slows.md) on 2026-12-07 and is
implemented in [`src/`](src/), [`proto/`](proto/) and [`deploy/`](deploy/).

Every production fact below is quoted from the posting or from Reddit's public engineering
writing, with a source key from §6. Anything else is marked as an estimate or an inference.

## 1. What the posting describes

> Our messaging layer receives 50+ millions of messages/second serving 100GB/s of network traffic. We do this while efficiently storing over a petabyte of live topic data across ~1k brokers.

- Who uses it: "our biggest users (ML/AI/Search)". What for: "asynchronous communication of
  services".
- What the team owns: "the infrastructure (managed and self-hosted) that supports produce and
  consume requests".
- Stack: "Golang, Python, C++, Java"; "Kafka, and Kubernetes. Strimzi is a huge plus!"
- Per broker (estimate): 50M msg/s and 100 GB/s over ~1k brokers is about 50K msg/s and 100 MB/s
  each. Over the 500+ brokers that public sources give [C], it is about 100K msg/s and 200 MB/s.

## 2. The production system, from public sources

### Platform

- "Over the past year, we moved Kafka from EC2 to Kubernetes using Strimzi, migrated its metadata
  layer from ZooKeeper to KRaft, and upgraded through several releases, from 3.6.X to 4.X.X." [B]
- "500+ brokers, PBs of live topic data, 50M+ msg/s" [C]. Why this differs from the posting's ~1k
  is not public.
- Strimzi's adopters list: "Use Strimzi to run their Kafka fleet of 500 brokers, data replication
  with Mirror Maker and CDC pipelines with Kafka Connect." [D]
- Deployment shape: "multi-cloud, multi-region, deployments on top of Kubernetes" [E].
- Not public: the number of clusters and how they are split, AZ layout, volume type, retention,
  tiered storage, and what "managed" refers to.

### Topic settings

- "Most of our topics use three replicas and min.insync.replicas=2, with producers configured for
  acks=all." [B]

### Produce paths

1. **Embedded clients.** Services reach the brokers through Kafka clients of their own. Before the
   move to Kubernetes, "all clients directly addressed specific brokers (typically the first three
   brokers in a cluster) rather than a load-balanced endpoint", so new connection strings had to
   be rolled out "across 250+ services" [A]. Go services used a sarama wrapper that is now
   deprecated: "Reddit services should use the Baseplate adapter in reddit-kafka-client", which is
   not public [O]. A Go pipeline uses franz-go [P]; Python services used confluent_kafka [M].
2. **Event collector.** An event is "sent to an event collector server, which batches the events
   and persists them into Kafka" (2017) [L]. In baseplate.py, "Events are serialized and put onto a
   message queue on the same server", and a sidecar sends them on [M]. The newer path: "A new gRPC
   Event Collector allowed us to emit Expose events in batches without relying on the Event
   Publisher sidecar to do so via HTTP." [N]
3. **CDC.** "Debezium listens to these changes and writes them to a Kafka topic." [K]
4. **Queues.** In the notifications pipeline, "Event-driven message types (like post/comment reply)
   were driven by Kafka events." Kafqueue, a Kafka-based queue that delivers at least once,
   replaced RabbitMQ; a single publish "can take 100-200 milliseconds" [G].

### Consume paths

- Safety: "Snooron utilizes Flink Stateful functions for orchestration and Kafka for event
  streaming." [T], with "a Flink-managed Kafka consumer per-rule" [S]. Safety Signals' stateless
  consumers "are vanilla Kafka consumers" [U].
- Ads: Flink on "the official Apache Flink K8s Operator" [V].
- Sinks: "Kafka-to-BigQuery" [X] and a "ClickHouse loader" [R]. The SIEM pipeline uses "franz go to
  consume data" [P].
- Not public: how Search consumes, and how many consumer groups read a topic.

### Messages and schemas

- Telemetry is "Often 1KB in size or less" [F]. baseplate.py caps an event at
  `MAX_EVENT_SIZE = 102400` bytes [M].
- Analytics events moved to Protobuf, starting with "a single repository to house all of the
  Protobuf schemas", 3,400 of them [I].
- "Any schema changes are registered in our Schema Registry allowing us to propagate any schema
  changes automatically to our data warehouse." The post links Confluent's Schema Registry
  documentation [K].

## 3. Spec-to-local mapping

| Production | This demo | What the substitution preserves | What it loses |
| --- | --- | --- | --- |
| Kafka: 500+ brokers (posting: ~1k), several clusters, multi-region [C][E] | one cluster: 3 brokers + 3 KRaft controllers | one broker degrading on its own; leader/follower replication; a separate controller quorum | a broker's share of the partitions: a small slice in production, while RF 3 on 3 brokers puts a replica of every partition on every broker; multiple clusters and regions; MirrorMaker 2 |
| Strimzi on Kubernetes, KRaft, Kafka 4.x [B] | Strimzi on kind (one node), KRaft, Kafka 4.x | operator-managed node pools, rolling restarts, Strimzi's metrics | a machine and disk per broker: brokers, controllers and services share one Docker VM (11.67 GiB, 12 vCPU) |
| RF 3, `min.insync.replicas` 2, `acks=all` [B] | the same | when a write is accepted | — |
| 250+ services with embedded clients [A] | post-service (Go, franz-go), which waits for `acks=all` before it responds; background load from `kafka-producer-perf-test` | a request path that includes the produce round trip; production-like load per broker | the number and variety of services; reddit-kafka-client; the service's own database write (post-service has no database, so keeping a database and its events consistent is out of scope) |
| Event collector path [L][M][N] | feed-service (Go) buffers events and sends batches over gRPC in the background; event-collector (Go, several pods) replies after Kafka acknowledges the batch | many services funnelled through a few producers; the batch hand-off between them | the older local queue and sidecar; Reddit's collector code; when Reddit's collector replies (not public) |
| Schema Registry [K]; Protobuf schemas in one repository [I] | Confluent Schema Registry; Protobuf on `post-events` and `analytics-events`; schemas registered from this repository's `.proto` files at deploy time, not by services at runtime (inference from common practice) | a schema ID in every message; lookups cached by clients; the registry's own `_schemas` topic on the same cluster | which production topics use the registry (public writing shows it on the CDC path); compatibility rules and schema evolution |
| Flink jobs, vanilla consumer groups, sinks [S][T][U][V][X] | search-indexer (Go), ml-features (Java), analytics-sink (Go), each its own consumer group with a configurable cost per message | per-group lag; independent consumption of the same topic; one JVM consumer | Flink's checkpointed offsets and operator behaviour; real indexing, feature and warehouse work |
| CDC: Debezium on Kafka Connect [K] | not reproduced | — | a producer driven by database commits |
| Kafka-based queues (Kafqueue) [G] | not reproduced | — | transactional publishes, queue semantics |
| The managed part | not reproduced | — | not public |

Three questions decided each cut: does the component change what experiments 01–03 measure, does
the stack still fit in the 12 GiB Docker VM (§5), and how much JVM noise does it add. On one VM,
more JVMs mean more GC pauses and CPU contention in the measurements, as the
[Karrot experiment](../../karrot/ml-data-platform/experiments/01-p999-when-a-dependency-slows.md)
found.

## 4. System diagram

```
k6 ─HTTP─► post-service (Go) ── franz-go, waits for acks=all ───────────────────► post-events ──┬─► search-indexer (Go)
                                                                                                └─► ml-features (Java)
k6 ─HTTP─► feed-service (Go) ── gRPC batches ──► event-collector (Go, ×N) ── acks=all ──► analytics-events ──► analytics-sink (Go)
kafka-producer-perf-test (background load) ─────────────────────────────────────► background

Schema Registry (Confluent): producers and consumers look up schema IDs (cached); schemas live in _schemas
All topics: one Kafka cluster on kind — Strimzi, KRaft, 3 controllers + 3 brokers, RF 3, min.insync.replicas 2
Observability: Prometheus (Strimzi broker metrics, Kafka Exporter consumer lag, service metrics), VM-pause canary
```

Partition counts, rates, timeouts and per-message costs are experiment settings, chosen in each
experiment's Scope section.

## 5. Sizing (estimate)

| Component | Memory |
| --- | --- |
| kind node: control plane, kubelet, CoreDNS, storage provisioner | ~0.9 GiB |
| Strimzi cluster operator and entity operator | ~0.7 GiB |
| 3 KRaft controllers | ~1.8 GiB |
| 3 brokers | ~4.5 GiB |
| Schema Registry | ~0.5 GiB |
| Go services: post-service, feed-service, event-collector ×2, search-indexer, analytics-sink | ~0.6 GiB |
| ml-features (JVM) | ~0.4 GiB |
| Prometheus, Kafka Exporter | ~0.55 GiB |
| kafka-producer-perf-test (JVM), k6 | ~0.6 GiB |
| **Total** | **~10.5 GiB of 11.67 GiB** |

These are estimates; per-component usage has not been measured. In experiment 01 the pods'
memory requests added up to 10,050 MiB of the node's 11.67 GiB. The Docker VM was
raised from 7.65 GiB to 12 GiB (11.67 GiB usable) on 2026-12-07. The host has 24 GiB.

## 6. Sources

Quotes were checked by string match against saved copies of each page on 2026-12-07. [A], [B] and
[C] cover broker migration and restarts; for experiment 01, read them after its prediction is
recorded.

- [A] 2026-01-12, Reddit Engineering, moving Kafka from EC2 to Kubernetes:
  <https://www.reddit.com/r/RedditEng/comments/1qb03l9/swapping_the_engine_midflight_how_we_moved/>
- [B] 2026-11-04, Reddit Engineering, "One More Nine: Kafka Availability During Rolling Restarts":
  <https://www.reddit.com/r/RedditEng/comments/1xnu8t4/one_more_nine_kafka_availability_during_rolling/>
- [C] 2026-06-02, StrimziCon 2026 talk slides, linked from
  <https://strimzi.io/blog/2026/06/23/strimzicon2026-roundup/>
- [D] 2024-09-02, Strimzi adopters list:
  <https://github.com/strimzi/strimzi-kafka-operator/blob/main/ADOPTERS.md>
- [E] archived 2025-09-17, Reddit job posting, Staff Software Engineer, Messaging Infrastructure:
  <https://web.archive.org/web/20250917205512/https://job-boards.greenhouse.io/reddit/jobs/6684862>
- [F] 2023-05-17, Kafka Summit London talk slides:
  <https://www.slideshare.net/slideshow/bench-a-framework-for-benchmarking-kafka-using-k8s-and-openmessaging-benchmark-with-sky-kistler/258209754>
- [G] 2025-06-23, Reddit Engineering, the notifications pipeline and Kafqueue:
  <https://www.reddit.com/r/RedditEng/comments/1lioedy/pest_control_eliminating_python_rabbitmq_and_some/>
- [I] 2024-07-08, Reddit Engineering, decomposing the analytics monoschema:
  <https://www.reddit.com/r/RedditEng/comments/1dydjqd/decomposing_the_analytics_monoschema/>
- [K] 2021-11-01, Reddit Engineering, change data capture with Debezium:
  <https://www.reddit.com/r/RedditEng/comments/qkfx7a/change_data_capture_with_debezium/>
- [L] 2017-05-24, Reddit blog, "View Counting at Reddit" (archived copy):
  <https://web.archive.org/web/20240912170517/https://www.redditinc.com/blog/view-counting-at-reddit/>
- [M] reddit/baseplate.py (archived repository): <https://github.com/reddit/baseplate.py>
- [N] 2026-04-22, Reddit Engineering, "K8 Sidecars: Gotta Drop 'em All!":
  <https://www.reddit.com/r/RedditEng/comments/1ssqx1q/k8_sidecars_gotta_drop_em_all/>
- [O] reddit/baseplate.go, `kafkabp` deprecated 2026-12-02: <https://github.com/reddit/baseplate.go>
- [P] 2025-06-17, Reddit Engineering, the SIEM pipeline:
  <https://www.reddit.com/r/RedditEng/comments/1ldu7p5/risky_business_desplunkifying_our_siem/>
- [R] 2026-03-09, Reddit Engineering, logging on OLAP:
  <https://www.reddit.com/r/RedditEng/comments/1rpbk7u/olap_is_all_you_need_how_we_built_reddits_logging/>
- [S] 2023-09-18, Reddit Engineering, protecting users in real time:
  <https://www.reddit.com/r/RedditEng/comments/16m3t7m/protecting_reddit_users_in_real_time_at_scale/>
- [T] 2023-09-11, Reddit Engineering, an LLM text model for ads safety:
  <https://www.reddit.com/r/RedditEng/comments/16g7pn7/reddits_llm_text_model_for_ads_safety/>
- [U] 2025-03-10, Reddit Engineering, the Safety Signals platform:
  <https://www.reddit.com/r/RedditEng/comments/1j81jqi/introducing_safety_signals_platform/>
- [V] 2025-02-06, Reddit Engineering, Flink-powered real-time ads:
  <https://www.reddit.com/r/RedditEng/comments/1ijcfge/scaling_our_apache_flink_powered_realtime_ad/>
- [X] 2026-09-15, Reddit job posting, Staff Software Engineer, Ingestion Platform:
  <https://job-boards.greenhouse.io/reddit/jobs/8205402>
