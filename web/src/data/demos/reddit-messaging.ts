import type { Demo, TopologyEdge, TopologyNode } from "./types";

const REPO = "reddit/messaging";
const EXPERIMENT = `${REPO}/experiments/01-when-one-messaging-component-slows.md`;

// Both scenarios draw the same request paths; only the Kafka node's emphasis and the extras differ.
function pathNodes(prefix: string, kafkaEmphasis: TopologyNode["emphasis"]): TopologyNode[] {
  return [
    { id: `${prefix}-k6`, componentId: "k6", label: "k6", sublabel: "post 1,000 rps · feed 500 rps", kind: "client", position: { x: 0, y: 120 } },
    { id: `${prefix}-post`, componentId: "post-service", label: "post-service", sublabel: "ProduceSync · acks=all", kind: "service", emphasis: "critical", position: { x: 300, y: 0 } },
    { id: `${prefix}-feed`, componentId: "feed-service", label: "feed-service", sublabel: "100ms나 100개마다 배치", kind: "service", position: { x: 300, y: 240 } },
    { id: `${prefix}-collector`, componentId: "event-collector", label: "event-collector ×2", sublabel: "gRPC 배치 → ProduceSync", kind: "service", emphasis: "critical", position: { x: 600, y: 240 } },
    { id: `${prefix}-kafka`, componentId: "kafka", label: "Kafka · 브로커 3", sublabel: "RF 3 · min.insync.replicas 2", kind: "broker", emphasis: kafkaEmphasis, position: { x: 900, y: 120 } },
    { id: `${prefix}-search`, componentId: "search-indexer", label: "search-indexer", sublabel: "Go 컨슈머 그룹", kind: "service", position: { x: 1200, y: 0 } },
    { id: `${prefix}-ml`, componentId: "ml-features", label: "ml-features", sublabel: "Java 컨슈머 그룹", kind: "service", position: { x: 1200, y: 120 } },
    { id: `${prefix}-sink`, componentId: "analytics-sink", label: "analytics-sink", sublabel: "Go 컨슈머 그룹", kind: "service", position: { x: 1200, y: 240 } },
  ];
}

function pathEdges(prefix: string): TopologyEdge[] {
  const edge = (from: string, to: string, label: string, emphasis: TopologyEdge["emphasis"] = "flow"): TopologyEdge => ({
    id: `${prefix}-${from}-${to}`,
    source: `${prefix}-${from}`,
    target: `${prefix}-${to}`,
    label,
    emphasis,
    animated: emphasis === "hot",
    sourceHandle: "sr",
    targetHandle: "tl",
  });
  return [
    edge("k6", "post", "HTTP 1,000 rps", "hot"),
    edge("k6", "feed", "HTTP 500 rps"),
    edge("post", "kafka", "post-events", "hot"),
    edge("feed", "collector", "gRPC 배치"),
    edge("collector", "kafka", "analytics-events", "hot"),
    edge("kafka", "search", "post-events"),
    edge("kafka", "ml", "post-events"),
    edge("kafka", "sink", "analytics-events"),
  ];
}

/**
 * Demo 2 — the Reddit Messaging posting.
 *
 * Every figure below is copied from a file in this repository:
 *   jd.md (posting claims), architecture.md (mapping, sizing),
 *   experiments/01-when-one-messaging-component-slows.md (scope, settings, run 3 results),
 *   experiments/01/run.py (reproduce commands).
 * The experiment's retro is not written yet, so the page quotes none.
 */
export const redditMessaging: Demo = {
  slug: "reddit-messaging",
  repoDir: REPO,
  order: 2,
  company: "Reddit",
  logo: "/logos/reddit.svg",
  role: "Senior Software Engineer - Messaging",
  team: "Messaging Infra · Remote - United States",
  postingUrl: "https://job-boards.greenhouse.io/reddit/jobs/8106246",
  archived: "2026-12-06",
  summary:
    "공고의 스택(Kafka · Kubernetes · Strimzi)으로 메시징 계층을 노트북에 다시 만들고, 브로커 한 대가 1초 멈출 때 프로듀서가 받는 영향을 측정했습니다.",

  stack: [
    { group: "플랫폼 · 재현", items: ["Kafka 4.3.2 (KRaft)", "Kubernetes (kind)", "Strimzi 1.3.1"] },
    { group: "서비스 · 재현", items: ["Go (franz-go)", "Java (kafka-clients)", "gRPC", "Protobuf", "Schema Registry"] },
    { group: "실험 01이 추가", items: ["Prometheus", "Kafka Exporter", "k6"] },
    { group: "공고에 있으나 미재현", items: ["Python", "C++", "managed 인프라"] },
  ],

  paths: [
    { label: "게시 · produce ack", steps: ["k6", "post-service", "Kafka · post-events", "search-indexer · ml-features"], hot: true },
    { label: "분석 이벤트", steps: ["k6", "feed-service", "event-collector", "Kafka · analytics-events", "analytics-sink"] },
  ],

  comparison: {
    posting: [
      {
        claim: "초당 메시지 수",
        claimValue: "50M+ msg/s",
        measured: "1,000 + 1,000 + 5,000 msg/s",
        condition: "post · 분석 · 배경 부하 설정값",
        verdict: "reduced",
      },
      {
        claim: "브로커 수",
        claimValue: "~1k brokers",
        measured: "3대",
        condition: "KRaft 컨트롤러 3 + 브로커 3",
        verdict: "reduced",
      },
      {
        claim: "네트워크 트래픽",
        claimValue: "100GB/s",
        measured: "배경 부하 5 MB/s",
        condition: "1KB × 초당 5,000개 · 설정값",
        verdict: "reduced",
      },
      {
        claim: "저장된 토픽 데이터",
        claimValue: "1PB+",
        measured: "재현하지 않음",
        condition: "사양으로만 사용",
        verdict: "not-reproduced",
      },
    ],
    own: [
      {
        claim: "produce ack p99 (1분 창, 성공한 요청만)",
        claimValue: "≤ 5ms",
        measured: "423.0–439.1 ms",
        condition: "post-service · 브로커 1초 멈춤 창 4·7·10",
        verdict: "fail",
      },
      {
        measured: "24.9–56.6 ms",
        condition: "post-service · 결함 없는 창 1–3",
        verdict: "fail",
      },
      {
        claim: "produce ack p95 (같은 조건)",
        claimValue: "≤ 3ms",
        measured: "13.7–13.9 ms",
        condition: "post-service · 브로커 1초 멈춤 창 4·7·10",
        verdict: "fail",
      },
      {
        measured: "7.8–13.3 ms",
        condition: "post-service · 결함 없는 창 1–3",
        verdict: "fail",
      },
      {
        claim: "창별 produce 실패 수",
        claimValue: "0건",
        measured: "0건",
        condition: "12개 창 · 두 프로듀서 · 실행 3",
        verdict: "pass",
      },
    ],
  },

  lead: [
    { kind: "quote", text: "브로커가 느려졌을 때도 프로듀서 쪽은 영향이 없을까?", cite: "실험 01 제목" },
    {
      kind: "quote",
      text: "프로듀서 쪽에 영향이 없어야 함. 있다면 프로듀서 쪽 produce 지연이나 API 응답 시간 지연이 생길 듯",
      cite: "예측 (2026-12-09)",
    },
    {
      kind: "p",
      text: "실행 3의 창 4(첫 멈춤, broker-0 1,007ms)에서 post-service produce ack가 p99 430.2ms, max 1,019.7ms였다. 결함 없는 창 1–3은 p99 24.9–56.6ms, max 84.7–360.7ms. 실패는 0건.",
    },
  ],

  jdRows: [
    {
      requirement: "50M+ msg/s · ~1k 브로커",
      quote:
        "Our messaging layer receives 50+ millions of messages/second serving 100GB/s of network traffic. We do this while efficiently storing over a petabyte of live topic data across ~1k brokers.",
      implementation:
        "클러스터 하나에 브로커 3 + KRaft 컨트롤러 3. 토픽 3개, 각 6 파티션, RF 3. 부하는 post 1,000 rps, 분석 이벤트 초당 약 1,000개, 배경 5MB/s로 축소.",
      status: "partial",
    },
    {
      requirement: "Kafka · Kubernetes · Strimzi",
      quote: "Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!",
      implementation:
        "kind 노드 1개 위 Strimzi 1.3.1, Kafka 4.3.2 KRaft. 노드 풀·토픽·브로커 지표를 deploy/kafka.yaml의 Strimzi 리소스로 선언.",
      status: "verified",
    },
    {
      requirement: "높은 가용성·신뢰성",
      quote: "maintaining an extremely high availability and reliability bar",
      implementation:
        "RF 3, min.insync.replicas 2, acks=all. 실험 01은 브로커 하나의 java 프로세스를 SIGSTOP으로 1초씩 3번 멈추고, 프로듀서 쪽 produce ack와 실패 수를 1분 창으로 측정.",
      status: "partial",
    },
    {
      requirement: "produce · consume 요청과 운영 도구",
      quote:
        "Own the infrastructure (managed and self-hosted) that supports produce and consume requests along with the necessary tooling and automation to efficiently operate the infrastructure.",
      implementation:
        "produce 경로 둘(post-service 직접 전송, feed-service → event-collector 배치)과 컨슈머 그룹 셋. run.py가 클러스터 준비·예열·결함 일정·결과 수집을 실행. managed 부분은 재현하지 않음.",
      status: "partial",
    },
    {
      requirement: "서비스 간 비동기 통신 · ML/AI/Search",
      quote:
        "Refine and maintain our messaging infrastructure to support the asynchronous communication of services supporting hundreds of millions of users.",
      implementation:
        "post-events를 search-indexer(Go)와 ml-features(Java)가 각자 컨슈머 그룹으로 읽고, analytics-events를 analytics-sink(Go)가 읽음. 컨슈머는 디코드만 함.",
      status: "partial",
    },
    {
      requirement: "Golang · Python · C++ · Java",
      quote: "Software development experience in one or more general purpose programming languages; Golang, Python, C++, Java",
      implementation:
        "Go 서비스 5개(franz-go v1.22.4)와 Java 컨슈머 1개(kafka-clients 4.4.0). Python은 하네스(run.py, analyze.py)에만 썼고 C++는 없음.",
      status: "verified",
    },
  ],

  components: [
    {
      id: "kafka",
      name: "Kafka 클러스터 (Strimzi, KRaft)",
      role: "공고의 팀이 맡는 핵심. 실험 01이 한 대씩 멈추는 대상이다.",
      stack: "Strimzi 1.3.1 · Kafka 4.3.2 · 컨트롤러 3 + 브로커 3 · RF 3 · min.insync.replicas 2 · 토픽당 6 파티션",
      jd: [
        "“Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!”",
        "“efficiently storing over a petabyte of live topic data across ~1k brokers” — 로컬에서는 브로커 3대다.",
      ],
      sources: [
        { label: "deploy/kafka.yaml", path: `${REPO}/deploy/kafka.yaml` },
        { label: "deploy/kind.yaml", path: `${REPO}/deploy/kind.yaml` },
        { label: "architecture.md §3", path: `${REPO}/architecture.md` },
      ],
      caveat:
        "브로커 3대에 RF 3이라 멈춘 브로커가 모든 파티션의 ISR에 들어 있다. 운영에서는 일부 파티션만 해당한다.",
    },
    {
      id: "post-service",
      name: "post-service",
      role: "HTTP 요청마다 post-events에 쓰고, acks=all 응답을 받은 뒤 응답한다. produce ack를 레코드마다 CSV로 남긴다.",
      stack: "Go · franz-go v1.22.4 · ProduceSync · 키 = 게시물 ID · snappy · 메시지 약 1KB",
      jd: [
        "“the infrastructure … that supports produce and consume requests” — 요청 경로 안에 produce 왕복이 들어가는 플랫폼 사용자.",
        "“Golang, Python, C++, Java”",
      ],
      sources: [
        { label: "cmd/post-service/main.go", path: `${REPO}/src/go/cmd/post-service/main.go` },
        { label: "internal/internal.go", path: `${REPO}/src/go/internal/internal.go` },
        { label: "proto/events.proto", path: `${REPO}/proto/events.proto` },
      ],
      caveat: "DB가 없다. DB 쓰기와 이벤트 발행 사이의 일관성은 다루지 않는다.",
    },
    {
      id: "feed-service",
      name: "feed-service",
      role: "HTTP 요청마다 분석 이벤트 2개를 메모리에 모아 gRPC 배치로 보낸다. 응답은 Kafka를 기다리지 않는다.",
      stack: "Go · gRPC · 100ms나 100개마다 배치 · 버퍼 10,000개 · 차면 버리고 셈",
      jd: ["“asynchronous communication of services” — 분석 이벤트 경로의 보내는 쪽."],
      sources: [
        { label: "cmd/feed-service/main.go", path: `${REPO}/src/go/cmd/feed-service/main.go` },
        { label: "proto/collector.proto", path: `${REPO}/proto/collector.proto` },
      ],
      caveat: "메모리에 묶어 두는 구간에서는 이벤트가 유실될 수 있다. 실행 3에서 버리거나 실패한 이벤트는 0건, 큐 길이는 최대 14였다.",
    },
    {
      id: "event-collector",
      name: "event-collector",
      role: "gRPC 배치를 받아 analytics-events에 쓰고, Kafka ack를 받은 뒤 응답한다.",
      stack: "Go · gRPC · franz-go · ProduceSync · 파드 2개",
      jd: ["“supports produce and consume requests” — 여러 서비스의 이벤트를 소수의 프로듀서로 모으는 계층."],
      sources: [
        { label: "cmd/event-collector/main.go", path: `${REPO}/src/go/cmd/event-collector/main.go` },
        { label: "proto/collector.proto", path: `${REPO}/proto/collector.proto` },
        { label: "deploy/services.yaml", path: `${REPO}/deploy/services.yaml` },
      ],
      caveat:
        "배치 하나의 ProduceSync 시간을 배치 안 모든 레코드의 값으로 쓴다. 레코드마다 실제로 ack를 받은 시점보다 길게 잡힐 수 있다.",
    },
    {
      id: "search-indexer",
      name: "search-indexer",
      role: "post-events를 자기 컨슈머 그룹으로 읽고 디코드만 한다.",
      stack: "Go · franz-go · 컨슈머 그룹",
      jd: ["“our biggest users (ML/AI/Search)” — Search 자리의 플랫폼 사용자."],
      sources: [{ label: "cmd/search-indexer/main.go", path: `${REPO}/src/go/cmd/search-indexer/main.go` }],
      caveat: "실제 색인 작업은 없다. lag는 목표 없이 기록만 했다.",
    },
    {
      id: "ml-features",
      name: "ml-features",
      role: "post-events를 읽는 Java 컨슈머 그룹. 이 구성의 유일한 JVM 컨슈머다.",
      stack: "Java · kafka-clients 4.4.0 · 힙 192MiB",
      jd: ["“our biggest users (ML/AI/Search)” — ML 자리의 플랫폼 사용자.", "“Golang, Python, C++, Java”"],
      sources: [{ label: "src/java/ml-features/", path: `${REPO}/src/java/ml-features` }],
      caveat: "실제 피쳐 작업은 없다. lag는 목표 없이 기록만 했다.",
    },
    {
      id: "analytics-sink",
      name: "analytics-sink",
      role: "analytics-events를 자기 컨슈머 그룹으로 읽고 디코드만 한다.",
      stack: "Go · franz-go · 컨슈머 그룹",
      jd: ["“asynchronous communication of services” — 분석 이벤트 경로의 받는 쪽."],
      sources: [{ label: "cmd/analytics-sink/main.go", path: `${REPO}/src/go/cmd/analytics-sink/main.go` }],
      caveat: "웨어하우스 적재는 없다.",
    },
    {
      id: "schema-registry",
      name: "Schema Registry",
      role: "post-events와 analytics-events의 Protobuf 스키마 ID를 내준다. 스키마는 배포 때 저장소의 .proto 파일로 등록한다.",
      stack: "Confluent Schema Registry 8.4.1 · Protobuf · _schemas 토픽",
      jd: ["“necessary tooling and automation to efficiently operate the infrastructure” — 레지스트리도 같은 클러스터를 쓰는 플랫폼 사용자다."],
      sources: [
        { label: "deploy/schema-registry.yaml", path: `${REPO}/deploy/schema-registry.yaml` },
        { label: "proto/events.proto", path: `${REPO}/proto/events.proto` },
      ],
      caveat: "호환성 규칙과 스키마 변경은 다루지 않는다.",
    },
    {
      id: "background",
      name: "배경 부하",
      role: "나머지 서비스 몫의 바닥 부하. 지연 목표에서는 뺀다.",
      stack: "kafka-producer-perf-test · 1KB × 초당 5,000개 · acks=all",
      jd: ["“50+ millions of messages/second” — 실제 브로커당 부하는 노트북에서 만들 수 없어 바닥 부하만 둔다."],
      sources: [{ label: "experiments/01/run.py", path: `${REPO}/experiments/01/run.py` }],
    },
    {
      id: "k6",
      name: "k6 로드 제너레이터",
      role: "post-service와 feed-service에 도착률 고정 부하를 건다. 클러스터 안에서 실행한다.",
      stack: "grafana/k6 1.8.3 · constant-arrival-rate · VU 1,700개 미리 할당",
      jd: ["“services supporting hundreds of millions of users” — 사용자 트래픽 자리."],
      sources: [{ label: "experiments/01/k6.js", path: `${REPO}/experiments/01/k6.js` }],
      caveat: "같은 Docker VM 안에서 돈다. 실행 3은 요청 1,260,002건, 빠진 요청 0건이었다.",
    },
    {
      id: "fault",
      name: "결함 주입기 (run.py)",
      role: "창 4·7·10의 +30초에 브로커 하나의 java 프로세스에 SIGSTOP을 보내고 1초 뒤 SIGCONT를 보낸다. 브로커를 하나씩 돌아가며 멈춘다.",
      stack: "Python 3 · kubectl exec · SIGSTOP / SIGCONT",
      jd: ["“maintaining an extremely high availability and reliability bar” — 실험 01의 독립 변수."],
      sources: [
        { label: "experiments/01/run.py", path: `${REPO}/experiments/01/run.py` },
        { label: "experiments/01/analyze.py", path: `${REPO}/experiments/01/analyze.py` },
      ],
      caveat: "멈춤 시작 시각은 kubectl exec 때문에 약 100ms 오차가 있다. STOP·CONT 시각은 컨테이너 안에서 기록했다.",
    },
    {
      id: "prometheus",
      name: "Prometheus · Kafka Exporter",
      role: "Strimzi 브로커 지표, 컨슈머 lag, 서비스 지표를 5초마다 모은다.",
      stack: "Prometheus v3.16.0 · Kafka Exporter · 수집 간격 5초",
      jd: ["“necessary tooling and automation to efficiently operate the infrastructure”"],
      sources: [{ label: "deploy/prometheus.yaml", path: `${REPO}/deploy/prometheus.yaml` }],
      caveat: "멈춘 브로커는 수집하지 못해 그동안의 브로커 지표가 비어 있다.",
    },
    {
      id: "canary",
      name: "VM 멈춤 canary",
      role: "아무 일도 하지 않는 프로세스가 얼마나 늦게 깨어나는지 기록한다. 결함과 VM의 흔들림을 구분하는 데 쓴다.",
      stack: "Go · 당근 실험의 canary를 가져옴",
      jd: ["“extremely high availability and reliability bar” — 측정값이 시스템의 것인지 환경의 것인지 가르는 도구."],
      sources: [{ label: "experiments/01/canary/main.go", path: `${REPO}/experiments/01/canary/main.go` }],
      caveat: "실행 3의 모든 창에서 5ms 이상 늦게 깨어난 적이 있다(창마다 6–19번, 최대 40.8ms).",
    },
    {
      id: "env",
      name: "측정 환경 (Apple M4 Pro → Docker VM)",
      role: "브로커, 컨트롤러, 서비스, k6가 모두 이 VM 하나를 나눠 쓴다.",
      stack: "Apple M4 Pro · 메모리 24GiB · Docker Desktop VM 12 vCPU / 11.67GiB · kind 노드 1개",
      jd: ["“across ~1k brokers” — 운영은 브로커마다 기계와 디스크가 따로 있다. 데모는 그 반대다."],
      sources: [
        { label: "experiments/01-when-one-messaging-component-slows.md", path: EXPERIMENT },
        { label: "architecture.md §5", path: `${REPO}/architecture.md` },
      ],
      caveat: "결함 없는 창 1–3에서부터 P1·P2를 넘었다.",
    },
  ],

  scenarios: [
    {
      id: "baseline",
      label: "결함 없는 창",
      nodes: [
        ...pathNodes("b", "critical"),
        { id: "b-bg", componentId: "background", label: "배경 부하", sublabel: "1KB × 초당 5,000개", kind: "client", position: { x: 900, y: -110 } },
        { id: "b-sr", componentId: "schema-registry", label: "Schema Registry", sublabel: "Protobuf · _schemas", kind: "store", position: { x: 900, y: 360 } },
      ],
      edges: [
        ...pathEdges("b"),
        { id: "b-bg-kafka", source: "b-bg", target: "b-kafka", label: "background · acks=all", emphasis: "flow", sourceHandle: "sb", targetHandle: "tt" },
        { id: "b-kafka-sr", source: "b-kafka", target: "b-sr", label: "_schemas", emphasis: "observe", sourceHandle: "sb", targetHandle: "tt" },
      ],
      result: {
        source: "experiments/01",
        title: "실험 01 실행 3 — 결함 없는 창 1 / 2 / 3",
        rows: [
          { metric: "P1 · post-service produce ack p95", value: "7.8 / 13.3 / 10.7 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "P2 · post-service produce ack p99", value: "24.9 / 56.6 / 34.7 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "P1 · event-collector produce ack p95", value: "8.1 / 10.8 / 10.4 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "P2 · event-collector produce ack p99", value: "14.6 / 25.8 / 20.4 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "P3 · produce 실패", value: "0건", threshold: "0건", verdict: "pass" },
          { metric: "post-service produce ack p50", value: "0.7 / 0.8 / 0.8 ms", verdict: "record" },
          { metric: "canary가 5ms 이상 늦게 깨어난 횟수", value: "9 / 19 / 12번 · 최대 21.5 ms", verdict: "record" },
        ],
      },
    },
    {
      id: "broker-pause",
      label: "브로커 1초 멈춤",
      nodes: [
        ...pathNodes("f", "faulted"),
        { id: "f-fault", componentId: "fault", label: "결함 주입 (run.py)", sublabel: "SIGSTOP → 1초 → SIGCONT", kind: "fault", position: { x: 900, y: -110 } },
        { id: "f-prom", componentId: "prometheus", label: "Prometheus", sublabel: "수집 5초 · Kafka Exporter", kind: "monitor", position: { x: 900, y: 360 } },
        { id: "f-env", componentId: "env", label: "Docker Desktop VM", sublabel: "12 vCPU · 11.67 GiB", kind: "env", emphasis: "bottleneck", position: { x: 0, y: 420 } },
        { id: "f-canary", componentId: "canary", label: "VM 멈춤 canary", sublabel: "늦게 깨어난 횟수 · 최대 지연", kind: "observer", position: { x: 300, y: 420 } },
      ],
      edges: [
        ...pathEdges("f"),
        { id: "f-fault-kafka", source: "f-fault", target: "f-kafka", label: "창 4·7·10 · 브로커 1대씩", emphasis: "fault", animated: true, sourceHandle: "sb", targetHandle: "tt" },
        { id: "f-kafka-prom", source: "f-kafka", target: "f-prom", label: "브로커 지표 · lag", emphasis: "observe", sourceHandle: "sb", targetHandle: "tt" },
        { id: "f-canary-env", source: "f-canary", target: "f-env", label: "wake-up", emphasis: "observe", sourceHandle: "sl", targetHandle: "tr" },
      ],
      result: {
        source: "experiments/01",
        title: "실험 01 실행 3 — 멈춤 창 4 / 7 / 10 (broker-0 · 1 · 2, 1,007–1,012ms)",
        rows: [
          { metric: "P2 · post-service produce ack p99", value: "430.2 / 439.1 / 423.0 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "P1 · post-service produce ack p95", value: "13.8 / 13.7 / 13.9 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "post-service produce ack max", value: "1,019.7 / 1,029.4 / 1,011.5 ms", verdict: "record" },
          { metric: "P2 · event-collector produce ack p99", value: "25.8 / 17.6 / 18.8 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "event-collector produce ack max", value: "1,010.8 / 938.7 / 955.6 ms", verdict: "record" },
          { metric: "P3 · produce 실패", value: "0건", threshold: "0건", verdict: "pass" },
          { metric: "API post p99 (k6)", value: "441.2 / 537.1 / 446.9 ms", verdict: "record" },
          { metric: "ISR shrink·expand · under-replicated 파티션", value: "0번 · 0", verdict: "record" },
        ],
      },
    },
  ],

  open: [
    {
      kind: "bullets",
      items: [
        "공고 수치(50M+ msg/s · 100GB/s · 1PB+ · ~1k 브로커)는 재현하지 않았다.",
        "브로커 3대에 RF 3이라 멈춘 브로커가 모든 파티션의 ISR에 들어 있다. 운영에서는 일부 파티션만 해당한다.",
        "결함 없는 창에서도 P1·P2를 넘었다. 모든 컴포넌트와 k6가 Docker VM 하나(12 vCPU, 11.67GiB)를 나눠 쓴다.",
        "CDC(Debezium) · Kafka 기반 큐(Kafqueue) · 클러스터 간 복제 · 여러 리전 · managed 부분은 재현하지 않았다.",
      ],
    },
    {
      kind: "bullets",
      items: [
        "실험 B(브로커 아래의 디스크·네트워크·컨트롤러가 나빠질 때)와 실험 C(플랫폼 사용자 하나가 이상하게 동작할 때)는 아직 시작하지 않았다.",
        "멈춤 길이 10초·30초와 CPU 부족 결함은 후보로 남아 있다.",
        "실험 01의 회고는 아직 쓰지 않았다.",
      ],
    },
  ],

  reproduce: [
    {
      label: "클러스터 · Kafka · 서비스 (kind + Strimzi)",
      code: "cd reddit/messaging\npython3 experiments/01/run.py up",
    },
    {
      label: "실험 01 (약 16분)",
      code: "python3 experiments/01/run.py run\npython3 experiments/01/run.py run --windows 1 --no-faults   # 하네스 스모크",
    },
    {
      label: "정리",
      code: "kind delete cluster --name reddit-messaging",
    },
  ],

  layout: [
    { path: "jd.md", what: "공고 원문·출처·아카이브 날짜(2026-12-06)" },
    { path: "architecture.md", what: "공개 자료로 본 운영 시스템, 스펙↔로컬 매핑, 메모리 추정, 출처" },
    { path: "proto/", what: "PostEvent·AnalyticsEvent 스키마와 feed-service ↔ event-collector gRPC 계약" },
    { path: "src/go/", what: "Go 서비스 5개: post-service, feed-service, event-collector, search-indexer, analytics-sink" },
    { path: "src/java/ml-features/", what: "post-events를 읽는 Java 컨슈머 그룹" },
    { path: "deploy/", what: "kind, Strimzi Kafka, Schema Registry, 서비스, Prometheus" },
    { path: "experiments/01/", what: "run.py, analyze.py, k6.js, canary, 실행별 결과(runs/)" },
    { path: "experiments/01-when-one-messaging-component-slows.md", what: "실험 01 전체 기록: 가정 → 예측 → 반례 → 범위 → 결과" },
  ],
};
