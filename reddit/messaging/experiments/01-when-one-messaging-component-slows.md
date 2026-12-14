# 01 — 브로커 한 대가 느려져도 프로듀서는 영향을 받지 않는가?

- 제목은 실험 A의 질문(2026-12-09). 이전 가제는 에이전트가 예측 칸(4번 항목)에서 옮긴 "메시지 컴포넌트 하나(브로커, 프로듀서, 혹은 컨슈머)가 순간 지연되었을 때 어떻게 장애로 전파되지 않고 견디는가?"였음
- 조사할 질문(2번 항목)으로는 "1번의 가정에 필요한 것들"을 적음
- 사용자 기록은 내용을 그대로 두고 개조식으로 다듬음(2026-12-07 사용자 요청). 2026-12-06 입력의 원래 문장은 커밋 `da8eea0`에 있음
- 제목과 "예측 (2026-12-09)"의 예상 방향 문장은 뜻을 그대로 두고 표현만 다듬음(2026-12-14 사용자 요청, 실행 뒤). 원래 문장은 커밋 `bfdc73a`에 있음

## Posting facts used

[`jd.md`](../jd.md)에서 인용:

> Our messaging layer receives 50+ millions of messages/second serving 100GB/s of network traffic. We do this while efficiently storing over a petabyte of live topic data across ~1k brokers. As a senior engineer, you will partner closely with your team and our biggest users (ML/AI/Search) to build technical solutions that can scale to Reddit’s product growth. You’ll do this while maintaining an extremely high availability and reliability bar to ensure that Reddit’s users continue to get a great experience across our entire product portfolio.

> - Refine and maintain our messaging infrastructure to support the asynchronous communication of services supporting hundreds of millions of users.
> - Own the infrastructure (managed and self-hosted) that supports produce and consume requests along with the necessary tooling and automation to efficiently operate the infrastructure.

> - Software development experience in one or more general purpose programming languages; Golang, Python, C++, Java
> - Experience working closely with technologies like Kafka, and Kubernetes. Strimzi is a huge plus!

공고에 없는 것:

- 지연 목표(보내는 서비스의 API 기준인지, produce ack 기준인지, end-to-end 기준인지도 없음)
- 메시지 크기
- 가용성·내구성 수치와 각각의 측정 창
- 어떤 서비스가 무엇을 보내는지, ML/AI/Search가 받은 데이터로 무엇을 하는지
- "100GB/s of network traffic"이 복제와 컨슈머 읽기까지 센 값인지, 프로듀서 송신만 센 값인지
- 어느 부분이 managed이고 어느 부분이 self-hosted인지

## My assumptions

- 지연 목표, 메시지 크기, 가용성 수치가 없음 → 대략적으로 정해야 함
- 메시지를 어떻게 처리하는지, 데이터 처리 메시지 토폴로지도 정해야 함

### 지연 목표 (2026-12-09)

- 지연 목표를 p99, p95로 잡음. 50ms, 100ms가 적절한지 질문
- 에이전트 피드백
  - p95는 p99보다 클 수 없으므로 p95 50ms, p99 100ms로 읽음
  - 어느 지연인지 빠짐: post-service API 응답 시간, produce ack 시간, 컨슈머가 받기까지(end-to-end) 중 무엇인지에 따라 같은 숫자의 뜻이 다름. 컨슈머(search-indexer, ml-features)는 요청 지연이 아니라 lag로 보므로 목표가 따로 필요함. feed-service는 Kafka를 기다리지 않아 분석 이벤트 경로는 전달 지연과 유실로 봐야 함
  - 값: API SLO로는 흔한 형태임([Google SRE 책](https://sre.google/sre-book/service-level-objectives/) 예시 "99% (averaged over 1 minute) of Get RPC calls will complete in less than 100 ms"). Kafka 기준으로는 느슨함: [Confluent 벤치마크](https://www.confluent.io/blog/kafka-fastest-messaging-system/)(브로커 3대, acks=all, min.insync.replicas=2)에서 end-to-end p99가 200MB/s 부하에 5ms였음. Reddit이 적은 100–200ms는 Kafka 트랜잭션 발행 한 번의 시간임([G](../architecture.md#6-sources)). 이 값으로는 중간 정도로 나빠져도 통과할 수 있음
  - 노트북: 당근 실험에서 2,000 rps에도 Docker VM이 10–103ms 동안 아무것도 실행하지 않는 순간이 있었고, 이번 구성은 JVM이 더 많음 → 결함 없는 기준선을 먼저 재고 값을 확정하자고 제안함
  - 측정 창: 실행 전체로 계산한 p99는 짧은 결함을 숨길 수 있음. 10분 실행에 결함이 10초면 결함 구간은 1.7%이고, 느려진 요청이 전체의 1% 미만이면 전체 p99는 변하지 않음 → 당근 실험처럼 창 단위로 계산하고, 실패나 시간 초과로 끝난 요청을 넣을지 정해야 함
- produce ack로 보는 것이 맞다고 봄. 이유: 대상이 브로커이니 브로커 입장의 지표가 맞고, API는 그 앞단이며, 컨슈머까지 하기에는 너무 광범위해 보임
- 에이전트 피드백
  - 맞는 부분: 공고상 팀이 맡는 것은 "produce and consume requests"를 받치는 인프라이고, API 응답 시간에는 post-service의 HTTP 처리가 섞임 → 목표를 produce ack에 두는 것은 플랫폼 팀의 기준과 맞음
  - 깨지는 부분: 브로커 쪽에서 재면 이번 결함이 거의 보이지 않음. 브로커의 produce 지연 지표(`kafka.network:type=RequestMetrics,name=TotalTimeMs,request=Produce`)는 브로커가 요청을 소켓에서 다 읽은 뒤부터 시간을 잼([`SocketServer.processCompletedReceives`](https://github.com/apache/kafka/blob/trunk/core/src/main/scala/kafka/network/SocketServer.scala)). SIGSTOP 동안 요청은 커널 버퍼에서 기다리고, 브로커는 그 요청을 읽지도 시간을 재지도 못하며, Prometheus도 그 브로커의 지표를 가져가지 못함 → 같은 produce ack라도 프로듀서 쪽에서 보낸 시점부터 ack를 받은 시점까지를 재야 함. 이것이 실험 A의 정의(플랫폼 사용자 쪽 지표)와도 맞고, 브로커 쪽 지표는 실험 B에서 봄
  - 컨슈머를 빼면 A의 답은 "프로듀서가 받는 영향"으로 좁혀짐. 실험 하나에 질문 하나라는 원칙과는 맞음
  - 제안: 목표는 acks=all을 기다리는 두 프로듀서(post-service, event-collector)의 produce ack에 두고 배경 부하는 뺌. k6가 어차피 재는 API 응답 시간과 Kafka Exporter가 어차피 모으는 컨슈머 lag는 목표 없이 기록만 함
- 3번 항목(측정 창, 실패한 요청을 넣을지)에 대해: 넣고, 실패한 요청은 제거하기로 함. 이유: 실패한 요청의 시간은 들쭉날쭉해 평균을 흐릴 것으로 봄
- 에이전트 피드백
  - "넣고"는 창 단위로 계산하는 것으로 읽음. 창 길이는 3단계 설정 값으로 정함
  - 맞는 부분: 실패 요청의 시간을 섞으면 지연 계산이 왜곡됨. [SRE 책](https://sre.google/sre-book/monitoring-distributed-systems/)도 빠르게 끝나는 HTTP 500을 예로 "factoring 500s into your overall latency might result in misleading calculations"라고 함. 평균이 아니라 백분위수를 보지만, 빨리 끝난 실패는 p99를 낮추고 시간 초과로 끝난 실패는 높이므로 이 걱정은 백분위수에도 해당함
  - 깨지는 부분 1: 같은 글이 바로 이어서 "a slow error is even worse than a fast error! Therefore, it's important to track error latency, as opposed to just filtering out errors."라고 함. 빼기만 하면 결함이 가려짐. 극단적으로 멈춘 동안의 요청이 모두 실패하면 성공한 요청만의 p99는 깨끗하게 나옴 → 창마다 실패 수(또는 비율)와 실패까지 걸린 시간을 따로 세고, 실패 수에도 기준이 필요함. 비어 있던 가용성 가정이 여기에 해당함. 당근 실험은 거절 응답을 p99.9에 넣었고(P1), 거절률에도 기준을 따로 뒀음(P2)
  - 깨지는 부분 2: produce가 실패로 끝날지 느린 성공으로 끝날지는 프로듀서의 시간 제한과 재시도 설정이 정함. 시간 제한이 짧을수록 느린 요청이 실패로 바뀌어 지연 계산에서 빠지므로, 설정만 바꿔도 지연 목표를 통과할 수 있음 → 이 설정들을 3단계 설정 값 목록에 넣음
- 제안대로 진행하기로 함: 목표는 post-service와 event-collector의 produce ack에 두고 프로듀서 쪽에서 잼. 배경 부하는 뺌. API 응답 시간과 컨슈머 lag는 목표 없이 기록만 함. 실패 수와 실패까지 걸린 시간은 창마다 따로 세고, 실패 수의 기준은 3단계에서 정함
- 목표를 더 타이트하게 잡음: e2e에서 5ms라고 했으니 p99 5ms, p95 3ms. 환경이 다르니 일단 이 목표대로 하면서 값이 나오는 것을 봄
- 에이전트 피드백
  - 맞는 부분: produce ack는 e2e(프로듀서 → 브로커 → 컨슈머)의 앞부분이라, e2e p99를 produce ack의 상한으로 빌려 오는 방향은 맞음. 환경이 다르니 값을 보고 조정한다는 것도 맞음
  - 깨지는 부분 1: 그 5ms는 조건이 붙은 값임. 브로커 전용 머신 3대(i3en.2xlarge, 8 vCPU, NVMe SSD), 1KB 메시지 초당 20만 개, fsync 끔, 그리고 지연 테스트용으로 프로듀서가 메시지를 최대 1ms만 모으게 한 설정("batch messages up to a maximum of 1 ms only (versus the 10 ms we used for throughput tests)"). franz-go는 v1.20.0부터 기본으로 10ms까지 모음([`config.go`](https://github.com/twmb/franz-go/blob/master/pkg/kgo/config.go)의 `linger`). 현재 버전은 `ProduceSync`로 보내면 기다리지 않고 바로 보내지만, 비동기 `Produce`는 이 시간을 기다림 → 모으는 시간과 보내는 방식을 3단계 설정 값 목록에 넣음
  - 깨지는 부분 2: 결함이 없어도 5ms를 넘을 수 있음. 당근 실험에서 2,000 rps에도 Docker VM이 10–103ms 동안 아무것도 실행하지 않는 순간이 있었고, 이번 구성은 JVM이 더 많음. 결함 없는 창이 이미 5ms를 넘으면, 결함 창이 5ms를 넘어도 결함 때문인지 알 수 없음 → 카오스 엔지니어링도 정상 상태를 측정 가능한 값으로 먼저 정의하는 데서 시작함([Principles of Chaos Engineering](https://principlesofchaos.org/): "Start by defining 'steady state' as some measurable output of a system that indicates normal behavior"). 같은 실행 안에 결함 없는 창을 두고 결함 창과 비교해야 함. 일정은 3단계에서 정함

## My design (before feedback)

- 토폴로지 지식이 없어 설계는 에이전트와 논의하며 정하기로 함
- 지금 떠올린 구조: 애플리케이션 서버(Go, Python, C++, Java)가 API로 트래픽을 받고, 뒷단 메시징 시스템으로 비동기 이벤트를 보냄
- (2026-12-07) 이런 아키텍처에 익숙해질 때까지 전체 토폴로지는 에이전트가 실제 환경에 가깝게 먼저 제안하고 함께 고도화함. 익숙해지면 직접 제안함

### 토폴로지 v1 (2026-12-07)

- 에이전트 제안(공개 자료 기반, 출처는 확정 후 `architecture.md`에 정리)
  - Kafka: kind 위 Strimzi, KRaft, Kafka 4.x, 컨트롤러 3 + 브로커 3, RF=3, min.insync.replicas=2, acks=all
  - 생산: post-service(Go, franz-go로 직접 전송), 배경 부하(kafka-producer-perf-test, 나머지 서비스 몫)
  - 소비: search-indexer(Go 컨슈머 그룹), ml-features(Java 컨슈머 그룹)
  - 관측: Prometheus(Strimzi 브로커 지표, Kafka Exporter 컨슈머 lag, 서비스 지표), VM 멈춤 canary
  - v1에서 뺀 것: 이벤트 콜렉터 경로, CDC, Flink, Schema Registry, 클러스터 간 복제, 여러 클러스터와 리전
- post-service는 produce ack를 기다리지 않아야 할 것으로 봄. 이유: 클라이언트에게 레이턴시가 중요하고, 이런 이벤트 발송은 대부분 사이드이펙트 성임. 아니라면 피드백 요청
- 에이전트 피드백: 분석·텔레메트리 이벤트에는 맞음(Reddit 이벤트 라이브러리도 로컬 큐에 넣기만 함). 다만 이 플랫폼에는 메시지가 곧 할 일이거나 상태인 경우(게시물·댓글 답글 알림을 Kafka 이벤트로 시작하는 알림 파이프라인과 그 큐인 Kafqueue, CDC)도 있고, post-service 이벤트도 search-indexer와 ml-features의 입력이라 순수한 사이드이펙트가 아님. 기다리지 않으면 API 성공 응답이 Kafka 저장을 뜻하지 않으므로 유실 허용 정도를 다시 정해야 함
- 이벤트 콜렉터 경로를 넣기로 함. 어디에 들어가는지 질문
- 에이전트 답: 서비스와 Kafka 사이의 별도 계층(파드 여러 개 + gRPC Service). feed-service(Go)가 이벤트를 묶어 콜렉터로 보내고, 콜렉터가 analytics-events 토픽에 씀. analytics-sink(Go 컨슈머 그룹)가 읽음
- Docker VM 메모리를 12GiB로 올리기로 함 → 반영함(실측 11.67GiB)
- 질문: 콜렉터 경로, CDC, Flink, Schema Registry, 클러스터 간 복제, 여러 클러스터와 리전을 왜 뺐는지. 복잡해서인지, 노트북 한계인지
- 에이전트 답: 구성 요소마다 다름. 기준은 A·B·C의 답에 영향을 주는지, 12GiB 안에 들어가는지, 같은 VM에서 JVM이 늘 때 생기는 측정 잡음. 콜렉터는 생산 경로를 하나로 시작하려고 뺐고(노트북 한계 아님), 클러스터 간 복제는 두 번째 클러스터가 필요해 메모리 한계, 여러 리전은 한 기계에서 재현 불가
- ack all을 기다리는 쪽으로 함. 에이전트가 말한 시나리오대로 post-service 이벤트가 비즈니스를 수행한다고 봄
- 에이전트 피드백: API 성공 응답은 그 순간 ISR에 든 복제본 전부(최소 2개)가 기록했다는 뜻이 됨. 다만 API 응답이 오류나 시간 초과로 끝나 호출자가 다시 요청하면 같은 이벤트가 두 번 기록될 수 있어(최소 한 번 전달), search-indexer와 ml-features가 중복을 견뎌야 함. 실제 서비스라면 DB 쓰기와 이벤트 발행 사이의 일관성 문제도 있지만, 데모의 post-service에는 DB가 없어 다루지 않음
- 콜렉터는 Kafka ack를 받은 뒤 응답하기로 함. 이유: 신뢰가 높음
- 에이전트 피드백: 콜렉터 구간의 유실 틈은 닫힘. 하지만 feed-service가 메모리에 묶어 두는 구간이 그대로 남아, 분석 이벤트 경로 전체의 신뢰도는 그 구간이 정함 → 내구성 가정을 post-events와 analytics-events로 나눠 정해야 함
- Schema Registry도 넣기로 함
- 에이전트 답: Confluent Schema Registry(Reddit Debezium 글이 Confluent 문서로 링크). post-events와 analytics-events에 Protobuf로 적용하고, 스키마는 저장소의 `.proto` 파일로 배포 때 등록함. 레지스트리도 `_schemas` 토픽을 쓰는 플랫폼 사용자가 됨
- 토폴로지 v1 확정 → [`architecture.md`](../architecture.md)

## Prediction

- 당근 실험과 비슷하게, 메시지 컴포넌트 하나(브로커, 프로듀서, 혹은 컨슈머)가 순간 지연되었을 때 대규모 트래픽 처리에서 장애로 전파되지 않고 잘 견디는 시스템을 어떻게 만드는지 알아봐야 함
- 지표: 창 단위 produce ack p95/p99(목표 p95 3ms, p99 5ms)와 창별 실패 수(2026-12-09, My assumptions의 지연 목표 참고)
- 예상 값이나 방향, 메커니즘: 아래 "예측 (2026-12-09)"

### 실험 유형 정하기 (2026-12-07)

- 질문: 느리게 만들 컴포넌트를 핵심 컴포넌트(그 팀이 주로 일하게 되는 코드베이스)로 할지, 핵심 컴포넌트가 의존하는 컴포넌트로 할지, 둘 다 할지. 보통 어떤 사고 실험을 하는지, 각각 목적이 다른지
- 에이전트 답: 이 공고에서 핵심은 Kafka 클러스터(브로커와 이를 운영하는 Strimzi, Kubernetes, 도구)이고, 프로듀서와 컨슈머는 핵심의 의존 대상이 아니라 핵심을 쓰는 플랫폼 사용자임. 실험을 아래 세 유형으로 나눔

| 유형 | 느리게 하는 것 | 관찰할 지표 | 답하려는 질문 |
| --- | --- | --- | --- |
| A. 핵심이 나빠짐 | 브로커 1대 | 플랫폼 사용자 쪽 지표(보내는 서비스의 API 지연, 컨슈머 lag) | 플랫폼 일부가 나빠질 때 플랫폼 사용자가 받는 영향 |
| B. 핵심의 의존 대상이 나빠짐 | 브로커 아래의 디스크, 네트워크, 컨트롤러 | 브로커의 produce·fetch 응답 시간 | 아래에서 온 문제를 핵심이 어디까지 흡수하는지 |
| C. 플랫폼 사용자 하나가 이상하게 동작함 | 컨슈머 하나(느려짐, 밀린 데이터를 한꺼번에 읽음) 또는 프로듀서 하나(느려짐, 평소보다 많이 보냄) | 플랫폼과 다른 플랫폼 사용자 | 한 플랫폼 사용자의 문제가 다른 플랫폼 사용자에게 미치는지 |

- 질문: C의 경우 할 수 있는 일이 있는지. 플랫폼 사용자 하나가 이상하다고 다른 플랫폼 사용자에게 영향이 가게 설계하는 것 자체가 문제가 아닌지, C를 고려해야 하는 상황을 만들지 않는 것이 이상적인지
- 에이전트 답: 할 수 있는 일이 있고, C는 플랫폼 팀이 가장 직접 책임지는 실패임. 다만 플랫폼 사용자가 이상해지는 것 자체는 막을 수 없고, 완전한 격리는 공유를 포기하는 것이며, 격리가 되는지는 C를 직접 일으켜 봐야 앎. 방향으로 사용량 상한, 자원 분리, 이상 동작의 빠른 탐지와 대응을 들었고, Kafka의 구체적인 수단은 알려 주지 않음
- 결정: A, B, C 모두 얻을 점이 있어 보여 셋 다 진행함
- 순서: 에이전트가 권한 B → A → C 대신 A → B → C로 함
- AGENTS.md는 실험 하나에 질문 하나와 실패 시나리오 하나를 두므로, 세 유형은 토폴로지를 함께 쓰는 실험 세 개가 됨. 이 파일이 실험 A이고, B와 C는 시작할 때 `02-`, `03-` 파일로 만듦

### 브로커를 느리게 하는 방식 (2026-12-09)

- 질문: 브로커를 느리게 만드는 방식에는 무엇이 있는지. 브로커 쪽은 잘 모름. 외부에서 브로커 컨테이너에 timeout 보내기, pause, 어플리케이션 자체 랙 같은 것인지. 브로커가 느려질 수 있는 상황은 무엇인지
- 에이전트 답
  - 브로커는 JVM 프로세스 하나로, 프로듀서가 보낸 메시지를 디스크의 로그에 붙이고, 복제본을 가진 다른 브로커가 가져가게 하고, 컨슈머의 읽기 요청에 답함. 이 중 어디든 느려질 수 있음
  - timeout은 보내는 것이 아니라, 답이 제한 시간 안에 오지 않을 때 클라이언트가 겪는 결과임. 바깥에서 할 수 있는 것은 프로세스를 멈추거나(pause) 브로커의 패킷을 늦추거나 버리는 것(tc netem). 패킷을 건드리면 브로커끼리의 복제 통신까지 포함해 그 브로커의 모든 통신에 걸리므로 네트워크 결함(B)이 됨. 브로커 코드를 고치지 않고 바깥에서 주입하는 방향은 카오스 엔지니어링의 일반적인 방식과 같음
  - pause는 실제로는 긴 GC 멈춤(stop-the-world)이나 VM 순간 정지에 해당함. kind에서 `docker pause`는 노드 컨테이너 전체(모든 파드)를 멈추므로, 브로커 하나만 멈추려면 그 브로커의 java 프로세스에 SIGSTOP/SIGCONT를 보내거나 컨테이너의 cgroup을 얼려야 함. Strimzi 생존 검사([`kafka_liveness.sh`](https://github.com/strimzi/strimzi-kafka-operator/blob/main/docker-images/kafka-based/kafka/scripts/kafka_liveness.sh))는 java 프로세스가 있는지만 보므로 SIGSTOP은 실제 GC 멈춤처럼 통과함. cgroup을 얼리면 검사도 실패하고, 기본값(5초 제한, 10초 간격, 3회 실패)이면 20–30초 뒤 재시작될 수 있음
  - 어플리케이션 자체 랙: JVM 브로커에서 가장 흔한 원인은 GC임. [Kafka 문서](https://github.com/apache/kafka/blob/trunk/docs/operations/java-version.md)의 LinkedIn 사례(브로커 60대, 초당 80만 메시지 유입)가 "90% GC pause time of about 21ms"로, 평소에도 20ms 안팎의 멈춤은 흔하고 문제는 이것이 초 단위로 길어질 때임. 그 밖에 CPU 부족(CPU limit 스로틀링, 같은 노드의 다른 파드, TLS 같은 요청당 비용)과 요청 처리 스레드 포화가 있음
  - 원인 위치별 분류: 브로커 프로세스(긴 GC, VM 정지, CPU 부족, 재시작) → A. 브로커 아래의 디스크(클라우드 디스크의 IOPS·처리량 상한), 네트워크, 컨트롤러 → B. 플랫폼 사용자 하나의 요청 폭주나 오래된 데이터 일괄 읽기 → C. 재시작은 느려지는 것이 아니라 잠시 사라지는 것이라 A의 변형으로 봄
  - 추천: A는 브로커 하나의 java 프로세스를 SIGSTOP으로 N초 멈추는 방식. 이유: 제목의 순간 지연에 맞고, 실제 원인(긴 GC)에 대응하고, 길이를 정확히 제어할 수 있고, Kubernetes 생존 검사에도 실제 GC 멈춤과 같게 보임. CPU 부족은 "느리지만 살아 있는" 더 현실적인 형태지만, 12 vCPU를 모든 컴포넌트가 나눠 쓰는 VM에서는 정도를 맞추기 어려워 다음 실험 후보로 둠. 멈추는 길이와 횟수는 3단계 설정 값으로 정함
- 결정: SIGSTOP으로 함

### 예측 (2026-12-09)

- 예상 값이나 방향: 프로듀서는 영향을 받지 않아야 함. 영향이 있다면 produce 지연이나 API 응답 시간 증가로 나타날 것으로 봄
- 메커니즘: 처리가 늦어지면 프로듀스할 때 큐잉이 생기고, API 쪽에서도 프로듀스를 동기적으로 한다면 응답 시간 지연이 생길 수 있음
- 멈춰 둘 길이는 5ms인지 질문
- 에이전트 답: 5ms는 너무 짧음. 정상 브로커의 GC 멈춤(Kafka 문서의 LinkedIn 사례에서 90%가 약 21ms)보다 짧고, 이 노트북의 VM 멈춤(당근 실험에서 10–103ms)보다도 짧아 결함과 평소 흔들림을 구분할 수 없음. 1초를 추천함(정상 GC의 약 50배, VM 멈춤 최댓값의 약 10배). 다른 후보와 함께 3단계 표에서 확정함
- 질문: 실험 전에 질문이 너무 많은데 지금까지 질의응답을 총 몇 번 했는지
- 에이전트 답: 이 실험만 16번(2026-12-06 첫 입력부터, 대화창 선택 2번 포함). 실험 방향 6, 기록 방식 3, 토폴로지 세부 2, 결함·지표·목표 3, 1단계 입력 2. 답마다 질문을 여러 개 열고 피드백 안에서 하위 질문을 새로 만든 에이전트 쪽 원인이 큼 → 남은 결정은 AGENTS.md가 요구하는 두 번(반례를 보고 고칠지, 3단계 표 승인)으로 줄이고, 3단계는 추천값을 채운 표 하나로 한 번에 받기로 함
- 앞으로 질문 왕복을 최대 4번으로 제한하자고 함. 이유: 진행이 너무 느림. 객관적 이견이 있는지 질문
- 에이전트 답: 막을 근거는 없음. AGENTS.md가 실행 전에 요구하는 최소 왕복이 3번(1단계 입력, 2단계 수정, 3단계 승인)이라 1번이 남음. 조건 두 가지를 붙임. 하나, 에이전트가 결정을 요청하는 왕복만 세고 사용자가 배우려고 묻는 질문은 세지 않음(학습 질문을 아끼게 되면 AGENTS.md의 목적과 부딪힘). 둘, 4번을 넘기면 남은 결정은 에이전트 추천값으로 정하고 표시함. 예측만은 결과를 보기 전에 사용자가 적어야 의미가 있어 기본값으로 대신하지 않음 → AGENTS.md "Question rounds"에 반영

## Counterexample → revision

### 반례 1 (2026-12-09)

- 상황: 브로커 하나(B1)를 SIGSTOP으로 1초 멈춤. 부하는 고르게 들어오고 창은 1분이라고 가정함
- 브로커 3대에 RF 3이면 B1은 모든 파티션의 복제본을 갖고 있고, 모든 파티션의 ISR에 들어 있음
- acks=all에서 리더는 ISR 전원이 기록할 때까지 기다린 뒤 응답함([Kafka 문서](https://github.com/apache/kafka/blob/trunk/clients/src/main/java/org/apache/kafka/clients/producer/ProducerConfig.java): "the leader will wait for the full set of in-sync replicas to acknowledge the record")
- → B1이 리더인 파티션(약 1/3)뿐 아니라, 멀쩡한 B2·B3가 리더인 파티션(약 2/3)의 produce도 멈춘 B1을 기다림. 멈춘 1초 동안 보낸 기록은 모두 B1이 돌아오거나 ISR에서 빠질 때까지 ack를 받지 못함
- 숫자: 1분 창에서 1초는 기록의 1.7%. 이 기록들이 0–1초씩 더 기다리므로 그 창의 p99는 약 400ms(목표 5ms의 80배)이고, p95는 평소 값에 머묾. post-service는 ack를 기다린 뒤 응답하므로 API 응답 시간도 함께 늘어남
- 예측과 다른 점: "영향 없음"이 깨짐. 큐잉은 생기지만, 멈춘 브로커와 직접 통신하지 않는 요청까지 기다리게 만드는 원인은 처리 지연이 아니라 다른 브로커의 복제 대기임
- 운영 환경과의 차이: 브로커가 수백 대면 브로커 하나는 일부 파티션의 ISR에만 들어 있어 영향 범위가 좁음. 이 구성(3대, RF 3)에서는 모든 파티션이 영향을 받음([`architecture.md`](../architecture.md) §3)
- 수정: 없음. 예측과 설계를 그대로 두고 실험하기로 함(2026-12-09)

## Scope

에이전트 제안을 사용자가 그대로 승인함(2026-12-09, "제안대로 진행"). 한 번에 승인할 수 있게 모든 값에 추천값을 채웠음

바꿀 파일(모두 새 파일, `reddit/messaging/` 기준):

| 파일 | 내용 |
| --- | --- |
| `proto/events.proto` | `PostEvent`, `AnalyticsEvent` 스키마. 배포 때 Schema Registry에 등록 |
| `src/go/cmd/post-service/` | HTTP 요청마다 `post-events`에 `ProduceSync`(acks=all) 후 응답. 레코드마다 ack 지연과 성공 여부를 CSV로 남김 |
| `src/go/cmd/feed-service/` | HTTP 요청마다 분석 이벤트를 메모리에 모아 gRPC 배치로 보냄(응답은 기다리지 않음). 버퍼가 차면 버리고 버린 수를 남김 |
| `src/go/cmd/event-collector/` | gRPC 배치를 받아 `analytics-events`에 `ProduceSync` 후 응답. 배치마다 ack 지연을 CSV로 남김(배치 안 레코드 수만큼 셈) |
| `src/go/cmd/search-indexer/`, `src/go/cmd/analytics-sink/` | 각자 컨슈머 그룹으로 읽고 디코드만 함 |
| `src/go/internal/` | Kafka 클라이언트 설정, Schema Registry 형식 인코딩, CSV 기록 |
| `src/java/ml-features/` | `post-events`를 읽는 Java 컨슈머 그룹(kafka-clients) |
| `deploy/kind.yaml` | kind 노드 1개. 실행 결과 폴더를 노드에 마운트 |
| `deploy/kafka.yaml` | Strimzi Kafka(KRaft), 노드 풀(컨트롤러 3, 브로커 3), 토픽 3개, Kafka Exporter, 브로커 지표 |
| `deploy/schema-registry.yaml`, `deploy/services.yaml`, `deploy/prometheus.yaml` | Schema Registry, 서비스 6개, Prometheus |
| `experiments/01/k6.js` | post-service와 feed-service에 도착률 고정 부하(클러스터 안에서 실행) |
| `experiments/01/run.py` | 클러스터 준비, 예열, 결함 일정(SIGSTOP/SIGCONT와 그 시각 기록), 결과 수집 |
| `experiments/01/analyze.py` | 창별 p95/p99, 실패 수, API 지연, 컨슈머 lag 표 |
| `experiments/01/canary/` | 당근 실험의 VM 멈춤 canary를 가져옴 |

합격 기준:

| # | 기준 | 값 |
| --- | --- | --- |
| P1 | post-service·event-collector의 produce ack p95, 1분 창, 성공한 요청만 | ≤ 3ms(사용자 결정) |
| P2 | 같은 조건의 p99 | ≤ 5ms(사용자 결정) |
| P3 | 창별 produce 실패 수 | 0건(추천) |
| 기록만 | API 응답 시간(k6), 컨슈머 lag, 실패까지 걸린 시간, 브로커 지표, VM canary | — |

- 결함 없는 창 1–3이 P1·P2를 못 맞추면, 결함 창의 판정에 노트북 한계를 함께 적음

설정 값:

| 설정 | 추천 | 다른 후보 | 이유 |
| --- | --- | --- | --- |
| 멈춤 길이 | 1초 | 10초, 30초, 1·10·30초 각 1번 | 정상 GC(약 21ms)와 VM 멈춤(최대 103ms)보다 확실히 긺 |
| 멈춤 대상·횟수 | 3번, 브로커를 하나씩 돌아가며 | 같은 브로커 3번 | 반복으로 흔들림을 보고 특정 브로커 편향을 피함 |
| 일정 | 예열 2분(제외) + 1분 창 12개, 창 4·7·10의 +30초에 멈춤 | — | 창 1–3이 결함 없는 기준선 |
| 창 길이 | 1분 | 10초 | SRE 책 예시, 당근 실험과 같음 |
| post-service 요청률 | 1,000 rps | 500, 2,000 | 당근 실험(2,000 rps)보다 JVM이 많아 낮춤(추정) |
| feed-service | 500 rps, 요청당 이벤트 2개, 100ms나 100개마다 배치 전송, 버퍼 10,000개 | — | 콜렉터에 초당 이벤트 약 1,000개 |
| 배경 부하 | 5MB/s(1KB × 초당 5,000개, acks=all) | 0, 20MB/s | 실제 브로커당 부하(50–100MB/s)는 노트북에서 불가, 바닥 부하만 둠 |
| 메시지 크기 | 1KB | 400B, 2KB | Reddit 텔레메트리 "Often 1KB in size or less"([F](../architecture.md#6-sources)) |
| 파티션 수 | 토픽마다 6 | 3, 12 | 브로커마다 리더 2개씩. Reddit 큐 토픽은 "usually, 4 or 8 partitions per topic"([G](../architecture.md#6-sources)) |
| 보내는 방식 | `ProduceSync`(linger 적용 안 됨) | 비동기 `Produce` + linger 10ms | 응답 전에 ack를 기다린다는 결정과 같은 형태 |
| 프로듀서 시간 제한 | franz-go 기본: 요청 10초 + 여유 10초, 전달 시간 제한 없음, 재시도 무제한 | Java 클라이언트 기본(요청 30초, 전달 120초) | 실패와 느린 성공을 가르는 값 |
| 브로커당 동시 produce 요청 | 1(franz-go 기본, 멱등 프로듀서) | 5 | 프로듀서 안에서 기다리는 방식이 바뀜 |
| 압축 | snappy(franz-go 기본) | 없음 | CPU와 요청 크기에 영향 |
| Kafka 브로커·컨트롤러 설정 | Kafka 기본값(`broker.session.timeout.ms` 9초, `replica.lag.time.max.ms` 30초 등) | — | 운영과 같게 둠. 긴 멈춤에서는 결과를 바꿀 수 있음 |
| 브로커 자원 | 메모리 1.5GiB, 힙 1GiB, G1, CPU limit 없음 | 힙 1.5GiB, CPU limit 2 | 메모리 한도 안에서. CPU limit 스로틀링은 그 자체로 지연을 만듦 |
| 컨트롤러 자원 | 메모리 768MiB, 힙 512MiB | — | 메모리 한도 안에서 |
| 컨슈머 처리 비용 | 없음(디코드만) | 메시지당 0.5ms | lag는 기록만 함 |
| produce ack 측정 | 레코드마다 CSV(`ProduceSync` 호출부터 반환까지) | Prometheus 히스토그램 | ms 단위 백분위수를 정확히 계산 |
| Prometheus 수집 간격 | 5초 | 1초, 15초 | lag·브로커 지표의 해상도 |
| 버전 | 설치 시점의 Strimzi 최신 안정판, Kafka 4.x, franz-go v1.22, Confluent Schema Registry 8.x | — | 고정 |

### 구현 세부 (에이전트가 정함, 2026-12-09)

- 위 표에 없던 구현 선택. 승인 뒤 더 묻지 않기로 해서 에이전트 기본값으로 정함(Question rounds 규칙대로 표시)
- 버전: kind v0.33.0(Kubernetes v1.37.0), Strimzi 1.3.1, Kafka 4.3.2, franz-go v1.22.4, Confluent Schema Registry 8.4.1, kafka-clients 4.4.0(ml-features), Prometheus v3.16.0, k6 1.8.3, Go 1.27.4
- 키: post-events는 게시물 ID를 키로 보내 파티션 6개에 고르게 퍼짐. analytics-events는 키 없이 보내 franz-go 기본 파티셔너가 정함
- 메시지: 필드 + 무작위 대문자 채움으로 약 1KB(post 약 1,008바이트, analytics 약 1,005바이트). 채움 방식이 배경 부하의 kafka-producer-perf-test와 같아 압축률도 비슷함
- event-collector는 2개. feed-service는 배치를 한 번에 하나씩 보내고 응답을 기다림. gRPC 시간 제한은 없고, 실패한 배치는 버리고 셈
- 컨슈머: franz-go와 Java 클라이언트 기본값(자동 커밋 등). 배경 부하: kafka-producer-perf-test 기본값에 acks=all
- k6: VU를 미리 할당함(post 1,500개, feed 200개). VU는 응답을 받아야 다음 요청을 보내므로 응답이 1초 늦어지면 post에 약 1,000개가 필요하고, 도중에 VU를 만들면 그동안 요청이 빠짐. VU 1,700개는 약 420MiB를 씀(로컬에서 잼)
- 메모리 한도: Schema Registry 512MiB(힙 256MiB), Prometheus 512MiB, 토픽 오퍼레이터 384MiB, Go 서비스 64–128MiB, ml-features 384MiB(힙 192MiB), k6 768MiB(실행 1·2 뒤 한도 2GiB, 요청 768MiB로 바꿈, Result 참고), 배경 부하 384MiB(힙 256MiB)
- 표에 없던 파일: `proto/collector.proto`(feed-service와 event-collector 사이의 gRPC 계약), `src/go/gen/`(생성 코드), Dockerfile 2개, `pom.xml`. k6·배경 부하·canary는 `run.py`가 실행마다 띄움

## Known measurement limits

- 모든 컴포넌트와 부하 생성기(k6)가 Docker VM 하나(12 vCPU, 11.67GiB)를 나눠 씀. 당근 실험에서 이 VM은 결함 없이도 10–103ms씩 멈춘 적이 있음 → canary로 기록함
- 브로커 3대에 RF 3이라 멈춘 브로커가 모든 파티션의 ISR에 들어 있음. 운영에서는 일부 파티션만 해당함
- 브로커끼리의 통신이 같은 VM 안에서 일어나 복제 왕복이 운영(여러 AZ)보다 짧음 → 결함 없을 때의 produce 지연은 운영보다 낮게 나올 것으로 봄(추정)
- 멈춤 시작 시각은 `kubectl exec` 때문에 약 100ms 오차가 있음(당근 실험의 `docker exec` 기준). 컨테이너 안에서 STOP·CONT 시각을 기록해 창 계산에 씀. 멈춤 길이는 같은 명령 안의 `sleep`으로 재므로 오차가 작음
- produce ack는 프로듀서 프로세스 안에서 잼. 프로듀서 안에서 기다린 시간과 네트워크 왕복이 함께 들어감(의도한 것)
- 디스크는 노트북 SSD(kind local-path). fsync는 Kafka 기본값(끔)이라 운영 기본값과 같음
- 예열은 2분. JIT이 덜 데워졌는지는 결함 없는 창 1–3으로 확인함
- k6는 도착률 고정 방식이라 응답이 늦어져도 요청을 계속 보냄. 응답을 기다린 뒤 다음 요청을 보내는 방식에서 생기는 coordinated omission은 없음
- 멈춘 브로커는 Prometheus가 수집하지 못해 그동안의 브로커 지표가 비어 있음
- 창 경계는 호스트 시계(`run.py`)로 정하고, CSV·canary·STOP/CONT 시각은 VM 시계임. 둘의 차이를 실행마다 재서 `meta.json`에 남김(하네스 점검에서 28–41ms)
- event-collector는 배치 하나의 `ProduceSync` 시간을 배치 안 모든 레코드의 값으로 씀. 레코드마다 실제로 ack를 받은 시점보다 길게 잡힐 수 있음
- k6의 post API 지연에는 post-service가 CSV 한 줄을 쓰는 시간(잠금 대기 포함)이 들어감. produce ack는 잠금 전에 잼
- 하네스 점검 실행(2026-12-09, 결함 없음, 예열 2분 + 1분 창 1개)에서 결함 없이도 목표를 넘음: post-service p95 9.1ms·p99 34.5ms, event-collector p95 8.8ms·p99 20.4ms. 같은 1분 동안 canary가 5ms 이상 늦게 깨어난 것이 21번(최대 44.6ms) → 합의대로 결함 창 판정에 노트북 한계를 함께 적음

<!-- commit here, before the first run -->

## Result

실행 기계:

- Apple M4 Pro, 메모리 24GiB, macOS 26.5.1
- Docker Desktop VM: 12 vCPU, 11.67GiB, 엔진 29.2.1(aarch64). kind 노드의 Kubernetes v1.37.0

### 실행 1 — `runs/20261209T135214Z`, 커밋 `fa1ed41` (하네스 결함으로 무효)

- 멈춤(컨테이너 안에서 잰 STOP→CONT): 창 4 broker-0 1,006ms, 창 7 broker-1 1,006ms, 창 10 broker-2 1,009ms
- 하네스 결함: 창 10의 멈춤 약 14초 뒤, k6가 메모리 한도(768MiB)를 넘어 OOM으로 죽음(anon RSS 776MB). k6는 요약을 내려고 측정값을 모두 메모리에 쌓아 두므로 실행이 길어질수록 커짐. 실행 전에 25초만 재서 이를 놓침 → 창 10의 +44초 이후로는 부하가 없고, k6 요약(API 지연)도 남지 않음
- 수정: k6 메모리 한도를 2GiB로 올리고, k6 Job이 실패하면 더 기다리지 않고 경고를 남기게 함(커밋 `af0149f`). 같은 설정으로 다시 실행함
- 남은 원시 값(produce ack, ms, 성공한 호출만). 창 1–9는 온전하고 창 10은 +44초까지임. 모든 창에서 실패 0건

| 창 | 결함 | post p95 | post p99 | post max | collector p95 | collector p99 | collector max |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | 6.3 | 22.6 | 91.5 | 6.9 | 14.2 | 38.6 |
| 2 | | 6.9 | 26.3 | 113.1 | 7.2 | 15.7 | 45.7 |
| 3 | | 8.4 | 26.6 | 92.2 | 8.3 | 16.6 | 34.5 |
| 4 | broker-0 1,006ms | 14.0 | 437.4 | 1027.7 | 9.5 | 18.1 | 953.9 |
| 5 | | 8.4 | 35.1 | 130.0 | 8.7 | 20.0 | 46.4 |
| 6 | | 8.3 | 30.9 | 217.1 | 9.1 | 21.6 | 135.7 |
| 7 | broker-1 1,006ms | 19.0 | 430.7 | 1019.7 | 10.0 | 20.1 | 938.0 |
| 8 | | 20.5 | 78.6 | 205.4 | 11.9 | 25.5 | 46.4 |
| 9 | | 7.6 | 23.2 | 65.7 | 8.6 | 19.6 | 31.7 |
| 10(부분) | broker-2 1,009ms | 14.5 | 612.5 | 1072.7 | 7.8 | 20.8 | 996.3 |

### 실행 2 — `runs/20261209T141149Z`, 커밋 `3e981d3` (하네스 결함으로 무효)

- 하네스 결함: k6의 메모리 요청까지 2GiB로 올려 노드에 배치되지 못함. 노드에서 요청할 수 있는 11.67GiB 중 10,050MiB가 이미 요청돼 있었음(`Insufficient memory`). k6 파드가 Pending인 채로 `run.py`가 일정대로 멈춤 3번을 넣어, 부하 없이 멈춤만 들어감 → 측정값 없음
- 수정: k6는 메모리 요청 768MiB, 한도 2GiB. 계획한 부하 시작 시각까지 k6 파드가 Running이 아니면 멈춤을 넣지 않고 중단함. k6 Job은 끝 시각 5분 뒤까지만 기다림(커밋 `2f1baff`)

### 실행 3 — `runs/20261209T144424Z`, 커밋 `a796f5f`

- 12개 창을 모두 마침. k6 요청 1,260,002건, 빠진 요청(dropped iterations) 0건, 파드 재시작 0번. VM과 호스트의 시계 차이 34ms
- 멈춤(컨테이너 안에서 잰 STOP→CONT): 창 4 broker-0 1,007ms, 창 7 broker-1 1,012ms, 창 10 broker-2 1,009ms
- P1(p95 ≤ 3ms)·P2(p99 ≤ 5ms): 결함 없는 창 1–3에서부터 두 프로듀서 모두 실패함(post p95 7.8–13.3ms·p99 24.9–56.6ms, collector p95 8.1–10.8ms·p99 14.6–25.8ms) → 합의대로 결함 창의 판정에는 노트북 한계를 함께 적음. 12개 창 가운데 통과는 창 6의 post-service P1(p95 2.2ms) 하나
- P3(실패 0건): 모든 창에서 두 프로듀서 모두 통과. k6 요청 실패도 0건
- per-record CSV(`post-service-*.csv` 등)는 커서 저장소에 넣지 않음(`.gitignore`). 창별 값은 같은 폴더의 `results.json`에 있음

produce ack(ms, 성공한 호출만, 레코드마다 값 하나):

| 창 | 결함 | post p50 | post p95 | post p99 | post max | collector p50 | collector p95 | collector p99 | collector max | 실패 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 |  | 0.7 | 7.8 | 24.9 | 84.7 | 2.0 | 8.1 | 14.6 | 19.9 | 0 |
| 2 |  | 0.8 | 13.3 | 56.6 | 360.7 | 2.1 | 10.8 | 25.8 | 123.7 | 0 |
| 3 |  | 0.8 | 10.7 | 34.7 | 119.5 | 2.3 | 10.4 | 20.4 | 34.3 | 0 |
| 4 | broker-0 1,007ms | 0.8 | 13.8 | 430.2 | 1019.7 | 2.4 | 10.1 | 25.8 | 1010.8 | 0 |
| 5 |  | 0.8 | 14.8 | 48.9 | 188.5 | 2.6 | 11.9 | 24.7 | 67.6 | 0 |
| 6 |  | 0.5 | 2.2 | 12.3 | 65.4 | 1.3 | 4.6 | 9.8 | 25.2 | 0 |
| 7 | broker-1 1,012ms | 0.7 | 13.7 | 439.1 | 1029.4 | 1.9 | 9.3 | 17.6 | 938.7 | 0 |
| 8 |  | 0.7 | 7.1 | 30.7 | 195.6 | 1.8 | 9.0 | 19.7 | 125.6 | 0 |
| 9 |  | 0.8 | 8.5 | 31.7 | 113.8 | 2.1 | 9.0 | 14.7 | 54.7 | 0 |
| 10 | broker-2 1,009ms | 0.7 | 13.9 | 423.0 | 1011.5 | 2.0 | 11.0 | 18.8 | 955.6 | 0 |
| 11 |  | 0.8 | 8.7 | 28.0 | 87.3 | 2.0 | 8.1 | 17.4 | 31.4 | 0 |
| 12 |  | 0.8 | 8.1 | 34.4 | 127.2 | 2.0 | 8.4 | 26.0 | 66.3 | 0 |

기록만 하는 값(API 지연은 k6 기준 ms, lag는 창 안의 최대 레코드 수, canary는 5ms 이상 늦게 깨어난 횟수와 최대 지연 ms):

| 창 | 결함 | API post p95 | API post p99 | API post max | API feed p99 | API feed max | lag search-indexer | lag ml-features | lag analytics-sink | canary 멈춤 수 | canary 최대 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 |  | 8.8 | 26.9 | 84.8 | 2.4 | 27.5 | 447 | 3900 | 200 | 9 | 16.9 |
| 2 |  | 14.6 | 61.2 | 371.1 | 5.1 | 259.5 | 577 | 3893 | 101 | 19 | 21.5 |
| 3 |  | 11.8 | 38.2 | 189.2 | 3.9 | 88.9 | 593 | 4041 | 276 | 12 | 10.5 |
| 4 | broker-0 1,007ms | 15.1 | 441.2 | 1038.5 | 2.6 | 81.7 | 410 | 3854 | 102 | 11 | 12.7 |
| 5 |  | 16.0 | 61.6 | 508.9 | 14.5 | 426.0 | 799 | 3876 | 103 | 14 | 14.3 |
| 6 |  | 2.7 | 13.4 | 66.5 | 1.1 | 35.8 | 419 | 3845 | 147 | 10 | 22.3 |
| 7 | broker-1 1,012ms | 15.1 | 537.1 | 1212.0 | 4.2 | 149.4 | 416 | 3850 | 104 | 18 | 15.7 |
| 8 |  | 8.1 | 34.1 | 201.9 | 2.4 | 80.8 | 419 | 3847 | 102 | 19 | 13.8 |
| 9 |  | 9.4 | 33.5 | 122.3 | 2.8 | 30.4 | 474 | 3906 | 202 | 15 | 15.6 |
| 10 | broker-2 1,009ms | 15.0 | 446.9 | 1038.8 | 2.2 | 41.2 | 427 | 3853 | 200 | 6 | 40.8 |
| 11 |  | 9.7 | 29.6 | 94.0 | 2.3 | 38.7 | 445 | 3858 | 101 | 17 | 18.5 |
| 12 |  | 9.1 | 36.0 | 139.5 | 2.5 | 48.1 | 403 | 3826 | 197 | 7 | 17.0 |

- 브로커와 feed-service(Prometheus 5초 표본): 모든 창에서 under-replicated 파티션 0, ISR shrink·expand 0번, feed-service가 버리거나 실패한 이벤트 0건. feed-service 큐 길이는 최대 14

## First unexpected observation

- 실행 3의 창 4(첫 멈춤, broker-0 1,007ms)에서 post-service produce ack가 p99 430.2ms, max 1,019.7ms였음. 결함 없는 창 1–3은 p99 24.9–56.6ms, max 84.7–360.7ms. 실패는 0건

## Retro
