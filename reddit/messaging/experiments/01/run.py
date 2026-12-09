#!/usr/bin/env python3
"""Experiment 01: freeze one broker at a time and watch produce ack latency on the producers.

    python3 experiments/01/run.py up                          # cluster, Kafka, services
    python3 experiments/01/run.py run                         # the experiment (~16 minutes)
    python3 experiments/01/run.py run --windows 1 --no-faults # harness smoke test
    kind delete cluster --name reddit-messaging               # tear down

`up` creates the kind cluster, installs Strimzi, Kafka, Schema Registry (and registers
proto/events.proto), the services and Prometheus. It is safe to re-run; it rebuilds and
restarts the services.

`run` restarts post-service and event-collector so their produce logs land in
runs/<UTC timestamp>/, starts the background load and the VM canary, and 30s later drives k6 for
a 2-minute warm-up and 12 one-minute windows. At +30s in windows 4, 7 and 10 it sends SIGSTOP to
one broker's java process, sleeps 1s and sends SIGCONT, all in one `kubectl exec`, recording the
STOP and CONT times inside the container; each pause hits a different broker. Then it saves
logs and Prometheus series into the run folder and runs analyze.py.
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # reddit/messaging
CLUSTER = "reddit-messaging"
STRIMZI = "1.3.1"
KAFKA_IMAGE = "quay.io/strimzi/kafka:1.3.1-kafka-4.3.2"
GO_IMAGE = "reddit-messaging-go:dev"
JAVA_IMAGE = "reddit-messaging-ml-features:dev"
K6_IMAGE = "grafana/k6:1.8.3"
BOOTSTRAP = "messaging-kafka-bootstrap:9092"
OUR_DEPLOYMENTS = ["post-service", "feed-service", "event-collector", "search-indexer", "analytics-sink",
                   "ml-features"]

LEAD, WARMUP, WINDOW, WINDOWS = 30, 120, 60, 12
PAUSE_WINDOWS, PAUSE_AT, PAUSE_SECONDS = (4, 7, 10), 30, 1
POST_RPS, FEED_RPS, BACKGROUND_RPS, RECORD_BYTES = 1000, 500, 5000, 1024
POST_VUS, FEED_VUS = 1500, 200

# Finds the broker's java process the way Strimzi's kafka_liveness.sh does, then freezes it.
PAUSE = ('p=; for d in /proc/[0-9]*; do readlink "$d/exe" 2>/dev/null | grep -q java && p=${{d#/proc/}}; done; '
         '[ -n "$p" ] || exit 1; a=$(date +%s%N); kill -STOP "$p"; sleep {s}; kill -CONT "$p"; '
         'b=$(date +%s%N); echo "$p $a $b"')

PROM_QUERIES = {
    "consumer_lag": "sum by (consumergroup) (kafka_consumergroup_lag)",
    "under_replicated": "sum by (pod) (kafka_server_replicamanager_underreplicatedpartitions)",
    "isr_shrinks": "sum by (pod) (kafka_server_replicamanager_isrshrinks_total)",
    "isr_expands": "sum by (pod) (kafka_server_replicamanager_isrexpands_total)",
    "up": "up",
    "feed": '{__name__=~"feed_.*"}',
}


def now_ms():
    return int(time.time() * 1000)


def wait_until(ms):
    if (delay := (ms - now_ms()) / 1000) > 0:
        time.sleep(delay)


def sh(*cmd, capture=False, cwd=ROOT, **kwargs):
    if not capture:
        print("+", " ".join(cmd), flush=True)
    return subprocess.run(cmd, cwd=cwd, check=True, text=True, capture_output=capture, **kwargs).stdout


def kubectl(*args, **kwargs):
    return sh("kubectl", "--context", f"kind-{CLUSTER}", *args, **kwargs)


def proxy(service, path):
    return f"/api/v1/namespaces/default/services/{service}/proxy{path}"


def prom(path, **params):
    raw = kubectl("get", "--raw", proxy("prometheus:9090", f"{path}?{urllib.parse.urlencode(params)}"), capture=True)
    return json.loads(raw)["data"]["result"]


def build_images():
    arch = sh("docker", "version", "--format", "{{.Server.Arch}}", capture=True).strip()
    env = dict(os.environ, GOOS="linux", GOARCH=arch, CGO_ENABLED="0")
    sh("go", "build", "-trimpath", "-o", "bin/", "./cmd/...", cwd=os.path.join(ROOT, "src/go"), env=env)
    sh("go", "build", "-trimpath", "-o", os.path.join(ROOT, "src/go/bin/canary"), "main.go",
       cwd=os.path.join(HERE, "canary"), env=env)
    sh("docker", "build", "-q", "-t", GO_IMAGE, "src/go")
    sh("docker", "build", "-q", "-t", JAVA_IMAGE, "src/java/ml-features")
    sh("kind", "load", "docker-image", "--name", CLUSTER, GO_IMAGE, JAVA_IMAGE)
    # Pulled up front so a run's k6 pod starts within LEAD. `kind load` fails on this multi-platform
    # image with Docker Desktop's containerd store, so the node pulls it itself.
    sh("docker", "exec", f"{CLUSTER}-control-plane", "crictl", "pull", K6_IMAGE)


def up():
    os.makedirs(os.path.join(HERE, "runs"), exist_ok=True)
    if CLUSTER not in sh("kind", "get", "clusters", capture=True).split():
        sh("kind", "create", "cluster", "--name", CLUSTER, "--config", "deploy/kind.yaml")
    url = (f"https://github.com/strimzi/strimzi-kafka-operator/releases/download/{STRIMZI}/"
           f"strimzi-cluster-operator-{STRIMZI}.yaml")
    operator = urllib.request.urlopen(url).read().decode().replace("namespace: myproject", "namespace: default")
    kubectl("apply", "--server-side", "-f", "-", input=operator)
    kubectl("rollout", "status", "deploy/strimzi-cluster-operator", "--timeout=5m")
    kubectl("apply", "-f", "deploy/kafka.yaml")
    build_images()
    kubectl("wait", "kafka/messaging", "--for=condition=Ready", "--timeout=15m")
    kubectl("apply", "-f", "deploy/schema-registry.yaml")
    kubectl("rollout", "status", "deploy/schema-registry", "--timeout=5m")
    with open(os.path.join(ROOT, "proto/events.proto")) as f:
        schema = json.dumps({"schemaType": "PROTOBUF", "schema": f.read()})
    for subject in ("post-events-value", "analytics-events-value"):
        print(kubectl("create", "--raw", proxy("schema-registry:8081", f"/subjects/{subject}/versions"), "-f", "-",
                      input=schema, capture=True))
    kubectl("apply", "-f", "deploy/services.yaml", "-f", "deploy/prometheus.yaml")
    kubectl("rollout", "restart", *[f"deploy/{d}" for d in OUR_DEPLOYMENTS])
    for d in OUR_DEPLOYMENTS + ["prometheus"]:
        kubectl("rollout", "status", f"deploy/{d}", "--timeout=5m")


def workload(kind, name, image, args, env=(), memory="64Mi", request=None, root=False, volumes=()):
    """A run-scoped Pod or Job, labelled so the next run can delete it."""
    container = {
        "name": name, "image": image, "args": args,
        "env": [{"name": k, "value": str(v)} for k, v in env],
        "resources": {"requests": {"memory": request or memory}, "limits": {"memory": memory}},
        "volumeMounts": [{"name": v, "mountPath": path} for v, path, _ in volumes],
    }
    if root:  # to write into the node's /runs
        container["securityContext"] = {"runAsUser": 0}
    pod = {"restartPolicy": "Never", "containers": [container],
           "volumes": [{"name": v, **source} for v, _, source in volumes]}
    labels = {"exp01": "run"}
    if kind == "Pod":
        return {"apiVersion": "v1", "kind": "Pod", "metadata": {"name": name, "labels": labels}, "spec": pod}
    return {"apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": name, "labels": labels},
            "spec": {"backoffLimit": 0, "template": {"metadata": {"labels": labels}, "spec": pod}}}


def pause(pod, window):
    issued = now_ms()
    pid, stop_ns, cont_ns = kubectl("exec", pod, "-c", "kafka", "--", "bash", "-c",
                                    PAUSE.format(s=PAUSE_SECONDS), capture=True).split()
    return {"window": window, "pod": pod.removeprefix("pod/"), "pid": int(pid), "issued_ms": issued,
            "stop_ms": int(stop_ns) / 1e6, "cont_ms": int(cont_ns) / 1e6, "returned_ms": now_ms()}


def clock_offset_ms(pod):
    """VM clock minus host clock, within half a `kubectl exec` round trip."""
    before = time.time_ns()
    vm = int(kubectl("exec", pod, "-c", "kafka", "--", "date", "+%s%N", capture=True))
    return (vm - (before + time.time_ns()) / 2) / 1e6


def save(out, name, text):
    with open(os.path.join(out, name), "w") as f:
        f.write(text)


def machine():
    sysctl = lambda key: sh("sysctl", "-n", key, capture=True).strip()  # noqa: E731
    return {
        "cpu": sysctl("machdep.cpu.brand_string"), "memory_bytes": int(sysctl("hw.memsize")),
        "macos": sh("sw_vers", "-productVersion", capture=True).strip(),
        "docker": sh("docker", "info", "--format", "{{.NCPU}} cpus, {{.MemTotal}} bytes, engine {{.ServerVersion}}, "
                     "{{.Architecture}}", capture=True).strip(),
        "kubernetes": json.loads(kubectl("version", "-o", "json", capture=True))["serverVersion"]["gitVersion"],
        "go": sh("go", "version", capture=True).strip(),
    }


def run(windows, faults):
    ts = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    out = os.path.join(HERE, "runs", ts)
    os.makedirs(out)
    kubectl("delete", "job,pod", "-l", "exp01=run", "--ignore-not-found", "--wait=true")
    kubectl("wait", "pod", "--all", "--for=condition=Ready", "--timeout=2m")
    urp = prom("/api/v1/query", query="sum(kafka_server_replicamanager_underreplicatedpartitions)")
    if not urp or float(urp[0]["value"][1]) != 0:
        sys.exit(f"cluster not steady: under-replicated partitions {urp}")

    kubectl("set", "env", "deploy/post-service", "deploy/event-collector", f"RUN_DIR=/runs/{ts}")
    for d in ("post-service", "event-collector"):
        kubectl("rollout", "status", f"deploy/{d}", "--timeout=3m")
    brokers = sorted(kubectl("get", "pods", "-l", "strimzi.io/pool-name=broker", "-o", "name", capture=True).split())

    load_ms = now_ms() + LEAD * 1000
    start_ms = load_ms + WARMUP * 1000
    end_ms = start_ms + windows * WINDOW * 1000
    meta = {
        "run": ts, "load_ms": load_ms, "start_ms": start_ms, "end_ms": end_ms, "window_s": WINDOW,
        "windows": windows, "faults": faults, "pause_windows": PAUSE_WINDOWS, "pause_at_s": PAUSE_AT,
        "pause_s": PAUSE_SECONDS, "post_rps": POST_RPS, "feed_rps": FEED_RPS, "background_rps": BACKGROUND_RPS,
        "record_bytes": RECORD_BYTES, "post_vus": POST_VUS, "feed_vus": FEED_VUS, "brokers": brokers,
        "clock_offset_ms": clock_offset_ms(brokers[0]), "machine": machine(),
        "commit": sh("git", "rev-parse", "HEAD", capture=True).strip(),
        "dirty": bool(sh("git", "status", "--porcelain", "--", ".", capture=True).strip()),
        "images": {"kafka": KAFKA_IMAGE, "k6": K6_IMAGE, "strimzi": STRIMZI},
    }
    save(out, "meta.json", json.dumps(meta, indent=1))

    runs = ("runs", "/runs", {"hostPath": {"path": "/runs"}})
    script = ("script", "/scripts", {"configMap": {"name": "k6-script"}})
    kubectl("delete", "configmap", "k6-script", "--ignore-not-found")
    kubectl("create", "configmap", "k6-script", f"--from-file=k6.js={os.path.join(HERE, 'k6.js')}")
    background_records = BACKGROUND_RPS * (LEAD + WARMUP + windows * WINDOW + 60)
    manifests = [
        workload("Pod", "canary", GO_IMAGE, ["/canary"], memory="32Mi"),
        workload("Job", "background-load", KAFKA_IMAGE, [
            "/opt/kafka/bin/kafka-producer-perf-test.sh", "--topic", "background",
            "--num-records", str(background_records), "--record-size", str(RECORD_BYTES),
            "--throughput", str(BACKGROUND_RPS), "--bootstrap-server", BOOTSTRAP, "--command-property", "acks=all",
        ], env=[("KAFKA_HEAP_OPTS", "-Xms256m -Xmx256m")], memory="384Mi"),
        # k6 keeps every sample for its summary and grows during a run. A 2Gi request would not fit the
        # node's schedulable memory, so it requests what it starts with.
        workload("Job", "k6", K6_IMAGE, ["run", "-q", "/scripts/k6.js"], env=[
            ("LOAD_MS", load_ms), ("START_MS", start_ms), ("WINDOW_S", WINDOW), ("WINDOWS", windows),
            ("POST_RPS", POST_RPS), ("FEED_RPS", FEED_RPS), ("POST_VUS", POST_VUS), ("FEED_VUS", FEED_VUS),
            ("OUT", f"/runs/{ts}"),
        ], memory="2Gi", request="768Mi", root=True, volumes=[runs, script]),
    ]
    kubectl("apply", "-f", "-", input=json.dumps({"apiVersion": "v1", "kind": "List", "items": manifests}))
    while (phase := kubectl("get", "pods", "-l", "job-name=k6", "-o", "jsonpath={.items[*].status.phase}",
                            capture=True)) != "Running":
        if now_ms() > load_ms:
            sys.exit(f"k6 pod is {phase or 'missing'} at the planned load start; no faults injected")
        time.sleep(1)

    events = []
    for i, w in enumerate(PAUSE_WINDOWS if faults else ()):
        if w > windows:
            break
        wait_until(start_ms + ((w - 1) * WINDOW + PAUSE_AT) * 1000)
        events.append(pause(brokers[i % len(brokers)], w))
        print("paused", events[-1], flush=True)
    save(out, "events.json", json.dumps(events, indent=1))

    while not (done := {c["type"] for c in json.loads(kubectl("get", "job", "k6", "-o", "json", capture=True))
                        ["status"].get("conditions", [])} & {"Complete", "Failed"}) and now_ms() < end_ms + 300_000:
        time.sleep(5)
    if "Complete" not in done:
        print("WARNING: the k6 job did not complete; see pods.txt", flush=True)
    since = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(load_ms / 1000 - LEAD))
    save(out, "k6.log", kubectl("logs", "job/k6", capture=True))
    save(out, "background.log", kubectl("logs", "job/background-load", capture=True))
    save(out, "canary.log", kubectl("logs", "canary", capture=True))
    save(out, "brokers.log", "".join(
        f"==> {b}\n" + kubectl("logs", b, "-c", "kafka", f"--since-time={since}", capture=True) for b in brokers))
    save(out, "pods.txt", kubectl("get", "pods", "-o", "wide", capture=True))
    save(out, "prom.json", json.dumps({
        name: prom("/api/v1/query_range", query=q, start=(load_ms - LEAD * 1000) / 1000, end=end_ms / 1000 + 60,
                   step="5s")
        for name, q in PROM_QUERIES.items()}))
    kubectl("delete", "job,pod", "-l", "exp01=run", "--ignore-not-found", "--wait=false")
    subprocess.run([sys.executable, os.path.join(HERE, "analyze.py"), out], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["up", "run"])
    parser.add_argument("--windows", type=int, default=WINDOWS)
    parser.add_argument("--no-faults", action="store_true")
    a = parser.parse_args()
    up() if a.command == "up" else run(a.windows, not a.no_faults)
