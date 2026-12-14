import { localized, type T } from "./localize";
import type { TopologyEdge, TopologyNode } from "./types";

// Both scenarios draw the same request paths; only the Kafka node's emphasis and the extras differ.
function pathNodes(t: T, prefix: string, kafkaEmphasis: TopologyNode["emphasis"]): TopologyNode[] {
  return [
    { id: `${prefix}-k6`, componentId: "k6", label: "k6", sublabel: "post 1,000 rps · feed 500 rps", kind: "client", position: { x: 0, y: 120 } },
    { id: `${prefix}-post`, componentId: "post-service", label: "post-service", sublabel: "ProduceSync · acks=all", kind: "service", emphasis: "critical", position: { x: 300, y: 0 } },
    { id: `${prefix}-feed`, componentId: "feed-service", label: "feed-service", sublabel: t("100ms나 100개마다 배치", "batch every 100ms or 100 events"), kind: "service", position: { x: 300, y: 240 } },
    { id: `${prefix}-collector`, componentId: "event-collector", label: "event-collector ×2", sublabel: t("gRPC 배치 → ProduceSync", "gRPC batch → ProduceSync"), kind: "service", emphasis: "critical", position: { x: 600, y: 240 } },
    { id: `${prefix}-kafka`, componentId: "kafka", label: t("Kafka · 브로커 3", "Kafka · 3 brokers"), sublabel: "RF 3 · min.insync.replicas 2", kind: "broker", emphasis: kafkaEmphasis, position: { x: 900, y: 120 } },
    { id: `${prefix}-search`, componentId: "search-indexer", label: "search-indexer", sublabel: t("Go 컨슈머 그룹", "Go consumer group"), kind: "service", position: { x: 1200, y: 0 } },
    { id: `${prefix}-ml`, componentId: "ml-features", label: "ml-features", sublabel: t("Java 컨슈머 그룹", "Java consumer group"), kind: "service", position: { x: 1200, y: 120 } },
    { id: `${prefix}-sink`, componentId: "analytics-sink", label: "analytics-sink", sublabel: t("Go 컨슈머 그룹", "Go consumer group"), kind: "service", position: { x: 1200, y: 240 } },
  ];
}

function pathEdges(t: T, prefix: string): TopologyEdge[] {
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
    edge("feed", "collector", t("gRPC 배치", "gRPC batches")),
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
 *   experiments/01-when-one-messaging-component-slows.md (scope, settings, run 3 results).
 * The experiment's retro is not written yet, so the page quotes none.
 */
export const redditMessaging = localized((t) => ({
  slug: "reddit-messaging",
  order: 2,
  company: "Reddit",
  logo: "/logos/reddit.svg",
  role: "Senior Software Engineer - Messaging",
  team: "Messaging Infra",
  postingUrl: "https://job-boards.greenhouse.io/reddit/jobs/8106246",
  archived: "2026-12-06",
  summary:
    t("공고의 스택(Kafka · Kubernetes · Strimzi)에서 브로커 한 대가 1초 멈출 때 프로듀서가 받는 영향을 측정했습니다.", "On the posting's stack (Kafka · Kubernetes · Strimzi), I measured what producers see when one broker pauses for one second."),

  stack: [
    { group: t("플랫폼 · 재현", "Platform · rebuilt"), items: ["Kafka 4.3.2 (KRaft)", "Kubernetes (kind)", "Strimzi 1.3.1"] },
    { group: t("서비스 · 재현", "Services · rebuilt"), items: ["Go (franz-go)", "Java (kafka-clients)", "gRPC", "Protobuf", "Schema Registry"] },
    { group: t("실험에 추가", "Added for the experiment"), items: ["Prometheus", "Kafka Exporter", "k6"] },
    { group: t("공고에 있으나 미재현", "In the posting, not rebuilt"), items: ["Python", "C++", t("managed 인프라", "managed infrastructure")] },
  ],

  paths: [
    { label: t("게시 · produce ack", "Posts · produce ack"), steps: ["k6", "post-service", "Kafka · post-events", "search-indexer · ml-features"], hot: true },
    { label: t("분석 이벤트", "Analytics events"), steps: ["k6", "feed-service", "event-collector", "Kafka · analytics-events", "analytics-sink"] },
  ],

  comparison: {
    posting: [
      {
        claim: t("초당 메시지 수", "Messages per second"),
        claimValue: "50M+ msg/s",
        measured: "1,000 + 1,000 + 5,000 msg/s",
        condition: t("post · 분석 · 배경 부하 설정값", "Configured: posts · analytics · background load"),
        verdict: "reduced",
      },
      {
        claim: t("브로커 수", "Brokers"),
        claimValue: "~1k brokers",
        measured: t("3대", "3"),
        condition: t("KRaft 컨트롤러 3 + 브로커 3", "3 KRaft controllers + 3 brokers"),
        verdict: "reduced",
      },
      {
        claim: t("네트워크 트래픽", "Network traffic"),
        claimValue: "100GB/s",
        measured: t("배경 부하 5 MB/s", "Background load 5 MB/s"),
        condition: t("1KB × 초당 5,000개 · 설정값", "1KB × 5,000/s · configured"),
        verdict: "reduced",
      },
      {
        claim: t("저장된 토픽 데이터", "Live topic data"),
        claimValue: "1PB+",
        measured: t("재현하지 않음", "Not reproduced"),
        condition: t("사양으로만 사용", "Used as the spec only"),
        verdict: "not-reproduced",
      },
    ],
    own: [
      {
        claim: t("produce ack p99 (1분 창, 성공한 요청만)", "produce ack p99 (1-minute window, successful requests only)"),
        claimValue: "≤ 5ms",
        measured: "423.0–439.1 ms",
        condition: t("post-service · 브로커 1초 멈춤 창 4·7·10", "post-service · broker paused 1s, windows 4·7·10"),
        verdict: "fail",
      },
      {
        measured: "24.9–56.6 ms",
        condition: t("post-service · 결함 없는 창 1–3", "post-service · no-fault windows 1–3"),
        verdict: "fail",
      },
      {
        claim: t("produce ack p95 (같은 조건)", "produce ack p95 (same conditions)"),
        claimValue: "≤ 3ms",
        measured: "13.7–13.9 ms",
        condition: t("post-service · 브로커 1초 멈춤 창 4·7·10", "post-service · broker paused 1s, windows 4·7·10"),
        verdict: "fail",
      },
      {
        measured: "7.8–13.3 ms",
        condition: t("post-service · 결함 없는 창 1–3", "post-service · no-fault windows 1–3"),
        verdict: "fail",
      },
      {
        claim: t("창별 produce 실패 수", "Produce failures per window"),
        claimValue: t("0건", "0"),
        measured: t("0건", "0"),
        condition: t("12개 창 · 두 프로듀서", "12 windows · both producers"),
        verdict: "pass",
      },
    ],
  },

  lead: [
    { kind: "quote", text: t("브로커 한 대가 느려져도 프로듀서는 영향을 받지 않는가?", "When one broker slows down, are producers unaffected?") },
    { kind: "quote", text: t("프로듀서는 영향을 받지 않아야 함. 영향이 있다면 produce 지연이나 API 응답 시간 증가로 나타날 것으로 봄", "Producers should not be affected. If they are, I expect it to show up as produce latency or a longer API response time") },
  ],

  jdRows: [
    {
      requirement: t("50M+ msg/s · ~1k 브로커", "50M+ msg/s · ~1k brokers"),
      quote:
        "Our messaging layer receives 50+ millions of messages/second serving 100GB/s of network traffic. We do this while efficiently storing over a petabyte of live topic data across ~1k brokers.",
      implementation:
        t("브로커 3 + KRaft 컨트롤러 3의 클러스터 하나. 토픽 3개, 각 6 파티션, RF 3", "One cluster of 3 brokers + 3 KRaft controllers. 3 topics, 6 partitions each, RF 3"),
      status: "partial",
    },
    {
      requirement: "Kafka · Kubernetes · Strimzi",
      quote: "Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!",
      implementation:
        t("kind 위 Strimzi 1.3.1, Kafka 4.3.2 KRaft. 노드 풀·토픽·브로커 지표를 Strimzi 리소스로 선언", "Strimzi 1.3.1 on kind, Kafka 4.3.2 in KRaft mode. Node pools, topics and broker metrics declared as Strimzi resources"),
      status: "verified",
    },
    {
      requirement: t("높은 가용성·신뢰성", "High availability and reliability"),
      quote: "maintaining an extremely high availability and reliability bar",
      implementation:
        t("RF 3, min.insync.replicas 2, acks=all. 브로커 한 대를 1초 멈추고 프로듀서 쪽 produce ack와 실패 수를 측정", "RF 3, min.insync.replicas 2, acks=all. One broker is paused for 1s while produce ack and failures are measured on the producer side"),
      status: "partial",
    },
    {
      requirement: t("produce · consume 요청과 운영 도구", "Produce and consume requests, and operating tools"),
      quote:
        "Own the infrastructure (managed and self-hosted) that supports produce and consume requests along with the necessary tooling and automation to efficiently operate the infrastructure.",
      implementation:
        t("produce 경로 둘(직접 전송, 콜렉터 배치)과 컨슈머 그룹 셋. 클러스터 준비·부하·결함 주입·결과 수집을 스크립트 하나로 자동화. managed 부분은 재현하지 않음", "Two produce paths (direct, and batches through a collector) and three consumer groups. One script automates cluster setup, load, fault injection and result collection. The managed part is not reproduced"),
      status: "partial",
    },
    {
      requirement: t("서비스 간 비동기 통신 · ML/AI/Search", "Asynchronous communication between services · ML/AI/Search"),
      quote:
        "Refine and maintain our messaging infrastructure to support the asynchronous communication of services supporting hundreds of millions of users.",
      implementation:
        t("post-events를 search-indexer(Go)와 ml-features(Java)가 각자 컨슈머 그룹으로 읽고, analytics-events를 analytics-sink(Go)가 읽음", "search-indexer (Go) and ml-features (Java) each read post-events in their own consumer group; analytics-sink (Go) reads analytics-events"),
      status: "partial",
    },
    {
      requirement: "Golang · Python · C++ · Java",
      quote: "Software development experience in one or more general purpose programming languages; Golang, Python, C++, Java",
      implementation:
        t("Go 서비스 5개와 Java 컨슈머 1개. Python은 실험 하네스에만 사용, C++는 없음", "5 Go services and 1 Java consumer. Python only in the experiment harness, no C++"),
      status: "verified",
    },
  ],

  components: [
    {
      id: "kafka",
      name: t("Kafka 클러스터 (Strimzi, KRaft)", "Kafka cluster (Strimzi, KRaft)"),
      role: t("공고의 팀이 맡는 핵심. 실험에서 한 대씩 멈추는 대상임", "The core the posting's team owns. The experiment pauses its brokers one at a time"),
      stack: t("Strimzi 1.3.1 · Kafka 4.3.2 · 컨트롤러 3 + 브로커 3 · RF 3 · min.insync.replicas 2 · 토픽당 6 파티션", "Strimzi 1.3.1 · Kafka 4.3.2 · 3 controllers + 3 brokers · RF 3 · min.insync.replicas 2 · 6 partitions per topic"),
      jd: [
        "“Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!”",
        t("“efficiently storing over a petabyte of live topic data across ~1k brokers” — 로컬에서는 브로커 3대임", "“efficiently storing over a petabyte of live topic data across ~1k brokers” — locally it is 3 brokers"),
      ],
      caveat:
        t("브로커 3대에 RF 3이라 멈춘 브로커가 모든 파티션의 ISR에 들어 있음. 운영에서는 일부 파티션만 해당함", "With 3 brokers and RF 3, the paused broker is in the ISR of every partition. In production it would be in only some"),
    },
    {
      id: "post-service",
      name: "post-service",
      role: t("HTTP 요청마다 post-events에 쓰고, acks=all 응답을 받은 뒤 응답함. produce ack를 레코드마다 CSV로 남김", "Writes to post-events on every HTTP request and responds after the acks=all reply. Logs produce ack per record to CSV"),
      stack: t("Go · franz-go v1.22.4 · ProduceSync · 키 = 게시물 ID · snappy · 메시지 약 1KB", "Go · franz-go v1.22.4 · ProduceSync · key = post ID · snappy · ~1KB messages"),
      jd: [
        t("“the infrastructure … that supports produce and consume requests” — 요청 경로 안에 produce 왕복이 들어가는 플랫폼 사용자", "“the infrastructure … that supports produce and consume requests” — a platform user whose request path includes the produce round trip"),
        "“Golang, Python, C++, Java”",
      ],
      caveat: t("DB가 없음. DB 쓰기와 이벤트 발행 사이의 일관성은 다루지 않음", "No database. Consistency between a database write and the event is not covered"),
    },
    {
      id: "feed-service",
      name: "feed-service",
      role: t("HTTP 요청마다 분석 이벤트 2개를 메모리에 모아 gRPC 배치로 보냄. 응답은 Kafka를 기다리지 않음", "Buffers 2 analytics events per HTTP request in memory and sends them as gRPC batches. The response does not wait for Kafka"),
      stack: t("Go · gRPC · 100ms나 100개마다 배치 · 버퍼 10,000개 · 차면 버리고 셈", "Go · gRPC · batch every 100ms or 100 events · buffer of 10,000 · drops and counts when full"),
      jd: [t("“asynchronous communication of services” — 분석 이벤트 경로의 보내는 쪽", "“asynchronous communication of services” — the sending side of the analytics path")],
      caveat: t("메모리에 묶어 두는 구간에서는 이벤트가 유실될 수 있음. 버리거나 실패한 이벤트는 0건, 큐 길이는 최대 14였음", "Events can be lost while they sit in memory. Dropped or failed events: 0; queue length peaked at 14"),
    },
    {
      id: "event-collector",
      name: "event-collector",
      role: t("gRPC 배치를 받아 analytics-events에 쓰고, Kafka ack를 받은 뒤 응답함", "Receives gRPC batches, writes them to analytics-events and responds after Kafka acknowledges"),
      stack: t("Go · gRPC · franz-go · ProduceSync · 파드 2개", "Go · gRPC · franz-go · ProduceSync · 2 pods"),
      jd: [t("“supports produce and consume requests” — 여러 서비스의 이벤트를 소수의 프로듀서로 모으는 계층", "“supports produce and consume requests” — the layer that funnels many services' events through a few producers")],
      caveat:
        t("배치 하나의 ProduceSync 시간을 배치 안 모든 레코드의 값으로 씀. 레코드마다 실제로 ack를 받은 시점보다 길게 잡힐 수 있음", "One batch's ProduceSync time is recorded for every record in it, which can be longer than when each record was actually acknowledged"),
    },
    {
      id: "search-indexer",
      name: "search-indexer",
      role: t("post-events를 자기 컨슈머 그룹으로 읽고 디코드만 함", "Reads post-events in its own consumer group and only decodes"),
      stack: t("Go · franz-go · 컨슈머 그룹", "Go · franz-go · consumer group"),
      jd: [t("“our biggest users (ML/AI/Search)” — Search 자리의 플랫폼 사용자", "“our biggest users (ML/AI/Search)” — the platform user standing in for Search")],
      caveat: t("실제 색인 작업은 없음. lag는 목표 없이 기록만 했음", "No real indexing. Lag was recorded with no target"),
    },
    {
      id: "ml-features",
      name: "ml-features",
      role: t("post-events를 읽는 Java 컨슈머 그룹. 이 구성의 유일한 JVM 컨슈머임", "A Java consumer group reading post-events. The only JVM consumer in this setup"),
      stack: t("Java · kafka-clients 4.4.0 · 힙 192MiB", "Java · kafka-clients 4.4.0 · 192MiB heap"),
      jd: [t("“our biggest users (ML/AI/Search)” — ML 자리의 플랫폼 사용자", "“our biggest users (ML/AI/Search)” — the platform user standing in for ML"), "“Golang, Python, C++, Java”"],
      caveat: t("실제 피쳐 작업은 없음. lag는 목표 없이 기록만 했음", "No real feature work. Lag was recorded with no target"),
    },
    {
      id: "analytics-sink",
      name: "analytics-sink",
      role: t("analytics-events를 자기 컨슈머 그룹으로 읽고 디코드만 함", "Reads analytics-events in its own consumer group and only decodes"),
      stack: t("Go · franz-go · 컨슈머 그룹", "Go · franz-go · consumer group"),
      jd: [t("“asynchronous communication of services” — 분석 이벤트 경로의 받는 쪽", "“asynchronous communication of services” — the receiving side of the analytics path")],
      caveat: t("웨어하우스 적재는 없음", "No warehouse load"),
    },
    {
      id: "schema-registry",
      name: "Schema Registry",
      role: t("post-events와 analytics-events의 Protobuf 스키마 ID를 내줌. 스키마는 배포 때 저장소의 .proto 파일로 등록함", "Serves the Protobuf schema IDs for post-events and analytics-events. Schemas are registered from the repository's .proto files at deploy time"),
      stack: t("Confluent Schema Registry 8.4.1 · Protobuf · _schemas 토픽", "Confluent Schema Registry 8.4.1 · Protobuf · the _schemas topic"),
      jd: [t("“necessary tooling and automation to efficiently operate the infrastructure” — 레지스트리도 같은 클러스터를 쓰는 플랫폼 사용자임", "“necessary tooling and automation to efficiently operate the infrastructure” — the registry is itself a platform user of the same cluster")],
      caveat: t("호환성 규칙과 스키마 변경은 다루지 않음", "Compatibility rules and schema changes are not covered"),
    },
    {
      id: "background",
      name: t("배경 부하", "Background load"),
      role: t("나머지 서비스 몫의 바닥 부하. 지연 목표에서는 뺌", "A floor of load standing in for every other service. Excluded from the latency targets"),
      stack: t("kafka-producer-perf-test · 1KB × 초당 5,000개 · acks=all", "kafka-producer-perf-test · 1KB × 5,000/s · acks=all"),
      jd: [t("“50+ millions of messages/second” — 실제 브로커당 부하는 노트북에서 만들 수 없어 바닥 부하만 둠", "“50+ millions of messages/second” — a real per-broker load cannot be generated on a laptop, so there is only a floor")],
    },
    {
      id: "k6",
      name: t("k6 로드 제너레이터", "k6 load generator"),
      role: t("post-service와 feed-service에 도착률 고정 부하를 줌. 클러스터 안에서 실행함", "Drives post-service and feed-service at a constant arrival rate. Runs inside the cluster"),
      stack: t("grafana/k6 1.8.3 · constant-arrival-rate · VU 1,700개 미리 할당", "grafana/k6 1.8.3 · constant-arrival-rate · 1,700 VUs pre-allocated"),
      jd: [t("“services supporting hundreds of millions of users” — 사용자 트래픽 자리", "“services supporting hundreds of millions of users” — stands in for user traffic")],
      caveat: t("같은 Docker VM 안에서 실행됨. 요청 1,260,002건 중 빠진 요청은 0건이었음", "Runs inside the same Docker VM. 0 of 1,260,002 requests were dropped"),
    },
    {
      id: "fault",
      name: t("결함 주입기", "Fault injector"),
      role: t("창 4·7·10의 +30초에 브로커 하나의 java 프로세스에 SIGSTOP을 보내고 1초 뒤 SIGCONT를 보냄. 브로커를 하나씩 돌아가며 멈춤", "At +30s in windows 4, 7 and 10, sends SIGSTOP to one broker's java process and SIGCONT 1s later. Each pause hits a different broker"),
      stack: "Python 3 · kubectl exec · SIGSTOP / SIGCONT",
      jd: [t("“maintaining an extremely high availability and reliability bar” — 실험의 독립 변수", "“maintaining an extremely high availability and reliability bar” — the experiment's independent variable")],
      caveat: t("멈춤 시작 시각은 kubectl exec 때문에 약 100ms 오차가 있음. STOP·CONT 시각은 컨테이너 안에서 기록했음", "Pause start times are off by about 100ms because of kubectl exec. STOP and CONT times were recorded inside the container"),
    },
    {
      id: "prometheus",
      name: "Prometheus · Kafka Exporter",
      role: t("Strimzi 브로커 지표, 컨슈머 lag, 서비스 지표를 5초마다 모음", "Collects Strimzi broker metrics, consumer lag and service metrics every 5s"),
      stack: t("Prometheus v3.16.0 · Kafka Exporter · 수집 간격 5초", "Prometheus v3.16.0 · Kafka Exporter · 5s scrape interval"),
      jd: ["“necessary tooling and automation to efficiently operate the infrastructure”"],
      caveat: t("멈춘 브로커는 수집하지 못해 그동안의 브로커 지표가 비어 있음", "A paused broker cannot be scraped, so its metrics are missing for that time"),
    },
    {
      id: "canary",
      name: t("VM 멈춤 canary", "VM-pause canary"),
      role: t("아무 일도 하지 않는 프로세스가 얼마나 늦게 깨어나는지 기록함. 결함과 VM의 흔들림을 구분하는 데 씀", "Records how late an idle process wakes up. Used to tell the injected fault from the VM's own jitter"),
      stack: t("Go · 당근 실험의 canary를 가져옴", "Go · the canary from the Karrot experiment"),
      jd: [t("“extremely high availability and reliability bar” — 측정값이 시스템의 것인지 환경의 것인지 가르는 도구", "“extremely high availability and reliability bar” — a tool that tells whether a measurement belongs to the system or to the environment")],
      caveat: t("모든 창에서 5ms 이상 늦게 깨어난 적이 있음(창마다 6–19번, 최대 40.8ms)", "Woke 5ms or more late in every window (6–19 times per window, up to 40.8ms)"),
    },
    {
      id: "env",
      name: t("측정 환경 (Apple M4 Pro → Docker VM)", "Measurement environment (Apple M4 Pro → Docker VM)"),
      role: t("브로커, 컨트롤러, 서비스, k6가 모두 이 VM 하나를 나눠 씀", "Brokers, controllers, services and k6 all share this one VM"),
      stack: t("Apple M4 Pro · 메모리 24GiB · Docker Desktop VM 12 vCPU / 11.67GiB · kind 노드 1개", "Apple M4 Pro · 24GiB memory · Docker Desktop VM 12 vCPU / 11.67GiB · 1 kind node"),
      jd: [t("“across ~1k brokers” — 운영은 브로커마다 기계와 디스크가 따로 있음. 데모는 그 반대임", "“across ~1k brokers” — in production every broker has its own machine and disk. The demo is the opposite")],
      caveat: t("결함 없는 창 1–3에서부터 P1·P2를 넘었음", "P1 and P2 were already exceeded in no-fault windows 1–3"),
    },
  ],

  scenarios: [
    {
      id: "baseline",
      label: t("결함 없는 창", "No-fault windows"),
      nodes: [
        ...pathNodes(t, "b", "critical"),
        { id: "b-bg", componentId: "background", label: t("배경 부하", "Background load"), sublabel: t("1KB × 초당 5,000개", "1KB × 5,000/s"), kind: "client", position: { x: 900, y: -110 } },
        { id: "b-sr", componentId: "schema-registry", label: "Schema Registry", sublabel: "Protobuf · _schemas", kind: "store", position: { x: 900, y: 360 } },
      ],
      edges: [
        ...pathEdges(t, "b"),
        { id: "b-bg-kafka", source: "b-bg", target: "b-kafka", label: "background · acks=all", emphasis: "flow", sourceHandle: "sb", targetHandle: "tt" },
        { id: "b-kafka-sr", source: "b-kafka", target: "b-sr", label: "_schemas", emphasis: "observe", sourceHandle: "sb", targetHandle: "tt" },
      ],
      result: {
        title: t("결함 없는 창 1 / 2 / 3", "No-fault windows 1 / 2 / 3"),
        rows: [
          { metric: "P1 · post-service produce ack p95", value: "7.8 / 13.3 / 10.7 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "P2 · post-service produce ack p99", value: "24.9 / 56.6 / 34.7 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "P1 · event-collector produce ack p95", value: "8.1 / 10.8 / 10.4 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "P2 · event-collector produce ack p99", value: "14.6 / 25.8 / 20.4 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: t("P3 · produce 실패", "P3 · produce failures"), value: t("0건", "0"), threshold: t("0건", "0"), verdict: "pass" },
          { metric: "post-service produce ack p50", value: "0.7 / 0.8 / 0.8 ms", verdict: "record" },
          { metric: t("canary가 5ms 이상 늦게 깨어난 횟수", "Canary wake-ups 5ms or more late"), value: t("9 / 19 / 12번 · 최대 21.5 ms", "9 / 19 / 12 · up to 21.5 ms"), verdict: "record" },
        ],
      },
    },
    {
      id: "broker-pause",
      label: t("브로커 1초 멈춤", "Broker paused 1s"),
      nodes: [
        ...pathNodes(t, "f", "faulted"),
        { id: "f-fault", componentId: "fault", label: t("결함 주입", "Fault injection"), sublabel: t("SIGSTOP → 1초 → SIGCONT", "SIGSTOP → 1s → SIGCONT"), kind: "fault", position: { x: 900, y: -110 } },
        { id: "f-prom", componentId: "prometheus", label: "Prometheus", sublabel: t("수집 5초 · Kafka Exporter", "5s scrape · Kafka Exporter"), kind: "monitor", position: { x: 900, y: 360 } },
        { id: "f-env", componentId: "env", label: "Docker Desktop VM", sublabel: "12 vCPU · 11.67 GiB", kind: "env", emphasis: "bottleneck", position: { x: 0, y: 420 } },
        { id: "f-canary", componentId: "canary", label: t("VM 멈춤 canary", "VM-pause canary"), sublabel: t("늦게 깨어난 횟수 · 최대 지연", "late wake-ups · longest delay"), kind: "observer", position: { x: 300, y: 420 } },
      ],
      edges: [
        ...pathEdges(t, "f"),
        { id: "f-fault-kafka", source: "f-fault", target: "f-kafka", label: t("창 4·7·10 · 브로커 1대씩", "windows 4·7·10 · one broker each"), emphasis: "fault", animated: true, sourceHandle: "sb", targetHandle: "tt" },
        { id: "f-kafka-prom", source: "f-kafka", target: "f-prom", label: t("브로커 지표 · lag", "broker metrics · lag"), emphasis: "observe", sourceHandle: "sb", targetHandle: "tt" },
        { id: "f-canary-env", source: "f-canary", target: "f-env", label: "wake-up", emphasis: "observe", sourceHandle: "sl", targetHandle: "tr" },
      ],
      result: {
        title: t("멈춤 창 4 / 7 / 10 (broker-0 · 1 · 2, 1,007–1,012ms)", "Pause windows 4 / 7 / 10 (broker-0 · 1 · 2, 1,007–1,012ms)"),
        rows: [
          { metric: "P2 · post-service produce ack p99", value: "430.2 / 439.1 / 423.0 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "P1 · post-service produce ack p95", value: "13.8 / 13.7 / 13.9 ms", threshold: "≤ 3 ms", verdict: "fail" },
          { metric: "post-service produce ack max", value: "1,019.7 / 1,029.4 / 1,011.5 ms", verdict: "record" },
          { metric: "P2 · event-collector produce ack p99", value: "25.8 / 17.6 / 18.8 ms", threshold: "≤ 5 ms", verdict: "fail" },
          { metric: "event-collector produce ack max", value: "1,010.8 / 938.7 / 955.6 ms", verdict: "record" },
          { metric: t("P3 · produce 실패", "P3 · produce failures"), value: t("0건", "0"), threshold: t("0건", "0"), verdict: "pass" },
          { metric: "API post p99 (k6)", value: "441.2 / 537.1 / 446.9 ms", verdict: "record" },
          { metric: t("ISR shrink·expand · under-replicated 파티션", "ISR shrinks and expands · under-replicated partitions"), value: t("0번 · 0", "0 · 0"), verdict: "record" },
        ],
      },
    },
  ],

  open: [
    {
      kind: "bullets",
      items: [
        t("공고 수치(50M+ msg/s · 100GB/s · 1PB+ · ~1k 브로커)는 재현하지 않았음", "The posting's numbers (50M+ msg/s · 100GB/s · 1PB+ · ~1k brokers) are not reproduced"),
        t("브로커 3대에 RF 3이라 멈춘 브로커가 모든 파티션의 ISR에 들어 있음. 운영에서는 일부 파티션만 해당함", "With 3 brokers and RF 3, the paused broker is in the ISR of every partition. In production it would be in only some"),
        t("결함 없는 창에서도 P1·P2를 넘었음. 모든 컴포넌트와 k6가 Docker VM 하나(12 vCPU, 11.67GiB)를 나눠 씀", "P1 and P2 were exceeded even in no-fault windows. Every component and k6 share one Docker VM (12 vCPU, 11.67GiB)"),
        t("CDC(Debezium) · Kafka 기반 큐(Kafqueue) · 클러스터 간 복제 · 여러 리전 · managed 부분은 재현하지 않았음", "Not reproduced: CDC (Debezium) · Kafka-based queues (Kafqueue) · cross-cluster replication · multiple regions · the managed part"),
      ],
    },
    {
      kind: "bullets",
      items: [
        t("브로커 아래의 디스크·네트워크·컨트롤러가 나빠질 때와, 플랫폼 사용자 하나가 이상하게 동작할 때는 아직 실험하지 않았음", "Not tested yet: the disk, network or controller under a broker degrading, and one platform user misbehaving"),
        t("멈춤 길이 10초·30초와 CPU 부족 결함은 후보로 남아 있음", "Pauses of 10s and 30s, and a CPU-starvation fault, remain as candidates"),
        t("회고는 아직 쓰지 않았음", "The retro is not written yet"),
      ],
    },
  ],
}));
