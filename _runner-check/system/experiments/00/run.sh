#!/usr/bin/env bash
# Checks that the runner can start a container, freeze it and commit numbers back.
set -euo pipefail
cd "$(dirname "$0")"
out="runs/$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$out"
docker run -d --name check-redis redis:7-alpine redis-server --save "" --appendonly no >/dev/null
trap 'docker rm -f check-redis >/dev/null' EXIT
until docker exec check-redis redis-cli ping 2>/dev/null | grep -q PONG; do sleep 0.2; done
docker exec check-redis redis-benchmark -q -n 100000 -c 20 -t set,get --csv > "$out/bench.csv"
docker pause check-redis >/dev/null; a=$(date +%s%3N); (sleep 1; docker unpause check-redis >/dev/null) &
docker exec check-redis true 2>/dev/null || true
wait; until docker exec check-redis redis-cli ping 2>/dev/null | grep -q PONG; do sleep 0.02; done
echo "pause_to_first_pong_ms $(( $(date +%s%3N) - a ))" > "$out/summary.txt"
head -c 6000000 /dev/zero > "$out/too-big.bin"
cat "$out/summary.txt" "$out/bench.csv"
