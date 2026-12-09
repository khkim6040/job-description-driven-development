# 01 — 메시지 컴포넌트 하나(브로커, 프로듀서, 혹은 컨슈머)가 순간 지연되었을 때 어떻게 장애로 전파되지 않고 견디는가?

- 제목은 에이전트가 아래 예측 칸(4번 항목)에서 옮긴 가제이며, 실험 A의 질문이 정해지면 바뀜
- 조사할 질문(2번 항목)으로는 "1번의 가정에 필요한 것들"을 적음
- 사용자 기록은 내용을 그대로 두고 개조식으로 다듬음(2026-12-07 사용자 요청). 2026-12-06 입력의 원래 문장은 커밋 `da8eea0`에 있음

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
- 아직 없음: 지표, 예상 값이나 방향, 메커니즘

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

## Counterexample → revision

## Scope

## Known measurement limits

<!-- commit here, before the first run -->

## Result

## First unexpected observation

## Retro
