# Architecture — a ship's audit records, carried to shore across a broken link

This note maps the compliance platform described in [jd.md](jd.md) to the local system that
[experiment 01](experiments/01-evidence-backfill-after-link-outage.md) runs against. The topology
was agreed in that file on 2026-12-15, the mapping in §2 on 2027-01-02.

The posting contains no numbers: no throughput, latency, retention or fleet size. Every figure
below comes from a public source, a run in this repository, or an estimate marked as one.

## 1. What the posting describes

> We are looking for a Backend Product Engineer to design, build, and evolve a maritime-focused cybersecurity compliance platform.

- What it supports: "UR E26/E27 cyber resilience", "ISM Code / SMS cyber risk management", "audit
  evidence generation and class submission readiness".
- Where it runs: "Onboard (edge) environments", "Shipyard / on-prem deployments", "Hybrid or
  private cloud (e.g., Kubernetes-based platforms)".
- Constraints: "cloud-agnostic, Kubernetes-deployable services"; "Avoid dependency on proprietary
  cloud services (vendor lock-in)".

The regulation behind it says what has to be recorded. UR E27 4.1 item 13: "The CBS shall generate
audit records relevant to security for at least the following events: access control, operating
system events, backup and restore events, configuration changes, loss of communication."
([UR E27 Rev.1](https://iacs.s3.af-south-1.amazonaws.com/wp-content/uploads/2022/05/29103854/UR-E27-Rev.1-Sep-2023-UL.pdf))
We found no requirement in E26 or E27 to send those records to shore in real time.

## 2. Spec-to-local mapping

| Posting (production) | This demo | What the substitution preserves | What it loses |
| --- | --- | --- | --- |
| UR E26/E27 cyber resilience | a simulator that emits the five audit event kinds of E27 4.1 item 13 | the event kinds; a timestamp on every record | real equipment log formats; security zones (namespaces here, with no network policy between them); the encrypted, authenticated connection [E26](https://iacs.s3.af-south-1.amazonaws.com/wp-content/uploads/2022/02/04140503/UR-E26-Rev.1-Nov-2023-CR.pdf) 4.2.6 asks for |
| Audit evidence generation | number each record → append to the onboard disk → resend until shore answers → skip numbers shore already has | no loss, duplicates or gaps across a link outage | tamper detection: a resent record is matched by number, not by content (experiment 02) |
| Class submission readiness | `GET /evidence/summary`: record count, duplicates, missing numbers | the check that the numbering is complete | submission documents, reading individual records, access rights |
| Onboard (edge) environments | the `ship` namespace on a one-node kind cluster | collection continues on board while the link is down | separate hardware, power loss; the disk is an `emptyDir`, so deleting the pod deletes the records |
| Ship-to-shore link (not in the posting) | toxiproxy: 275ms and 254kbps each way, silent during the outage | delay, bandwidth, an outage that drops bytes without closing connections | packet loss, varying speed, a backup link |
| Cloud-agnostic, Kubernetes-deployable, no proprietary cloud services | kind and PostgreSQL; no managed service | deployment from plain manifests | a run on any other cluster; high availability (one replica of everything) |
| Python, Go | services in Go, experiment scripts in Python | the posting's languages | — |
| ISM Code / SMS, shipyard deployments, risk scoring, compliance dashboards | not reproduced | — | those areas entirely |

## 3. System diagram

```
 ns: ship                                      ns: link           ns: shore
┌────────────────────────────────────────┐   ┌───────────┐   ┌──────────────────────────┐
│ simulator ─POST /events─► ship-agent   │   │ toxiproxy │   │ shore ──► PostgreSQL     │
│                            │ collector │   │ 275ms     │   │  │        evidence       │
│                            ▼           │   │ 254kbps   │   │  │        (seq unique)   │
│                          evidence.log  │   │ each way  │   │  │                       │
│                            │ forwarder ┼──►│ outage    │──►│  └─ GET /evidence/summary│
└────────────────────────────────────────┘   └───────────┘   └──────────────────────────┘
                                   POST /batches
```

One kind node holds all three namespaces, so ship, link and shore share the laptop's CPU and disk.

## 4. How a record reaches shore

1. The collector gives the event the next sequence number, appends one JSON line to
   `evidence.log`, and calls fsync before it answers. At the 10GB limit it refuses new events.
2. The forwarder reads up to 2,000 records from its last acknowledged position and sends them as
   one request. It sends one request at a time, in sequence order.
3. Shore stores the batch in one statement, whole or not at all, and answers 200 after the commit.
   A sequence number it already has is skipped and counted.
4. The forwarder moves its position only after a 200. On an error, or after 120s of silence, it
   waits 5s and sends the same batch again.

Steps 3 and 4 need each other. When the answer is lost, the ship cannot know whether shore stored
the batch, so it has to resend to avoid loss, and shore has to skip what it has to avoid
duplicates. The first run had no such check on shore and stored 16 records twice.

## 5. Where the numbers come from

| Value | Basis |
| --- | --- |
| Link, 256kbps target | top of the guaranteed VSAT rates, 32–256kbps ([Marlink](https://satnews.com/2017/04/25/marlink-sees-the-needs-for-those-at-sea-expanded-sealink-business-vsat-plan/)); toxiproxy's units make it 254kbps |
| Round trip, 550ms | measured ping over geostationary satellites ([Satellite Today](https://www.satellitetoday.com/telecom/2009/09/01/minimizing-latency-in-satellite-networks/)) |
| Event size, 500B | general SIEM figure for Windows logs, not ship data ([QMasters](https://qmasters.co/resources/calculator)); 569B on disk with number and timestamp |
| Outage, 12 hours | **estimate**: a terminal switched off in port; no public figure found |
| Event rate, 1 per second | **no basis**: lowered from 10 so that a run fits in 30 minutes |
| Onboard disk limit, 10GB | **no basis** |

Catch-up time grows with the outage length and the event rate, so it describes these inputs, not a
real ship. By the same arithmetic, 10 events per second would take about 2.2 hours instead of 11.4
minutes.

## 6. What the runs showed

Apple M4 Pro, 24GB; Docker VM with 12 CPUs. One run per column, 12 simulated hours of outage
compressed into 5 minutes; everything after the reconnect runs in real time.

| | 200-record batches, no check on shore | 2,000-record batches, unique `seq` | Criterion |
| --- | --- | --- | --- |
| Backlog at reconnect | 43,195 records | 43,074 records | — |
| Lost / missing numbers | 0 / 0 | 0 / 0 | 0 / 0 |
| Duplicates | 16 | 0 | 0 |
| Catch-up time | 15.9 min | 14.1 min | 9.1–13.7 min |
| Link in use while catching up | ~84% | ~94% | — |

Catch-up still misses its criterion. The criterion is ±20% around a prediction of 11.4 minutes,
built on the estimates in §5; it is not an operational requirement. The prediction also counted
500B per record on a 256kbps link. With the real 569B and 254kbps, a link that is never idle needs
about 13.1 minutes.

The link goes idle between batches because the forwarder waits for each answer. Larger batches
make that wait a smaller share of the time. The wait was about 2.3s per batch where 0.7s was
expected, and the extra 1.5s is unexplained.

## 7. What breaks first

- **A crash in the middle of a write blocks the forwarder.** After a restart the collector appends
  to the torn last line and produces one invalid line. Shore answers 400 to any batch that
  contains it, and the forwarder resends that batch forever. The invalid line was reproduced in a
  unit test on 2027-01-02; the rest follows from the code. Not fixed.
- **The onboard log is never trimmed.** Acknowledged records stay on disk. At 1 event per second,
  10GB fills in about 218 days (estimate), and then collection stops even with a healthy link.
- **A slower link never finishes a batch.** At 64kbps a full batch needs 142s, longer than the
  120s timeout.
- **Shore's PostgreSQL has no volume.** Restarting its container loses every record, and the ship
  does not resend what was already acknowledged.
- **Nothing is encrypted or authenticated.** Anyone who can reach shore can post records.
- **One ship only.** `seq` is unique across the whole table, so a second ship would collide with
  the first.
