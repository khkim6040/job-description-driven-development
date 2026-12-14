import type { Demo, NoteBlock } from "./types";

const REPO = "karrot/ml-data-platform";

// Shared by the always-visible lead block and the places these sentences first appeared.
const experimentQuestion: NoteBlock = { kind: "quote", text: "각 컴포넌트의 지연이 클 때 어떻게 처리하기에 p99.9 를 30ms 이내로 유지할 수 있지?", cite: "실험 01 제목" };
const retroQuote: NoteBlock = { kind: "quote", text: "그렇게 보장되었지만 이는 레디스만 문제가 생겼을 때인 이상적인 staged 된 장애 상황이었을 때였다. 다른 인프라(현 세팅에서는 vm 문제)에 예상치 못한 문제가 생긴다면 fail closed 라도 p99.9 SLO 를 보장할 수 없을 수 있다", cite: "회고 — 예상과 달랐던 것", };
const missCause =
  "30ms 한도(P1)와 거절률 기준(P2)을 깬 것은 주입한 Redis 장애가 아니었다. 장애 구간 밖에서 30ms를 넘긴 호출의 96%는, 아무 일도 하지 않는 감시 컨테이너(canary)조차 10ms 이상 늦게 깨어난 1초 안에 몰려 있었다(런의 7%). 코드가 아니라 VM 스케줄링이다.";

/**
 * Demo 1 — the Karrot (당근) ML data platform posting.
 *
 * Every figure below is copied from a file in this repository:
 *   jd.md (posting claims), README.md §6 (measured runs A–E),
 *   architecture.md (mapping, budget, capacity estimates),
 *   experiments/01-p999-when-a-dependency-slows.md (experiment 01).
 * Where a number is an estimate rather than a measurement, the text says so.
 */
export const karrotMlDataPlatform: Demo = {
  slug: "karrot-ml-data-platform",
  repoDir: REPO,
  order: 1,
  company: "당근 (Karrot)",
  logo: "/logos/karrot.svg",
  role: "Software Engineer, Backend — 피드 (ML Data Platform)",
  team: "피드실 ML 데이터 플랫폼팀 · 정규직",
  postingUrl: "https://about.daangn.com/jobs/6652141003/",
  archived: "2026-12-06",
  summary:
    "공고의 수치를 사양으로 삼아 서빙(Go+gRPC)과 수집(Kotlin+Kafka) 경로를 다시 만들고, 30ms 예산이 어디서 깨지는지 측정했습니다.",

  stack: [
    {
      group: "서빙 · 재현",
      items: ["Go", "gRPC", "Redis"],
    },
    {
      group: "수집 · 재현",
      items: ["Kotlin", "Kafka", "Redis (Lua)"],
    },
    {
      group: "실험 01이 추가",
      items: ["DynamoDB Local", "Prometheus", "Alertmanager"],
    },
    {
      group: "공고에 있으나 미재현",
      items: ["GCP Pub/Sub", "BigQuery", "Python", "Apache Beam", "Dataflow", "Vertex AI"],
    },
  ],

  paths: [
    { label: "서빙 · 30ms 예산", steps: ["k6", "Go gRPC serving", "Redis 7"], hot: true },
    { label: "수집", steps: ["Kotlin EventSimulator", "Kafka (KRaft)", "feature-pipeline", "Redis 7"] },
  ],

  comparison: {
    posting: [
      {
        claim: "응답 시간 한도 (1,000건 중 999건)",
        claimValue: "p99.9 ≤ 30ms",
        measured: "9.26 ms",
        condition: "400 rps · Run C",
        verdict: "pass",
      },
      {
        measured: "34.4–65.2 ms",
        condition: "2,000 rps · 장애 주입 · 실험 01",
        verdict: "fail",
      },
      {
        claim: "처리량 (초당 요청 수)",
        claimValue: "100K+ rps",
        measured: "40K rps",
        condition: "장비 한 대의 한계 · Run D",
        verdict: "not-reproduced",
      },
      {
        claim: "이벤트 스트림",
        claimValue: "100+",
        measured: "300 events/s",
        condition: "처리 지연 7ms · Run C",
        verdict: "reduced",
      },
      {
        claim: "피쳐 수",
        claimValue: "1,000+",
        measured: "축소",
        condition: "architecture.md §2",
        verdict: "reduced",
      },
      {
        claim: "MAU",
        claimValue: "2,100만",
        measured: "재현하지 않음",
        condition: "사양으로만 사용",
        verdict: "not-reproduced",
      },
    ],
    own: [
      {
        claim: "Redis 30초 정지 → 알림 도착",
        claimValue: "15초 이내",
        measured: "9.5 s",
        condition: "2,000 rps · 실험 01",
        verdict: "pass",
      },
      {
        claim: "Redis 복구 → 거절이 멈추기까지",
        claimValue: "5초 이내",
        measured: "0.40 s",
        condition: "2,000 rps · 실험 01",
        verdict: "pass",
      },
      {
        claim: "장애가 없을 때도 거절된 요청",
        claimValue: "0.01% 이하",
        measured: "0.152 %",
        condition: "2,000 rps · 실험 01",
        verdict: "fail",
      },
    ],
  },

  lead: [experimentQuestion, { kind: "p", text: missCause }, retroQuote],

  jdRows: [
    {
      requirement: "30ms p99.9에 100K+ rps",
      quote: "초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로 처리하고 있어요",
      implementation:
        "요청당 Redis 1회(HGETALL)만 두고, k6 threshold를 공고와 같은 p(99.9)<30으로 건다. 실험 01은 30ms 예산이 의존성 timeout·fail-closed 정책·측정 창에 어떻게 걸리는지 10개 1분 창으로 측정.",
      status: "partial",
    },
    {
      requirement: "100+ 스트림 → 1,000+ 피쳐, 준실시간",
      quote:
        "Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림을 처리해 1,000개가 넘는 피쳐를 피쳐 스토어를 통해 제공하고 있어요",
      implementation:
        "Kafka 단일 KRaft 노드 + feed.events 6 파티션, userId를 키로 사용자별 순서를 보장. Kotlin 컨슈머가 poll 500 → 4분류 → 사용자별 fold → 사용자당 EVALSHA 1회.",
      status: "partial",
    },
    {
      requirement: "Go · gRPC · Redis · DynamoDB · Kafka",
      quote: "Go, gRPC, Redis, AWS DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery",
      implementation:
        "Go+gRPC 서빙(src/serving), Redis 쓰기/읽기 계약은 Lua 스크립트 하나, 실험 01에서 DynamoDB Local을 피쳐 스토어로 세워 읽기 경로를 바꿔 측정.",
      status: "verified",
    },
    {
      requirement: "Kotlin · Python · Beam/Dataflow · Vertex AI",
      quote: "Kotlin, Python, Apache Beam, GCP Dataflow, GCP Vertex AI",
      implementation:
        "Kotlin 파이프라인만 재현. Beam/Dataflow는 인프로세스 마이크로배치 fold로 대체, Python·Vertex AI·BigQuery는 범위 제외.",
      status: "out",
    },
    {
      requirement: "Scalable 백엔드·파이프라인 설계",
      quote:
        "Scalable한 백엔드 시스템 또는 Scalable한 데이터 파이프라인을 설계 및 구현 해본 경험이 있으신 분",
      implementation:
        "바운디드 동시성(batch ≤500, Redis pool 128, 배치당 커넥션 1개), 사용자별 원자적 upsert, 쓰기 후 오프셋 커밋(at-least-once). 병목과 스케일 계산을 §10·§13에 수치로 남김.",
      status: "verified",
    },
    {
      requirement: "Data Quality 모니터링",
      quote:
        "추천 품질과 데이터 품질을 더 잘 관찰할 수 있도록 Data Quality 모니터링 시스템을 구축해요",
      implementation:
        "invalid/stale/clock-skew/lag 카운터를 Redis에 두고 GetQualityMetrics·/metrics로 노출. Prometheus는 거절/요청 비율 15s > 1%로 알림.",
      status: "verified",
    },
    {
      requirement: "성능·비용 지속 최적화",
      quote: "대규모 트래픽 환경에서도 안정적으로 동작할 수 있도록 성능과 비용을 지속적으로 최적화해요",
      implementation:
        "30ms 예산을 구간별로 분해(§9)하고, 테일의 원인을 canary·cgroupstat·GC 로그로 추적. 데모의 누적 카운터와 운영의 rate() 알림 차이를 명시(§11).",
      status: "verified",
    },
  ],

  components: [
    {
      id: "serving",
      name: "Go gRPC feature-serving",
      role: "읽기 경로. 피드 요청 하나가 사용자 하나의 피쳐를 한 번에 받아간다.",
      stack: "Go · grpc-go · redis/go-redis · aws-sdk-go-v2 (실험 01)",
      jd: [
        "“초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로” — 이 수치가 API 계약을 정한다: 요청당 최대 1회 조회, 서버 내 팬아웃 없음.",
        "“Go, gRPC, Redis …” — 서빙은 공고가 말한 Go+gRPC로, 상태는 Redis에만 둔다.",
      ],
      sources: [
        { label: "cmd/server/main.go", path: `${REPO}/src/serving/cmd/server/main.go` },
        { label: "internal/server/server.go", path: `${REPO}/src/serving/internal/server/server.go` },
        { label: "proto/feature_store.proto", path: `${REPO}/src/serving/proto/feature_store.proto` },
        { label: "internal/telemetry/telemetry.go", path: `${REPO}/src/serving/internal/telemetry/telemetry.go` },
      ],
      caveat:
        "100K rps는 이 데모가 재현하지 못한다. Run D의 무릎(~40K/s, ~3.5코어)에서 절반을 헤드룸으로 두면 5–10 파드가 필요하다는 것은 추정이다.",
    },
    {
      id: "redis-store",
      name: "Redis 7 피쳐 스토어",
      role: "사용자별 서빙 프로젝션. 쓰기는 Kotlin이 Lua로, 읽기는 Go가 HGETALL로.",
      stack: "Redis 7.4 · maxmemory 512mb · allkeys-lru · 영속화 없음",
      jd: [
        "“Redis” — 공고 스택에 이름이 있고, 30ms 예산에서 유일한 원격 의존성이다.",
        "“1,000개가 넘는 피쳐” — 전부를 요청마다 읽지 않는다는 결정이 저장 모델을 정한다.",
      ],
      sources: [
        { label: "internal/store/store.go", path: `${REPO}/src/serving/internal/store/store.go` },
        { label: "lua/feature_upsert.lua", path: `${REPO}/src/pipeline/src/main/resources/lua/feature_upsert.lua` },
        { label: "pipeline/RedisFeatureWriter.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/pipeline/RedisFeatureWriter.kt` },
        { label: "docker-compose.yml (redis)", path: `${REPO}/docker-compose.yml` },
      ],
      caveat:
        "Redis가 유일한 사본이다. 실험 01은 Redis를 캐시가 아니라 rate limiter로 쓰고 피쳐 스토어는 DynamoDB Local로 옮겼으므로, 30ms 예산에서 Redis 정지의 영향을 잰 것은 rate limiter 쪽이다.",
    },
    {
      id: "kafka",
      name: "Apache Kafka (KRaft)",
      role: "업스트림 이벤트의 버퍼이자 순서 보장. 컨슈머가 느려지면 피쳐가 늙을 뿐 요청은 실패하지 않는다.",
      stack: "apache/kafka:3.7.1 · 단일 KRaft 노드 · feed.events 6 파티션",
      jd: [
        "“Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림” — 100+ 스트림의 로컬 대역은 토픽 1개, 6 파티션이다.",
        "“준 실시간 수집” — 배치가 아니라 이벤트가 도착하는 대로 피쳐에 반영한다.",
      ],
      sources: [
        { label: "docker-compose.yml (kafka)", path: `${REPO}/docker-compose.yml` },
        { label: "kafka/ConsumerLoop.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/kafka/ConsumerLoop.kt` },
        { label: "architecture.md §10.2", path: `${REPO}/architecture.md` },
      ],
      caveat:
        "브로커 재시작·리밸런스·멀티호스트 동작은 어떤 런에서도 다루지 않았다. README §6.1이 그 목록을 명시한다.",
    },
    {
      id: "pipeline",
      name: "Kotlin feature-pipeline",
      role: "poll → 4분류 → 사용자별 fold → 원자적 upsert → 오프셋 커밋. 여기서 피쳐가 만들어지고 품질이 계수된다.",
      stack: "Kotlin 2.0 · kafka-clients · lettuce-core · JDK HttpServer",
      jd: [
        "“Kotlin, Python, Apache Beam, GCP Dataflow” — 스트리밍 파이프라인의 Kotlin 쪽을 재현하고, Beam/Dataflow는 인프로세스 fold로 대체했다.",
        "“Data Quality 모니터링 시스템을 구축” — 분류 결과와 지연을 매 배치마다 계수한다.",
      ],
      sources: [
        { label: "BatchProcessor.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/pipeline/BatchProcessor.kt` },
        { label: "EventClassifier.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/aggregate/EventClassifier.kt` },
        { label: "FeatureAggregator.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/aggregate/FeatureAggregator.kt` },
        { label: "Main.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/Main.kt` },
      ],
      caveat:
        "500레코드 poll(사용자 ~380명, EVALSHA ~380회 ≈ 10–20ms)은 추정이다. 300 events/s에서는 poll이 ~30 사용자라 Compose 런에서 500레코드 poll이 나온 적이 없다.",
    },
    {
      id: "simulator",
      name: "Kotlin EventSimulator · POST /simulate",
      role: "공고의 100+ 업스트림 서비스 자리. 합성 이벤트를 userId 키로 발행하고, 같은 경로를 HTTP로 한 번에 밀어넣을 수 있다.",
      stack: "Kotlin 스레드 1개 · 100ms tick · acks=1 · linger 5ms · lz4",
      jd: [
        "“여러 서비스의 데이터를 스트림으로 준 실시간 수집” — 업스트림이 없으므로 합성 트래픽이 그 자리를 대신한다.",
        "“100+ 이벤트 스트림” — 스트림 수 대신 이벤트 계약(eventId, userId, itemId, category, type, position, eventTime)을 고정했다.",
      ],
      sources: [
        { label: "kafka/EventSimulator.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/kafka/EventSimulator.kt` },
        { label: "http/StatusServer.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/http/StatusServer.kt` },
        { label: "README.md §4 (API)", path: `${REPO}/README.md` },
      ],
      caveat: "합성 데이터 전용이다. 실제 사용자·회사 코드·수집된 내부 문서는 쓰지 않는다.",
    },
    {
      id: "k6",
      name: "k6 gRPC 로드 제너레이터",
      role: "공고의 SLA를 측정 가능한 계약으로 옮긴 클라이언트. 시나리오 2개(피드 요청당 1회, 후보 페이지당 1회).",
      stack: "grafana/k6:0.54.0 · k6/net/grpc · constant-arrival-rate",
      jd: [
        "“p99.9 기준 30ms 이하” — threshold를 p(99.9)<30으로 걸어, 서버가 DEGRADED를 판단하는 예산과 같은 숫자를 쓴다.",
        "“화상 면접에서 … 시스템 설계 테스트” — 측정 방법과 테일 해석을 문서로 남겼다(README §5).",
      ],
      sources: [
        { label: "loadtest/k6-script.js", path: `${REPO}/loadtest/k6-script.js` },
        { label: "README.md §5", path: `${REPO}/README.md` },
      ],
      caveat:
        "로드 제너레이터가 같은 Docker VM 안에 있다. 절대 수치는 모양(shape)으로 읽어야 하고, 이 데모가 100K rps를 재현했다는 뜻이 아니다.",
    },
    {
      id: "dq",
      name: "Data Quality 판정",
      role: "파이프라인이 남긴 카운터(events, invalid, stale, clock-skew, lag)와 서빙의 지연 창을 한 응답으로 합쳐 OK/DEGRADED를 판정한다. 운영면은 /metrics와 /status다.",
      stack: "Redis hash fs:dq:counters · GetQualityMetrics RPC · GET /metrics · /metrics/prometheus",
      jd: [
        "“추천 품질과 데이터 품질을 더 잘 관찰할 수 있도록 Data Quality 모니터링 시스템을 구축해요”",
        "“성능과 비용을 지속적으로 최적화” — 무엇이 느린지 답하려면 데이터가 도착하는지·유효한지·신선한지·서빙이 느린지를 한 화면에서 봐야 한다.",
      ],
      sources: [
        { label: "internal/server/server.go", path: `${REPO}/src/serving/internal/server/server.go` },
        { label: "RuntimeState.kt", path: `${REPO}/src/pipeline/src/main/kotlin/demo/feature/RuntimeState.kt` },
        { label: "architecture.md §5", path: `${REPO}/architecture.md` },
      ],
      caveat: "윈도우 집계·대시보드·이상 탐지·트레이싱은 범위 밖이다. 알림 라우팅은 Alertmanager 한 홉까지다.",
    },
    {
      id: "ratelimit",
      name: "Redis rate limiter (fail-closed)",
      role: "호출 서비스별 초당 예산을 Redis에서 세고, 10ms 안에 결정하지 못하면 요청을 거절한다.",
      stack: "Go · redis/go-redis · 고정 1초 창 · rl:<caller>:<unix sec> · INCR+EXPIRE 파이프라인",
      jd: [
        "“대규모 트래픽 환경에서도 안정적으로 동작” — 느린 의존성 하나가 뒷단 전체 부하로 번지지 않게 하는 장치.",
        "“필요한 동료들과 협업” — 예산 키를 호출 서비스 단위로 두어, 한 서비스의 폭주가 다른 서비스의 몫을 먹지 않게 했다(x-caller-id).",
      ],
      sources: [
        { label: "internal/ratelimit/ratelimit.go", path: `${REPO}/src/serving/internal/ratelimit/ratelimit.go` },
        { label: "experiments/01-p999-when-a-dependency-slows.md", path: `${REPO}/experiments/01-p999-when-a-dependency-slows.md` },
      ],
      caveat:
        "10ms가 왜 10ms인지에 대한 정당화는 실험 파일의 열린 질문으로 남아 있다. 실패한 P2가 그 질문의 근거다.",
    },
    {
      id: "dynamodb",
      name: "DynamoDB Local 피쳐 스토어",
      role: "실험 01에서 Redis 대신 읽기 경로의 저장소로 세운 것. 공고의 DynamoDB 자리를 로컬에서 대신한다.",
      stack: "amazon/dynamodb-local:2.6.1 · -inMemory -sharedDb · aws-sdk-go-v2 · 테이블 user_features",
      jd: [
        "“AWS DynamoDB” — 공고 스택의 durable store. 실험 01은 서빙 읽기 경로를 이쪽으로 옮겨 테일을 다시 쟀다.",
        "“성능과 비용을 지속적으로 최적화” — 저장소를 바꾸면 30ms 예산이 어떻게 달라지는지가 그 질문이다.",
      ],
      sources: [
        { label: "internal/store/dynamo.go", path: `${REPO}/src/serving/internal/store/dynamo.go` },
        { label: "cmd/seed/main.go", path: `${REPO}/src/serving/cmd/seed/main.go` },
        { label: "experiments/01/compose.yml", path: `${REPO}/experiments/01/compose.yml` },
      ],
      caveat:
        "DynamoDB Local은 SQLite 위의 Java 앱이다. 지연이 DynamoDB를 '대표'하지 않고 '대신'할 뿐이며, 스로틀링·리전 왕복·온디맨드 용량 흡수는 재현되지 않는다.",
    },
    {
      id: "prometheus",
      name: "Prometheus",
      role: "서빙의 /metrics/prometheus를 5초마다 긁고, 거절 비율이 1%를 넘으면 알림을 만든다.",
      stack: "prom/prometheus:v3.1.0 · scrape 5s · evaluation 5s",
      jd: [
        "“Data Quality 모니터링 시스템을 구축” — 데이터 품질(DEGRADED)과 가용성(거절)을 같은 파이프라인에서 관찰.",
      ],
      sources: [
        { label: "experiments/01/prometheus.yml", path: `${REPO}/experiments/01/prometheus.yml` },
        { label: "experiments/01/alerts.yml", path: `${REPO}/experiments/01/alerts.yml` },
      ],
      caveat: "대시보드·트레이싱·윈도우 집계는 없다. 알림 규칙은 한 개다.",
    },
    {
      id: "alertmanager",
      name: "Alertmanager",
      role: "알림이 도착한 시각을 재기 위한 종착점. 수신자는 연결하지 않았다.",
      stack: "prom/alertmanager:v0.28.0 · group_wait 0s · receiver none",
      jd: ["“Data Quality 모니터링 시스템” — 감지에서 통보까지의 시간을 측정 대상으로 삼았다."],
      sources: [{ label: "experiments/01/alertmanager.yml", path: `${REPO}/experiments/01/alertmanager.yml` }],
      caveat: "감지 지연의 하한은 스크레이프 1회 + 평가 1회(≤10s)다. 수신자·에스컬레이션은 없다.",
    },
    {
      id: "fault",
      name: "장애 주입기 (run.py)",
      role: "호스트에서 Redis에 90ms stall을, 한 창에서는 30초 pause를 건다. 실험의 독립 변수.",
      stack: "Python 3 · docker compose exec / pause · DEBUG SLEEP",
      jd: ["“각 컴포넌트의 지연이 클 때 p99.9를 어떻게 지키는가” — 실험 01의 질문을 실행 가능한 형태로 만든 부분."],
      sources: [
        { label: "experiments/01/run.py", path: `${REPO}/experiments/01/run.py` },
        { label: "experiments/01/analyze.py", path: `${REPO}/experiments/01/analyze.py` },
      ],
      caveat: "호스트에서 docker compose exec/pause로 주입하므로 시작 시각에 ~100ms의 불확실성이 있다.",
    },
    {
      id: "probes",
      name: "진단 프로브 · canary + cgroupstat",
      role: "아무 일도 하지 않는 canary가 1ms sleep에서 얼마나 늦게 깨어나는지, 컨테이너별 CPU와 PSI stall 지분이 어떻게 움직이는지를 100ms마다 기록한다.",
      stack: "Go 1.24 · GOMAXPROCS=1 · cgroup: host · /sys/fs/cgroup 읽기 전용",
      jd: [
        "“탄탄한 Computer Science 기본기를 바탕으로 엔지니어링 문제를 잘 풀어내는 능력” — 테일의 원인을 코드 밖에서 찾는 일.",
        "“성능과 비용을 지속적으로 최적화” — 어느 컨테이너가 병목인지, 아니면 호스트가 병목인지 가르는 도구가 먼저다.",
      ],
      sources: [
        { label: "experiments/01/canary/main.go", path: `${REPO}/experiments/01/canary/main.go` },
        { label: "experiments/01/cgroupstat/main.go", path: `${REPO}/experiments/01/cgroupstat/main.go` },
      ],
      caveat:
        "관측 도구이지 제품 구성요소가 아니다. canary의 늦은 wake-up은 원인을 'VM이 돌리지 않았다'까지 좁혀 주지만 왜 그런지는 답하지 않고, 진단 자체의 비용은 결과와 분리하지 못했다(finding 10).",
    },
    {
      id: "env",
      name: "측정 환경 (Apple M4 Pro → Docker VM)",
      role: "실험의 결론 절반이 이 노드에 있다. 테일은 코드가 아니라 이 환경이 만든 구간에서 나왔다.",
      stack: "Apple M4 Pro 12코어(8P+4E) · Docker Desktop 29.2.1 · VM 12 vCPU / 7.65 GiB",
      jd: ["“대규모 트래픽 환경” — 운영에서는 로드 제너레이터도 DB도 서빙 파드와 같은 박스에 두지 않는다. 데모는 그 반대다."],
      sources: [
        { label: "experiments/01-p999-when-a-dependency-slows.md", path: `${REPO}/experiments/01-p999-when-a-dependency-slows.md` },
        { label: "README.md §6", path: `${REPO}/README.md` },
      ],
      caveat:
        "이 환경의 수치는 파드 용량이 아니다. Run D의 무릎은 k6가 안에 있는 한 VM의 무릎이다.",
    },
  ],

  scenarios: [
    {
      id: "happy-path",
      label: "정상 요청 흐름",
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
          sublabel: "poll 500 → 분류 → fold → EVALSHA",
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
          sublabel: "OK · DEGRADED 판정",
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
          label: "품질 카운터",
          emphasis: "observe",
          sourceHandle: "sb",
          targetHandle: "tt",
        },
      ],
      result: {
        source: "README §6",
        title: "Run C — Compose 스택 그대로, 2분",
        rows: [
          { metric: "GetFeatures p99.9 (k6 end-to-end)", value: "9.26 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: "GetFeatures p99.9 (서버 자체 창)", value: "6.01 ms", threshold: "—", verdict: "record" },
          { metric: "BatchGetFeatures p99.9 (20명)", value: "8.79 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: "checks", value: "100,804 통과 · 0 실패", verdict: "pass" },
          { metric: "파이프라인", value: "poll당 ~30 사용자 · 쓰기 <1ms · lag 7ms", verdict: "record" },
          { metric: "Run D — 이 호스트의 무릎", value: "40,000 rps: 중앙값 0.89–1.01ms, p99 16.6–18.2ms", verdict: "record" },
        ],
      },
    },
    {
      id: "stress",
      label: "부하 · 장애 · 백프레셔",
      nodes: [
        {
          id: "s-k6",
          componentId: "k6",
          label: "k6 · 2,000 rps",
          sublabel: "x-caller-id 4개 호출자",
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
          label: "장애 주입 (run.py)",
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
          label: "진단 프로브",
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
        source: "experiments/01",
        title: "실험 01 — 2,000 rps, 10개 1분 창 (100641Z)",
        rows: [
          { metric: "P1 · GetFeatures p99.9 (창별)", value: "4·5·6·7창 55.41 / 65.15 / 41.67 / 34.42 ms", threshold: "≤ 30 ms", verdict: "fail" },
          { metric: "P2 · 무고장 거절률", value: "1,542 / 1,014,900 = 0.152%", threshold: "≤ 0.01%", verdict: "fail" },
          { metric: "P3 · stall당 거절", value: "165–169 건 / stall", threshold: "기록만", verdict: "record" },
          { metric: "P4 · 정지 → Alertmanager", value: "9.5 s", threshold: "≤ 15 s", verdict: "pass" },
          { metric: "P5 · 복구 → 거절 0", value: "0.40 s (이후 30s에 208건)", threshold: "≤ 5 s", verdict: "pass" },
          { metric: "30초 pause 총 거절", value: "61,455 건", verdict: "record" },
        ],
      },
    },
  ],

  open: [
    {
      kind: "bullets",
      items: [
        "공고 수치(2,100만 사용자 · 100K rps · 100+ 스트림 · 1,000+ 피쳐)는 재현하지 않았다.",
        "관리형 DynamoDB · Pub/Sub · BigQuery · Beam/Dataflow · Vertex AI · 멀티 AZ는 범위 밖.",
        "다른 머신의 부하 생성기 · 멀티호스트 · 브로커 재시작 · Redis evict는 측정하지 않았다.",
        "서빙 파드 2개 이상 · 실제 DynamoDB · 거절 작업의 DLQ는 실험하지 않았다.",
        "exactly-once · 중복 제거 · 워터마크 · 인증 · 트레이싱은 없다.",
      ],
    },
    {
      kind: "bullets",
      items: [
        "다음 실험 후보: 다중 파드에서의 GC 지연 · 일주일 단위 창의 p99.9.",
        "운영화 과제: DynamoDB 원본 + Redis cache-aside · 스키마 레지스트리 · 재시도 예산 · 로드셰딩 · CI의 p99.9 신호.",
      ],
    },
  ],

  reproduce: [
    {
      label: "Compose 스택 (Kafka + Redis + Kotlin + Go)",
      code: "cd karrot/ml-data-platform\ndocker compose up -d --build && docker compose ps\ncurl -s localhost:8080/metrics | jq '{status, pipeline, single: .serving.single}'",
    },
    {
      label: "k6로 30ms 예산 확인",
      code: "docker compose --profile loadtest run --rm feature-seed\ndocker compose --profile loadtest run --rm k6\n# 또는: k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js",
    },
    {
      label: "실험 01 (DynamoDB Local + 장애 주입 + 알림)",
      code: "python3 experiments/01/run.py\npython3 experiments/01/run.py --no-faults --windows 1   # 하네스 스모크",
    },
  ],

  layout: [
    { path: "jd.md", what: "공고 원문·출처·아카이브 날짜(2026-12-06)와 스택 추출" },
    { path: "README.md", what: "실행법, API, k6 사용법, 측정 런 A–E" },
    { path: "architecture.md", what: "스펙↔로컬 매핑, 30ms 예산 분해, 병목·용량·결정 표" },
    { path: "docker-compose.yml", what: "Kafka·Redis·pipeline·serving + optional seed/k6/DynamoDB Local" },
    { path: "src/serving/", what: "Go: cmd/server, proto, store(Redis·DynamoDB), ratelimit, telemetry" },
    { path: "src/pipeline/", what: "Kotlin: kafka, aggregate, pipeline, http + Lua 스크립트" },
    { path: "loadtest/k6-script.js", what: "gRPC 시나리오 2개, p(99.9)<30 threshold" },
    { path: "experiments/01-p999-when-a-dependency-slows.md", what: "실험 01 전체 기록: 예측 → 반증 → 결과 → 진단 → 회고" },
  ],
};
