#!/usr/bin/env python3
"""Per-window tables for one experiment 01 run.

Produce ack for post-service and event-collector, from their CSVs: p50/p95/p99/max over
successful calls with one value per record (an event-collector batch of 100 counts 100 times),
failures and the longest time to a failure, judged against P1 (p95 <= 3ms), P2 (p99 <= 5ms) and
P3 (no failures). Recorded only: k6 API latency and failures, consumer lag (max per window) and
VM canary stalls (wake-ups 5ms or more late). Windows follow meta.json; timestamps are the VM's.
Writes results.json into the run folder and prints Markdown tables.

    python3 experiments/01/analyze.py experiments/01/runs/<UTC timestamp>
"""
import csv
import glob
import json
import math
import os
import re
import sys

P95_MS, P99_MS, MAX_FAILURES = 3, 5, 0
PRODUCERS = ("post-service", "event-collector")
LATE = re.compile(r"late start_ms=(\d+) late_ms=([\d.]+)")


def percentile(values, p):
    """Nearest rank over sorted values."""
    return values[max(0, math.ceil(p / 100 * len(values)) - 1)] if values else None


def window_of(ms, meta):
    w = math.floor((ms - meta["start_ms"]) / (meta["window_s"] * 1000))
    return w + 1 if 0 <= w < meta["windows"] else None


def load(run, name, default):
    path = os.path.join(run, name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f) if name.endswith(".json") else f.read()


def produce(run, producer, meta):
    ok = {w: [] for w in range(1, meta["windows"] + 1)}
    failed = {w: [] for w in ok}
    for path in glob.glob(os.path.join(run, f"{producer}-*.csv")):
        with open(path) as f:
            for row in csv.DictReader(f):
                w = window_of(int(row["start_unix_us"]) / 1000, meta)
                if w is None:
                    continue
                records, ms = int(row["records"]), int(row["latency_us"]) / 1000
                if row["error"]:
                    failed[w].append((records, ms, row["error"]))
                else:
                    ok[w].extend([ms] * records)
    rows = {}
    for w, values in ok.items():
        values.sort()
        p95, p99, failures = percentile(values, 95), percentile(values, 99), sum(r for r, _, _ in failed[w])
        rows[w] = {
            "records_ok": len(values), "p50_ms": percentile(values, 50), "p95_ms": p95, "p99_ms": p99,
            "max_ms": values[-1] if values else None, "failures": failures,
            "max_ms_to_failure": max((ms for _, ms, _ in failed[w]), default=None),
            "errors": sorted({e for _, _, e in failed[w]}),
            "P1": p95 is not None and p95 <= P95_MS, "P2": p99 is not None and p99 <= P99_MS,
            "P3": failures <= MAX_FAILURES,
        }
    return rows


def k6(run, meta):
    metrics = load(run, "k6-summary.json", {}).get("metrics", {})
    rows = {}
    for w in range(1, meta["windows"] + 1):
        for s in ("post", "feed"):
            d = metrics.get(f"http_req_duration{{scenario:{s},window:{w}}}", {}).get("values", {})
            f = metrics.get(f"http_req_failed{{scenario:{s},window:{w}}}", {}).get("values", {})
            rows.setdefault(w, {})[s] = {"requests": d.get("count"), "p95_ms": d.get("p(95)"),
                                         "p99_ms": d.get("p(99)"), "max_ms": d.get("max"), "failed": f.get("passes")}
    totals = {m: metrics.get(m, {}).get("values", {}).get("count", 0) for m in ("http_reqs", "dropped_iterations")}
    return rows, totals


def lag(run, meta):
    rows = {}
    for series in load(run, "prom.json", {}).get("consumer_lag", []):
        group = series["metric"].get("consumergroup", "?")
        for t, v in series["values"]:
            if w := window_of(float(t) * 1000, meta):
                rows.setdefault(w, {})[group] = max(rows.get(w, {}).get(group, 0), float(v))
    return rows


def canary(run, meta):
    rows = {}
    for m in LATE.finditer(load(run, "canary.log", "")):
        if w := window_of(int(m[1]), meta):
            row = rows.setdefault(w, {"stalls": 0, "max_ms": 0.0})
            row["stalls"] += 1
            row["max_ms"] = max(row["max_ms"], float(m[2]))
    return rows


def counters(run, meta):
    """Per window, from Prometheus' 5s samples: the most under-replicated partitions at once (summed
    over brokers), ISR shrinks and expands (counter increases summed over brokers), and
    feed-service's dropped and failed events (increases) and longest queue."""
    prom = load(run, "prom.json", {})
    rows = {w: dict.fromkeys(("urp_max", "isr_shrinks", "isr_expands", "feed_dropped", "feed_failed",
                              "feed_queue_max"), 0) for w in range(1, meta["windows"] + 1)}
    gauges = {"feed_queue_length": "feed_queue_max"}
    increases = {"feed_events_dropped_total": "feed_dropped", "feed_events_failed_total": "feed_failed"}
    urp = {}
    for s in prom.get("under_replicated", []):
        for t, v in s["values"]:
            urp[t] = urp.get(t, 0) + float(v)
    series = [("urp_max", {"values": sorted(urp.items())}, max)]
    series += [(key, s, sum) for key in ("isr_shrinks", "isr_expands") for s in prom.get(key, [])]
    for s in prom.get("feed", []):
        name = s["metric"].get("__name__")
        if name in gauges:
            series.append((gauges[name], s, max))
        elif name in increases:
            series.append((increases[name], s, sum))
    for key, s, how in series:
        prev = float(s["values"][0][1]) if s["values"] else 0
        for t, v in s["values"]:
            if w := window_of(float(t) * 1000, meta):
                # gauges keep their highest sample; counters add the step from the previous sample
                rows[w][key] = max(rows[w][key], float(v)) if how is max else rows[w][key] + float(v) - prev
            prev = float(v)
    return rows


def fmt(v):
    return "–" if v is None else f"{v:.1f}" if isinstance(v, float) else str(v)


def main(run):
    meta = load(run, "meta.json", None)
    faults = {window_of(e["stop_ms"], meta): e for e in load(run, "events.json", [])}
    results = {
        "run": meta["run"], "commit": meta["commit"], "dirty": meta["dirty"], "clock_offset_ms": meta["clock_offset_ms"],
        "faults": faults, "produce": {p: produce(run, p, meta) for p in PRODUCERS},
    }
    results["k6"], results["k6_totals"] = k6(run, meta)
    results["lag"], results["canary"] = lag(run, meta), canary(run, meta)
    results["counters"] = counters(run, meta)
    with open(os.path.join(run, "results.json"), "w") as f:
        json.dump(results, f, indent=1)

    windows = range(1, meta["windows"] + 1)
    fault = lambda w: (f"{faults[w]['pod']} {faults[w]['cont_ms'] - faults[w]['stop_ms']:.0f}ms"  # noqa: E731
                       if w in faults else "")
    print(f"run {meta['run']} commit {meta['commit'][:7]}{' (dirty)' if meta['dirty'] else ''}, "
          f"VM clock offset {meta['clock_offset_ms']:.0f}ms\n")
    for p in PRODUCERS:
        print(f"{p} produce ack (ms, successful calls; P1 p95<={P95_MS}, P2 p99<={P99_MS}, P3 failures<={MAX_FAILURES})\n")
        print("| window | fault | records | p50 | p95 | p99 | max | failures | max to failure | P1 | P2 | P3 |")
        print("|---|---|---|---|---|---|---|---|---|---|---|---|")
        for w in windows:
            r = results["produce"][p][w]
            ok = lambda k: "pass" if r[k] else "FAIL"  # noqa: E731
            print(f"| {w} | {fault(w)} | {r['records_ok']} | {fmt(r['p50_ms'])} | {fmt(r['p95_ms'])} | "
                  f"{fmt(r['p99_ms'])} | {fmt(r['max_ms'])} | {r['failures']} | {fmt(r['max_ms_to_failure'])} | "
                  f"{ok('P1')} | {ok('P2')} | {ok('P3')} |")
        print()
    print("Recorded only: k6 API latency (ms), consumer lag (max records), VM canary stalls\n")
    groups = sorted({g for row in results["lag"].values() for g in row})
    print("| window | fault | post p95 | post p99 | post max | post failed | feed p99 | feed max | feed failed | "
          + " | ".join(f"lag {g}" for g in groups) + " | canary stalls | canary max |")
    print("|---" * (11 + len(groups)) + "|")
    for w in windows:
        post, feed = results["k6"][w]["post"], results["k6"][w]["feed"]
        c = results["canary"].get(w, {"stalls": 0, "max_ms": None})
        print(f"| {w} | {fault(w)} | {fmt(post['p95_ms'])} | {fmt(post['p99_ms'])} | {fmt(post['max_ms'])} | "
              f"{fmt(post['failed'])} | {fmt(feed['p99_ms'])} | {fmt(feed['max_ms'])} | {fmt(feed['failed'])} | "
              + " | ".join(fmt(results["lag"].get(w, {}).get(g)) for g in groups)
              + f" | {c['stalls']} | {fmt(c['max_ms'])} |")
    print("\nRecorded only: brokers and feed-service (Prometheus, 5s samples)\n")
    print("| window | fault | under-replicated max | ISR shrinks | ISR expands | feed dropped | feed failed | "
          "feed queue max |")
    print("|---" * 8 + "|")
    for w in windows:
        c = results["counters"][w]
        print(f"| {w} | {fault(w)} | {c['urp_max']:.0f} | {c['isr_shrinks']:.0f} | {c['isr_expands']:.0f} | "
              f"{c['feed_dropped']:.0f} | {c['feed_failed']:.0f} | {c['feed_queue_max']:.0f} |")
    print(f"\nk6 totals: {results['k6_totals']}")


if __name__ == "__main__":
    main(sys.argv[1])
