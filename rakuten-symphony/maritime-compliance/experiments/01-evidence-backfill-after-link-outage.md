# 01 — 선박과 육상이 끊겼다 다시 이어질 때 증적이 유실·중복 없이 육상에 도달하는가?

- 제목은 에이전트가 낸 후보 A의 질문을 사용자가 고른 것(2026-12-15). 가제이며 사용자 확인 전임
- 사용자는 후보 B(단절 중 선내에서 만든 증적의 변조·시계 어긋남에도 순서와 무결성을 증명할 수 있는가)도 함께 고름. A와 B를 분리해 진행하기로 함(2026-12-15) → 이 파일은 A, B는 실험 02
- 언어는 Go로 정함(2026-12-15)

## Posting facts used

[`jd.md`](../jd.md)에서 인용:

> We are looking for a Backend Product Engineer to design, build, and evolve a maritime-focused cybersecurity compliance platform.

> 2. Maritime Cybersecurity & Compliance Enablement • Implement features supporting: -UR E26/E27 cyber resilience -ISM Code / SMS cyber risk management • Support audit evidence generation and class submission readiness

> 3. Platform & Architecture • Develop cloud-agnostic, Kubernetes-deployable services • Avoid dependency on proprietary cloud services (vendor lock-in) • Design for: -Onboard (edge) environments -Shipyard / on-prem deployments -Hybrid or private cloud (e.g., Kubernetes-based platforms)

> -Strong experience with backend development (Python, Go, or similar) -Experience designing REST APIs / data pipelines -Familiarity with containerization & Kubernetes

공고에 없는 것:

- 수치 전부: 처리량, 지연, 가용성, 보존 기간, 선박 수
- 미들웨어와 저장소(메시지 큐, DB 종류)
- 선박과 육상 사이 링크의 종류, 대역폭, 단절 빈도
- 증적이 무엇인지(어떤 이벤트를, 어떤 형식으로, 누구에게 제출하는지)
- 선내와 육상 중 어디가 증적의 원본인지

공고가 가리키는 규제 원문에서 확인한 것(2026-12-15, [UR E26 Rev.1](https://iacs.s3.af-south-1.amazonaws.com/wp-content/uploads/2022/02/04140503/UR-E26-Rev.1-Nov-2023-CR.pdf), [UR E27 Rev.1](https://iacs.s3.af-south-1.amazonaws.com/wp-content/uploads/2022/05/29103854/UR-E27-Rev.1-Sep-2023-UL.pdf)):

- 적용 대상(E26): "ships contracted for construction on or after 1 July 2024"
- 감사 기록을 남길 이벤트(E27 4.1 13번): "The CBS shall generate audit records relevant to security for at least the following events: access control, operating system events, backup and restore events, configuration changes, loss of communication." → 통신 단절 자체가 기록 대상임
- 저장 용량(E27 4.1 14번): "The CBS shall provide the capability to allocate audit record storage capacity according to commonly recognized recommendations for log management. Auditing mechanisms shall be implemented to reduce the likelihood of such capacity being exceeded."
- 시각(E27 4.1 16번): "The CBS shall timestamp audit records." 시계 동기화 요구는 찾지 못함
- 열람(E27 4.1 24번): "The CBS shall provide the capability for accessing audit logs on read only basis by authorized humans and/or tools."
- 감사 기록의 변조 방지나 부인 방지를 요구하는 항목은 E27 표에서 찾지 못함 → 변조 방지는 규제 최소선이 아니라 제품의 결정임
- 검사 주기(E26, 연차 검사): "The shipowner shall present to the Society records or other documented evidence demonstrating implementation of the Ship cyber security and resilience program" → 기록을 육상으로 실시간 전송하라는 요구는 찾지 못함
- 육상과의 통신(E26 4.2.6): "no IP address shall be exposed to untrusted networks", "Communication with or via untrusted networks requires secure connections (e.g. tunnels) with endpoint authentication, protection of integrity and authentication and encryption at network or transport layer."

## My assumptions

- (2026-12-15) 값을 직접 정하지 않고 공개 자료 기반 후보 값을 에이전트에게 요청함
- (2026-12-15) 에이전트가 추론이나 기억에 의존했다고 밝힌 부분을 다시 조사하라고 요청함

### 환경 조사 (2026-12-15, 에이전트)

출처로 확인한 것:

- 정지궤도 왕복 지연: 물리적 하한 약 476~540ms, 실제 ping 약 550ms([Minoli](https://www.taylorfrancis.com/books/chapters/mono/10.1201/9781420078695-6/introduction-satellite-communications-daniel-minoli), [Satellite Today](https://www.satellitetoday.com/telecom/2009/09/01/minimizing-latency-in-satellite-networks/))
- 대역폭: VSAT 보장 속도 32~256 kbps, 최대 2 Mbps([Marlink Sealink](https://satnews.com/2017/04/25/marlink-sees-the-needs-for-those-at-sea-expanded-sealink-business-vsat-plan/)). Starlink는 우선 데이터 소진 뒤 업로드 0.5 Mbps([Starlink](https://starlink.com/maritime))
- 선내 인력: "Ships do NOT have dedicated ICT support staff.", 선원은 4~6개월마다 교대, 항해 중 물리적 접근이 어려움([Inmarsat ICT Best Practice Guide 2019](https://www.viasat.com/content/dam/viasat-maritime/perspectives/documents/Inmarsat_ICT_Best_Practice_Guide_2019.pdf))
- 선내 서버: 같은 가이드의 예시 LAN에 Server A, Server B 두 대가 있고 가상화를 권함. 사양은 없음
- 보안 구역(E26 4.2.1): "CBSs providing required safety functions shall be grouped into separate security zones and shall be physically segmented from other security zones."
- 단절 원인: 강우 감쇠, 선체 구조물에 의한 차폐([ShipUniverse](https://www.shipuniverse.com/tech/the-pros-and-cons-of-maritime-vsat-systems/)), Starlink가 허가되지 않은 영해(중국은 12해리 안에서 단말을 끄도록 단속함, [gCaptain](https://gcaptain.com/china-issues-first-penalty-for-starlink-use-in-territorial-waters))
- 예비 링크: VSAT가 끊기면 L-band로 넘어가는 구성이 흔함([IEC Telecom](https://iec-telecom.com/en/news/vsat-guide-plus-vsat-support-services/)) → 완전 단절보다 아주 좁은 링크로 떨어지는 경우가 있음
- 이벤트 크기(일반 SIEM 기준, 선박 자료 아님): Windows 약 500B, 방화벽 약 300B, 프록시 약 800B([QMasters](https://qmasters.co/resources/calculator))
- 변조 방지: E27이 참조하는 IEC 62443-3-3 항목 목록에 SR 2.12(부인 방지)와 SR 3.9(감사 정보 보호)가 없음
- Rakuten Maritime: Cydome과 제휴함([TelecomTV](https://www.telecomtv.com/content/security/rakuten-symphony-announces-new-partnerships-expanding-rakuten-maritime-cybersecurity-platform-to-all-vessel-types-and-shipbuilders-55374/)). Cydome은 선내 네트워크에 붙는 어플라이언스 또는 VM과 선박·육상 공용 대시보드로 구성됨([Speedcast 브로슈어](https://www.speedcast.com/wp-content/uploads/2021/12/Speedcast-Cydome-Brochure-for-Shipping-Companies.pdf))

틀렸던 것:

- "육상과 끊기면 NTP가 없어 시계가 어긋난다"는 근거가 없음. 선박은 선내 마스터 클록과 GPS에서 시각을 얻고([DNV](https://www.dnv.com/cyber/insights/articles/security-advisory-bad-timing-or-how-a-master-clock-vulnerability-could-disrupt-complex-maritime-control-systems/)), 시각 원천을 선내에 두라는 권고가 있음([Tagsia](https://tagsia.com/intelligence/glossary/)). 시계가 어긋나는 원인은 위성 링크 단절이 아니라 GPS 교란이나 마스터 클록 결함임
- E26/E27 Rev.1 본문에서 시계 동기화 요구는 찾지 못함. Tagsia 용어집은 요구한다고 적었으나 원문과 맞지 않음

출처를 찾지 못한 것(추정으로 남음):

- 단절이 몇 시간에서 며칠 간다는 수치. 12시간의 근거도 없음
- 선박 한 척의 보안 이벤트 발생량
- 선내 디스크 한도
- 연결을 선박이 육상 쪽으로 건다는 것. E26 4.2.6("no IP address shall be exposed to untrusted networks", "have the capability to terminate a connection from the onboard connection endpoint")에서 나온 추론이며, 원문이 방향을 명시하지는 않음
- 위성이 데이터를 저장하지 않는 중계기라는 것. 정지궤도 Ku-band는 수신·증폭·재송신만 하는 방식이 기본이나([RF Essentials](https://rfessentials.com/resources/rf-glossary/bent-pipe-transponder/)), Starlink는 위성끼리 레이저로 중계함([ISPreview](https://www.ispreview.co.uk/index.php/2021/09/spacex-starts-general-rollout-of-starlinks-inter-satellite-lasers.html))
- Rakuten Maritime이나 Cydome이 단절 중 기록을 선내에 쌓았다가 보내는지

### 해상 SOC 논문 (2026-12-15, 사용자가 본문을 붙여 줌)

[Nganga et al., Sensors 2024](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10781363/). 해상 SOC 다섯 곳의 분석가 아홉 명을 2022-10~2023-02에 면담한 연구임.

- 완전 단절이 실제로 있음: "if they're crossing an ocean, they do not have connectivity." (P7)
- 대역폭: "if they say they only have 256 KB bandwidth, then we have to prioritize which systems are more important." (P8) → 좁은 링크에서는 전부 보내지 않고 중요한 시스템을 골라 보냄
- 선내에 쌓았다가 보내는 방식: "You want to have equipment on board the vessel that can monitor it still and then pass the alert when the link is up again." (P8) → 바라는 구조로 말한 것이며, 실제로 그렇게 운영한다는 진술은 아님
- 실시간 관제를 못 하는 곳도 있음: "we do not have the luxury to monitor our vessels 24/7" (P9)
- 위성 링크의 약점: "low bandwidth, high propagation delays, high packet error rates, high initial costs to set up, and finally a high frequency of link breakages" → 패킷 오류율이 링크 설정 값 후보에 추가됨
- 육상 쪽 구성 요소(논문이 인용한 Jacq et al. 2018): Ship Shore Manager("all data collected onboard was properly received at the shoreside within the specified bandwidth limits"), Central Processor(걸러내고 정규화함), Data Store, Bandwidth Manager
- 시각: "Modern vessels are today completely dependent on global navigation satellite systems (GNSS) for correct positioning, navigation, and timing" → 시각 원천이 위성 링크가 아니라 GNSS라는 위의 정정과 맞음. GPS 교란 실제 사례도 여럿 실림
- 인력: 선내와 육상 모두 사이버 보안 인력이 부족하고, 선원 교육 기준(STCW)에 사이버 보안 항목이 없음
- 감시 범위: "we do not want to monitor things that are not connected to the Internet." (P7)
- 논문에 없는 것: 선박당 이벤트 발생량, 단절 지속 시간, 선내 저장 용량, 연결 방향

### 결정 (2026-12-15)

- 단절 12시간은 그대로 둠. 입항 중 단말 차단(Starlink가 허가되지 않은 영해)을 가정하며, 길이는 추정임
  - 에이전트 조사: 단절 지속 시간을 수치로 밝힌 공개 자료는 찾지 못함. 입항 시간 중앙값은 컨테이너선 0.7일, 벌크선 2.05일([UNCTAD](https://unctad.org/news/container-ports-fastest-busiest-and-best-connected)) → 12시간은 이 범위의 아래쪽임
  - 예비 링크(Iridium Certus 업로드 22~352 kbps, [Speedcast](https://www.speedcast.com/our-solution/mss/iridium-certus-for-maritime/))가 있는 선박은 완전 단절이 아니라 속도만 떨어짐
- 밀린 기록은 전부 보냄
- 환경 값은 에이전트가 권한 기본값으로 함

  | 항목 | 값 | 근거 |
  | --- | --- | --- |
  | 업링크 대역폭 | 256 kbps | Marlink 보장 속도 상한, 논문 P8 |
  | 왕복 지연 | 550ms | 정지궤도 실제 ping |
  | 이벤트 발생량 | 초당 1건 | 초당 10건에서 바꿈(2026-12-15). 실행을 30분 안에 끝내기 위함. 근거 없음 |
  | 이벤트 크기 | 500B | 일반 SIEM 기준 |
  | 선내 디스크 한도 | 10GB | 사용자가 1GB에서 바꿈(2026-12-15). 근거 없음 |
  | 디스크가 찼을 때 | 수집 중단 | 에이전트 제안 |

- 시간을 압축함: 단절 구간만 압축하고 그 사이에 12시간 분량의 건수를 만듦. 데모 화면에는 12시간으로 보여 줌
  - 에이전트 정정: 처음에는 단절 10분, 초당 10건을 권했으나, 재연결 뒤에도 압축 속도로 만들면 256kbps로는 따라잡을 수 없음. 재연결 뒤는 실제 속도로 돌려야 함
  - 측정 시간이 최대 30분을 넘지 않기를 원함 → 발생량을 초당 1건으로 낮추고 단절을 5분(144배속)으로 함
- 저장소: 선내는 디스크의 추가 전용 파일, 육상은 PostgreSQL
- 폴더 이름 `rakuten-symphony/maritime-compliance`는 에이전트 기본값(사용자 답 없음)
- 우선순위 전송(대역폭이 줄 때 중요한 정보 먼저)은 실험 03으로 따로 둠
  - 03의 방식: 디스크에 다 넣어 놓고 나중에 보냄. 디스크도 다 차면 중요하지 않은 것 → 예전 것 순으로 제거함
  - 에이전트 답: 공고에는 대역폭이나 우선순위 전송이라는 말이 없고 간접적으로만 닿음("Onboard (edge) environments", "data pipelines", "risk scoring"). 현장 근거는 논문 P8

## My design (before feedback)

- (2026-12-15) 선박을 단순한 네모 상자가 아니라, 바다와 육지를 그리고 그 위에 선박을 띄워 표현함. 육지 쪽 컴포넌트도 모사함
- 토폴로지: 선박에 있는 서버 → 이것과 연결되는 위성 → 위성과 연결되는 육지 쪽 수신처(감사 기록소)가 되지 않을까 함
- 나중에 연결되었을 때 백필로 빈 구간을 채워야 함
- 그러려면 스스로든 외부에 의해서든 변조가 불가능해야 함
- 디스크에 저장하고 있어야 함
- 연결되었을 때 순서에 맞춰, 혹은 번호를 매겨서 동시에 감사 서버까지 도달해 시간이 빈 부분을 채워야 함

### 토폴로지 v1 (2026-12-15, 에이전트 제안, 사용자 확정)

```
바다                                   하늘            육지
┌─ 선박 (k3d 단일 노드) ──────────┐
│ OT 구역: 장비 시뮬레이터          │
│    │ (구역 간 통로)              │
│ 수집기 → 선내 증적 저장(디스크)   │
│    │                            │
│ 전송기 ─────────────────────────┼──▶ 위성 ──▶ 지상국 ──▶ 수신 API → 감사 기록소(DB)
└─────────────────────────────────┘   (링크 장애                        │
                                       주입 지점)              검증·조회 API (선급 제출용)
                                                             └─ 육상 (k3d 클러스터) ─┘
```

- 바다·육지 그림은 `web/` 화면으로 그림. 기존 데모의 분위기에 맞춰 사이버틱하게 함. 범위는 3단계에서 합의함
- 질문: 위성 단에서 대역폭이 줄어들 때 중요한 정보만 보내도록 하는 상황도 진행해 보고 싶은데, 공고와 크게 관련 없는 지점인가?

## Prediction

- 실패 시나리오: 선박-위성 간 네트워크 단절, 12시간
  - (2026-12-15) 입항 중 단말 차단으로 봄
- 예상 방향: 육지 쪽에 지표가 기록되지 않아 감사가 불가능함
- 원인 메커니즘: 질문: 이런 경우에는 따로 없지 않나?
- 지표: 미정

### 예측 (2026-12-15)

- 재연결부터 밀린 기록을 다 따라잡기까지의 시간
  - best effort로, 대역폭이 허락하는 한 밀린 데이터를 모두 보냄
  - 1시간 단절되었고 평시 128kbps를 쓴다면, 연결된 후 1시간이면 다 따라잡음
- 육상에 도달하지 못한 건수와 중복 건수: 각각 전체의 5%
- 육상에서 본 순번의 공백 수: 1%
- 뒤의 두 예측은 원인 메커니즘이 아직 없음
- 에이전트 확인: 평시 사용량은 128kbps가 아니라 정한 값으로 40kbps(초당 10건 × 500B). 사용자의 규칙(남는 대역폭으로 밀린 것을 보냄)을 적용하면 12시간 × 40 ÷ (256 − 40) ≈ 2.2시간
- 따라잡는 시간은 2.2시간으로 진행함
- (발생량을 초당 1건으로 바꾼 뒤) 같은 규칙으로 12시간 × 4 ÷ (256 − 4) ≈ 11.4분. 이 값으로 진행함
- 유실·중복 5%, 공백 1%는 그럴듯한 숫자로 낸 것임. 질문: 다른 객관적 사례가 있나?
- 에이전트 답
  - 중복: Segment는 4주 동안 받은 이벤트의 약 0.6%가 이미 받은 것의 중복이었다고 밝힘([Segment 2017](https://segment.com/blog/exactly-once-delivery)). 모바일 클라이언트가 응답을 못 받고 다시 보낸 경우이며 선박 자료는 아님
  - 유실: 수신 확인 없이 보내는 경로에서 큰 값이 보고됨. Vector의 syslog 수신에서 UDP 96.6%, TCP+TLS 84.4%만 처리됐다는 부하 시험 보고가 있음([vector#5017](https://github.com/timberio/vector/issues/5017))
  - 수신 확인을 받고 디스크에 남겨 두는 경로에서 유실이나 공백 비율을 잰 공개 수치는 찾지 못함

## Counterexample → revision

- 반례(2026-12-15): 전송기가 기록을 한 건씩 보내고 응답을 기다리면 왕복 550ms 때문에 초당 약 1.8건만 보냄. 새 기록은 초당 10건씩 생기므로 대역폭이 216kbps 남아도 밀린 양은 줄지 않고 늘어남. 예측은 대역폭만이 속도를 제한한다고 가정하는데, 설계에는 한 번에 몇 건을 어떻게 보내는지가 없음
- 수정(2026-12-15): 동시에 여러 개 보내서 대역폭을 가능한 한 많이 쓰는 게 맞지 않나?
- 에이전트 피드백
  - 맞는 부분: 왕복 지연에 묶인 전송 속도를 푸는 방법은 응답을 기다리는 동안 더 보내는 것임
  - 뜻이 둘로 갈림: 요청 여러 개를 동시에 보내면 육상 도착 순서가 보낸 순서와 달라짐. 요청 하나에 여러 건을 묶으면 순서는 유지되지만 묶음이 실패하면 전체를 다시 보내야 함
  - 깨지는 부분: 요청마다 붙는 헤더도 대역폭을 쓰므로 남는 대역폭이 전부 기록 전송에 쓰이지는 않음
- 전송 방식은 에이전트 기본값(요청 하나에 여러 건을 묶음)으로 진행함

## Scope

네 번째 질문 라운드 뒤에 남은 항목은 에이전트 기본값임. 사용자는 기본값과 실행 길이를 "진행해"로 승인했고(2026-12-15), 아래 파일 목록과 표는 그 뒤에 에이전트가 적음. 에이전트 기본값은 표에 표시함

바꿀 파일(모두 새 파일, `rakuten-symphony/maritime-compliance/` 기준):

| 파일 | 내용 |
| --- | --- |
| `src/go/cmd/simulator/` | 선내 장비 흉내. E27 13번의 다섯 종류 이벤트를 정해진 속도로 만들어 수집기에 REST로 보냄. 단절 구간에는 144배속으로 만들고 이벤트 시각도 그만큼 앞당김 |
| `src/go/cmd/ship-agent/` | 수집기와 전송기를 한 프로세스에 둠. 받은 이벤트에 순번을 매겨 디스크의 추가 전용 파일에 쓰고, 묶어서 육상에 REST로 보냄. 순번별 기록 시각과 디스크 사용량을 CSV로 남김 |
| `src/go/cmd/shore/` | 수신 API와 조회 API. 받은 묶음을 PostgreSQL에 넣고, 순번별 도착 시각을 남김 |
| `src/go/Dockerfile`, `src/go/go.mod` | 세 바이너리를 한 이미지로 빌드 |
| `deploy/kind.yaml` | kind 노드 1개(Reddit 데모와 같은 도구). 실행 결과 폴더를 노드에 마운트 |
| `deploy/ship.yaml` | 네임스페이스 `ship`: simulator, ship-agent(디스크 10GB 볼륨) |
| `deploy/link.yaml` | 네임스페이스 `link`: toxiproxy. 위성 구간의 지연, 대역폭, 단절을 넣는 곳 |
| `deploy/shore.yaml` | 네임스페이스 `shore`: shore, PostgreSQL |
| `experiments/01/run.py` | 클러스터 준비, 일정(정상 → 단절 → 재연결)과 그 시각 기록, 결과 수집 |
| `experiments/01/analyze.py` | 유실·중복·공백 건수, 따라잡는 시간, 밀린 건수와 디스크 사용량의 시간별 표 |

실행 뒤에 하는 것(결과와 무관): `README.md`, `architecture.md`(대응표는 사용자 결정을 받아 적음), `web/`의 바다·육지 토폴로지 화면

설계에 없어서 그대로 비워 두는 것:

- 육상이 같은 순번을 두 번 받았을 때의 처리는 설계에 없음 → 받은 대로 저장하고 건수만 셈
- 선내 전송 위치는 육상 응답을 받은 뒤에만 앞으로 옮김("밀린 기록은 전부 보냄"에서 나온 에이전트 해석)

합격 기준(값은 에이전트 기본값, 사용자 승인):

| # | 기준 | 값 |
| --- | --- | --- |
| P1 | 따라잡기 완료 시점에 육상에 없는 순번 수(유실) | 0건 |
| P2 | 육상 행 수 − 고유 순번 수(중복) | 0건 |
| P3 | 따라잡기 완료 시점에 육상의 최소~최대 순번 사이 빠진 번호 수(공백) | 0건 |
| P4 | 재연결부터 밀린 건수가 5건 이하로 처음 내려올 때까지의 시간 | 11.4분의 ±20%(9.1~13.7분) |
| 기록만 | 단절 중 선내 디스크 최대 사용량, 밀린 건수의 시간별 값, 전송 재시도 횟수, toxiproxy를 지난 바이트 수 | — |

- 사용자 예측(유실·중복 각 5%, 공백 1%)은 기준이 아니라 결과와 비교할 값으로 둠

설정 값:

| 설정 | 값 | 다른 후보 | 정한 사람 |
| --- | --- | --- | --- |
| 일정 | 정상 3분 → 단절 5분 → 재연결 뒤 최대 20분 | — | 에이전트 |
| 단절 길이(데모 시간) | 12시간, 144배속 | — | 사용자 |
| 이벤트 발생량 | 초당 1건(단절 구간은 초당 144건) | 초당 10건, 100건 | 사용자 |
| 이벤트 크기 | 500B(JSON) | 300B, 1KB | 사용자 |
| 링크 대역폭 | 양방향 254kbps(toxiproxy 단위가 1,024바이트/초라 31KB/s로 넣음. 목표는 256kbps) | 64, 512kbps | 사용자(방향은 에이전트) |
| 왕복 지연 | 550ms(방향마다 275ms) | 100ms | 사용자 |
| 패킷 오류율 | 0% | 1%, 5% | 에이전트 |
| 단절 방식 | 무응답(보낸 데이터가 사라지고 연결은 끊기지 않음). 육상→선박 방향을 먼저 끊고 2초 뒤 선박→육상을 끊음 | 양방향 동시, 연결 즉시 끊기 | 에이전트 |
| 묶음 크기 | 최대 200건, 1초마다 또는 다 차면 보냄 | 50건, 1,000건 | 에이전트 |
| 동시 요청 수 | 1 | 4 | 에이전트 |
| 요청 시간 제한 | 30초 | 10초, 120초 | 에이전트 |
| 재시도 간격 | 5초 고정, 횟수 제한 없음 | 지수 증가 | 에이전트 |
| 암호화 | 없음(HTTP) | 자체 서명 TLS | 에이전트 |
| 압축 | 없음 | gzip | 에이전트 |
| 선내 디스크 한도 | 10GB, 차면 수집 중단 | 1GB | 사용자 |
| 선내 쓰기 | 기록마다 fsync | 묶어서 fsync | 에이전트 |
| 저장소 | 선내 추가 전용 파일, 육상 PostgreSQL | — | 사용자 |
| 클러스터 | kind 노드 1개, 네임스페이스 셋 | 클러스터 둘 | 에이전트 |
| 따라잡기 완료 판정 | 밀린 건수 5건 이하 | 0건 | 에이전트 |
| 실행 순서 | 2시간 분량의 짧은 점검 실행 뒤 본 실행 1번 | 본 실행 3번 | 에이전트 |

### 구현 세부 (에이전트가 정함, 2026-12-15)

- 단절 순서: "응답을 받지 못한 묶음이 생기는 경우를 포함"하려면 양방향을 동시에 끊어서는 그 경우가 운에 달림(요청 주기 약 1.6초 중 응답이 돌아오는 0.3초 안에 끊겨야 함) → 육상→선박을 먼저 끊고 2초 뒤 반대 방향을 끊어, 육상은 저장했고 선박은 응답을 못 받은 묶음이 매 실행 하나 생기게 함
- 선내 기록 한 줄은 이벤트 500B에 순번과 기록 시각이 붙어 약 569B임. 예측의 40kbps(4kbps)는 500B로 계산한 값임
- 전송기는 요청을 하나씩 보내고 응답을 받은 뒤 다음 묶음을 보냄. 실패하거나 30초 안에 응답이 없으면 5초 뒤 같은 묶음을 다시 보냄
- 육상은 묶음 하나를 한 번에 저장하고(전부 또는 전무), 저장이 끝난 뒤 200으로 답함
- 시뮬레이터 속도는 `runs/speed` 파일로 바꿈. 끝에 속도를 0으로 두고 15초 기다린 뒤 육상 테이블을 내보냄 → 유실은 이 시점 기준임
- 점검 실행(2시간 분량, 정상 60초, 단절 120초, 양방향 동시 단절): 생성 7,447건이 모두 선내에 기록되고 육상에 도달함. 측정 장치 확인용이며 결과로 쓰지 않음. 이 실행 뒤 단절 순서를 위와 같이 바꿈

## Known measurement limits

- 선박과 육상, 링크 프록시, 부하 생성기가 같은 노트북의 같은 노드에서 돎. CPU와 디스크를 나눠 씀
- 위성 링크는 toxiproxy로 흉내 냄. 지연의 흔들림, 패킷 손실, 날씨에 따른 속도 변화가 없고, 대역폭 제한은 실제 위성 모뎀과 방식이 다름
- 단절 구간은 144배속임. 디스크에 쓰는 속도가 실제의 144배이고, 이벤트 시각은 만들어 낸 값임. 재연결 뒤 구간만 실제 속도임
- 암호화가 없음. E26 4.2.6이 요구하는 암호화 연결보다 요청당 바이트 수와 연결 수립 시간이 작게 나옴
- 발생량 초당 1건과 디스크 한도는 근거 없는 값임. 링크의 1.6%만 쓰는 선박이며, 디스크 한도에는 닿지 않음
- 선박 한 척, 본 실행 한 번임. 반복이 없어 흔들림의 크기를 알 수 없음
- 단절 길이 12시간은 추정이고, 예비 링크가 없는 선박을 가정함
- Docker VM이 잠깐 멈추는 순간이 있을 수 있음(당근 실험에서 10~103ms 관찰)

<!-- commit here, before the first run -->

## Result

본 실행 한 번(2026-12-15). 원본은 [`01/runs/20261215T114551Z/`](01/runs/20261215T114551Z/)에 있음(초 단위 CSV는 커밋하지 않음)

- 실행: `20261215T114551Z`, 커밋 `325d5c9`
- 기계: Apple M4 Pro, 24GB, macOS 26.5.1(arm64), Docker 29.2.1(CPU 12개, 메모리 12.5GB), kind 노드 1개
- 일정: 정상 180초 → 단절 300초(144배속, 12시간 분량) → 재연결 뒤 따라잡을 때까지
- 링크: 방향마다 275ms, 방향마다 31KB/s(254kbps)

| metric | value |
| --- | --- |
| simulator generated / accepted / rejected / failed | 44364 / 44364 / 0 / 0 |
| ship written (max seq) | 44364 |
| written during the outage | 43194 |
| backlog at reconnect (written - acked) | 43195 |
| shore rows / distinct seq | 44380 / 44364 |
| P1 loss (written, not on shore at end) | 0 |
| P2 duplicates (rows - distinct) | 16 |
| P3 gaps between shore min and max seq | 0 |
| P4 catch-up time (reconnect to backlog <= 5) | 957s = 15.9min |
| first batch stored on shore after reconnect | +5.5s |
| onboard disk at end of outage / max | 24706317 / 25271070 bytes |
| forwarder retries (total / during outage) | 9 / 8 |
| collector rejections (disk full) | 0 |
| request body bytes sent by the forwarder | 25352835 |

판정:

| # | 기준 | 결과 | 판정 |
| --- | --- | --- | --- |
| P1 | 유실 0건 | 0건 | 통과 |
| P2 | 중복 0건 | 16건(순번 179~194, 각 2번 저장) | 실패 |
| P3 | 공백 0건 | 0건 | 통과 |
| P4 | 따라잡는 시간 9.1~13.7분 | 15.9분(957초) | 실패 |

예측과 비교:

| 지표 | 예측 | 결과 |
| --- | --- | --- |
| 따라잡는 시간 | 11.4분 | 15.9분 |
| 유실 | 전체의 5% | 0건 |
| 중복 | 전체의 5% | 16건(전체 44,364건의 0.036%) |
| 순번 공백 | 1% | 0건 |

밀린 건수(재연결 시각 기준, 30초마다 중 일부):

| seconds from reconnect | written | acked | backlog | disk bytes | retries |
| --- | --- | --- | --- | --- | --- |
| -480 | 0 | 0 | 0 | 0 | 0 |
| -300 | 191 | 178 | 13 | 108353 | 0 |
| -270 | 4511 | 178 | 4333 | 2565083 | 0 |
| -0 | 43373 | 178 | 43195 | 24706317 | 8 |
| +30 | 43403 | 1194 | 42209 | 24723415 | 9 |
| +300 | 43673 | 13794 | 29879 | 24877291 | 9 |
| +600 | 43973 | 27594 | 16379 | 25048263 | 9 |
| +900 | 44273 | 41594 | 2679 | 25219219 | 9 |
| +930 | 44303 | 42994 | 1309 | 25236313 | 9 |
| +960 | 44333 | 44332 | 1 | 25253406 | 9 |
| +990 | 44363 | 44361 | 2 | 25270500 | 9 |

중복된 16건:

- 순번 179~194가 한 묶음으로 두 번 저장됨. 첫 번째는 육상→선박 방향을 끊은 뒤 0.84초, 두 번째는 305.9초(재연결 뒤 약 5.5초)
- 선내 로그에는 이 묶음이 단절 동안 8번, 재연결 직후 1번 시간 초과로 실패했다고 남음

측정 쪽에서 에이전트가 틀렸거나 못 잰 것:

- 예측 11.4분은 기록 한 건을 500B, 링크를 256kbps로 계산한 값임. 실제 선내 기록은 한 줄 약 569B(재연결 시점 24,706,317B ÷ 43,373건)이고 링크는 254kbps였음. 같은 규칙에 실제 값을 넣으면 43,195건 × 569B ÷ (31,744 − 569)B/s ≈ 13.1분. 이 차이는 에이전트가 예측을 받을 때 알리지 못한 것임
- toxiproxy의 바이트 수 지표는 쓸 수 없었음. 선박→육상 4.48MB로 나왔으나 전송기가 보낸 본문만 25.4MB임. "toxiproxy를 지난 바이트 수"는 기록하지 못함
- 전송기가 요청을 한 번에 하나만 보낸 것과 묶음 200건은 사용자의 설계가 아니라 에이전트 기본값임

## First unexpected observation

- 재연결 뒤 밀린 건수가 처음부터 끝까지 30초마다 1,400건씩 일정하게 줄었음(+30초 42,209 → +930초 1,309). 1,400건 × 569B ÷ 30초 ≈ 26.5KB/s로, 링크 한도 31KB/s(31,744B/s)의 약 84%임. 예측은 남는 대역폭을 전부 쓴다고 가정함

### 원인 진단과 수정 (2026-12-15, 사용자 요청: "원인 진단과 수정 진행해 줘")

P4, 따라잡는 시간:

- 원인: 전송기가 묶음 하나를 보내고 응답을 받을 때까지 다음 묶음을 보내지 않음. 그동안 선박→육상 링크가 빔
- 근거: 따라잡는 동안 육상에 묶음이 도착한 간격이 207번 모두 4.3초였음(중앙값, 하위 10%, 상위 10%가 같음). 묶음 하나(200건, 113,925B)를 31,744B/s로 보내는 데 3.59초이므로 나머지 0.71초가 빈 시간임. 왕복 지연 0.55초와 육상 저장·응답 약 0.16초. 3.59 ÷ 4.30 = 84%로 관찰한 값과 같음
- 수정: 묶음을 200건에서 2,000건으로 키움. 빈 시간 0.71초는 묶음마다 한 번이므로 묶음이 클수록 비중이 줄어듦(35.9초 중 0.71초, 약 2%). 요청 시간 제한은 묶음 전송 시간보다 길어야 해서 30초에서 120초로 올림
- 버린 대안: 요청 여러 개를 겹쳐 보내기. 링크를 100% 쓰지만 육상 도착 순서가 바뀔 수 있고 전송 위치를 묶음별로 따로 관리해야 함. 또 toxiproxy는 대역폭 제한을 연결마다 따로 걸어서, 연결을 둘 쓰면 링크가 두 배로 넓어지는 측정 오류가 생김
- 남는 한계: 묶음 크기가 고정이라 링크가 더 느리면(64kbps에서 142초) 묶음이 시간 제한 안에 끝나지 않음. 단절을 알아채는 데도 최대 120초가 걸림
- 예측 11.4분에는 닿을 수 없음. 밀린 24.6MB를 254kbps로 보내는 데만 13.1분이 걸림(위 "측정 쪽에서 틀린 것" 참고)

P2, 중복 16건:

- 원인: 육상은 묶음(순번 179~194)을 저장하고 200으로 답했으나, 그 응답이 끊긴 링크에서 사라짐. 선박은 저장 여부를 알 수 없어 같은 묶음을 다시 보냈고, 재연결 뒤 육상이 한 번 더 저장함
- 근거: 같은 순번의 육상 저장 시각이 단절 시작 +0.84초와 +305.9초 두 번임. 선내 로그에 이 묶음의 시간 초과가 9번 남음
- 수정: 육상 테이블의 순번에 유일 제약을 걸고, 이미 있는 순번은 건너뛰며 건수를 로그에 남김. 선박의 재전송은 그대로 둠(응답을 못 받았으면 다시 보내야 유실이 없음)
- 남는 한계: 순번만 비교하고 내용은 비교하지 않음. 다시 온 기록의 내용이 저장된 것과 다른 경우는 실험 02에서 다룸. 선박 한 척을 가정함

재실행의 예상 값(에이전트가 진단에서 계산함, 사용자 예측 아님): 따라잡는 시간 약 13.4분(묶음당 35.9 + 0.71초, 초당 54.7건 전송에 1건 발생), 중복 0건, 건너뛴 재전송은 단절 순간의 묶음 한 개 분량

### 수정 뒤 재실행 (2026-12-15)

원본은 [`01/runs/20261215T122606Z/`](01/runs/20261215T122606Z/). 커밋 `43d0d53`, 기계와 일정, 링크 값은 본 실행과 같음. 바뀐 것은 묶음 2,000건, 요청 시간 제한 120초, 육상의 순번 유일 제약

| 지표 | 본 실행 | 재실행 |
| --- | --- | --- |
| 선내 기록 / 단절 중 기록 | 44,364 / 43,194 | 44,128 / 43,073 |
| 재연결 시점 밀린 건수 | 43,195 | 43,074 |
| 육상 행 수 / 고유 순번 수 | 44,380 / 44,364 | 44,128 / 44,128 |
| P1 유실 | 0건 | 0건 |
| P2 중복 | 16건 | 0건 |
| 육상이 건너뛴 재전송 | (없음) | 2건(순번 179~180) |
| P3 공백 | 0건 | 0건 |
| P4 따라잡는 시간 | 957초 = 15.9분 | 848초 = 14.1분 |
| 재연결 뒤 첫 저장 | +5.5초 | +44.4초 |
| 묶음 도착 간격(중앙값) | 4.3초(200건) | 38.15초(2,000건), 범위 35.9~40.3초 |
| 전송 재시도(전체 / 단절 중) | 9 / 8 | 3 / 2 |
| 단절 끝 선내 디스크 | 24,706,317B | 24,637,417B |

- P2는 통과로 바뀜. P4는 9.1~13.7분 범위 밖이라 여전히 실패임
- 에이전트의 예상 13.4분과 0.7분 차이가 남. 묶음 하나(1,139,250B)를 보내는 데 35.89초인데 도착 간격의 중앙값은 38.15초여서, 묶음마다 비는 시간이 예상한 0.71초가 아니라 약 2.3초였음. 늘어난 약 1.5초의 원인은 확인하지 못함
- 링크 사용률은 84%에서 약 94%(35.89 ÷ 38.15)로 올라감
- 재연결 뒤 첫 저장이 +44.4초로 늦어진 것은 첫 2,000건 묶음을 보내는 데 걸린 시간임
- P4는 실패로 남기고 더 고치지 않음(사용자 승인, 2027-01-02). 이 기준은 현장 요구가 아니라 추정값으로 계산한 예측임: 단절 12시간, 발생량 초당 1건, 허용 범위 ±20%는 근거 자료가 없음. 따라서 이 실패는 예측 계산이 빗나갔다는 뜻이며, 현장 요구를 못 맞췄다는 뜻은 아님

## Retro

사용자 답 그대로 옮김(2027-01-02):

- Expected (유실과 중복을 각 5%로 본 이유): 일반적인 값으로 어림잡은 것.
- Happened (예상과 가장 달랐던 점): 모두 성공할 줄 알았음. 시뮬레이션 구조 잡기 힘듦
- Would change: 시간을 좀 더 길게 두어서 따라잡는 시간을 실제 시간과 비슷하게 해서 시뮬레이션 해볼 것
