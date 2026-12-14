import { localized } from "./localize";

/**
 * Demo 1 — the Karrot (당근) ML data platform posting.
 *
 * Every figure below is copied from a file in this repository:
 *   jd.md (posting claims), README.md §6 (measured runs A–E),
 *   architecture.md (mapping, budget, capacity estimates),
 *   experiments/01-p999-when-a-dependency-slows.md (experiment 01).
 * Where a number is an estimate rather than a measurement, the text says so.
 */
export const karrotMlDataPlatform = localized((t) => ({
  slug: "karrot-ml-data-platform",
  order: 1,
  company: t("당근 (Karrot)", "Karrot (당근)"),
  logo: "/logos/karrot.svg",
  role: t("Software Engineer, Backend — 피드 (ML Data Platform)", "Software Engineer, Backend — Feed (ML Data Platform)"),
  team: t("피드실 ML 데이터 플랫폼팀", "Feed ML Data Platform team"),
  postingUrl: "https://about.daangn.com/jobs/6652141003/",
  archived: "2026-12-06",
  summary:
    t("공고의 수치를 사양으로 삼아 서빙(Go+gRPC)과 수집(Kotlin+Kafka) 경로를 다시 만들고, 30ms 한도가 어디서 깨지는지 측정했습니다.", "I rebuilt the serving (Go+gRPC) and ingest (Kotlin+Kafka) paths with the posting's numbers as the spec, and measured where the 30ms limit breaks."),

  stack: [
    {
      group: t("서빙 · 재현", "Serving · rebuilt"),
      items: ["Go", "gRPC", "Redis"],
    },
    {
      group: t("수집 · 재현", "Ingest · rebuilt"),
      items: ["Kotlin", "Kafka", "Redis (Lua)"],
    },
    {
      group: t("실험에 추가", "Added for the experiment"),
      items: ["DynamoDB Local", "Prometheus", "Alertmanager"],
    },
    {
      group: t("공고에 있으나 미재현", "In the posting, not rebuilt"),
      items: ["GCP Pub/Sub", "BigQuery", "Python", "Apache Beam", "Dataflow", "Vertex AI"],
    },
  ],

  paths: [
    { label: t("서빙 · 30ms 한도", "Serving · 30ms limit"), steps: ["k6", "Go gRPC serving", "Redis 7"], hot: true },
    { label: t("수집", "Ingest"), steps: ["Kotlin EventSimulator", "Kafka (KRaft)", "feature-pipeline", "Redis 7"] },
  ],

  comparison: {
    posting: [
      {
        claim: t("응답 시간 한도 (1,000건 중 999건)", "Response time limit (999 of 1,000 requests)"),
        claimValue: "p99.9 ≤ 30ms",
        measured: "9.26 ms",
        condition: t("400 rps · 2분", "400 rps · 2 min"),
        verdict: "pass",
      },
      {
        measured: "34.4–65.2 ms",
        condition: t("2,000 rps · 장애 주입", "2,000 rps · faults injected"),
        verdict: "fail",
      },
      {
        claim: t("처리량 (초당 요청 수)", "Throughput (requests per second)"),
        claimValue: "100K+ rps",
        measured: "40K rps",
        condition: t("장비 한 대의 한계", "The limit of one machine"),
        verdict: "not-reproduced",
      },
      {
        claim: t("이벤트 스트림", "Event streams"),
        claimValue: "100+",
        measured: "300 events/s",
        condition: t("처리 지연 7ms", "Processing lag 7ms"),
        verdict: "reduced",
      },
      {
        claim: t("피쳐 수", "Features"),
        claimValue: "1,000+",
        measured: t("사용자당 약 15개 필드", "About 15 fields per user"),
        condition: t("카테고리 10 × 이벤트 유형 4", "10 categories × 4 event types"),
        verdict: "reduced",
      },
      {
        claim: "MAU",
        claimValue: t("2,100만", "21M"),
        measured: t("재현하지 않음", "Not reproduced"),
        condition: t("사양으로만 사용", "Used as the spec only"),
        verdict: "not-reproduced",
      },
    ],
    own: [
      {
        claim: t("Redis 30초 정지 → 알림 도착", "Redis paused 30s → alert arrives"),
        claimValue: t("15초 이내", "Within 15s"),
        measured: "9.5 s",
        condition: "2,000 rps",
        verdict: "pass",
      },
      {
        claim: t("Redis 복구 → 거절이 멈추기까지", "Redis recovers → rejections stop"),
        claimValue: t("5초 이내", "Within 5s"),
        measured: "0.40 s",
        condition: "2,000 rps",
        verdict: "pass",
      },
      {
        claim: t("장애가 없을 때도 거절된 요청", "Requests rejected with no fault"),
        claimValue: t("0.01% 이하", "At most 0.01%"),
        measured: "0.152 %",
        condition: "2,000 rps",
        verdict: "fail",
      },
    ],
  },

  lead: [
    { kind: "quote", text: t("각 컴포넌트의 지연이 클 때 어떻게 처리하기에 p99.9를 30ms 이내로 유지할 수 있는가?", "When a component gets slow, what keeps p99.9 within 30ms?") },
    { kind: "quote", text: t("Redis만 느려지는 연출된 장애에서는 fail-closed로 p99.9가 보장되었음. 그러나 다른 인프라(현재 구성에서는 VM)에 예상치 못한 문제가 생기면 fail-closed여도 p99.9 SLO를 보장하지 못할 수 있음", "In a staged fault where only Redis slows down, failing closed kept p99.9. But when other infrastructure (the VM, in this setup) misbehaves unexpectedly, failing closed may not be enough to keep the p99.9 SLO") },
  ],

  jdRows: [
    {
      requirement: t("30ms p99.9에 100K+ rps", "100K+ rps at 30ms p99.9"),
      quote: "초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로 처리하고 있어요",
      implementation:
        t("요청당 Redis 조회 1회(HGETALL). k6 threshold를 공고와 같은 p(99.9)<30으로 설정", "One Redis read per request (HGETALL). The k6 threshold is the posting's own p(99.9)<30"),
      status: "partial",
    },
    {
      requirement: t("100+ 스트림 → 1,000+ 피쳐, 준실시간", "100+ streams → 1,000+ features, near real time"),
      quote:
        "Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림을 처리해 1,000개가 넘는 피쳐를 피쳐 스토어를 통해 제공하고 있어요",
      implementation:
        t("Kafka 단일 KRaft 노드, feed.events 6 파티션, userId 키로 사용자별 순서 보장. Kotlin 컨슈머가 사용자별로 집계해 Redis에 기록", "One Kafka KRaft node, feed.events with 6 partitions, keyed by userId for per-user order. A Kotlin consumer aggregates per user and writes to Redis"),
      status: "partial",
    },
    {
      requirement: "Go · gRPC · Redis · DynamoDB · Kafka",
      quote: "Go, gRPC, Redis, AWS DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery",
      implementation:
        t("Go+gRPC 서빙, Redis 쓰기·읽기 계약은 Lua 스크립트 하나, DynamoDB Local을 피쳐 스토어로 사용", "Go+gRPC serving, one Lua script as the Redis read/write contract, DynamoDB Local as the feature store"),
      status: "verified",
    },
    {
      requirement: "Kotlin · Python · Beam/Dataflow · Vertex AI",
      quote: "Kotlin, Python, Apache Beam, GCP Dataflow, GCP Vertex AI",
      implementation:
        t("Kotlin 파이프라인만 재현. Beam/Dataflow는 인프로세스 마이크로배치로 대체, Python·Vertex AI·BigQuery는 범위 제외", "Only the Kotlin pipeline is rebuilt. Beam/Dataflow is replaced by in-process micro-batches; Python, Vertex AI and BigQuery are out of scope"),
      status: "out",
    },
    {
      requirement: t("Scalable 백엔드·파이프라인 설계", "Scalable backend and pipeline design"),
      quote:
        "Scalable한 백엔드 시스템 또는 Scalable한 데이터 파이프라인을 설계 및 구현 해본 경험이 있으신 분",
      implementation:
        t("바운디드 동시성(batch ≤500, Redis pool 128), 사용자별 원자적 upsert, 쓰기 후 오프셋 커밋(at-least-once)", "Bounded concurrency (batch ≤500, Redis pool 128), atomic per-user upsert, offsets committed after the write (at-least-once)"),
      status: "verified",
    },
    {
      requirement: t("Data Quality 모니터링", "Data quality monitoring"),
      quote:
        "추천 품질과 데이터 품질을 더 잘 관찰할 수 있도록 Data Quality 모니터링 시스템을 구축해요",
      implementation:
        t("invalid/stale/clock-skew/lag 카운터를 Redis에 두고 gRPC와 /metrics로 노출. Prometheus가 거절 비율 1% 초과 시 알림", "invalid/stale/clock-skew/lag counters kept in Redis and exposed over gRPC and /metrics. Prometheus alerts when the rejection ratio passes 1%"),
      status: "verified",
    },
    {
      requirement: t("성능·비용 지속 최적화", "Continuous performance and cost optimisation"),
      quote: "대규모 트래픽 환경에서도 안정적으로 동작할 수 있도록 성능과 비용을 지속적으로 최적화해요",
      implementation:
        t("30ms 한도를 구간별로 분해하고, 테일의 원인을 canary·cgroupstat·GC 로그로 추적", "The 30ms limit broken down by segment, and the tail traced with a canary, cgroupstat and GC logs"),
      status: "verified",
    },
  ],

  components: [
    {
      id: "serving",
      name: "Go gRPC feature-serving",
      role: t("읽기 경로. 피드 요청 하나가 사용자 하나의 피쳐를 한 번에 받아감", "The read path. One feed request fetches one user's features in a single call"),
      stack: "Go · grpc-go · redis/go-redis · aws-sdk-go-v2",
      jd: [
        t("“초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로” — 이 수치가 API 계약을 정한다: 요청당 최대 1회 조회, 서버 내 팬아웃 없음", "“초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로” — this number sets the API contract: at most one read per request, no fan-out inside the server"),
        t("“Go, gRPC, Redis …” — 서빙은 공고가 말한 Go+gRPC로, 상태는 Redis에만 둠", "“Go, gRPC, Redis …” — serving is the posting's Go+gRPC, and state lives only in Redis"),
      ],
      caveat:
        t("100K rps는 이 데모가 재현하지 못함. 이 호스트의 한계점(~40K/s, ~3.5코어)에서 절반을 헤드룸으로 두면 5–10 파드가 필요하다는 것은 추정임", "The demo does not reproduce 100K rps. That 5–10 pods would be needed, keeping half of this host's limit (~40K/s, ~3.5 cores) as headroom, is an estimate"),
    },
    {
      id: "redis-store",
      name: t("Redis 7 피쳐 스토어", "Redis 7 feature store"),
      role: t("사용자별 서빙 프로젝션. 쓰기는 Kotlin이 Lua로, 읽기는 Go가 HGETALL로", "The per-user serving projection. Kotlin writes through Lua, Go reads with HGETALL"),
      stack: t("Redis 7.4 · maxmemory 512mb · allkeys-lru · 영속화 없음", "Redis 7.4 · maxmemory 512mb · allkeys-lru · no persistence"),
      jd: [
        t("“Redis” — 공고 스택에 이름이 있고, 30ms 한도에서 유일한 원격 의존성임", "“Redis” — named in the posting's stack, and the only remote dependency inside the 30ms limit"),
        t("“1,000개가 넘는 피쳐” — 전부를 요청마다 읽지 않는다는 결정이 저장 모델을 정함", "“1,000개가 넘는 피쳐” — deciding not to read all of them per request sets the storage model"),
      ],
      caveat:
        t("Redis가 유일한 사본임. 장애 실험에서는 Redis를 캐시가 아니라 rate limiter로 쓰고 피쳐 스토어는 DynamoDB Local로 옮겼으므로, 30ms 한도에서 Redis 정지의 영향을 잰 것은 rate limiter 쪽임", "Redis is the only copy. The fault experiment used Redis as the rate limiter, not a cache, and moved the feature store to DynamoDB Local, so the Redis pause was measured on the rate limiter"),
    },
    {
      id: "kafka",
      name: "Apache Kafka (KRaft)",
      role: t("업스트림 이벤트의 버퍼이자 순서 보장. 컨슈머가 느려지면 피쳐가 늙을 뿐 요청은 실패하지 않음", "The buffer for upstream events and the source of ordering. A slow consumer makes features stale; requests do not fail"),
      stack: t("apache/kafka:3.7.1 · 단일 KRaft 노드 · feed.events 6 파티션", "apache/kafka:3.7.1 · one KRaft node · feed.events, 6 partitions"),
      jd: [
        t("“Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림” — 100+ 스트림의 로컬 대역은 토픽 1개, 6 파티션임", "“Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림” — locally the 100+ streams are one topic with 6 partitions"),
        t("“준 실시간 수집” — 배치가 아니라 이벤트가 도착하는 대로 피쳐에 반영함", "“준 실시간 수집” — features are updated as events arrive, not in batch jobs"),
      ],
      caveat:
        t("브로커 재시작·리밸런스·멀티호스트 동작은 어떤 실행에서도 다루지 않았음", "No run covered broker restarts, rebalances or multi-host behaviour"),
    },
    {
      id: "pipeline",
      name: "Kotlin feature-pipeline",
      role: t("poll → 4분류 → 사용자별 fold → 원자적 upsert → 오프셋 커밋. 여기서 피쳐가 만들어지고 품질이 계수됨", "poll → classify into 4 → fold per user → atomic upsert → commit offsets. Features are built and quality is counted here"),
      stack: "Kotlin 2.0 · kafka-clients · lettuce-core · JDK HttpServer",
      jd: [
        t("“Kotlin, Python, Apache Beam, GCP Dataflow” — 스트리밍 파이프라인의 Kotlin 쪽을 재현하고, Beam/Dataflow는 인프로세스 fold로 대체했음", "“Kotlin, Python, Apache Beam, GCP Dataflow” — the Kotlin side of the streaming pipeline is rebuilt; Beam/Dataflow is replaced by an in-process fold"),
        t("“Data Quality 모니터링 시스템을 구축” — 분류 결과와 지연을 매 배치마다 계수함", "“Data Quality 모니터링 시스템을 구축” — classification results and lag are counted on every batch"),
      ],
      caveat:
        t("500레코드 poll(사용자 ~380명, EVALSHA ~380회 ≈ 10–20ms)은 추정임. 300 events/s에서는 poll이 ~30 사용자라 Compose 실행에서 500레코드 poll이 나온 적이 없음", "The 500-record poll (~380 users, ~380 EVALSHA ≈ 10–20ms) is an estimate. At 300 events/s a poll holds ~30 users, so no Compose run ever saw a 500-record poll"),
    },
    {
      id: "simulator",
      name: "Kotlin EventSimulator · POST /simulate",
      role: t("공고의 100+ 업스트림 서비스 자리. 합성 이벤트를 userId 키로 발행하고, 같은 경로를 HTTP로 한 번에 밀어넣을 수 있음", "Stands in for the posting's 100+ upstream services. Publishes synthetic events keyed by userId; the same path can be driven in one shot over HTTP"),
      stack: t("Kotlin 스레드 1개 · 100ms tick · acks=1 · linger 5ms · lz4", "One Kotlin thread · 100ms tick · acks=1 · linger 5ms · lz4"),
      jd: [
        t("“여러 서비스의 데이터를 스트림으로 준 실시간 수집” — 업스트림이 없으므로 합성 트래픽이 그 자리를 대신함", "“여러 서비스의 데이터를 스트림으로 준 실시간 수집” — there is no upstream, so synthetic traffic takes its place"),
        t("“100+ 이벤트 스트림” — 스트림 수 대신 이벤트 계약(eventId, userId, itemId, category, type, position, eventTime)을 고정했음", "“100+ 이벤트 스트림” — instead of the stream count, the event contract is fixed (eventId, userId, itemId, category, type, position, eventTime)"),
      ],
      caveat: t("합성 데이터 전용임. 실제 사용자·회사 코드·수집된 내부 문서는 쓰지 않음", "Synthetic data only. No real users, company code or internal documents"),
    },
    {
      id: "k6",
      name: t("k6 gRPC 로드 제너레이터", "k6 gRPC load generator"),
      role: t("공고의 SLA를 측정 가능한 계약으로 옮긴 클라이언트. 시나리오 2개(피드 요청당 1회, 후보 페이지당 1회)", "The client that turns the posting's SLA into a measurable contract. Two scenarios (one read per feed request, one per candidate page)"),
      stack: "grafana/k6:0.54.0 · k6/net/grpc · constant-arrival-rate",
      jd: [
        t("“p99.9 기준 30ms 이하” — threshold를 p(99.9)<30으로 걸어, 서버가 DEGRADED를 판단하는 한도와 같은 숫자를 씀", "“p99.9 기준 30ms 이하” — the threshold is p(99.9)<30, the same number the server uses to report DEGRADED"),
        t("“화상 면접에서 … 시스템 설계 테스트” — 측정 방법과 테일 해석을 문서로 남겼음", "“화상 면접에서 … 시스템 설계 테스트” — the measurement method and the reading of the tail are written down"),
      ],
      caveat:
        t("로드 제너레이터가 같은 Docker VM 안에 있음. 절대 수치는 모양(shape)으로 읽어야 하고, 이 데모가 100K rps를 재현했다는 뜻이 아님", "The load generator runs inside the same Docker VM. Read the absolute numbers as a shape; the demo does not claim 100K rps"),
    },
    {
      id: "dq",
      name: t("Data Quality 판정", "Data quality verdict"),
      role: t("파이프라인이 남긴 카운터(events, invalid, stale, clock-skew, lag)와 서빙의 지연 창을 한 응답으로 합쳐 OK/DEGRADED를 판정함. 운영면은 /metrics와 /status임", "Combines the pipeline's counters (events, invalid, stale, clock-skew, lag) and the serving latency window into one response and reports OK or DEGRADED. The operational surface is /metrics and /status"),
      stack: "Redis hash fs:dq:counters · GetQualityMetrics RPC · GET /metrics · /metrics/prometheus",
      jd: [
        "“추천 품질과 데이터 품질을 더 잘 관찰할 수 있도록 Data Quality 모니터링 시스템을 구축해요”",
        t("“성능과 비용을 지속적으로 최적화” — 무엇이 느린지 답하려면 데이터가 도착하는지·유효한지·신선한지·서빙이 느린지를 한 화면에서 봐야 함", "“성능과 비용을 지속적으로 최적화” — answering what is slow needs one view of whether data arrives, is valid, is fresh, and whether serving is slow"),
      ],
      caveat: t("윈도우 집계·대시보드·이상 탐지·트레이싱은 범위 밖임. 알림 라우팅은 Alertmanager 한 홉까지임", "Windowed aggregation, dashboards, anomaly detection and tracing are out of scope. Alert routing stops one hop in, at Alertmanager"),
    },
    {
      id: "ratelimit",
      name: "Redis rate limiter (fail-closed)",
      role: t("호출 서비스별 초당 예산을 Redis에서 세고, 10ms 안에 결정하지 못하면 요청을 거절함", "Counts a per-second budget per calling service in Redis, and rejects the request when it cannot decide within 10ms"),
      stack: t("Go · redis/go-redis · 고정 1초 창 · rl:<caller>:<unix sec> · INCR+EXPIRE 파이프라인", "Go · redis/go-redis · fixed 1s window · rl:<caller>:<unix sec> · INCR+EXPIRE pipeline"),
      jd: [
        t("“대규모 트래픽 환경에서도 안정적으로 동작” — 느린 의존성 하나가 뒷단 전체 부하로 번지지 않게 하는 장치", "“대규모 트래픽 환경에서도 안정적으로 동작” — keeps one slow dependency from turning into load on everything behind it"),
        t("“필요한 동료들과 협업” — 예산 키를 호출 서비스 단위로 두어, 한 서비스의 폭주가 다른 서비스의 몫을 먹지 않게 했음(x-caller-id)", "“필요한 동료들과 협업” — the budget is keyed by calling service, so one service's burst cannot eat another's share (x-caller-id)"),
      ],
      caveat:
        t("10ms가 왜 10ms인지에 대한 정당화는 열린 질문으로 남아 있음. 실패한 P2가 그 질문의 근거임", "Why 10ms is 10ms is still an open question. The failed P2 is the evidence for asking it"),
    },
    {
      id: "dynamodb",
      name: t("DynamoDB Local 피쳐 스토어", "DynamoDB Local feature store"),
      role: t("장애 실험에서 Redis 대신 읽기 경로의 저장소로 세운 것. 공고의 DynamoDB 자리를 로컬에서 대신함", "The store behind the read path in the fault experiment, in place of Redis. Stands in locally for the posting's DynamoDB"),
      stack: t("amazon/dynamodb-local:2.6.1 · -inMemory -sharedDb · aws-sdk-go-v2 · 테이블 user_features", "amazon/dynamodb-local:2.6.1 · -inMemory -sharedDb · aws-sdk-go-v2 · table user_features"),
      jd: [
        t("“AWS DynamoDB” — 공고 스택의 durable store. 장애 실험은 서빙 읽기 경로를 이쪽으로 옮겨 테일을 다시 쟀음", "“AWS DynamoDB” — the durable store in the posting's stack. The fault experiment moved the serving read path here and measured the tail again"),
        t("“성능과 비용을 지속적으로 최적화” — 저장소를 바꾸면 30ms 한도가 어떻게 달라지는지가 그 질문임", "“성능과 비용을 지속적으로 최적화” — the question is how the 30ms limit changes when the store changes"),
      ],
      caveat:
        t("DynamoDB Local은 SQLite 위의 Java 앱임. 지연이 DynamoDB를 '대표'하지 않고 '대신'할 뿐이며, 스로틀링·리전 왕복·온디맨드 용량 흡수는 재현되지 않음", "DynamoDB Local is a Java app on SQLite. Its latency stands in for DynamoDB without representing it; throttling, regional round trips and on-demand capacity are not reproduced"),
    },
    {
      id: "prometheus",
      name: "Prometheus",
      role: t("서빙의 /metrics/prometheus를 5초마다 긁고, 거절 비율이 1%를 넘으면 알림을 만듦", "Scrapes the server's /metrics/prometheus every 5s and raises an alert when the rejection ratio passes 1%"),
      stack: "prom/prometheus:v3.1.0 · scrape 5s · evaluation 5s",
      jd: [
        t("“Data Quality 모니터링 시스템을 구축” — 데이터 품질(DEGRADED)과 가용성(거절)을 같은 파이프라인에서 관찰", "“Data Quality 모니터링 시스템을 구축” — data quality (DEGRADED) and availability (rejections) observed in the same pipeline"),
      ],
      caveat: t("대시보드·트레이싱·윈도우 집계는 없음. 알림 규칙은 한 개임", "No dashboards, tracing or windowed aggregation. There is one alert rule"),
    },
    {
      id: "alertmanager",
      name: "Alertmanager",
      role: t("알림이 도착한 시각을 재기 위한 종착점. 수신자는 연결하지 않았음", "The endpoint used to time when an alert arrives. No receiver is connected"),
      stack: "prom/alertmanager:v0.28.0 · group_wait 0s · receiver none",
      jd: [t("“Data Quality 모니터링 시스템” — 감지에서 통보까지의 시간을 측정 대상으로 삼았음", "“Data Quality 모니터링 시스템” — the time from detection to notification is what was measured")],
      caveat: t("감지 지연의 하한은 스크레이프 1회 + 평가 1회(≤10s)임. 수신자·에스컬레이션은 없음", "The floor on detection delay is one scrape plus one evaluation (≤10s). No receivers, no escalation"),
    },
    {
      id: "fault",
      name: t("장애 주입기", "Fault injector"),
      role: t("호스트에서 Redis에 90ms stall을, 한 창에서는 30초 pause를 적용함. 실험의 독립 변수", "Applies 90ms stalls to Redis from the host, and a 30s pause in one window. The experiment's independent variable"),
      stack: "Python 3 · docker compose exec / pause · DEBUG SLEEP",
      jd: [t("“각 컴포넌트의 지연이 클 때 p99.9를 어떻게 지키는가” — 실험의 질문을 실행 가능한 형태로 만든 부분", "“When a component gets slow, what keeps p99.9” — the experiment's question in runnable form")],
      caveat: t("호스트에서 docker compose exec/pause로 주입하므로 시작 시각에 ~100ms의 불확실성이 있음", "Injected from the host with docker compose exec/pause, so start times are uncertain by ~100ms"),
    },
    {
      id: "probes",
      name: t("진단 프로브 · canary + cgroupstat", "Diagnostic probes · canary + cgroupstat"),
      role: t("아무 일도 하지 않는 canary가 1ms sleep에서 얼마나 늦게 깨어나는지, 컨테이너별 CPU와 PSI stall 지분이 어떻게 움직이는지를 100ms마다 기록함", "Every 100ms, records how late an idle canary wakes from a 1ms sleep, and each container's CPU and PSI stall share"),
      stack: t("Go 1.24 · GOMAXPROCS=1 · cgroup: host · /sys/fs/cgroup 읽기 전용", "Go 1.24 · GOMAXPROCS=1 · cgroup: host · /sys/fs/cgroup read-only"),
      jd: [
        t("“탄탄한 Computer Science 기본기를 바탕으로 엔지니어링 문제를 잘 풀어내는 능력” — 테일의 원인을 코드 밖에서 찾는 일", "“탄탄한 Computer Science 기본기를 바탕으로 엔지니어링 문제를 잘 풀어내는 능력” — looking for the cause of the tail outside the code"),
        t("“성능과 비용을 지속적으로 최적화” — 어느 컨테이너가 병목인지, 아니면 호스트가 병목인지 가르는 도구가 먼저임", "“성능과 비용을 지속적으로 최적화” — first comes a tool that tells whether a container or the host is the bottleneck"),
      ],
      caveat:
        t("관측 도구이지 제품 구성요소가 아님. canary의 늦은 wake-up은 원인을 'VM이 돌리지 않았다'까지 좁혀 주지만 왜 그런지는 답하지 않고, 진단 자체의 비용은 결과와 분리하지 못했음", "An observation tool, not a product component. The canary's late wake-ups narrow the cause to 'the VM did not run us' without saying why, and the cost of the diagnostics could not be separated from the result"),
    },
    {
      id: "env",
      name: t("측정 환경 (Apple M4 Pro → Docker VM)", "Measurement environment (Apple M4 Pro → Docker VM)"),
      role: t("실험의 결론 절반이 이 노드에 있음. 테일은 코드가 아니라 이 환경이 만든 구간에서 나왔음", "Half of the experiment's conclusion is in this node. The tail came from intervals this environment created, not from the code"),
      stack: t("Apple M4 Pro 12코어(8P+4E) · Docker Desktop 29.2.1 · VM 12 vCPU / 7.65 GiB", "Apple M4 Pro, 12 cores (8P+4E) · Docker Desktop 29.2.1 · VM 12 vCPU / 7.65 GiB"),
      jd: [t("“대규모 트래픽 환경” — 운영에서는 로드 제너레이터도 DB도 서빙 파드와 같은 박스에 두지 않음. 데모는 그 반대임", "“대규모 트래픽 환경” — production puts neither the load generator nor the database on the serving pod's machine. The demo does the opposite")],
      caveat:
        t("이 환경의 수치는 파드 용량이 아님. 40K rps라는 한계점은 k6가 안에 있는 VM 하나의 한계점임", "Numbers from this environment are not pod capacity. The 40K rps limit is the limit of one VM with k6 inside it"),
    },
  ],

  scenarios: [
    {
      id: "happy-path",
      label: t("정상 요청 흐름", "Normal request flow"),
      nodes: [
        {
          id: "n-sim",
          componentId: "simulator",
          label: "Kotlin EventSimulator",
          sublabel: "300 events/s · key = userId",
          kind: "client",
          position: { x: 0, y: 0 },
        },
        {
          id: "n-kafka",
          componentId: "kafka",
          label: "Kafka (KRaft)",
          sublabel: "feed.events · 6 partitions",
          kind: "broker",
          position: { x: 320, y: 0 },
        },
        {
          id: "n-pipeline",
          componentId: "pipeline",
          label: "feature-pipeline",
          sublabel: t("poll 500 → 분류 → fold → EVALSHA", "poll 500 → classify → fold → EVALSHA"),
          kind: "service",
          position: { x: 640, y: 0 },
        },
        {
          id: "n-k6",
          componentId: "k6",
          label: "k6",
          sublabel: "400 single/s · 20 batch/s",
          kind: "client",
          position: { x: 0, y: 240 },
        },
        {
          id: "n-serving",
          componentId: "serving",
          label: "Go gRPC serving",
          sublabel: "GetFeatures · BatchGetFeatures",
          kind: "service",
          emphasis: "critical",
          position: { x: 320, y: 240 },
        },
        {
          id: "n-redis",
          componentId: "redis-store",
          label: "Redis 7",
          sublabel: "fs:user:<id> TTL 15m",
          kind: "store",
          emphasis: "critical",
          position: { x: 640, y: 240 },
        },
        {
          id: "n-dq",
          componentId: "dq",
          label: "Data Quality",
          sublabel: t("OK · DEGRADED 판정", "Reports OK · DEGRADED"),
          kind: "monitor",
          position: { x: 640, y: 440 },
        },
      ],
      edges: [
        {
          id: "e-sim-kafka",
          source: "n-sim",
          target: "n-kafka",
          label: "JSON · userId",
          emphasis: "flow",
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "e-kafka-pipe",
          source: "n-kafka",
          target: "n-pipeline",
          label: "poll ≤500",
          emphasis: "flow",
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "e-pipe-redis",
          source: "n-pipeline",
          target: "n-redis",
          label: "EVALSHA",
          emphasis: "flow",
          sourceHandle: "sb",
          targetHandle: "tt",
        },
        {
          id: "e-k6-serving",
          source: "n-k6",
          target: "n-serving",
          label: "gRPC · p99.9<30",
          emphasis: "hot",
          animated: true,
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "e-redis-serving",
          source: "n-redis",
          target: "n-serving",
          label: "HGETALL",
          emphasis: "hot",
          animated: true,
          sourceHandle: "sl",
          targetHandle: "tr",
        },
        {
          id: "e-redis-dq",
          source: "n-redis",
          target: "n-dq",
          label: t("품질 카운터", "quality counters"),
          emphasis: "observe",
          sourceHandle: "sb",
          targetHandle: "tt",
        },
      ],
      result: {
        title: t("정상 부하 — Compose 스택 그대로, 2분", "Normal load — the Compose stack as is, 2 min"),
        rows: [
          { metric: "GetFeatures p99.9 (k6 end-to-end)", value: "9.26 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: t("GetFeatures p99.9 (서버 자체 창)", "GetFeatures p99.9 (the server's own window)"), value: "6.01 ms", threshold: "—", verdict: "record" },
          { metric: t("BatchGetFeatures p99.9 (20명)", "BatchGetFeatures p99.9 (20 users)"), value: "8.79 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: "checks", value: t("100,804 통과 · 0 실패", "100,804 passed · 0 failed"), verdict: "pass" },
          { metric: t("파이프라인", "Pipeline"), value: t("poll당 ~30 사용자 · 쓰기 <1ms · lag 7ms", "~30 users per poll · write <1ms · lag 7ms"), verdict: "record" },
          { metric: t("이 호스트의 한계점 (요청률을 올려 가며 측정)", "This host's limit (request rate stepped up)"), value: t("40,000 rps: 중앙값 0.89–1.01ms, p99 16.6–18.2ms", "40,000 rps: median 0.89–1.01ms, p99 16.6–18.2ms"), verdict: "record" },
        ],
      },
    },
    {
      id: "stress",
      label: t("부하 · 장애 · 백프레셔", "Load · faults · backpressure"),
      nodes: [
        {
          id: "s-k6",
          componentId: "k6",
          label: "k6 · 2,000 rps",
          sublabel: t("x-caller-id 4개 호출자", "4 callers by x-caller-id"),
          kind: "client",
          position: { x: 0, y: 0 },
        },
        {
          id: "s-serving",
          componentId: "serving",
          label: "Go gRPC + rate limiter",
          sublabel: "fail-closed · 10ms deadline",
          kind: "service",
          emphasis: "critical",
          position: { x: 320, y: 0 },
        },
        {
          id: "s-ratelimit",
          componentId: "ratelimit",
          label: "Redis rate limiter",
          sublabel: "rl:<caller>:<sec> · INCR+EXPIRE",
          kind: "store",
          emphasis: "bottleneck",
          position: { x: 640, y: 0 },
        },
        {
          id: "s-dynamo",
          componentId: "dynamodb",
          label: "DynamoDB Local",
          sublabel: "user_features · -inMemory",
          kind: "store",
          emphasis: "bottleneck",
          position: { x: 640, y: 170 },
        },
        {
          id: "s-fault",
          componentId: "fault",
          label: t("장애 주입", "Fault injection"),
          sublabel: "DEBUG SLEEP 0.09 · pause 30s",
          kind: "fault",
          position: { x: 0, y: 200 },
        },
        {
          id: "s-prom",
          componentId: "prometheus",
          label: "Prometheus",
          sublabel: "5s scrape · ratio 1% / 15s",
          kind: "monitor",
          position: { x: 320, y: 370 },
        },
        {
          id: "s-am",
          componentId: "alertmanager",
          label: "Alertmanager",
          sublabel: "group_wait 0s · receiver none",
          kind: "monitor",
          position: { x: 640, y: 370 },
        },
        {
          id: "s-env",
          componentId: "env",
          label: "Docker Desktop VM",
          sublabel: "12 vCPU · 7.65 GiB",
          kind: "env",
          emphasis: "bottleneck",
          position: { x: 0, y: 500 },
        },
        {
          id: "s-probes",
          componentId: "probes",
          label: t("진단 프로브", "Diagnostic probes"),
          sublabel: "canary 1ms sleep · cgroupstat PSI",
          kind: "observer",
          position: { x: 320, y: 500 },
        },
      ],
      edges: [
        {
          id: "se-k6-serving",
          source: "s-k6",
          target: "s-serving",
          label: "gRPC 2,000 rps",
          emphasis: "hot",
          animated: true,
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "se-serving-rl",
          source: "s-serving",
          target: "s-ratelimit",
          label: "INCR+EXPIRE",
          emphasis: "hot",
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "se-serving-dynamo",
          source: "s-serving",
          target: "s-dynamo",
          label: "GetItem / BatchGet",
          emphasis: "hot",
          sourceHandle: "sb",
          targetHandle: "tt",
        },
        {
          id: "se-fault-rl",
          source: "s-fault",
          target: "s-ratelimit",
          label: "stall 90ms × 9 · pause 30s",
          emphasis: "fault",
          animated: true,
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "se-serving-prom",
          source: "s-serving",
          target: "s-prom",
          label: "scrape /metrics",
          emphasis: "observe",
          sourceHandle: "sb",
          targetHandle: "tt",
        },
        {
          id: "se-prom-am",
          source: "s-prom",
          target: "s-am",
          label: "alert 15s",
          emphasis: "observe",
          sourceHandle: "sr",
          targetHandle: "tl",
        },
        {
          id: "se-probes-env",
          source: "s-probes",
          target: "s-env",
          label: "wake-up · PSI",
          emphasis: "observe",
          sourceHandle: "sl",
          targetHandle: "tr",
        },
      ],
      result: {
        title: t("장애 주입 — 2,000 rps, 10개 1분 창", "Fault injection — 2,000 rps, ten 1-minute windows"),
        rows: [
          { metric: t("P1 · GetFeatures p99.9 (창별)", "P1 · GetFeatures p99.9 (per window)"), value: t("4·5·6·7창 55.41 / 65.15 / 41.67 / 34.42 ms", "Windows 4·5·6·7: 55.41 / 65.15 / 41.67 / 34.42 ms"), threshold: "≤ 30 ms", verdict: "fail" },
          { metric: t("P2 · 무고장 거절률", "P2 · rejection rate with no fault"), value: "1,542 / 1,014,900 = 0.152%", threshold: "≤ 0.01%", verdict: "fail" },
          { metric: t("P3 · stall당 거절", "P3 · rejections per stall"), value: t("165–169 건 / stall", "165–169 / stall"), threshold: t("기록만", "Record only"), verdict: "record" },
          { metric: t("P4 · 정지 → Alertmanager", "P4 · pause → Alertmanager"), value: "9.5 s", threshold: "≤ 15 s", verdict: "pass" },
          { metric: t("P5 · 복구 → 거절 0", "P5 · recovery → zero rejections"), value: t("0.40 s (이후 30s에 208건)", "0.40 s (208 more in the next 30s)"), threshold: "≤ 5 s", verdict: "pass" },
          { metric: t("30초 pause 총 거절", "Total rejections in the 30s pause"), value: t("61,455 건", "61,455"), verdict: "record" },
        ],
      },
    },
  ],

  open: [
    {
      kind: "bullets",
      items: [
        t("공고 수치(2,100만 사용자 · 100K rps · 100+ 스트림 · 1,000+ 피쳐)는 재현하지 않았음", "The posting's numbers (21M users · 100K rps · 100+ streams · 1,000+ features) are not reproduced"),
        t("관리형 DynamoDB · Pub/Sub · BigQuery · Beam/Dataflow · Vertex AI · 멀티 AZ는 범위 밖", "Managed DynamoDB · Pub/Sub · BigQuery · Beam/Dataflow · Vertex AI · multi-AZ are out of scope"),
        t("다른 머신의 부하 생성기 · 멀티호스트 · 브로커 재시작 · Redis evict는 측정하지 않았음", "Not measured: a load generator on another machine · multiple hosts · broker restarts · Redis eviction"),
        t("서빙 파드 2개 이상 · 실제 DynamoDB · 거절 작업의 DLQ는 실험하지 않았음", "Not tested: two or more serving pods · real DynamoDB · a DLQ for rejected work"),
        t("exactly-once · 중복 제거 · 워터마크 · 인증 · 트레이싱은 없음", "No exactly-once · deduplication · watermarks · authentication · tracing"),
      ],
    },
    {
      kind: "bullets",
      items: [
        t("다음 실험 후보: 다중 파드에서의 GC 지연 · 일주일 단위 창의 p99.9", "Next experiment candidates: GC pauses across multiple pods · p99.9 over a one-week window"),
        t("운영화 과제: DynamoDB 원본 + Redis cache-aside · 스키마 레지스트리 · 재시도 예산 · 로드셰딩 · CI의 p99.9 신호", "To productionise: DynamoDB as the source with Redis cache-aside · a schema registry · retry budgets · load shedding · a p99.9 signal in CI"),
      ],
    },
  ],
}));
