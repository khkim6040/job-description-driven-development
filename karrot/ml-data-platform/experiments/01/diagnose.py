#!/usr/bin/env python3
"""Where do GetFeatures calls over 30ms come from? Reads one experiments/01/runs/<run>/.

    python3 experiments/01/diagnose.py experiments/01/runs/<run>

1. p99.9 per window for all calls, OK only (status 0) and limiter-down only (status 14).
2. Every call k6 saw take >= 30ms, joined by x-request-id to the server's slow log (>= 15ms in
   the handler). No server line means the handler took < 15ms: the rest was spent outside it
   (k6, the network stack, gRPC queueing, the scheduler).
3. How bunched those calls are: 100ms buckets ranked by count, and what overlaps the worst ones
   (a Go GC, a JVM GC pause in DynamoDB Local, the idle canary waking 5ms+ late, a fault).
"""
import json
import os
import re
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
    json.dump(out, open(os.path.join(run_dir, "diagnosis.json"), "w"), indent=2)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
