#!/usr/bin/env python3
"""Turn one experiments/01/runs/<run>/ directory into the P1–P5 numbers.

    python3 experiments/01/analyze.py experiments/01/runs/<run>

P1  k6 end-to-end GetFeatures p99.9 per one-minute window, rejections included (k6 records a
    duration for every call, whatever its status).
P2  rejections / requests over 100ms poll intervals that do not touch a fault: from 1s before a
    stall or pause is issued until 5s (the P5 budget) after it ends.
P3  rejections from 200ms before a stall is issued until 2s after the command returns.
P4  first time the alert shows in Alertmanager's API minus the time `docker pause` returned.
P5  start of the first poll interval after `docker unpause` returned with no rejection, minus
    that return time. The first version took the last rejection within 30s instead; the healthy
    baseline at this load also rejects in small bursts, so that measured baseline noise, not
    recovery. Rejections in the 30s after the rate first reaches 0 are reported as residual.
"""
import csv
import json
import os
import re
import sys

P1_MS, P2_RATE, P4_S, P5_S = 30.0, 0.0001, 15.0, 5.0


def k6_summary(path):
    text = open(path).read()
    start = text.index('{\n  "latency"')
    return json.JSONDecoder().raw_decode(text[start:])[0]


def intervals(path):
    """(start_ms, end_ms, requests, rejected, limiter_unavailable) between consecutive good rows."""
    rows = [r for r in csv.DictReader(open(path)) if r["incoming"]]
    out = []
    for prev, cur in zip(rows, rows[1:]):
        rejected_prev = int(prev["rate_limited"]) + int(prev["limiter_unavailable"])
        rejected_cur = int(cur["rate_limited"]) + int(cur["limiter_unavailable"])
        out.append((int(prev["ts_ms"]), int(cur["ts_ms"]),
                    int(cur["incoming"]) - int(prev["incoming"]),
                    rejected_cur - rejected_prev,
                    int(cur["limiter_unavailable"]) - int(prev["limiter_unavailable"])))
    return out


def main(run_dir):
    meta = json.load(open(os.path.join(run_dir, "meta.json")))
    events = json.load(open(os.path.join(run_dir, "events.json")))
    summary = k6_summary(os.path.join(run_dir, "k6.log"))
    series = intervals(os.path.join(run_dir, "poll.csv"))
    t0 = meta["t0"]["host_ms"]
    measured_from = t0 + meta["warmup_s"] * 1000
    measured_to = measured_from + meta["args"]["windows"] * meta["window_s"] * 1000
    result = {"run": os.path.basename(os.path.normpath(run_dir)), "commit": meta["commit"], "dirty": meta["dirty"],
              "machine": f'{meta["cpu"]}; Docker VM {meta["docker"]}'}

    # P1
    windows = {}
    for name, values in summary["latencyByEndpoint"].items():
        m = re.fullmatch(r"grpc_req_duration\{endpoint:features_single,window:(\d+)\}", name)
        if m:
            windows[int(m.group(1))] = {k: round(values[k], 2) for k in ("med", "p(99)", "p(99.9)", "max")}
    for name, count in summary.get("rejectionsByTag", {}).items():
        m = re.fullmatch(r"grpc_rejections\{endpoint:features_single,window:(\d+)\}", name)
        if m and int(m.group(1)) in windows:
            windows[int(m.group(1))]["k6_rejections"] = count
    result["P1_windows"] = windows
    result["P1_pass"] = all(w["p(99.9)"] <= P1_MS for w in windows.values())

    # P2
    faults = []
    for e in events:
        if e["type"] == "stall":
            faults.append((e["issued_ms"] - 1000, e["done_ms"] + 5000))
        elif e["type"] == "pause":
            pause_start = e["issued_ms"] - 1000
        elif e["type"] == "unpause":
            faults.append((pause_start, e["done_ms"] + 5000))
    healthy = [s for s in series
               if s[0] >= measured_from and s[1] <= measured_to
               and not any(s[1] > lo and s[0] < hi for lo, hi in faults)]
    requests = sum(s[2] for s in healthy)
    rejected = sum(s[3] for s in healthy)
    result["P2"] = {"requests": requests, "rejected": rejected,
                    "rate": rejected / requests if requests else None,
                    "pass": requests > 0 and rejected / requests <= P2_RATE}

    # P3
    result["P3_per_stall"] = [
        sum(s[3] for s in series if s[1] > e["issued_ms"] - 200 and s[0] < e["done_ms"] + 2000)
        for e in events if e["type"] == "stall"]

    # P4, P5
    pause = next((e for e in events if e["type"] == "pause"), None)
    unpause = next((e for e in events if e["type"] == "unpause"), None)
    alert = next((e for e in events if e["type"] == "alert_seen"), None)
    if pause and alert:
        p4 = None if alert["ms"] is None else (alert["ms"] - pause["done_ms"]) / 1000
        result["P4"] = {"seconds": p4, "pass": p4 is not None and p4 <= P4_S}
    if unpause:
        after = [s for s in series if s[1] > unpause["done_ms"]]
        recovered = next(s for s in after if s[2] > 0 and s[3] == 0)
        p5 = max(0.0, (recovered[0] - unpause["done_ms"]) / 1000)
        residual = [s for s in after if recovered[0] <= s[0] and s[1] <= recovered[0] + 30000]
        result["P5"] = {"seconds": p5, "pass": p5 <= P5_S,
                        "residual_rejections_next_30s": sum(s[3] for s in residual),
                        "residual_requests_next_30s": sum(s[2] for s in residual)}
        during = [s for s in series if s[0] >= pause["done_ms"] and s[1] <= unpause["issued_ms"]]
        result["during_pause"] = {"requests": sum(s[2] for s in during), "rejected": sum(s[3] for s in during)}

    json.dump(result, open(os.path.join(run_dir, "results.json"), "w"), indent=2)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
