import type { Demo, NoteBlock } from "./types";

const REPO = "karrot/ml-data-platform";

// Shared by the always-visible lead block and the places these sentences first appeared.
const experimentQuestion: NoteBlock = { kind: "quote", text: "각 컴포넌트의 지연이 클 때 어떻게 처리하기에 p99.9 를 30ms 이내로 유지할 수 있지?", cite: "실험 01 제목" };
const retroQuote: NoteBlock = { kind: "quote", text: "그렇게 보장되었지만 이는 레디스만 문제가 생겼을 때인 이상적인 staged 된 장애 상황이었을 때였다. 다른 인프라(현 세팅에서는 vm 문제)에 예상치 못한 문제가 생긴다면 fail closed 라도 p99.9 SLO 를 보장할 수 없을 수 있다", cite: "회고 — 예상과 달랐던 것", };
const missCause =
  "P1·P2 실패의 원인은 주입한 장애가 아니었다: 장애 밖 30ms 초과 호출의 96%가 canary가 10ms 이상 늦게 깨어난 1초 이내(런의 7%). 10,000 rps 런(063220Z)도 P1·P2를 놓쳤고, 100K rps에는 ~65코어가 필요하다는 추정으로 끝났다.";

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
  order: 1,
  company: "당근 (Karrot)",
  role: "Software Engineer, Backend — 피드 (ML Data Platform)",
  team: "피드실 ML 데이터 플랫폼팀 · 정규직",
  postingUrl: "https://about.daangn.com/jobs/6652141003/",
  archived: "2026-12-06",
  summary:
    "공고가 말하는 월 사용자 2,100만 · 초당 요청 10만 건 이상 · 요청 1,000건 중 999건을 30ms 안에 응답(p99.9)을 그대로 사양으로 삼아, 서빙(Go+gRPC)과 수집(Kotlin+Kafka) 두 경로를 실제로 돌아가는 형태로 다시 만들고, 30ms 예산이 어디서 깨지는지를 10개의 1분 창으로 측정한 기록입니다.",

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
        claim: "MAU",
        claimValue: "2,100만",
        measured: "재현하지 않음",
        condition: "공고 수치는 사양으로만 사용",
        verdict: "not-reproduced",
      },
      {
        claim: "처리량 (초당 요청 수)",
        claimValue: "100K+ rps",
        measured: "40K rps",
        condition:
          "이 부하에서 응답 시간 중앙값이 두 배가 됨 (Run D). 장비 한 대, 부하 생성기가 같은 VM 안",
        verdict: "not-reproduced",
      },
      {
        claim: "응답 시간 한도 (1,000건 중 999건)",
        claimValue: "p99.9 ≤ 30ms",
        measured: "9.26 ms",
        condition:
          "400 rps로 2분 측정 (Run C), 응답 검증 100,804건 중 실패 0. 공고의 100K+ rps 조건은 아님",
        verdict: "pass",
      },
      {
        measured: "34.4–65.2 ms",
        condition: "2,000 rps, 장애를 주입한 실험 01의 1분 창 10개 중 4개",
        verdict: "fail",
      },
      {
        claim: "이벤트 스트림",
        claimValue: "100+",
        measured: "300 events/s",
        condition: "스트림 수는 축소 (architecture.md §2). 처리 지연 7ms 유지 (Run C)",
        verdict: "reduced",
      },
      {
        claim: "피쳐 수",
        claimValue: "1,000+",
        measured: "축소",
        condition: "architecture.md §2",
        verdict: "reduced",
      },
    ],
    own: [
      {
        claim: "Redis 30초 정지 → 알림 도착",
        claimValue: "15초 이내",
        measured: "9.5 s",
        condition: "실험 01, 2,000 rps",
        verdict: "pass",
      },
      {
        claim: "Redis 복구 → 거절이 멈추기까지",
        claimValue: "5초 이내",
        measured: "0.40 s",
        condition: "실험 01, 2,000 rps",
        verdict: "pass",
      },
      {
        claim: "장애가 없을 때도 거절된 요청",
        claimValue: "0.01% 이하",
        measured: "0.152 %",
        condition: "실험 01, 2,000 rps. 10ms 안에 확인되지 않으면 거절하는 정책의 대가",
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
      evidence:
        "Compose Run C: p99.9 9.26ms(단일)·8.79ms(20명 배치), 100,804 checks 0 실패. 실험 01 2,000 rps: p99.9 34.4–65.2ms로 합격 기준(30ms 이하) 미달 — 원인은 VM 스케줄링(canary 지연).",
      status: "partial",
    },
    {
      requirement: "100+ 스트림 → 1,000+ 피쳐, 준실시간",
      quote:
        "Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림을 처리해 1,000개가 넘는 피쳐를 피쳐 스토어를 통해 제공하고 있어요",
      implementation:
        "Kafka 단일 KRaft 노드 + feed.events 6 파티션, userId를 키로 사용자별 순서를 보장. Kotlin 컨슈머가 poll 500 → 4분류 → 사용자별 fold → 사용자당 EVALSHA 1회.",
      evidence:
        "Run C: 300 events/s 스트림 지속, poll당 ~30 사용자, 사용자당 쓰기 <1ms, 처리 지연 7ms, 파티션 6개. 스트림 수·피쳐 수는 축소(architecture.md §2).",
      status: "partial",
    },
    {
      requirement: "Go · gRPC · Redis · DynamoDB · Kafka",
      quote: "Go, gRPC, Redis, AWS DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery",
      implementation:
        "Go+gRPC 서빙(src/serving), Redis 쓰기/읽기 계약은 Lua 스크립트 하나, 실험 01에서 DynamoDB Local을 피쳐 스토어로 세워 읽기 경로를 바꿔 측정.",
      evidence:
        "Lua 계약 테스트가 Go 리더와 Kotlin 라이터의 필드 드리프트를 실패로 만든다(TestLuaScriptContractWithPipeline). 실험 01에서 30ms 초과 호출의 56–69%가 스토어 읽기에서 시간을 썼다.",
      status: "verified",
    },
    {
      requirement: "Kotlin · Python · Beam/Dataflow · Vertex AI",
      quote: "Kotlin, Python, Apache Beam, GCP Dataflow, GCP Vertex AI",
      implementation:
        "Kotlin 파이프라인만 재현. Beam/Dataflow는 인프로세스 마이크로배치 fold로 대체, Python·Vertex AI·BigQuery는 범위 제외.",
      evidence:
        "대체가 보존하는 것 = 배치 단위 윈도잉·쓰기 전 사용자별 fold, 상실 = exactly-once 상태·이벤트타임 윈도·워터마크·체크포인팅(architecture.md §2).",
      status: "out",
    },
    {
      requirement: "Scalable 백엔드·파이프라인 설계",
      quote:
        "Scalable한 백엔드 시스템 또는 Scalable한 데이터 파이프라인을 설계 및 구현 해본 경험이 있으신 분",
      implementation:
        "바운디드 동시성(batch ≤500, Redis pool 128, 배치당 커넥션 1개), 사용자별 원자적 upsert, 쓰기 후 오프셋 커밋(at-least-once). 병목과 스케일 계산을 §10·§13에 수치로 남김.",
      evidence:
        "Redis 샤드당 30–60K lookup/s 추정 vs 측정 ~40K/s @48% CPU(≈12µs/건) — 추정이 측정 범위에 들어옴. 100K rps는 3–4 샤드가 필요하다는 계산.",
      status: "verified",
    },
    {
      requirement: "Data Quality 모니터링",
      quote:
        "추천 품질과 데이터 품질을 더 잘 관찰할 수 있도록 Data Quality 모니터링 시스템을 구축해요",
      implementation:
        "invalid/stale/clock-skew/lag 카운터를 Redis에 두고 GetQualityMetrics·/metrics로 노출. Prometheus는 거절/요청 비율 15s > 1%로 알림.",
      evidence:
        "Run E: 악성 1/5 주입 → invalid +100 정확히, 누적 5.03%에서 DEGRADED. 실험 01: 30s 정지 감지 9.5s(기준 15s 이내), 복구 0.40s(기준 5s 이내).",
      status: "verified",
    },
    {
      requirement: "성능·비용 지속 최적화",
      quote: "대규모 트래픽 환경에서도 안정적으로 동작할 수 있도록 성능과 비용을 지속적으로 최적화해요",
      implementation:
        "30ms 예산을 구간별로 분해(§9)하고, 테일의 원인을 canary·cgroupstat·GC 로그로 추적. 데모의 누적 카운터와 운영의 rate() 알림 차이를 명시(§11).",
      evidence:
        "30ms 초과 호출의 96–100%가 canary가 10ms 이상 늦게 깨어난 1초 이내(런의 5–7%) → 코드가 아니라 VM 스케줄링. 10,000 rps에서 Mac idle 12%.",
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
      decisions: [
        {
          choice: "Go + gRPC",
          alternative: "JVM(Spring) 단일 스택",
          reason:
            "첫 요청 전 워밍업이 없고, 이 힙 크기에서 GC 정지가 수십 µs다. Run B는 JVM이 같은 박스에서 경쟁할 때 같은 핸들러의 p99.9가 ~5ms → ~20ms로 간 것을 보여준다 — 테일이 코드가 아니라 스케줄링을 따라갔다.",
        },
        {
          choice: "사용자당 hash 1개, HGETALL 1회",
          alternative: "피쳐당 키 1개 + MGET",
          reason:
            "같은 왕복 1회지만 15개 커맨드·15개 키 부기가 아니라 커맨드 1개다. ~15필드는 listpack에 들어가 키 포함 600–900B.",
        },
        {
          choice: "콜드 스타트는 found=false + OK",
          alternative: "NOT_FOUND 에러",
          reason:
            "데이터 공백이 가용성 장애가 되면 안 된다. 추천기는 기본값으로 내려가면 되고, 콜드스타트 처리를 모든 호출자에게 떠넘기지 않는다.",
        },
        {
          choice: "고정 크기 지연 창(20,000 샘플) + nearest-rank",
          alternative: "Prometheus 히스토그램",
          reason:
            "버킷 경계 오차 없는 정확한 백분위를 프로세스 안에서 얻는다. 대신 창은 시간이 아니라 표본 수라, 부하가 커지면 더 짧은 구간을 본다 — 그 성질을 문서에 적어 두었다.",
        },
        {
          choice: "배치는 파이프라인 1회",
          alternative: "사용자별 고루틴 병렬 조회",
          reason:
            "왕복 1회, 커넥션 풀 사용량 고정(128), 응답 순서 결정적. 바운디드 동시성이 느린 의존성을 장애로 바꾸지 않게 한다.",
        },
      ],
      evidence: [
        "Run C(400 rps + 배치 20/s, 2분): 서버 자체 창 p99.9 6.01ms(단일) / 4.96ms(배치), k6 end-to-end p99.9 9.26ms / 8.79ms. 차이는 전송·protobuf·클라이언트 몫.",
        "Run D(40s씩, 20배치/s): 20,000 rps까지 중앙값 0.35–0.42ms, 40,000 rps에서 0.89–1.01ms로 두 배, p99 16.6–18.2ms, k6가 목표 rate의 2–3%를 놓침 = 이 호스트의 무릎.",
        "실험 01: 90ms Redis stall마다 거절 165–169건이 그 stall의 초 안에서 끝났고, 그 초에 30ms 초과 호출은 없었다 — fail-closed가 서빙 테일을 지킨 방식.",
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
      decisions: [
        {
          choice: "사용자당 hash + HGETALL",
          alternative: "피쳐 1,000개를 한 hash에",
          reason:
            "HGETALL 비용은 필드 수에 비례한다. 서빙은 모델 입력 프로젝션만 필요하므로 ~15필드로 유지하고, 넓은 학습용 사본은 다른 키/스토어로 분리하는 것이 맞는 형태라고 적었다.",
        },
        {
          choice: "TTL 900s(최신성 창) + allkeys-lru 512MB",
          alternative: "영속 저장소로 사용",
          reason:
            "이벤트가 끊긴 사용자는 스스로 사라져 저장소가 자기 제한된다. 메모리 상한에서는 OOM 대신 evict가 캐시형 스토어에 맞는 실패다. 대가는 재방문 시 콜드 스타트.",
        },
        {
          choice: "쓰기는 Lua 1개로 원자적",
          alternative: "MULTI/EXEC 또는 HINCRBY 여러 번",
          reason:
            "카운터·타임스탬프 max 보존·ctr 파생·TTL 갱신이 한 번에 끝나고, 같은 사용자를 두 컨슈머가 만져도 read-modify-write가 끼어들 수 없다. 생성 여부도 반환값 1로 공짜로 얻는다.",
        },
      ],
      evidence: [
        "Run D: Redis 한 스레드가 ~40K HGETALL/s를 ~48% CPU로 처리(≈12µs/건) — architecture.md의 샤드당 30–60K/s 추정 안에 들어온다. 즉 이 규모에서 Redis가 첫 병목이 아니다.",
        "Run C에서 Redis CPU 4%, 처리 지연 7ms 유지 — 스트림이 켜져 있어도 읽기 경로의 테일을 흔들지 않았다.",
        "실험 01의 90ms stall은 DEBUG SLEEP으로 만든 것으로, 네트워크 지연이 아니라 명령 하나가 스레드를 잡는 상황을 모델링한다.",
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
      decisions: [
        {
          choice: "단일 KRaft 노드 + 토픽 1개",
          alternative: "다중 브로커·스트림별 토픽",
          reason:
            "이 데모가 보여줄 것은 파티션·컨슈머 그룹·키 순서·at-least-once다. 다중 테넌트 격리, 스트림별 스키마, Pub/Sub push 모델은 상실로 표에 적었다.",
        },
        {
          choice: "파티션 키 = userId",
          alternative: "eventId",
          reason:
            "한 사용자의 이벤트가 같은 파티션에 들어가야 last_category가 의미를 갖는다. 대신 소수 사용자가 트래픽을 독점하면 파티션이 기울 수 있고, 그 균등 분포는 측정해야 할 가정이다.",
        },
        {
          choice: "볼륨 없음(빈 토픽에서 시작)",
          alternative: "로그 보존",
          reason: "스트림이 합성 데이터라 재시작 시 빈 토픽이 기대 동작이다. 상태는 저장하지 않는다.",
        },
      ],
      evidence: [
        "Run C: feed.events 6 파티션, Kafka CPU 5%, 스트림 300 events/s 지속, 컨슈머가 계속 따라잡음(poll당 ~30 사용자, lag 7ms).",
        "Run B(2 vCPU 컨테이너): 75 배치·5,490 이벤트 처리, 마지막 처리 지연 66ms — 같은 코어를 JVM 3개가 나눠 쓰는 조건의 값.",
        "처리량 상한은 파티션÷컨슈머: 6 파티션에 컨슈머 1개면 fold 1코어 + Lua 1코어다. 컨슈머를 늘리려면 파티션을 먼저 늘려야 한다.",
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
      decisions: [
        {
          choice: "배치 단위 인프로세스 fold",
          alternative: "Beam/Dataflow 잡",
          reason:
            "배치 안에서 사용자별로 접는 형태는 보존하되 exactly-once 상태·이벤트타임 윈도·워터마크·체크포인팅은 잃는다. 500레코드 poll이 380 사용자를 건드리면 쓰기 380회 — 500회가 아니다.",
        },
        {
          choice: "stale은 적용, clock-skew는 폐기",
          alternative: "둘 다 버림",
          reason:
            "늦은 데이터는 피쳐를 개선하지만, 미래 시각 데이터는 last_event_at을 오염시킨다. 분류가 조용히 틀리면 recency가 조용히 망가지므로 테스트로 4버킷을 고정했다.",
        },
        {
          choice: "쓰기 후 오프셋 커밋",
          alternative: "커밋 후 쓰기 / 비동기 커밋",
          reason:
            "조용한 유실 대신 재생 창을 갖는 at-least-once. 대가는 카운터 중복 집계이고, 이는 §11에 숨기지 않고 적었다.",
        },
        {
          choice: "JDK HttpServer",
          alternative: "Spring Boot",
          reason:
            "공고의 Kotlin은 파이프라인 코드다. 운영용 라우트 3개 때문에 웹 프레임워크를 얹으면 스택을 흉내내는 것이 아니라 내 스택으로 바꾸는 것이다.",
        },
      ],
      evidence: [
        "Run C: poll당 ~30 사용자, 사용자당 EVALSHA 쓰기 <1ms, 처리 지연 7ms, 오류 0.",
        "Run E: 악성 1/5(500건 주입)에서 invalid 카운터가 정확히 +100 — 분류·계수가 맞는다는 것을 카운터로 확인.",
        "Run E: 10만 건 poison 버스트(엔드포인트 1회 상한)로 누적 invalid rate 5.03% → /metrics와 GetQualityMetrics가 동시에 DEGRADED.",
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
      decisions: [
        {
          choice: "userId 키, eventTime = now",
          alternative: "eventId 키",
          reason: "사용자별 순서가 last_category의 의미를 만든다. 이벤트 id는 계약에만 존재하고 파티셔닝에는 쓰지 않는다.",
        },
        {
          choice: "acks=1 + 100ms tick",
          alternative: "레코드당 acks=all",
          reason:
            "100K events/s에서 레코드당 ack은 감당 불가라는 것을 인정한 데모 트레이드오프다. 실제 처리량은 배칭·압축·다중 프로듀서가 필요하다고 §10.3에 적었다.",
        },
      ],
      evidence: [
        "Run C: 2분 동안 300 events/s를 계속 발행하며 처리 지연 7ms 유지, 오류 0.",
        "Run E: POST /simulate?count=500&poison=true → 5건 중 1건 악성, invalid 정확히 +100.",
        "파이프라인 /status가 batchesConsumed·lastProcessingLagMs·lastError를 노출해, 시뮬레이터가 멈췄는지 컨슈머가 밀렸는지 구분할 수 있다.",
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
      decisions: [
        {
          choice: "k6 내장 grpc 모듈",
          alternative: "별도 확장·바이너리",
          reason: "추가 설치 없이 같은 스크립트가 compose 안과 로컬에서 동일하게 돈다.",
        },
        {
          choice: "p99.9와 표본 수를 함께 읽기",
          alternative: "p99.9만 인용",
          reason:
            "20초·300 rps면 표본 ~6,000개라 p99.9는 6번째로 느린 요청이다 — 테일을 볼 수는 있어도 증명할 수는 없다. 그래서 창·표본 수를 결과와 함께 적는다.",
        },
        {
          choice: "창별 threshold + 거절 카운터 분리",
          alternative: "전체 1분 집계만",
          reason:
            "한 시간의 p99.9는 몇 초의 정체를 숨긴다. 창별로 쪼개야 30ms 초과가 어느 초에 몰렸는지 보이고, 거절(RESOURCE_EXHAUSTED/UNAVAILABLE)을 실패로 세지 않아 의도적 거절과 깨진 응답이 섞이지 않는다.",
        },
      ],
      evidence: [
        "Run C: 100,804 checks 통과, 실패 0, 네 개 지연 threshold 모두 통과.",
        "Run D: 40,000 rps에서 k6가 목표 rate의 2–3%를 놓쳤다 — 측정기가 시스템과 같은 VM에서 가장 큰 CPU 소비자가 되기 때문(serving ~345% vs k6 ~545%).",
        "실험 01: 10,000 rps에서 0 dropped iterations, 0 failed checks — 모든 비 OK 응답은 rate limiter의 거절이었다.",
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
      decisions: [
        {
          choice: "카운터는 Redis에(프로세스 재시작 생존), 지연 창은 프로세스에",
          alternative: "모두 인메모리 / 모두 외부",
          reason:
            "품질 카운터는 재시작을 넘겨야 의미가 있고, 지연 창은 파드 자신의 테일을 보고하는 것이 맞다. 이 비대칭을 문서에 적었다.",
        },
        {
          choice: "DEGRADED는 두 예산으로 판정",
          alternative: "경고만",
          reason:
            "p99.9 > 30ms(표본 100개 이상일 때) 또는 invalid rate > 5% — k6가 거는 것과 같은 숫자라, 측정기와 서버가 서로 다른 답을 낼 수 없다.",
        },
        {
          choice: "누적 카운터임을 명시",
          alternative: "누적을 알림 기준으로 사용",
          reason: "데모에는 편하지만 운영 알림은 rate()여야 한다. 틀린 형태를 옳은 것처럼 두지 않는다.",
        },
      ],
      evidence: [
        "Run E: 5.03% invalid에서 /metrics와 GetQualityMetrics가 동시에 DEGRADED.",
        "Run B: GetQualityMetrics가 eventsProcessed 5,970 · batchesProcessed 91 · usersCreated 3,482 · invalidRate 0 · lastBatchLagMs 57을 반환.",
        "실험 01의 30s 정지 동안 거절은 61,455건, 복구 0.40s 뒤 첫 100ms에 거절 0 — 품질·가용성 신호가 같은 타임라인에 놓인다.",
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
      decisions: [
        {
          choice: "fail-closed(거절)",
          alternative: "fail-open(통과)",
          reason:
            "fail-open이면 limit에 맞춰 둔 뒷단 인프라가 부하를 그대로 받아 장애가 전파된다. 거절하되, 사후 처리가 필요한 한 번짜리 작업은 DLQ·알림이 필요하다는 것을 실험 범위 밖으로 명시했다.",
        },
        {
          choice: "10ms를 '체크 전체'의 deadline으로",
          alternative: "ReadTimeout만 10ms",
          reason:
            "go-redis는 기본 재시도를 하므로 10ms read timeout이 응답 없는 서버에서 ~180ms까지 늘어났다(ratelimit_test.go의 셋업에서 측정). MaxRetries=-1 + context deadline이 실제 최악 대기를 10ms로 묶는다.",
        },
        {
          choice: "풀 128",
          alternative: "기본 풀",
          reason: "10ms 정지 동안 2,000 rps면 동시 체크 ~20, 10,000 rps면 ~100 — 128이 두 경우를 덮는다.",
        },
      ],
      evidence: [
        "실험 01(2,000 rps, 100641Z): 90ms stall마다 그 초 안에서 거절 165–169건, 30ms 초과 호출은 그 초에 0 — 예산이 실제로 테일을 막았다.",
        "30s pause: 거절 61,455건, 알림 9.5s(P4 ≤ 15s), 복구 0.40s(P5 ≤ 5s).",
        "대가: 무고장에서도 1,014,900건 중 1,542건(0.152%)이 거절됐다. 10ms를 넘는 모든 멈춤(여기서는 VM 스케줄링)이 거절이 되기 때문 — P2 실패로 기록.",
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
      decisions: [
        {
          choice: "-inMemory -sharedDb",
          alternative: "온디스크·리전 엔드포인트",
          reason: "노트북 디스크를 읽기 경로에서 빼고, 리전/자격증명과 무관하게 한 DB를 쓴다. 대신 리전 왕복과 스로틀링이 없다.",
        },
        {
          choice: "BatchGetItem 100개 상한 준수 + 커넥션 128",
          alternative: "SDK 기본 10 커넥션",
          reason: "수천 rps에서 기본 커넥션은 연결 churn이 된다. 배치 상한 100은 DynamoDB 자체 제약이다.",
        },
      ],
      evidence: [
        "실험 01 진단: 30ms 초과 호출의 56–69%가 핸들러에서 15ms 이상을 썼고 그 대부분이 스토어 읽기였다. 느린 읽기의 91–96%는 첫 바이트까지의 대기였고, 커넥션 대기는 중앙값 0ms, 재시도는 0건.",
        "DynamoDB Local의 JVM GC가 테일의 일부를 설명한다: 071157Z window 3에서 G1 힙이 547→870 MiB로 커지며 young pause 23–97ms, 30ms 초과 호출 5–10배. 다만 ZGC(정지 ≤0.2ms)로 바꿔도 테일은 사라지지 않았다.",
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
      decisions: [
        {
          choice: "비율 알림(15s > 1%)",
          alternative: "거절 건수 임계값",
          reason:
            "짧은 stall 하나로 페이지하지 않고, 응답하지 않는 Redis는 한 스크레이프 안에 넘긴다. P4가 15초를 허용하므로 for: 0s.",
        },
        {
          choice: "지연은 프로세스 내 정확 백분위, 알림만 Prometheus",
          alternative: "지연도 히스토그램으로",
          reason:
            "버킷 오차 없이 p99.9를 보려는 선택. 운영에서는 히스토그램이 맞다는 것을 decision register에 적었다.",
        },
      ],
      evidence: [
        "실험 01: 30s pause를 9.5s에 Alertmanager까지 전달(P4), 10,000 rps 런에서는 4.9s.",
        "정직한 한계: 10,000 rps 런(071157Z)에서는 무고장 거절이 이미 알림을 울리고 있어 그 P4(0.006s)는 '감지'의 측정이 아니다 — 실험 파일 finding 9.",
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
      decisions: [
        {
          choice: "수신자 없이 API로 도착 시각 측정",
          alternative: "Slack/메일 라우팅",
          reason: "이 실험의 질문은 '얼마 만에 감지되는가'이지 '어디로 보내는가'가 아니다. group_wait 0s는 critical 라우트의 설정을 흉내낸다.",
        },
      ],
      evidence: [
        "P4: docker pause가 반환된 시각부터 Alertmanager 알림까지 9.5s(2,000 rps) / 4.9s(10,000 rps).",
        "P5: unpause 후 첫 100ms 무거절까지 0.40s(2,000 rps) / 0.38s(10,000 rps).",
      ],
      sources: [{ label: "experiments/01/alertmanager.yml", path: `${REPO}/experiments/01/alertmanager.yml` }],
      caveat: "감지 지연의 하한은 스크레이프 1회 + 평가 1회(≤10s)다. 수신자·에스컬레이션은 없다.",
    },
    {
      id: "fault",
      name: "장애 주입기 (run.py)",
      role: "호스트에서 Redis에 90ms stall을, 한 창에서는 30초 pause를 건다. 실험의 독립 변수.",
      stack: "Python 3 · docker compose exec / pause · DEBUG SLEEP",
      jd: ["“각 컴포넌트의 지연이 클 때 p99.9를 어떻게 지키는가” — 실험 01의 질문을 실행 가능한 형태로 만든 부분."],
      decisions: [
        {
          choice: "90ms stall을 매 창에, 30s pause를 한 창에",
          alternative: "무작위 장애",
          reason:
            "창 하나의 p99.9를 깨려면 (T−30ms)×rate ≥ 0.1%×rate×60s, 즉 T ≥ 90ms다 — rate와 무관하게 90ms가 문턱이다. 그 값을 정확히 겨냥했다.",
        },
        {
          choice: "pause는 '연결은 되는데 침묵'",
          alternative: "커넥션 거부·패킷 손실",
          reason: "failover 길이의 정지를 모델링한다. 거부나 손실은 다른 실패 모양이라 재현하지 않았다고 적었다.",
        },
      ],
      evidence: [
        "90ms stall 9회 + 30s pause 1회가 매 런에 정확히 기록됐고, 각 stall의 거절은 그 stall의 초에 몰렸다(165–169건).",
        "DEBUG SLEEP 명령 자체는 발행→반환 205–231ms가 걸렸다 — 호스트에서의 주입 지연은 P2/P3 창에 여유를 두고 해석했다.",
      ],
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
      decisions: [
        {
          choice: "일부러 노는 프로세스로 지연 측정",
          alternative: "애플리케이션 로그만 보기",
          reason:
            "서비스가 느린 것과 VM이 서비스를 못 돌린 것을 구분하려면 아무 일도 하지 않는 기준점이 필요하다. canary는 자체 컨테이너에서 1ms sleep만 반복한다.",
        },
        {
          choice: "CPU 사용률이 아니라 PSI('some') stall 지분",
          alternative: "사용률만 수집",
          reason:
            "사용률은 '일했다'만 말한다. stall 지분은 'CPU를 받으려고 기다렸다'를 말하고, 이 실험의 테일은 후자였다.",
        },
      ],
      evidence: [
        "100641Z: canary가 5ms 이상 늦게 깨어난 횟수 146회(무고장 기준선 20회). 장애 주입 밖의 30ms 초과 호출 1,135건 중 96%가 그런 wake-up 1초 이내에 있었고, 그 구간은 런의 7%뿐이다.",
        "074335Z(10,000 rps): burst 시작 100ms 안에 stall share가 k6 0.09→0.21, serving 0.12→0.24, DynamoDB 0.09→0.21, VM 0.23→0.43 — 직전 500ms에는 어떤 컨테이너의 CPU도 오르지 않았다.",
        "074335Z: 31개 burst 평균에서 모든 컨테이너가 동시에 CPU를 기다렸고, 그 시점 합계는 VM 12 vCPU 중 ~7.4개였다.",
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
      decisions: [
        {
          choice: "물리 한계는 노트북에 맞춰 줄이되 스택과 합격 기준은 유지",
          alternative: "공고 수치(100K rps)에 억지로 맞추기",
          reason:
            "“jd에 무조건 맞추기보다는 rps를 비롯해 물리적인 한계는 내 노트북 사양에 맞게 줄이자” — 10,000 rps는 ~6.5코어를 쓰고 Mac CPU가 바닥나 p99.9를 놓쳤고, 2,000 rps만 무고장 기준선에서 P1·P2를 통과했다(6.2ms, 0.006%).",
        },
      ],
      evidence: [
        "075034Z: Mac idle 평균 12%, 최저 2.6%. 호스트 유휴가 가장 적은(7.6%) 3분의 1초 구간에 k6가 2초당 1,298건의 30ms 초과를 봤고, 유휴가 가장 많은(15.5%) 구간에는 28건이었다.",
        "100641Z: 장애 주입 밖 30ms 초과 호출의 96%가 canary 지연 1초 이내(런의 7%) — 이 환경의 한계가 테일을 지배한다.",
        "10,000 rps에서 k6·serving·DynamoDB Local이 VM의 ~7.4/12 vCPU를 쓰고, 데스크톱 앱이 나머지를 나눠 쓴다.",
      ],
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
      intent:
        "docker-compose.yml 그대로: 합성 이벤트가 Kafka로 들어와 사용자별 피쳐가 되고, 피드 요청은 gRPC로 한 번의 Redis 조회를 받는다.",
      highlights: [
        "진한 테두리 = 30ms 예산이 걸린 읽기 경로(k6 → serving ← Redis).",
        "쓰기 경로(simulator → Kafka → pipeline → Redis)는 지연이 아니라 신선도(freshness) 문제다.",
        "회색 점선 = 품질 카운터가 Data Quality 판정으로 모이는 경로. 운영면(/status · /metrics)은 각 노드 인스펙터에 있다.",
      ],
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
        context:
          "400 단일 읽기/s + 20 배치 요청/s(20명) · 시뮬레이터 300 events/s · Apple M4 Pro, Docker VM 12 vCPU / 7.65 GiB. k6는 같은 VM 안에서 돌았다.",
        rows: [
          { metric: "GetFeatures p99.9 (k6 end-to-end)", value: "9.26 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: "GetFeatures p99.9 (서버 자체 창)", value: "6.01 ms", threshold: "—", verdict: "record" },
          { metric: "BatchGetFeatures p99.9 (20명)", value: "8.79 ms", threshold: "≤ 30 ms", verdict: "pass" },
          { metric: "checks", value: "100,804 통과 · 0 실패", verdict: "pass" },
          { metric: "파이프라인", value: "poll당 ~30 사용자 · 쓰기 <1ms · lag 7ms", verdict: "record" },
          { metric: "Run D — 이 호스트의 무릎", value: "40,000 rps: 중앙값 0.89–1.01ms, p99 16.6–18.2ms", verdict: "record" },
        ],
        footnote:
          "“절대 수치는 모양으로 읽으라” — k6가 같은 VM에서 CPU를 가장 많이 쓰므로 이 수치는 파드 용량이 아니다.",
      },
    },
    {
      id: "stress",
      label: "부하 · 장애 · 백프레셔",
      intent:
        "실험 01: 피쳐 스토어를 DynamoDB Local로 바꾸고, Redis rate limiter에 90ms stall과 30초 pause를 주입해 30ms p99.9가 어디서 깨지는지 10개의 1분 창으로 잰다.",
      highlights: [
        "주황 = 30ms 예산을 소비하는 의존성 경로(rate limiter 체크, 스토어 읽기).",
        "빨간 점선 = 주입된 장애. 30초 pause 창에서만 발생한다.",
        "회색 점선 = 관측 경로(스크레이프·알림·진단 프로브).",
        "강조는 '무엇이 병목이었나'가 아니라 '테일이 실제로 나온 곳'이다. 결국 무릎은 VM 스케줄링이었다.",
      ],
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
        context:
          "10창 중 9창에 90ms stall(+30s), 6번 창은 30초 pause(+15s~+45s). Mac은 다른 작업 없이 두었고, Mac idle 평균 69.0% / 최저 37.6%.",
        rows: [
          { metric: "P1 · GetFeatures p99.9 (창별)", value: "4·5·6·7창 55.41 / 65.15 / 41.67 / 34.42 ms", threshold: "≤ 30 ms", verdict: "fail" },
          { metric: "P2 · 무고장 거절률", value: "1,542 / 1,014,900 = 0.152%", threshold: "≤ 0.01%", verdict: "fail" },
          { metric: "P3 · stall당 거절", value: "165–169 건 / stall", threshold: "기록만", verdict: "record" },
          { metric: "P4 · 정지 → Alertmanager", value: "9.5 s", threshold: "≤ 15 s", verdict: "pass" },
          { metric: "P5 · 복구 → 거절 0", value: "0.40 s (이후 30s에 208건)", threshold: "≤ 5 s", verdict: "pass" },
          { metric: "30초 pause 총 거절", value: "61,455 건", verdict: "record" },
        ],
        footnote:
          missCause,
      },
    },
  ],

  notes: [
    {
      id: "experiment",
      label: "실험 01 · 질문과 결과",
      blocks: [
        {
          kind: "p",
          text: "실험은 공고 수치를 사양으로 삼아 시작했고, 반증을 먼저 적는 형식(AGENTS.md)을 따른다. 예측 → 반증 → 수정 → 범위 합의 → 실행 → 결과 → 회고 순서로 파일에 남아 있다.",
        },
        experimentQuestion,
        {
          kind: "items",
          items: [
            {
              title: "설계 (반증 전)",
              body: "Go 서비스들이 Redis·DynamoDB로 사용자 요청을 처리하면서, 비동기로 가능한 일은 Kafka로 흘려 BigQuery에 적재하는 그림.",
            },
            {
              title: "예측",
              body: "“각 컴포넌트의 healthcheck 가 0으로 꺼진다 … 혹은 각 컴포넌트의 p99 가 30ms 를 넘는다. 네트워크 지연 등 때문에.”",
            },
            {
              title: "반증 1 — Redis가 아니라 rate limiter",
              body: "Redis를 DynamoDB 앞 캐시로 읽으면, Redis 재시작 시 DynamoDB 읽기가 ~2K → 100K/s로 50배. 수정: Redis는 rate limit·글로벌 락 같은 부가 기능이고 DynamoDB 부하 쏠림과 무관하다.",
            },
            {
              title: "반증 2 — 90ms stall 하나가 1분 p99.9를 깬다",
              body: "(T−30ms)×rate ≥ 0.1%×rate×60s → T ≥ 90ms. healthcheck(5s)도 Redis 자신의 p99도 이 stall을 보지 못한다. 수정: 타임아웃을 10ms로, 거절은 fail-open이 아니라 fail-closed + 사후 처리(DLQ·알림).",
            },
            {
              title: "범위 합의",
              body: "피쳐 스토어는 DynamoDB Local, 파이프라인은 끔. DLQ는 이번 실험 밖(거절 = 에러 응답 + 카운터). 알림은 Prometheus + Alertmanager, rate-limit 키는 호출 서비스 단위.",
              tone: "warn",
            },
          ],
        },
        {
          kind: "table",
          headers: ["합격 기준", "임계값", "10,000 rps (063220Z)", "2,000 rps (100641Z)"],
          rows: [
            ["P1 · p99.9 / 1분 창", "≤ 30ms", "실패 (4창: 31.5–36.3ms)", "실패 (4창: 34.4–65.2ms)"],
            ["P2 · 무고장 거절률", "≤ 0.01%", "실패 0.057%", "실패 0.152%"],
            ["P3 · stall당 거절", "기록", "996–1,351", "165–169"],
            ["P4 · 정지 → 알림", "≤ 15s", "통과 4.9s", "통과 9.5s"],
            ["P5 · 복구 → 거절 0", "≤ 5s", "통과 0.38s", "통과 0.40s"],
          ],
          note: "합격 기준은 사용자가 정했고, 10,000 → 2,000 rps로의 하향은 “물리적인 한계는 내 노트북 사양에 맞게 줄이자”는 결정 이후다. 스택과 기준은 유지했다.",
        },
        {
          kind: "p",
          text: "첫 예상 밖 관찰(2,000 rps): 1번 창 +35–37초에 30ms 초과 96건과 거절 ~325건이, 자기 초에는 거절 171건뿐이고 느린 호출이 없던 90ms stall의 5–7초 뒤에 나타났다. 그때 호스트 디스크는 조용했다.",
        },
        retroQuote,
        {
          kind: "p",
          text: "그래서 다음 실험의 방향이 “서빙 프로세스 자체가 GC로 느려지는 장애”와 “측정 창을 길게 잡은 다중 파드”로 남았다. 이 사이트의 두 번째 시나리오는 그 결론까지의 데이터를 보여준다.",
        },
      ],
    },
    {
      id: "diagnosis",
      label: "진단 · 테일은 어디서 왔나",
      blocks: [
        {
          kind: "p",
          text: "회고에서 “왜 30ms를 넘었고, 성공 호출만 세면 들어오는가”를 물어 계측을 추가했다: k6가 결과별 p99.9와 30ms 이상 호출을 x-request-id로 기록, 서버는 15ms 이상 핸들러 시간을 rate-limit/스토어 읽기로 나눠 로그, Go GC trace, DynamoDB Local의 JVM GC 로그, 아무 일도 하지 않는 canary, cgroupstat.",
        },
        {
          kind: "table",
          headers: ["런", "조건", "장애", "p99.9 전체 / 성공만 (ms)", "30ms 초과 호출"],
          rows: [
            ["070509Z", "계측, JVM 갓 시작", "없음", "82.5 / 78.0", "10,427"],
            ["070804Z", "계측, JVM 워밍", "없음", "53.6 / 43.9", "1,350"],
            ["071157Z", "계측, 실험 스케줄", "stall + pause", "32.0–159.7 / 28.8–159.8", "58,622"],
            ["074335Z", "CPU set·ZGC·2GiB 힙", "없음 (3창)", "23.6·39.6·26.8 / 22.6·38.2·25.0", "2,306"],
            ["075034Z", "호스트 샘플 포함", "없음", "144.0 / 144.4", "14,286"],
          ],
          note: "성공 호출만 세도 30ms 아래로 내려오지 않았다. 거절된 호출도 빠르지 않았다: 10ms deadline인데 p99.9가 49–148ms.",
        },
        {
          kind: "bullets",
          items: [
            "테일은 장애 없이도 존재한다: 10,000 rps 무고장 6개 1분 런에서 p99.9 23.8–144.6ms. 071157Z 최악 100ms 버킷 15개 중 14개 근처에 장애가 없었다.",
            "30ms 초과는 몰려 온다: 무고장 계측 런에서 97–100%가 1분 중 10초(100개 버킷)에 들어갔다.",
            "스토어 읽기가 지배적: 초과 호출의 56–69%가 핸들러에서 15ms 이상, 대부분 스토어 읽기. 느린 읽기의 91–96%는 첫 바이트 대기, 커넥션 대기는 중앙값 0ms, 재시도 0건.",
            "JVM GC는 일부만 설명: G1 힙 547→870 MiB에서 young pause 23–97ms, 초과 호출 5–10배. ZGC(≤0.2ms)로 바꿔도 테일은 사라지지 않았다.",
            "VM이 통째로 멈춘 것도 아니다: canary는 최악 버킷 15개 중 5개에서만 늦었고, Go stop-the-world는 0.4–8.4ms였다.",
            "burst는 모든 컨테이너가 동시에 CPU를 기다릴 때 시작됐고, 직전 500ms에는 어떤 컨테이너의 사용률·stall도 오르지 않았다.",
            "계측 비용과 런 간 분산을 분리하지 못했다 — 따뜻한 계측 기준선 53.6ms는 비계측 런(23.8·47.6ms)과 비슷하다.",
          ],
        },
        {
          kind: "quote",
          text: "10,000 rps에서 Mac은 평균 12%만 유휴였다(최저 2.6%, 12코어 중). 가장 바쁜 3분의 1초에 k6가 2초당 1,298건의 30ms 초과를, 가장 한가한 3분의 1초에는 28건을 봤다.",
          cite: "075034Z 판독",
        },
        {
          kind: "p",
          text: "2,000 rps로 내린 뒤에도 같은 모양이 남았다: 장애 밖 초과 호출의 96%(100641Z)·100%(무고장 기준선)가 canary가 10ms 이상 늦게 깨어난 1초 이내였고, 그 구간은 런의 5–7%다. 남은 결론은 “fail-closed는 레디스가 느릴 때 p99.9를 지키지만, VM이 서비스를 못 돌리는 순간에는 SLO를 지킬 수 없다”였다.",
        },
      ],
    },
    {
      id: "tradeoffs",
      label: "트레이드오프 결정 register",
      blocks: [
        {
          kind: "p",
          text: "architecture.md §14의 결정 표를 그대로 옮겼다. 면접에서 “왜 이 선택인가”에 답할 때 쓰는 목록이다.",
        },
        {
          kind: "table",
          headers: ["결정", "대안", "이유"],
          rows: [
            ["서빙 Go, 파이프라인 Kotlin", "한 언어로 통일", "공고가 둘 다 명시했고, 정적 바이너리·예측 가능한 테일 vs Kafka/컬렉션 생산성이라는 강점이 갈린다"],
            ["사용자당 hash 1개, HGETALL", "피쳐당 키 + MGET", "프로젝션 전체를 왕복 1회로, 필드 수는 작게 유지"],
            ["콜드 스타트 found=false", "NOT_FOUND", "데이터 공백이 추천기의 가용성 장애가 되면 안 된다"],
            ["Lua 스크립트 upsert", "MULTI/EXEC 또는 개별 HINCRBY", "전 필드 원자적, 파생 ctr은 서버에서, 생성 여부를 한 번에"],
            ["배치는 파이프라인 HGETALL", "사용자별 고루틴", "왕복 1회·풀 사용량 고정·순서 결정적"],
            ["고정 크기 지연 창", "Prometheus 히스토그램", "버킷 오차 없는 정확 백분위(운영은 히스토그램이 맞다고 명시)"],
            ["쓰기 후 오프셋 커밋", "쓰기 전/비동기", "조용한 유실 대신 재생 창을 갖는 at-least-once"],
            ["stale 적용, skewed 폐기", "둘 다 폐기", "늦은 데이터는 피쳐를 개선하고, 미래 데이터는 recency를 망친다"],
            ["--seed-only가 실제 Lua 사용", "redis-cli 픽스처", "로드 테스트가 실제 쓰기 계약을 검증하게"],
            ["JDK HttpServer", "Spring Boot", "공고의 Kotlin은 파이프라인 코드다. 웹 프레임워크는 스택 대체"],
          ],
        },
        {
          kind: "p",
          text: "실험 01의 결정은 따로 있다: fail-closed(대안 fail-open — 장애 전파), 10ms를 체크 전체 deadline으로(대안 ReadTimeout만 — 재시도로 ~180ms), rate-limit 키는 호출 서비스 단위, 비율 알림(for: 0s, P4 15초).",
        },
      ],
    },
    {
      id: "budget",
      label: "30ms 예산은 어디로 가나 (추정)",
      blocks: [
        {
          kind: "p",
          text: "p99.9 예산은 일보다 큐잉(queueing)에 쓰인다. architecture.md §9의 단일 리전 분해로, 이 표의 모든 값은 추정이고 이 데모의 측정이 아니다. 측정치는 Run C(서버 창 p99.9 6.01ms)와 Run D다.",
        },
        {
          kind: "table",
          headers: ["구간", "p50", "p99.9", "비고"],
          rows: [
            ["클라이언트 → LB → 파드 (HTTP/2 keep-alive)", "0.3–1.5 ms", "1–4 ms", "연결 재사용이 지배. TCP+TLS 핸드셰이크는 예산에 못 들어간다"],
            ["gRPC 디코드 (protobuf)", "0.02–0.05 ms", "0.1 ms", "~100–200B, JSON보다 훨씬 싸다"],
            ["Redis HGETALL (같은 AZ)", "0.2–0.5 ms", "1–3 ms", "포화 시 p99.9는 Redis 스레드의 큐잉"],
            ["Go 핸들러 + 인코드 + 쓰기", "0.02–0.1 ms", "0.3 ms", "이 할당률에서 GC 정지는 기대되지 않음"],
            ["합계", "~0.5–2 ms", "~3–8 ms", "나머지는 지터·재시도·이웃"],
          ],
          note: "추정 · architecture.md §9. 실측 Run C의 서버 창 p99.9 6.01ms가 이 추정의 상단 근처에 있다.",
        },
        {
          kind: "bullets",
          items: [
            "팬아웃 없음: 의존성 5개가 각각 p99.9 10ms면 요청의 p99.9는 10ms가 아니라 다섯 꼬리의 합이다.",
            "바운디드 동시성: 배치 크기 상한(500), Redis 풀 상한(128), 배치 파이프라인 1커넥션. 무한 팬아웃은 느린 의존성을 장애로 바꾼다.",
            "이 경로에 JVM을 쓰지 않은 이유: 첫 요청 전 워밍업이 없고, 배포 후 프로파일이 바뀌지 않으며, 이 힙에서 GC 정지가 수십 µs다. Run B는 JVM이 같은 박스를 나눠 쓸 때 같은 핸들러의 p99.9가 ~5ms에서 ~20ms로 간 것을 보여줬다.",
          ],
        },
      ],
    },
    {
      id: "limits",
      label: "범위 · 한계 · 다음",
      blocks: [
        {
          kind: "p",
          text: "이 데모가 재현하지 않은 것과, 재현했지만 증명하지 못한 것을 나눠 적는다. README의 “Numbers are labelled”·“Failures are documented” 규칙을 따른다.",
        },
        {
          kind: "bullets",
          items: [
            "공고의 수치(2,100만 사용자, 100K rps, 100+ 스트림, 1,000+ 피쳐)는 하나도 재현되지 않았다 — 사양으로만 쓰였다.",
            "DynamoDB(관리형), Pub/Sub, BigQuery, Beam/Dataflow, 임베딩 파이프라인, Vertex AI, 멀티 AZ는 범위 밖.",
            "런이 다루지 않은 것: 다른 머신의 로드 제너레이터, Redis 512MB 상한에서의 evict, 부하 중 컨슈머 리밸런스·브로커 재시작, 멀티호스트 동작.",
            "실험 01이 다루지 않은 것: 공고의 100K rps, 실제 DynamoDB, 서빙 파드 2개 이상, 거절된 일회성 작업의 DLQ.",
            "exactly-once, event-id 중복 제거, 워터마크, 인증/테넌트 쿼터, 대시보드·트레이싱은 없다.",
          ],
        },
        {
          kind: "table",
          headers: ["용량 계산 (추정)", "값"],
          rows: [
            ["피쳐 메모리 (21M × ~0.8KB)", "~17GB Redis · 1,000피쳐를 텍스트로 모두 물질화하면 200–400GB"],
            ["서빙 팬아웃", "100K rps × 1회 = 100K ops/s → ~50% CPU에서 3–4 샤드 + 읽기 레플리카"],
            ["송신", "100K rps × 800B ≈ 80MB/s"],
            ["수집", "100K events/s × ~250B ≈ 25MB/s, 파티션 6–24개"],
            ["gRPC 파드", "측정 무릎 ~40K 단일 읽기/s(~3.5코어) → 절반 헤드룸으로 5–10 파드 (추정)"],
          ],
          note: "모두 architecture.md §13의 추정이며 측정이 아니다.",
        },
        {
          kind: "bullets",
          items: [
            "다음 실험 후보(회고에서 남은 것): 서빙 프로세스 자체의 GC 지연을 가정한 다중 파드 구성, 긴 측정 창(일주일 단위)에서 p99.9 보장.",
            "운영화 체크리스트 1–8: DynamoDB를 원본으로·Redis는 cache-aside, 업스트림별 토픽 + 스키마 레지스트리, gRPC deadline·재시도 예산·인터셉터, Beam/Flink 상태 윈도, event-id 멱등성, Prometheus rate 알림·트레이싱, 로드셰딩, CI에서 p99.9를 빌드 신호로.",
          ],
        },
      ],
    },
  ],

  reproduce: [
    {
      label: "Compose 스택 (Kafka + Redis + Kotlin + Go)",
      code: "cd karrot/ml-data-platform\ndocker compose up -d --build && docker compose ps\ncurl -s localhost:8080/metrics | jq '{status, pipeline, single: .serving.single}'",
      note: "약 3GB RAM. Kafka는 볼륨이 없어 down/up이 곧 초기화다.",
    },
    {
      label: "k6로 30ms 예산 확인",
      code: "docker compose --profile loadtest run --rm feature-seed\ndocker compose --profile loadtest run --rm k6\n# 또는: k6 run -e SINGLE_RPS=2000 -e BATCH_RPS=40 -e DURATION=5m loadtest/k6-script.js",
    },
    {
      label: "실험 01 (DynamoDB Local + 장애 주입 + 알림)",
      code: "python3 experiments/01/run.py\npython3 experiments/01/run.py --no-faults --windows 1   # 하네스 스모크",
      note: "결과는 experiments/01/runs/<UTC>/ 에 meta·events·poll.csv·k6.log·services.log로 남고, analyze.py·diagnose.py가 읽는다.",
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
