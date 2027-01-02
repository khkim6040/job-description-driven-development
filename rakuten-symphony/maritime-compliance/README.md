# rakuten-symphony / maritime-compliance

> Source posting: **(T&I) Backend Product Engineer**, Rakuten Symphony Korea —
> [wanted.co.kr/wd/388702](https://www.wanted.co.kr/wd/388702).
> Archived in [jd.md](jd.md) on 2026-12-11, with the full posting text.
> This is an independent, local reconstruction. It is not affiliated with Rakuten Symphony,
> contains no company code, and runs entirely on synthetic data.

The posting describes a cybersecurity compliance platform for ships: it has to produce audit
evidence and run both on board and on land. This folder rebuilds one path of it. A ship keeps
recording audit events while its satellite link is down, and after the link returns it sends them
to shore with no loss and no duplicates.

[architecture.md](architecture.md) has the mapping to the posting, the source of every number, and
what breaks first. [Experiment 01](experiments/01-evidence-backfill-after-link-outage.md) (in
Korean) has the predictions, runs and retro.

## What is here

| Path | What it is |
| --- | --- |
| `src/go/cmd/simulator` | emits the five audit event kinds UR E27 lists |
| `src/go/cmd/ship-agent` | numbers each record, writes it to disk, sends batches to shore |
| `src/go/cmd/shore` | stores batches in PostgreSQL, skips numbers it already has |
| `deploy/` | manifests for a one-node kind cluster: `ship`, `link` (toxiproxy), `shore` |
| `experiments/01/` | the runner, the analysis script and the recorded runs |

## Run it

You need Docker, [kind](https://kind.sigs.k8s.io), kubectl, Go 1.27 and Python 3. `go install` puts
kind in `~/go/bin`, which has to be on your `PATH`. The kind node used about 1.4GiB when idle.

```bash
cd rakuten-symphony/maritime-compliance
python3 experiments/01/run.py up     # cluster, images, services; safe to re-run
python3 experiments/01/run.py run    # the experiment, about 25 minutes
```

`run` empties shore's table and the ship's disk first. It then runs 3 minutes of normal operation
and a 5-minute outage that carries 12 hours of events, reconnects, and waits for the backlog to
drain. For a shorter backlog, use `run --sim-hours 2`.

The results are printed and saved to `experiments/01/runs/<run>/result.md`. To ask shore directly:

```bash
kubectl --context kind-maritime-compliance port-forward -n shore svc/shore 8080:8080 &
curl -s localhost:8080/evidence/summary
```

Unit tests and teardown:

```bash
(cd src/go && go test ./...)
kind delete cluster --name maritime-compliance
```

## Reading the result

The posting states no numbers, so the thresholds are this repository's own.

| Criterion | Threshold | Latest run (`20261215T122606Z`) |
| --- | --- | --- |
| Records lost | 0 | 0 |
| Duplicates on shore | 0 | 0 |
| Missing sequence numbers | 0 | 0 |
| Time from reconnect to a backlog of 5 or fewer | 9.1–13.7 min | **14.1 min, missed** |

The catch-up threshold comes from a prediction built on estimated inputs, not from an operational
requirement ([architecture.md §6](architecture.md#6-what-the-runs-showed)).

What this setup cannot show: packet loss, a link whose speed varies, separate ship and shore
hardware, more than one ship, or whether a record was altered on board.
