#!/usr/bin/env python3
"""Where do GetFeatures calls over 30ms come from? Reads one experiments/01/runs/<run>/.

    python3 experiments/01/diagnose.py experiments/01/runs/<run>

1. p99.9 per window for all calls, OK only (status 0) and limiter-down only (status 14).
2. Every call k6 saw take >= 30ms, joined by x-request-id to the server's slow log (>= 15ms in
   the handler). No server line means the handler took < 15ms: the rest was spent outside it
   (k6, the network stack, gRPC queueing, the scheduler).
3. How bunched those calls are: 100ms buckets ranked by count, and what overlaps the worst ones
   (a Go GC, a JVM GC pause in DynamoDB Local, the idle canary waking 5ms+ late, a fault).
4. Slow store reads split into waiting for a pooled HTTP connection and request-to-first-byte.
5. The 100 buckets with the most slow calls ("burst") against every other measured bucket: CPU
   used and CPU-pressure stall share per container (cgroupstat), Go scheduler wake-ups that
   waited 10ms or more.
6. The host Mac's CPU idle (host-top.txt): its mean, the busiest host processes, and calls >= 30ms
   per second in the third of seconds with the least host idle against the third with the most.
"""
import json
import os
import re
import statistics
import sys
from collections import Counter
from datetime import datetime


def docker_ms(stamp):
    """2026-12-06T07:05:27.673219926Z -> epoch ms."""
    head, frac = stamp.rstrip("Z").split(".")
    return int(datetime.fromisoformat(head + "+00:00").timestamp() * 1000) + int(frac[:3])


def main(run_dir):
    meta = json.load(open(os.path.join(run_dir, "meta.json")))
    events = json.load(open(os.path.join(run_dir, "events.json")))
    k6_text = open(os.path.join(run_dir, "k6.log")).read()
    services = open(os.path.join(run_dir, "services.log")).read()
    t0 = meta["t0"]["k6_ms"]
    measured_from = t0 + meta["warmup_s"] * 1000
    out = {}

    summary = json.JSONDecoder().raw_decode(k6_text[k6_text.index('{\n  "latency"'):])[0]
    windows = {}
    for name, v in summary["latencyByEndpoint"].items():
        m = re.fullmatch(r"grpc_req_duration\{endpoint:features_single,window:(\d+)(?:,status:(\d+))?\}", name)
        if m:
            key = {None: "all", "0": "ok", "14": "rejected"}[m.group(2)]
            windows.setdefault(int(m.group(1)), {})[key] = round(v["p(99.9)"], 2)
    out["p999_by_window"] = dict(sorted(windows.items()))

    slow = [(m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)) for m in
            re.finditer(r"SLOW id=(\S+) sent_ms=(\d+) took_ms=(\d+) status=(\w+)", k6_text)]
    slow = [s for s in slow if s[1] >= measured_from]
    server = {m.group(1): (float(m.group(2)), float(m.group(3)), m.group(4)) for m in
              re.finditer(r"slow id=(\S+) start_ms=\d+ limiter_ms=([\d.]+) store_ms=([\d.]+) outcome=(\w+)", services)}
    joined = Counter()
    for _, _, _, status in slow:
        joined["k6 " + status] += 1
    for rid, _, took, _ in slow:
        if rid not in server:
            joined["handler < 15ms"] += 1
        else:
            limiter, store, _ = server[rid]
            joined["handler >= 15ms, mostly store" if store >= limiter else "handler >= 15ms, mostly limiter"] += 1
    out["slow_calls_after_warmup"] = len(slow)
    out["slow_calls_split"] = dict(joined)

    go_gc = []  # (start_ms, end_ms, stw_ms)
    for m in re.finditer(r"(\S+Z) gc \d+ @[\d.]+s \d+%: ([\d.]+)\+([\d.]+)\+([\d.]+) ms clock", services):
        end = docker_ms(m.group(1))
        a, b, c = float(m.group(2)), float(m.group(3)), float(m.group(4))
        go_gc.append((end - a - b - c, end, max(a, c)))
    jvm_gc = [(docker_ms(m.group(1)) - float(m.group(2)), docker_ms(m.group(1)), float(m.group(2))) for m in
              re.finditer(r"(\S+Z) \[[\d.]+s\]\[info\]\[gc[^\]]*\] GC\(\d+\) Pause.* ([\d.]+)ms", services)]
    faults = [(e["issued_ms"], e["done_ms"] + 1000) for e in events if "issued_ms" in e]
    canary = [(int(m.group(1)), int(m.group(1)) + 1 + float(m.group(2)), float(m.group(2))) for m in
              re.finditer(r"late start_ms=(\d+) late_ms=([\d.]+)", services)]

    buckets = Counter(s[1] // 100 * 100 for s in slow)
    ranked = buckets.most_common()
    total = len(slow) or 1
    out["share_in_top_buckets"] = {n: round(sum(c for _, c in ranked[:n]) / total, 3) for n in (10, 50, 100)}
    worst = []
    for start, count in ranked[:15]:
        end = start + 100
        near = lambda xs: [x for x in xs if x[0] < end + 30 and x[1] > start - 30]  # noqa: E731
        worst.append({
            "t_s": round((start - t0) / 1000, 1),
            "slow_calls": count,
            "go_gc_stw_ms": [round(x[2], 1) for x in near(go_gc)],
            "jvm_gc_pause_ms": [round(x[2], 1) for x in near(jvm_gc)],
            "canary_late_ms": [round(x[2], 1) for x in near(canary)],
            "fault": bool(near(faults)),
        })
    out["worst_100ms_buckets"] = worst
    out["go_gc"] = {"count": len(go_gc), "max_stw_ms": max((g[2] for g in go_gc), default=0)}
    late = [c for c in canary if c[0] >= measured_from]
    out["canary"] = {"late_wakeups": len(late), "max_late_ms": max((c[2] for c in late), default=0)}
    out["jvm_gc"] = {"count": len(jvm_gc), "max_pause_ms": max((g[2] for g in jvm_gc), default=0)}

    reads = [(float(m.group(1)), int(m.group(2)), float(m.group(3)), float(m.group(4))) for m in re.finditer(
        r"store_ms=([\d.]+) outcome=ok attempts=(\d+) reused=\w+ conn_wait_ms=([\d.]+) ttfb_ms=([\d.]+)", services)]
    reads = [r for r in reads if r[0] >= 15]  # (store, attempts, conn_wait, ttfb)
    if reads:
        out["slow_store_reads"] = {
            "count": len(reads),
            "median_ms": {k: round(statistics.median(r[i] for r in reads), 2)
                          for k, i in (("store", 0), ("conn_wait", 2), ("ttfb", 3))},
            "share_mostly_ttfb": round(sum(r[3] >= r[0] / 2 for r in reads) / len(reads), 3),
            "share_mostly_conn_wait": round(sum(r[2] >= r[0] / 2 for r in reads) / len(reads), 3),
            "retried": sum(r[1] > 1 for r in reads),
        }

    burst = {start for start, _ in ranked[:100]}
    measured_to = measured_from + meta["args"]["windows"] * meta["window_s"] * 1000
    names = meta.get("containers", {})
    samples = []
    for m in re.finditer(r"cg t_ms=(\d+) vm=(\d+)((?: \w+=\d+,\d+)*)", services):
        row = {"vm": (0, int(m.group(2)))}
        for cid, use, some in re.findall(r" (\w+)=(\d+),(\d+)", m.group(3)):
            row[names.get(cid, cid)] = (int(use), int(some))
        samples.append((int(m.group(1)), row))
    groups = {"burst": [], "other": []}
    for (t1, a), (t2, b) in zip(samples, samples[1:]):
        if t1 >= measured_from and t2 <= measured_to:
            span_us = (t2 - t1) * 1000
            d = {k: ((b[k][0] - a[k][0]) / span_us, (b[k][1] - a[k][1]) / span_us) for k in b if k in a}
            groups["burst" if t1 // 100 * 100 in burst or t2 // 100 * 100 in burst else "other"].append(d)
    keys = ("vm", "feature-serving", "dynamodb-local", "k6", "redis")
    out["cpu"] = {g: {"intervals": len(rows), **{k: {
        "cores": round(statistics.fmean(r[k][0] for r in rows if k in r), 2),
        "stall_share": round(statistics.fmean(r[k][1] for r in rows if k in r), 3),
    } for k in keys if any(k in r for r in rows)}} for g, rows in groups.items() if rows}

    sched = [(int(m.group(1)), int(m.group(2))) for m in re.finditer(r"sched t_ms=(\d+) over1ms=\d+ over10ms=(\d+)", services)]
    sched = [(t, n) for t, n in sched if measured_from <= t <= measured_to]
    in_burst = sum(n for t, n in sched if (t - 100) // 100 * 100 in burst or t // 100 * 100 in burst)
    n_other = (measured_to - measured_from) / 100 - len(burst)
    out["go_sched_waits_10ms_per_100ms"] = {"burst": round(in_burst / max(1, len(burst)), 2),
                                            "other": round((sum(n for _, n in sched) - in_burst) / n_other, 3)}
    host_path = os.path.join(run_dir, "host-top.txt")
    if os.path.exists(host_path):
        seconds, current = [], None
        for line in open(host_path):
            ts, _, rest = line.rstrip("\n").partition(" ")
            m = re.match(r"CPU usage: .* ([\d.]+)% idle", rest)
            if m:
                current = {"t": int(ts), "idle": float(m.group(1)), "procs": {}}
                seconds.append(current)
            elif current and (m := re.match(r"(\S.*?)\s+([\d.]+)\s*$", rest)) and not rest.startswith("COMMAND"):
                current["procs"][m.group(1)] = float(m.group(2))
        seconds = [x for x in seconds[1:] if measured_from <= x["t"] <= measured_to]  # first top sample is not an interval
        if len(seconds) >= 3:
            per_second = Counter(s[1] // 1000 for s in slow)
            ranked_idle = sorted((x["idle"], per_second[x["t"] // 1000 - 1] + per_second[x["t"] // 1000]) for x in seconds)
            third = len(ranked_idle) // 3
            procs = Counter()
            for x in seconds:
                procs.update(x["procs"])
            out["host"] = {
                "mean_idle_pct": round(statistics.fmean(x["idle"] for x in seconds), 1),
                "min_idle_pct": min(x["idle"] for x in seconds),
                "busiest_cores": {k: round(v / 100 / len(seconds), 2) for k, v in procs.most_common(8)},
                "slow_calls_per_2s": {
                    "least_idle_third": {"idle_pct": round(statistics.fmean(i for i, _ in ranked_idle[:third]), 1),
                                         "slow": round(statistics.fmean(n for _, n in ranked_idle[:third]))},
                    "most_idle_third": {"idle_pct": round(statistics.fmean(i for i, _ in ranked_idle[-third:]), 1),
                                        "slow": round(statistics.fmean(n for _, n in ranked_idle[-third:]))},
                },
            }
    json.dump(out, open(os.path.join(run_dir, "diagnosis.json"), "w"), indent=2)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
