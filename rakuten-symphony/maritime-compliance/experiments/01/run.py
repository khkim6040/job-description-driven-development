#!/usr/bin/env python3
"""Experiment 01: cut the ship-to-shore link for a simulated 12 hours, reconnect, and watch the
onboard backlog drain to shore.

    python3 experiments/01/run.py up                    # cluster, images, services
    python3 experiments/01/run.py run                   # the experiment (~20-28 minutes)
    python3 experiments/01/run.py run --sim-hours 2     # shorter backlog, harness shakedown
    kind delete cluster --name maritime-compliance      # tear down

`up` creates the kind cluster, cross-compiles the Go services, loads the image and applies
deploy/. It is safe to re-run; it rebuilds and restarts the services.

`run` empties shore's table, restarts the ship with an empty evidence disk, and puts the delay
and bandwidth toxics on the link. Then: NORMAL seconds at speed 1; OUTAGE seconds with the link
silent (toxiproxy `timeout` toxic, timeout=0: bytes are dropped, connections stay open; the
shore-to-ship direction goes first, the other 2s later) while the
simulator runs at sim-hours*3600/OUTAGE times speed; then the toxic comes off, speed returns to 1,
and the run waits until the backlog is at most CAUGHT_UP records or CAP seconds pass. It stops
the simulator, lets the last batch through, dumps shore's table and runs analyze.py.
"""
import argparse
import csv
import json
import os
import platform
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # rakuten-symphony/maritime-compliance
RUNS = os.path.join(HERE, "runs")
CLUSTER = "maritime-compliance"
IMAGE = "maritime-compliance:dev"
CTX = f"kind-{CLUSTER}"

LATENCY_MS = 275      # per direction: 550ms round trip
RATE_KB = 31          # toxiproxy counts 1024-byte KB: 31 KB/s = 254 kbps (32 would be 262)
CAUGHT_UP = 5         # backlog (written - acked) at or below this counts as caught up
SETTLE = 30           # after catching up, keep running this long
CUT_GAP = 2           # longer than one forwarder cycle (round trip + 1s flush wait)
DRAIN = 15            # after stopping the simulator, wait for the last batch


def sh(*cmd, check=True, capture=False, cwd=ROOT, env=None):
    return subprocess.run(cmd, check=check, cwd=cwd, env=env, text=True, stdout=subprocess.PIPE if capture else None)


def kubectl(*args, **kw):
    return sh("kubectl", "--context", CTX, *args, **kw)


def toxic(*args, check=True):
    return kubectl("exec", "-n", "link", "deploy/toxiproxy", "--", "/toxiproxy-cli", "toxic", *args, check=check, capture=True)


def set_speed(v):
    tmp = os.path.join(RUNS, "speed.tmp")
    with open(tmp, "w") as f:
        f.write(str(v))
    os.replace(tmp, os.path.join(RUNS, "speed"))


def up():
    os.makedirs(RUNS, exist_ok=True)
    set_speed(0)
    if CLUSTER not in sh("kind", "get", "clusters", capture=True).stdout.split():
        sh("kind", "create", "cluster", "--name", CLUSTER, "--config", "deploy/kind.yaml")
    go = os.path.join(ROOT, "src", "go")
    sh("go", "build", "-o", "bin/", "./cmd/...", cwd=go, env={**os.environ, "CGO_ENABLED": "0", "GOOS": "linux", "GOARCH": platform.machine().replace("x86_64", "amd64")})
    sh("docker", "build", "-q", "-t", IMAGE, ".", cwd=go)
    sh("kind", "load", "docker-image", IMAGE, "--name", CLUSTER)
    for f in ("shore", "link", "ship"):
        kubectl("apply", "-f", f"deploy/{f}.yaml")
    for ns, names in (("shore", ("postgres", "shore")), ("link", ("toxiproxy",)), ("ship", ("ship-agent", "simulator"))):
        for n in names:
            kubectl("rollout", "restart", "-n", ns, f"deploy/{n}")
            kubectl("rollout", "status", "-n", ns, f"deploy/{n}", "--timeout=300s")


def last_row(path):
    try:
        with open(path) as f:
            rows = list(csv.DictReader(f))
        return rows[-1] if rows else None
    except FileNotFoundError:
        return None


def run(a):
    run_id = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    out = os.path.join(RUNS, run_id)
    os.makedirs(out)
    speed = a.sim_hours * 3600 / a.outage
    marks = {"run": run_id, "sim_hours": a.sim_hours, "outage_speed": speed, "normal_s": a.normal, "outage_s": a.outage,
             "cap_s": a.cap, "caught_up_backlog": CAUGHT_UP, "latency_ms_each_way": LATENCY_MS, "rate_kb_s": RATE_KB}

    set_speed(0)
    for name in ("lat_up", "lat_down", "bw_up", "bw_down", "cut_up", "cut_down"):
        toxic("remove", "-n", name, "sat", check=False)
    toxic("add", "-t", "latency", "-a", f"latency={LATENCY_MS}", "-u", "-n", "lat_up", "sat")
    toxic("add", "-t", "latency", "-a", f"latency={LATENCY_MS}", "-d", "-n", "lat_down", "sat")
    toxic("add", "-t", "bandwidth", "-a", f"rate={RATE_KB}", "-u", "-n", "bw_up", "sat")
    toxic("add", "-t", "bandwidth", "-a", f"rate={RATE_KB}", "-d", "-n", "bw_down", "sat")
    kubectl("exec", "-n", "shore", "deploy/postgres", "--", "psql", "-U", "postgres", "-d", "evidence", "-qc", "truncate evidence restart identity")
    for n in ("ship-agent", "simulator"):  # a new RUN value restarts the pod: empty /data, new CSVs
        kubectl("set", "env", "-n", "ship", f"deploy/{n}", f"RUN={run_id}")
        kubectl("rollout", "status", "-n", "ship", f"deploy/{n}", "--timeout=120s")
    ship_csv = os.path.join(out, "ship.csv")
    while last_row(ship_csv) is None:
        time.sleep(1)

    def phase(name, seconds):
        print(f"{time.strftime('%H:%M:%S')} {name} ({seconds}s)", flush=True)
        time.sleep(seconds)

    marks["t_start"] = time.time()
    set_speed(1)
    phase("normal", a.normal)

    # Shore-to-ship goes silent first, ship-to-shore CUT_GAP seconds later, so the outage starts
    # with one batch that shore stored and the ship never heard back about.
    toxic("add", "-t", "timeout", "-a", "timeout=0", "-d", "-n", "cut_down", "sat")
    marks["t_cut"] = time.time()
    set_speed(speed)
    time.sleep(CUT_GAP)
    toxic("add", "-t", "timeout", "-a", "timeout=0", "-u", "-n", "cut_up", "sat")
    marks["t_cut_up"] = time.time()
    phase(f"outage at {speed:g}x", a.outage - CUT_GAP)

    set_speed(1)
    toxic("remove", "-n", "cut_up", "sat")
    toxic("remove", "-n", "cut_down", "sat")
    marks["t_reconnect"] = time.time()
    print(f"{time.strftime('%H:%M:%S')} reconnected, waiting for the backlog (cap {a.cap}s)", flush=True)
    while time.time() - marks["t_reconnect"] < a.cap:
        time.sleep(5)
        row = last_row(ship_csv)
        if row and int(row["written_seq"]) - int(row["acked_seq"]) <= CAUGHT_UP:
            marks["t_caught_up_seen"] = time.time()
            time.sleep(SETTLE)
            break
    set_speed(0)
    marks["t_stop"] = time.time()
    time.sleep(DRAIN)
    marks["t_end"] = time.time()

    with open(os.path.join(out, "shore.csv"), "w") as f:
        f.write("seq,recorded_at,received_at\n")
        f.write(kubectl("exec", "-n", "shore", "deploy/postgres", "--", "psql", "-U", "postgres", "-d", "evidence", "-At", "-F", ",", "-c",
                        "select seq, extract(epoch from recorded_at), extract(epoch from received_at) from evidence order by id", capture=True).stdout)
    for ns, n in (("ship", "ship-agent"), ("ship", "simulator"), ("shore", "shore"), ("link", "toxiproxy")):
        with open(os.path.join(out, f"{n}.log"), "w") as f:
            f.write(kubectl("logs", "-n", ns, f"deploy/{n}", "--tail=-1", capture=True, check=False).stdout or "")
    pf = subprocess.Popen(["kubectl", "--context", CTX, "port-forward", "-n", "link", "deploy/toxiproxy", "18474:8474"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(3)
        with open(os.path.join(out, "toxiproxy-metrics.txt"), "wb") as f:
            f.write(urllib.request.urlopen("http://127.0.0.1:18474/metrics", timeout=10).read())
    except OSError as e:
        print(f"toxiproxy metrics not saved: {e}")
    finally:
        pf.terminate()
    marks["machine"] = {
        "platform": platform.platform(),
        "cpu": sh("sysctl", "-n", "machdep.cpu.brand_string", capture=True, check=False).stdout.strip(),
        "host_mem_bytes": sh("sysctl", "-n", "hw.memsize", capture=True, check=False).stdout.strip(),
        "docker": sh("docker", "info", "--format", "{{.ServerVersion}} cpus={{.NCPU}} mem={{.MemTotal}}", capture=True, check=False).stdout.strip(),
        "commit": sh("git", "rev-parse", "--short", "HEAD", capture=True).stdout.strip(),
        "dirty": bool(sh("git", "status", "--porcelain", "--untracked-files=no", "--", ".", capture=True).stdout.strip()),
    }
    with open(os.path.join(out, "marks.json"), "w") as f:
        json.dump(marks, f, indent=1)
    sh(sys.executable, os.path.join(HERE, "analyze.py"), out)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("up")
    r = sub.add_parser("run")
    r.add_argument("--sim-hours", type=float, default=12)
    r.add_argument("--normal", type=int, default=180)
    r.add_argument("--outage", type=int, default=300)
    r.add_argument("--cap", type=int, default=1200)
    a = p.parse_args()
    up() if a.cmd == "up" else run(a)
