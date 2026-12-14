# 01 — 각 컴포넌트의 지연이 클 때 어떻게 처리하기에 p99.9를 30ms 이내로 유지할 수 있는가?

## Posting facts used

Quoted from [`jd.md`](../jd.md):

> 2,100만 MAU 사용자를 위한 추천을 위해 초당 100K+ 대용량 트래픽을 p99.9 기준 30ms 이하로 처리하고 있어요. 이는 당근의 수백 개 백엔드 서비스 중에서도 손에 꼽힐 만큼 높은 처리량이에요

> 가능한 한 최신 정보를 추천에 반영하기 위해 여러 서비스의 데이터를 스트림으로 준 실시간 수집하고 처리하고 있어요. Kafka, GCP Pub/Sub에서 100+개의 이벤트 스트림을 처리해 1,000개가 넘는 피쳐를 피쳐 스토어를 통해 제공하고 있어요

> 대규모 트래픽 환경에서도 안정적으로 동작할 수 있도록 성능과 비용을 지속적으로 최적화해요

> Go, gRPC, Redis, AWS DynamoDB, Kafka, GCP Pub/Sub, GCP BigQuery

The posting does not state:

- what computation is done per event, or whether it calls external APIs;
- why both Kafka and GCP Pub/Sub are used;
- which path the p99.9 30ms figure covers;
- the role of DynamoDB or Redis, or how the two relate.

## My assumptions

1. 외부랑은 연관이 없어야겠지. 변동하는 외부에 의존적이면 p99.9 가 30ms 로 나오는게 사실상 불가능하니. 내부 자체 안정적인 플랫폼이어야 할 것 같아.
2. 이벤트 각각은 어떤 식으로 처리하는지 알아야 해. 처리하는 것 자체가 가벼우면 사실상 병목은 코어 로직이 아니라 네트워크가 될 수 있으니까. 처리 연산이 적절하되, p99.9 기준 30ms 를 넘을 정도로 무겁지는 않아야 해. 이는 1에서 언급한 네트워크가 안정적이어야 한다는 것도 포함해. 그래서 질문은, 어떤 연산을 한다는거지? 연산은 단순한 cpu bounded 인가, 외부 api 호출도 있는 연산인가? 그리고 kafka 와 pub/sub 은 비동기 메세지 처리를 지원하는 같은 목표를 가진 서비스인데 두 개를 동시에 써야하나?
3. 외부 api 연산이 있는데 30ms 는 불가능할 것 같아서 cpu bounded job 으로 생각할게.

## My design (before feedback)

그러면 go servies 들이 redis, dynamodb 이용해서 사용자 메세지를 처리하는 동시에 kafka 로 비동기 연산이 가능한 것들은 모두 흘려보내고 이를 kafka 가 받고 분석용 db 인 bigQueyr 에 적재하는 그림

## Prediction

각 컴포넌트의 healthcheck 가 0으로 꺼진다. 왜냐하면 어플리케이션 에러 등 발생할 수 있는 오류 때문에. 혹은 각 컴포넌트의 p99 가 30ms 를 넘는다. 네트워크 지연 등 때문에.

## Counterexample → revision

### 1. Redis restarts and comes back empty

**Counterexample.** Read Redis as a cache in front of DynamoDB (the agent's reading; the design
did not say). Redis restarts (deploy, OOM, node replacement) and its healthcheck goes 1 → 0 → 1.
This stack runs Redis with `--save ""` and `--appendonly no`, so it returns empty. Assuming a 98%
hit rate (an assumption, not a measurement), DynamoDB reads jump from ~2K to 100K per second, 50×.
If DynamoDB capacity is sized for normal miss traffic, the excess is throttled (on-demand mode
absorbs only up to double the previous peak at once) and SDK retries with backoff push those
requests to tens or hundreds of milliseconds (estimate). Every healthcheck reads 1 meanwhile. The
30ms p99.9 breaks after the healthcheck returns to 1, and the cause is a load shift, not network
delay. With DynamoDB sized for normal load, the design as written cannot hold "p99.9 기준 30ms
이하" until the cache refills.

**Revision.** redis 는 dynamo 앞의 캐시가 아니라 rate limit, 글로벌 락 등의 부가 기능을 수행하는 컴포넌트라서 레디스의 down 여부는 dynamodb 에 50배 부하 쏠림과 같은 영향은 주지 않아

### 2. A 90ms Redis stall on the rate-limit check

**Counterexample.** Read the rate limiter as checking Redis on every request (the agent's
reading). Redis stops answering for T ms (one slow command on its single thread, a persistence
fork, a failover), and every request arriving meanwhile waits on the rate-limit check: at 100K rps,
100 requests per millisecond. Over a one-minute window (an assumption; the posting states no
window) there are 6,000,000 requests and p99.9 is the 6,000th slowest. Requests arriving in the
first (T − 30) ms of the stall wait more than 30ms, so T ≥ 90ms breaks that minute's p99.9, before
counting the backlog the stall leaves behind. Neither predicted signal fires: a 5s healthcheck
interval misses a 90ms stall, and only 0.15% of Redis calls are delayed, so Redis's own p99 stays
under 1ms. If Redis drops packets instead of refusing connections, every request waits for the
client timeout (500ms in this repo's serving config, 3s go-redis default read timeout). While the
rate-limit check waits on Redis per request, the design as written cannot hold "p99.9 기준 30ms 이하"
through a single 90ms stall per minute.

**Revision.** 레디스 클라이언트가 기다리는 타임아웃 시간을 10ms 정도로 작게 설정해둬야 하나?

rate limit 이 fail-open 되면 결국 rate limit 에 맞춰놨던 뒷 단 인프라/로직들이 부하를 그대로 받게 되므로 장애가 전파되는 문제가 발생할 것 같아. 그러니까 거부하되, 그 로직이 재시도 불가능하고 한 번밖에 일어나지 않는 것이라면  비동기로 거부한 내역을 쌓아둬서 사후 처리 가능하게 하고(DLQ 처럼), 알람을 울려서 관리자가 확인 가능하게 해야 할 것 같아

## Scope

Decided (2026-12-06):

- Feature store: Go serving reads features from DynamoDB Local and the seed writes there; the Kotlin
  pipeline (Kafka → Redis) is off for this experiment.
- DLQ: out of this experiment. A rejected request gets an error response and a rejection counter.
- Alerting: Prometheus + Alertmanager.
- Rate-limit key: per calling service (caller id in gRPC metadata).

Pass/fail criteria:

| # | Criterion | Threshold |
| --- | --- | --- |
| P1 | `GetFeatures` end-to-end p99.9 per one-minute window, rejected responses included | ≤ 30ms |
| P2 | Rejection rate while Redis is healthy | ≤ 0.01% |
| P3 | Requests rejected per 90ms Redis stall | recorded only |
| P4 | Time from Redis stopping to answer until the alert fires | ≤ 15s |
| P5 | Time from Redis recovering until the rejection rate is back to 0 | ≤ 5s |

Config values. Chosen by the agent, on the instruction to use production settings rather than
demo ones:

| Setting | Value | Why |
| --- | --- | --- |
| Rate-limit Redis timeout | 10ms, as a context deadline over the whole check | the revision's value; a deadline caps pool wait, dial, write and read together |
| go-redis `MaxRetries` | -1 (off) | default retries stretched a 10ms read timeout to ~180ms against an unresponsive server (measured in `ratelimit_test.go`'s setup) |
| `DialTimeout`, `PoolTimeout` | 10ms | no phase of the check may outlast the budget |
| Rate-limit Redis pool | 128 | in-flight checks during a 10ms stall at 10K rps ≈ 100 |
| Rate limit | 2× normal per-caller load, 4 callers | headroom without letting a doubled load through |
| Rate-limit window | 1s fixed (`INCR` + `EXPIRE` in one pipeline) | the common production shape |
| Fault 1 | `DEBUG SLEEP 0.09` at +30s of every window except window 6 | counterexample 2's stall, once per one-minute window |
| Fault 2 | `docker pause redis` for 30s in window 6 (+15s to +45s) | a failover-length outage where Redis accepts TCP but never answers |
| Duration | 30s warm-up (excluded) + 10 one-minute windows | per-minute p99.9 for P1 |
| DynamoDB Local | `-inMemory`, `-sharedDb`; SDK default retries; 128 idle connections | no laptop disk in the read path; DynamoDB failure handling is not part of this experiment |
| Prometheus | 5s scrape and evaluation | P4 allows 15s in total |
| Alert | rejections / requests over 15s > 1%, `for: 0s` | a Redis outage crosses it within a scrape; a single short stall is meant not to |
| Load | 10,000 `GetFeatures`/s + 20 `BatchGetFeatures`/s (20 users) | chosen by the user after the baseline below: a production per-pod share of 100K rps, accepting that the baseline already misses P2 here |

## Known measurement limits

- k6, the Go service, DynamoDB Local (Java) and Redis share one Docker Desktop VM (12 vCPUs,
  Apple M4 Pro). At 10K rps they used ~2.1, ~2.8, ~1.9 and ~0.2 cores. Production would not
  co-locate the load generator or the database with the serving pod.
- DynamoDB Local is a Java app over SQLite: no network hop to a regional endpoint, no throttling,
  its own tail. Its latency stands in for DynamoDB's, it does not represent it.
- `DEBUG SLEEP` stalls the Redis process; it is not network delay. `docker pause` freezes it while
  the kernel keeps accepting TCP, so it models "connected but silent", not refused connections or
  packet loss. One Redis, no replica, no failover.
- Faults are issued from the host through `docker compose exec`/`pause`, which adds ~100ms of
  uncertainty to when they start; P2/P3 windows are padded for it.
- P4 can be no faster than one scrape plus one evaluation (≤ 10s).
- Baseline without faults (harness smoke runs, one minute each, before the experiment):

  | Load | `GetFeatures` p99.9 | Rejections while healthy |
  | --- | --- | --- |
  | 10,000 rps (two runs) | 47.6ms, 23.8ms | 0.052%, 0.067% |
  | 5,000 rps | 17.5ms | 0.011% |
  | 2,000 rps | 6.2ms | 0.006% |

  Every rejection was `limiter_unavailable`: the Redis check ran past 10ms with no fault injected.

<!-- commit here, before the first run -->

## Result

Run [`01/runs/20261206T063220Z`](01/runs/20261206T063220Z/) at commit `89cdb30` (clean tree).
Apple M4 Pro; Docker Desktop VM with 12 vCPUs and 7.65 GiB, engine 29.2.1. k6 held 10,000
`GetFeatures`/s and 20 `BatchGetFeatures`/s for 30s warm-up + 10 windows: 0 dropped iterations,
0 failed checks (every non-OK response was a rate-limiter rejection). No `/metrics` scrape failed.

`GetFeatures`, end to end from k6, per one-minute window (ms):

| Window | Fault | p50 | p99 | p99.9 | max | Rejections |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 90ms stall | 0.74 | 10.24 | 29.39 | 104.93 | 1,206 |
| 1 | 90ms stall | 0.73 | 8.82 | **32.31** | 95.70 | 1,140 |
| 2 | 90ms stall | 0.73 | 8.99 | 22.84 | 64.82 | 1,217 |
| 3 | 90ms stall | 0.76 | 10.05 | 25.53 | 55.51 | 1,621 |
| 4 | 90ms stall | 0.74 | 9.22 | 24.44 | 66.06 | 1,492 |
| 5 | 90ms stall | 0.74 | 9.13 | **31.53** | 58.24 | 1,430 |
| 6 | 30s pause | 0.45 | 6.26 | 18.38 | 88.88 | 304,780 |
| 7 | 90ms stall | 0.74 | 8.50 | 29.85 | 84.40 | 1,374 |
| 8 | 90ms stall | 0.74 | 9.88 | **36.30** | 95.83 | 1,697 |
| 9 | 90ms stall | 0.73 | 9.01 | **33.95** | 77.72 | 1,798 |

| # | Measured | Threshold | |
| --- | --- | --- | --- |
| P1 | over 30ms in windows 1, 5, 8, 9 | ≤ 30ms | fail |
| P2 | 2,884 / 5,067,217 = 0.057% | ≤ 0.01% | fail |
| P3 | 1,068 · 1,003 · 1,128 · 1,128 · 1,016 · 1,061 · 996 · 1,117 · 1,351 per stall | recorded | — |
| P4 | 4.9s from `docker pause` returning to the alert in Alertmanager | ≤ 15s | pass |
| P5 | 0.38s from `docker unpause` returning to the first 100ms with no rejection | ≤ 5s | pass |

- Every rejection was `limiter_unavailable`; `rate_limited` stayed 0.
- During the pause: 300,081 rejections against 299,989 requests counted. Requests counted as
  incoming just before the pause were rejected inside it.
- After the rate first reached 0: 105 rejections in the next 30s out of 300,229 requests (0.035%),
  in bursts at +4.1s, +6.9s, +22.1s, +22.7s and +23.3s.
- Each `DEBUG SLEEP` command took 205–231ms from issue to return.
- Harness fix after the run: the first `analyze.py` measured P5 to the last rejection within 30s and
  reported 23.3s, which was the healthy-state bursts above, not recovery. It now measures to the
  first 100ms with no rejection, the literal "back to 0". Raw data unchanged.

## First unexpected observation

Window 1 is the first window over 30ms: p99.9 32.31ms with p99 8.82ms. In that minute there was
one 90ms stall and 1,140 rejections.

## Retro

- Expected: 기준이 빡세서 p99.9 에서는 30ms 를 넘을거라 생각했음
- Happened: 넘긴 해쓴ㄴ데 32ms 로 크게 넘지는 않았음
- Would change: 이유가 무엇인지 확인하고 30ms 안에 들어오도록 조치.

## Diagnosis (asked for in the retro)

Question: why is p99.9 over 30ms, and would counting only successful calls bring it under?

Instrumentation (`23f2932`, `86e8cda`, `ebe0c9d`):
- k6 reports p99.9 per window split by outcome, and logs every call it saw take ≥ 30ms with its
  `x-request-id`.
- The server logs handler time ≥ 15ms, split into rate-limit check and store read; `diagnose.py`
  joins the two logs by id.
- Go GC trace, DynamoDB Local's JVM GC log.
- An idle canary container logs every 1ms sleep that wakes ≥ 5ms late. With the stack idle it did
  so 20 times in 90s, max 19ms.

| Run | Setup | Faults | p99.9 all / OK only (ms) | Calls ≥ 30ms | Healthy rejections |
| --- | --- | --- | --- | --- | --- |
| `070509Z` | instrumented; DynamoDB Local JVM just started | none, 1 window | 82.5 / 78.0 | 10,427 | 1.21% |
| `070804Z` | same; JVM warm | none, 1 window | 53.6 / 43.9 | 1,350 | 0.57% |
| `071157Z` | same; experiment schedule | stalls + pause, 10 windows | 32.0–159.7 / 28.8–159.8 | 58,622 | 0.93% |
| `072504Z` | + CPU sets per container, ZGC, fixed 2 GiB heap (`92d6177`); JVM just started | none, 1 window | 142.2 / 141.1 | 41,166 | 2.51% |
| `072710Z` | same; JVM warm | none, 1 window | 144.6 / 145.8 | 40,121 | 2.32% |

`071157Z` per window, p99.9 all / OK / rejected (ms): 0: 50.8 / 47.5 / 67.1 · 1: 32.0 / 28.8 / 52.3 ·
2: 58.8 / 50.5 / 94.8 · 3: 159.7 / 159.8 / 131.8 · 4: 77.5 / 68.6 / 107.2 · 5: 71.8 / 69.9 / 88.7 ·
6: 93.0 / 111.0 / 49.4 · 7: 93.8 / 81.4 / 125.2 · 8: 69.5 / 68.9 / 75.3 · 9: 91.4 / 87.5 / 104.9.

Findings:

1. Counting only successful calls does not bring p99.9 under 30ms. OK-only was over 30ms in 9 of
   10 windows of `071157Z` and in every run without faults. Rejected calls are not fast either:
   their p99.9 was 49–148ms against a 10ms limiter deadline.
2. The tail is there without any fault. At 10,000 rps with no fault, p99.9 ranged from 23.8 to
   144.6ms across six one-minute runs. In `071157Z`, 14 of the 15 worst 100ms buckets had no
   fault within 30ms of them.
3. Calls ≥ 30ms come in bursts: in the four instrumented no-fault runs, 97–100% of them fell in
   100 buckets of 100ms, i.e. 10 seconds of the minute.
4. The store read (DynamoDB Local) dominates. Of calls ≥ 30ms, 56–69% spent ≥ 15ms in the handler
   mostly in the store read, 8–27% mostly in the rate-limit check, and 12–26% under 15ms in the
   handler (the time went to k6, gRPC or the scheduler).
5. DynamoDB Local's JVM GC explains part of it. In `071157Z`, G1 grew the heap from 547 to 870 MiB
   in window 3; young pauses then reached 23–97ms and calls ≥ 30ms rose 5–10×. Store reads ≥ 30ms
   overlapped a GC pause 28% of the time in windows 3–9, against 7% by chance. With ZGC
   (pauses ≤ 0.2ms) the tail did not go away.
6. It is not the whole VM stalling: the canary was late in 5 of the 15 worst buckets of
   `071157Z`, and Go GC stop-the-world in those buckets was 0.4–8.4ms.
7. Harness fault: right after DynamoDB Local is recreated its JVM is cold and the 30s warm-up does
   not cover it (10,427 vs 1,350 calls ≥ 30ms, `070509Z` vs `070804Z`). The experiment run
   `063220Z` was on a warm JVM.
8. Harness fix tried and reverted (`6b9e77c`): separate CPU sets (k6 0-2, serving 3-6, DynamoDB
   Local 7-9, Redis 10) with ZGC made the no-fault p99.9 worse, 142–145ms, although no container
   used all of its set (k6 ~2.3 of 3, serving ~2.5 of 4, DynamoDB Local ~2.1 of 3 cores).
9. In `071157Z` the alert was already firing from healthy-state rejections before the pause, so
   its P4 (0.006s) is not a measurement of detection.
10. I cannot separate the instrumentation's own cost from run-to-run variance: the warm
    instrumented baseline (53.6ms) is near the uninstrumented ones (23.8ms, 47.6ms).

Not found: what causes the bursts that remain once JVM GC pauses are gone.

### Second round: what remains at 10,000 rps

Decided (2026-12-06): the posting's stack and numbers are invariants. Keep 10,000 rps and
DynamoDB; if they cannot be met here, record it as the laptop's limit.

Added instrumentation (`eaf8f1a`, `5ad8ccf`, `490e476`):
- Slow store reads split into waiting for a pooled HTTP connection and request-to-first-byte.
- Go scheduler wake-ups that waited ≥ 1ms / ≥ 10ms for a CPU, every 100ms.
- `cgroupstat`: CPU used and CPU-pressure (PSI "some") stall share per container and for the VM,
  every 100ms.
- The Mac's own `top` every second (`host-top.txt`).

No-fault runs, all at 10,000 rps on unpinned G1 (`20261206T0741..0750`):

| Run | Windows | p99.9 all / OK only (ms) | Calls ≥ 30ms |
| --- | --- | --- | --- |
| `074145Z` | 1, JVM warm-up after recreation | 59.4 / 54.8 | 2,484 |
| `074335Z` | 3 | 23.6 / 22.6 · 39.6 / 38.2 · 26.8 / 25.0 | 2,306 |
| `074847Z` | 1 (host sampler failed) | 49.4 / 44.1 | 1,365 |
| `075034Z` | 1, with host samples | 144.0 / 144.4 | 14,286 |

Findings:

11. The slow store reads wait on DynamoDB Local's answer: request-to-first-byte was most of the
    read in 91–96% of them; waiting for a connection had a median of 0ms; no read was retried.
12. In a burst every container waits for CPU at once. Averaged over the 31 burst starts of
    `074335Z`, in the first 100ms of a burst the stall share goes from 0.09 to 0.21 (k6), 0.12 to
    0.24 (serving), 0.09 to 0.21 (DynamoDB Local), 0.01 to 0.04 (Redis) and 0.23 to 0.43 (VM).
    No container's CPU use or stall rises in the 500ms before. The containers together use ~7.4
    of the VM's 12 vCPUs at that moment.
13. Go goroutines that waited ≥ 10ms for a CPU: 4.2–9.5 per 100ms in bursts, ~0.01 elsewhere.
14. JVM GC pauses overlap burst episodes at chance level in `074335Z` (17 of 31; ~55% by chance).
15. The Mac is nearly out of CPU during a run (`075034Z`): 12% idle on average, 2.6% at the lowest,
    over 12 cores (8 performance, 4 efficiency). The Docker VM took ~7.1 cores; VS Code (~0.9),
    WindowServer (~0.5), kernel_task (~0.3), Chrome (~0.2), iTerm2 (~0.2) and GarageBand (~0.1)
    most of the rest. In the third of seconds with the least host idle (7.6%), k6 saw 1,298 calls
    ≥ 30ms per two seconds; in the third with the most (15.5%), 28.

Reading: the bursts line up with the Mac running out of CPU, not with anything one container
does first. The Docker VM needs ~7 of the Mac's 12 cores for k6, the serving pod and DynamoDB
Local at 10,000 rps, and shares them with the desktop.

## Re-run at the laptop's scale

Decided (2026-12-06): "jd 에 무조건 맞추기보다는 rps 를 비롯해 물리적인 한계는 내 노트북 사양에 맞게
줄이자". Physical limits are scaled to this laptop; the stack and the pass criteria P1–P5 stay.

Why: CPU per container at 10,000 rps without faults (`074335Z`), scaled linearly.

| Component | 10,000 rps, measured | 100,000 rps, estimated |
| --- | --- | --- |
| Serving (Go) | 2.55 cores | ~25 cores |
| k6 | 1.98 cores | ~20 cores |
| DynamoDB Local | 1.76 cores | ~18 cores |
| Redis (rate limit) | 0.16 cores | ~1.6 cores, past one Redis thread |
| Total | ~6.5 cores | ~65 cores |

The Mac has 12 cores (8 performance, 4 efficiency) and the desktop uses ~2 of them.

Config changes (everything else as in Scope):

| Setting | Before | Now | Why |
| --- | --- | --- | --- |
| `GetFeatures` load | 10,000/s | 2,000/s | the only measured load whose no-fault baseline passed P1 and P2 (6.2ms, 0.006%) |
| `BatchGetFeatures` load | 20/s | 4/s | the same share of reads as before |
| Rate limit | 5,000/s per caller | 1,000/s per caller | 2× the normal per-caller load (500/s) |
| Diagnostic instrumentation | added after the first run | on | explains a miss without another run |

Unchanged: the 10ms limiter deadline, pool 128 (in-flight checks during a 10ms stall at 2,000 rps
≈ 20), the faults, the windows, the alert rule. The 90ms stall is still the threshold at this
load: (T − 30ms) × rate ≥ 0.1% × rate × 60s gives T ≥ 90ms whatever the rate.

Sequence: a no-fault baseline (3 windows), then the experiment schedule (10 windows), without
recreating DynamoDB Local in between.

Known measurement limits, in addition to the ones above:
- Desktop apps keep running on the Mac (VS Code, Chrome, GarageBand); host idle is recorded.
- Diagnostic logging and samplers are on; their cost is not separated from the result.
- A one-minute window now has ~120,000 calls, so p99.9 is the 120th slowest call.
- The baseline behind 2,000 rps was one one-minute run, made before the diagnostics existed.

### Result at 2,000 rps

Code at `021b556`; Apple M4 Pro, Docker Desktop VM with 12 vCPUs and 7.65 GiB, engine 29.2.1.
k6 dropped no iterations and every non-OK response was a rate-limiter rejection. The experiment
run's tree was dirty only by the baseline run's untracked output directory.

No-fault baseline, 3 windows ([`01/runs/20261206T094545Z`](01/runs/20261206T094545Z/)): P1 pass,
P2 pass (23 / 360,505 = 0.0064%). Mac CPU idle 61.6% on average, 29.3% at the lowest.

| Window | p50 | p99 | p99.9 | p99.9 OK only | max | Rejections |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0.45 | 2.92 | 20.55 | 20.55 | 66.41 | 6 |
| 1 | 0.45 | 2.24 | 21.75 | 21.68 | 91.62 | 5 |
| 2 | 0.45 | 1.39 | 5.60 | 5.36 | 14.73 | 12 |

Experiment schedule, 10 windows ([`01/runs/20261206T094927Z`](01/runs/20261206T094927Z/)), ms:

| Window | Fault | p50 | p99 | p99.9 | p99.9 OK only | max | Rejections |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 90ms stall | 0.47 | 2.26 | 11.58 | 11.20 | 28.66 | 177 |
| 1 | 90ms stall | 0.46 | 2.04 | 25.24 | 9.22 | 63.61 | 501 |
| 2 | 90ms stall | 0.47 | 1.43 | 10.42 | 4.52 | 40.43 | 170 |
| 3 | 90ms stall | 0.48 | 10.73 | **73.36** | 65.68 | 151.98 | 533 |
| 4 | 90ms stall | 0.47 | 3.06 | **32.66** | 24.39 | 91.53 | 300 |
| 5 | 90ms stall | 0.47 | 2.06 | 13.73 | 13.19 | 47.52 | 181 |
| 6 | 30s pause | 0.43 | 5.85 | 23.82 | 37.09 | 79.23 | 61,357 |
| 7 | 90ms stall | 0.48 | 7.18 | **32.64** | 20.23 | 71.44 | 458 |
| 8 | 90ms stall | 0.46 | 1.37 | **69.68** | 63.12 | 177.64 | 224 |
| 9 | 90ms stall | 0.48 | 14.48 | **72.89** | 46.53 | 111.33 | 902 |

| # | Measured | Threshold | |
| --- | --- | --- | --- |
| P1 | over 30ms in windows 3, 4, 7, 8, 9 | ≤ 30ms | fail |
| P2 | 1,588 / 1,014,991 = 0.156% | ≤ 0.01% | fail |
| P3 | 177 · 171 · 170 · 169 · 168 · 171 · 166 · 167 · 354 per stall | recorded | — |
| P4 | 9.5s | ≤ 15s | pass |
| P5 | 0.33s; then 93 rejections in the next 30s out of 59,943 requests | ≤ 5s | pass |

- `rate_limited` stayed 0; every rejection was `limiter_unavailable`.
- During the pause: 60,338 rejections against 60,317 requests counted.
- Each stall's rejections fell in the stall's own second (+30s); k6 saw almost no call ≥ 30ms in
  that second.
- Calls ≥ 30ms (1,719 after warm-up) and the rejections beyond each stall's ~170 fell in other
  seconds: +35–37s (windows 1, 3, 7, 9), +20–22s (windows 3, 4, 8), and +6, +17, +25, +41, +58s.
- Mac CPU idle 66.9% on average, 25.2% at the lowest. The idle canary woke ≥ 5ms late 146 times
  (20 in the baseline run).

Disturbance during the experiment run, reported by the user afterwards: large files were deleted on
the Mac and Docker images and caches were cleared.
- Docker's API log has one `docker image prune -a` (`POST /images/prune`, dangling=false) at
  09:50:53Z, window 0 +48.7s, answered in 0.28s. Window 0 had no call ≥ 30ms after it.
- Host disk ran ≥ 2,500 ops/s in 43 of 517 sampled seconds. Those seconds ±1s cover 13% of the run
  but hold 55% of the calls ≥ 30ms (943 of 1,719); `fseventsd`, `kernel_task` and Chrome rose with
  them.
- Of the 17 seconds with ≥ 20 calls ≥ 30ms, 10 were not near busy disk; in those, the Mac was
  62–73% idle (e.g. window 8 +22s, window 3 +21s, window 4 +22s).

### First unexpected observation at 2,000 rps

Window 1, +35–37s: 96 calls ≥ 30ms and ~325 rejections, 5–7 seconds after a 90ms stall whose own
second (+30s) had 171 rejections and no slow call. Window 0 had only its stall's 177 rejections. Host disk was quiet
then (≤ 543 ops/s).

### Result at 2,000 rps, re-run with the Mac left alone

Re-run on the user's request with no disk work on the Mac
([`01/runs/20261206T100641Z`](01/runs/20261206T100641Z/)), code at `62f1c4d` (clean tree). Mac CPU
idle 69.0% on average, 37.6% at the lowest; host disk ≥ 2,500 ops/s in 2 of 519 seconds. k6
dropped no iterations; every non-OK response was a rate-limiter rejection.

| Window | Fault | p50 | p99 | p99.9 | p99.9 OK only | max | Rejections |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 90ms stall | 0.47 | 2.53 | 21.39 | 18.44 | 55.08 | 302 |
| 1 | 90ms stall | 0.47 | 1.52 | 10.79 | 7.09 | 25.12 | 167 |
| 2 | 90ms stall | 0.47 | 1.88 | 14.33 | 11.19 | 36.62 | 274 |
| 3 | 90ms stall | 0.47 | 1.48 | 11.12 | 7.91 | 26.18 | 169 |
| 4 | 90ms stall | 0.47 | 4.90 | **55.41** | 51.85 | 111.23 | 384 |
| 5 | 90ms stall | 0.48 | 9.59 | **65.15** | 37.83 | 137.68 | 568 |
| 6 | 30s pause | 0.42 | 5.86 | **41.67** | 37.29 | 131.18 | 61,455 |
| 7 | 90ms stall | 0.47 | 1.88 | **34.42** | 5.59 | 96.69 | 548 |
| 8 | 90ms stall | 0.47 | 2.46 | 26.15 | 24.17 | 133.62 | 351 |
| 9 | 90ms stall | 0.47 | 1.34 | 11.32 | 9.82 | 36.36 | 184 |

| # | Measured | Threshold | |
| --- | --- | --- | --- |
| P1 | over 30ms in windows 4, 5, 6, 7 | ≤ 30ms | fail |
| P2 | 1,542 / 1,014,900 = 0.152% | ≤ 0.01% | fail |
| P3 | 168 · 167 · 167 · 169 · 168 · 166 · 168 · 165 · 167 per stall | recorded | — |
| P4 | 9.5s | ≤ 15s | pass |
| P5 | 0.40s; then 208 rejections in the next 30s out of 59,937 requests | ≤ 5s | pass |

- Every stall's rejections fell in its own second (+30s), 165–169 each, and k6 saw no call ≥ 30ms
  in that second.
- Calls ≥ 30ms and the rejections beyond the stalls came in episodes away from the faults: window 0
  +14–15s, window 2 +7s and +58–59s, window 4 +0–1s, window 5 +28s and +50–52s, window 6 +5s (before
  the pause), window 7 +15s and +59s, window 8 +58s.
- Those episodes coincide with the idle canary waking late. Of the calls ≥ 30ms outside the fault
  windows, the share within 1s of a canary wake-up ≥ 10ms late, against the share of the run
  within 1s of one:

  | Run | Calls ≥ 30ms outside faults | Near a late canary | Share of the run |
  | --- | --- | --- | --- |
  | `094545Z` (no-fault baseline) | 105 | 100% | 5% |
  | `094927Z` (disk work on the Mac) | 1,450 | 49% | 9% |
  | `100641Z` (this run) | 1,135 | 96% | 7% |

  The canary does no work and has its own container, so a late wake-up means the VM as a whole
  did not run it; its latest was 103ms (window 8 +58.7s).

## Closing

Decided (2026-12-06): the P1 and P2 misses that remain at 2,000 rps are recorded as the laptop's
limit, and experiment 01 ends here.

Limits of this laptop (Apple M4 Pro, 12 cores; Docker Desktop VM with 12 vCPUs):
- 100,000 rps end to end would need ~65 cores (estimate above). 10,000 rps needed ~6.5 cores and
  missed p99.9 because the Mac ran out of CPU.
- At 2,000 rps the Mac has CPU to spare, but the Docker VM sometimes runs nothing for 10–103ms.
  Outside the faults, 96–100% of calls ≥ 30ms fell within 1s of such a moment, which covers 5–7%
  of a run. With a 10ms limiter deadline and fail-closed, such a moment turns into rejections (P2)
  and slow calls (P1).

What the design did at the injected faults (`100641Z`):
- 90ms Redis stall: 165–169 rejections inside the stall's own second, no call ≥ 30ms in it.
- 30s Redis pause: alert after 9.5s (P4), rejections back to 0 0.40s after recovery (P5).

Not tested here: the posting's 100K rps, real DynamoDB, more than one serving pod, a DLQ for
rejected one-shot operations.

## Retro (re-run at 2,000 rps)

Angle: 의존성이 느려질 때 p99.9를 어떻게 지키는가

- Expected: 의존성 레디스가 느려져도 fail closed 가 되어 p99.9 는 보장된다
- Happened: Redis만 느려지는 연출된 장애에서는 fail-closed로 p99.9가 보장되었다. 그러나 다른 인프라(현재 구성에서는 VM)에 예상치 못한 문제가 생기면 fail-closed여도 p99.9 SLO를 보장하지 못할 수 있다.
- Would change: 서빙 프로세스 자체가 GC 로 느려지는 장애를 가정해 본다. 단일 서비스로는 이를 극복할 수 없으므로
  다중 pod 구성에서, p99.9 측정 창을 일주일 단위로 길게 잡아 p99.9 를 만족하는 쪽으로 진행해 본다.
  _(written by the agent at the user's direction, 2026-12-06)_
- _(The title and the Happened line were reworded at the user's request on 2026-12-14; the meaning
  is unchanged. The original wording is in commit `d7f9bbd`.)_

## 더 생각해 볼 것

Angles the agent offered for the retro, kept as open questions; not answered yet.

### The timeout you set is not the longest you wait

- Evidence: go-redis retries by default, so a 10ms read timeout waited ~180ms against a server that
  never answered. Only a deadline over the whole call with retries off held it to 10ms.
- Question: for each dependency client (Redis, the DynamoDB SDK, gRPC), how would you check the
  gap between the configured timeout and the real worst-case wait?

### A timeout has to sit above the dependency's normal tail (the price of fail-closed)

- Evidence: with no fault, 0.15% of requests were rejected (P2 failed). Every pause longer than
  10ms became a rejection, whatever caused it: here the VM; in production it could be a GC pause,
  CPU throttling or a noisy neighbour. Fail-open spreads an outage downstream; fail-closed turns
  these routine pauses into user-facing errors.
- Question: what was 10ms based on, and what would you measure before choosing it next time?

### The predicted signals did not catch the p99.9 breach

- Evidence: the prediction was "healthcheck goes to 0 or p99 exceeds 30ms". p99 stayed ≤ 9.6ms in
  every window while p99.9 went over 30ms in four, with the slow calls packed into a few seconds
  of each minute. The ratio alert caught the 30s pause in 9.5s and, as intended, not a single
  90ms stall.
- Question: what tells you in production whether p99.9 ≤ 30ms is being kept, and what do the
  average or p99 miss?
