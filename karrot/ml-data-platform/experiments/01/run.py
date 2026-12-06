#!/usr/bin/env python3
"""Experiment 01 run.

Brings up Redis (rate limiter), DynamoDB Local (feature store), the Go serving service,
Prometheus and Alertmanager; seeds DynamoDB; then drives k6 at --rps GetFeatures/s (plus
--batch-rps BatchGetFeatures/s) for a 30s warm-up and --windows one-minute windows, injecting
faults on the host clock:

- every window except PAUSE_WINDOW: `DEBUG SLEEP 0.09` (a 90ms Redis stall) at +30s;
- PAUSE_WINDOW: `docker pause redis` from +15s to +45s (Redis accepts TCP but never answers).

Everything lands in experiments/01/runs/<UTC timestamp>/: meta.json, events.json, poll.csv
(serving counters every 100ms), k6.log (with k6's JSON summary at the end and every GetFeatures
over 30ms) and services.log (serving's slow-request and GC lines, DynamoDB Local's GC lines and the
canary's late wake-ups, cgroupstat's CPU samples, each with Docker's timestamp) and host-top.txt
(the Mac's own `top` every second, each line prefixed with the host's epoch ms). analyze.py and
diagnose.py read it.

    python3 experiments/01/run.py              # the experiment
    python3 experiments/01/run.py --no-faults --windows 1   # harness smoke test
"""
import argparse
import json
import os
import re
import subprocess
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # karrot/ml-data-platform
COMPOSE = ["docker", "compose", "-f", "docker-compose.yml", "-f", "experiments/01/compose.yml",
           "--profile", "dynamodb", "--profile", "loadtest"]
WARMUP, WINDOW = 30, 60
STALL_AT, STALL_SECONDS = 30, "0.09"
PAUSE_WINDOW, PAUSE_AT, PAUSE_SECONDS = 6, 15, 30
CALLERS = "svc-a,svc-b,svc-c,svc-d"
SERVING = "http://localhost:8080"
ALERTMANAGER = "http://localhost:9093"


def now_ms():
    return int(time.time() * 1000)


def compose(*args, **kwargs):
    return subprocess.run(COMPOSE + list(args), cwd=ROOT, check=True, **kwargs)


def get_json(url, timeout=1.0):
    with urllib.request.urlopen(url, timeout=timeout) as response:
        return json.load(response)


def capture(*cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True).stdout.strip()


def wait_until(ms):
    delay = (ms - now_ms()) / 1000
    if delay > 0:
        time.sleep(delay)


def poll(path, stop):
    """Serving counters every 100ms on the host clock; a blank row means the scrape failed."""
    with open(path, "w") as out:
        out.write("ts_ms,incoming,rate_limited,limiter_unavailable\n")
        while not stop.is_set():
            started = now_ms()
            try:
                m = get_json(SERVING + "/metrics", timeout=0.5)
                rejected = m["rejected"]
                out.write(f"{started},{m['incoming']},{rejected['rateLimited']},{rejected['limiterUnavailable']}\n")
            except Exception:  # noqa: BLE001 - a failed scrape is data, not a crash
                out.write(f"{started},,,\n")
            time.sleep(max(0.0, 0.1 - (now_ms() - started) / 1000))


def host_top(path, stop):
    """The host's CPU idle and busiest processes every second: the Docker VM competes with them."""
    top = subprocess.Popen(["top", "-l", "0", "-s", "1", "-n", "8", "-o", "cpu", "-stats", "command,cpu"],
                           stdout=subprocess.PIPE, text=True)
    with open(path, "w") as out:
        for line in top.stdout:
            out.write(f"{now_ms()} {line}")
            if stop.is_set():
                break
    top.kill()


def alert_active():
    try:
        alerts = get_json(ALERTMANAGER + "/api/v2/alerts?active=true")
    except Exception:  # noqa: BLE001
        return False
    return any(a["labels"].get("alertname") == "FeatureServingRejecting" for a in alerts)


def stall(events):
    issued = now_ms()
    compose("exec", "-T", "redis", "redis-cli", "DEBUG", "SLEEP", STALL_SECONDS, stdout=subprocess.DEVNULL)
    events.append({"type": "stall", "issued_ms": issued, "done_ms": now_ms()})


def pause(events):
    issued = now_ms()
    compose("pause", "redis")
    paused = now_ms()
    events.append({"type": "pause", "issued_ms": issued, "done_ms": paused})
    alert_ms = None
    while now_ms() < paused + PAUSE_SECONDS * 1000:
        if alert_ms is None and alert_active():
            alert_ms = now_ms()
        time.sleep(0.25)
    issued = now_ms()
    compose("unpause", "redis")
    events.append({"type": "unpause", "issued_ms": issued, "done_ms": now_ms()})
    events.append({"type": "alert_seen", "ms": alert_ms})


def main():
    parser = argparse.ArgumentParser()
    # Scaled to this laptop: 10,000 rps needed ~6.5 of the Mac's 12 cores and missed p99.9 from
    # host CPU contention alone (experiment 01 diagnosis).
    parser.add_argument("--rps", type=int, default=2000)
    parser.add_argument("--batch-rps", type=int, default=4)
    parser.add_argument("--windows", type=int, default=10)
    parser.add_argument("--no-faults", action="store_true")
    args = parser.parse_args()

    started_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    out_dir = os.path.join(HERE, "runs", time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()))
    os.makedirs(out_dir)

    compose("stop", "feature-pipeline", "kafka")
    compose("up", "-d", "--build", "redis", "dynamodb-local", "prometheus", "alertmanager", "canary", "cgroupstat")
    compose("up", "-d", "--build", "--force-recreate", "--no-deps", "feature-serving")
    compose("run", "--rm", "dynamodb-seed")
    for _ in range(60):
        try:
            get_json(SERVING + "/healthz")
            break
        except Exception:  # noqa: BLE001
            time.sleep(1)
    if alert_active():
        raise SystemExit("FeatureServingRejecting is already active; wait for it to resolve")

    duration = WARMUP + WINDOW * args.windows
    meta = {
        "args": vars(args),
        "cpu": capture("sysctl", "-n", "machdep.cpu.brand_string"),
        "docker": capture("docker", "info", "--format", "{{.NCPU}} CPUs, {{.MemTotal}} bytes, engine {{.ServerVersion}}"),
        "commit": capture("git", "rev-parse", "HEAD"),
        "dirty": bool(capture("git", "status", "--porcelain")),
        "warmup_s": WARMUP, "window_s": WINDOW, "callers": CALLERS,
    }

    stop = threading.Event()
    poller = threading.Thread(target=poll, args=(os.path.join(out_dir, "poll.csv"), stop))
    poller.start()
    host = threading.Thread(target=host_top, args=(os.path.join(out_dir, "host-top.txt"), stop))
    host.start()

    k6 = subprocess.Popen(
        COMPOSE + ["run", "--rm",
                   "-e", f"SINGLE_RPS={args.rps}", "-e", f"BATCH_RPS={args.batch_rps}", "-e", f"DURATION={duration}s",
                   "-e", f"WARMUP_SECONDS={WARMUP}", "-e", f"WINDOW_SECONDS={WINDOW}", "-e", f"CALLERS={CALLERS}",
                   "-e", "SLOW_LOG_MS=30", "k6"],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    t0 = {}
    started = threading.Event()

    def pump():
        with open(os.path.join(out_dir, "k6.log"), "w") as log:
            for line in k6.stdout:
                log.write(line)
                match = re.search(r"T0 (\d{13})", line)
                if match and not started.is_set():
                    t0.update(k6_ms=int(match.group(1)), host_ms=now_ms())
                    started.set()

    reader = threading.Thread(target=pump)
    reader.start()
    if not started.wait(120):
        raise SystemExit("k6 never printed T0")
    meta["containers"] = dict(line.split(" ", 1) for line in capture(
        "docker", "ps", "--format", '{{.ID}} {{.Label "com.docker.compose.service"}}').splitlines())

    events = []
    if not args.no_faults:
        for w in range(args.windows):
            window_start = t0["host_ms"] + (WARMUP + WINDOW * w) * 1000
            if w == PAUSE_WINDOW:
                wait_until(window_start + PAUSE_AT * 1000)
                pause(events)
            else:
                wait_until(window_start + STALL_AT * 1000)
                stall(events)

    k6.wait()
    reader.join()
    time.sleep(1)
    stop.set()
    poller.join()
    host.join()
    meta["t0"] = t0
    with open(os.path.join(out_dir, "services.log"), "w") as f:
        compose("logs", "--timestamps", "--no-color", "--no-log-prefix", "--since", started_at,
                "feature-serving", "dynamodb-local", "canary", "cgroupstat", stdout=f)
    with open(os.path.join(out_dir, "meta.json"), "w") as f:
        json.dump(meta, f, indent=2)
    with open(os.path.join(out_dir, "events.json"), "w") as f:
        json.dump(events, f, indent=2)
    print(out_dir)


if __name__ == "__main__":
    main()
