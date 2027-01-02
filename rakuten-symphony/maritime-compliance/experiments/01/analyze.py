#!/usr/bin/env python3
"""Reads one run folder and prints the experiment 01 numbers: loss, duplicates, gaps, catch-up
time, onboard disk use and the backlog over time. Also writes them to result.md in the folder.

    python3 experiments/01/analyze.py experiments/01/runs/<run>
"""
import csv
import json
import os
import sys

out = sys.argv[1]
marks = json.load(open(os.path.join(out, "marks.json")))
ship = [{k: float(v) for k, v in r.items()} for r in csv.DictReader(open(os.path.join(out, "ship.csv")))]
sim = list(csv.DictReader(open(os.path.join(out, "simulator.csv"))))
shore = [(int(r["seq"]), float(r["recorded_at"]), float(r["received_at"])) for r in csv.DictReader(open(os.path.join(out, "shore.csv")))]

written = int(ship[-1]["written_seq"])
seqs = [s for s, _, _ in shore]
distinct = set(seqs)
loss = written - len(distinct & set(range(1, written + 1)))
dup = len(seqs) - len(distinct)
gaps = (max(distinct) - min(distinct) + 1 - len(distinct)) if distinct else 0

t_re = marks["t_reconnect"]
after = [r for r in ship if r["ts"] >= t_re]
caught = next((r["ts"] - t_re for r in after if r["written_seq"] - r["acked_seq"] <= marks["caught_up_backlog"]), None)
at_cut = max((r for r in ship if r["ts"] <= marks["t_cut"]), key=lambda r: r["ts"], default=ship[0])
at_re = max((r for r in ship if r["ts"] <= t_re), key=lambda r: r["ts"], default=ship[0])
outage_ship = [r for r in ship if marks["t_cut"] <= r["ts"] <= t_re]
try:
    skipped = sum(int(l.split("skipped ")[1].split()[0]) for l in open(os.path.join(out, "shore.log")) if "skipped " in l)
except FileNotFoundError:
    skipped = 0
first_after = min((rcv for _, _, rcv in shore if rcv >= t_re), default=None)

lines = [
    f"run {marks['run']}  commit {marks['machine']['commit']}{' (dirty)' if marks['machine']['dirty'] else ''}",
    f"machine: {marks['machine']['cpu']}, {int(marks['machine']['host_mem_bytes']) / 2**30:.0f}GB, {marks['machine']['platform']}, Docker {marks['machine']['docker']}",
    f"schedule: normal {marks['normal_s']}s, outage {marks['outage_s']}s at {marks['outage_speed']:g}x ({marks['sim_hours']:g} simulated hours), cap {marks['cap_s']}s",
    f"link: {marks['latency_ms_each_way']}ms each way, {marks['rate_kb_s']}KB/s each way",
    "",
    "| metric | value |",
    "| --- | --- |",
    f"| simulator generated / accepted / rejected / failed | {sim[-1]['generated']} / {sim[-1]['accepted']} / {sim[-1]['rejected']} / {sim[-1]['failed']} |",
    f"| ship written (max seq) | {written} |",
    f"| written during the outage | {int(at_re['written_seq'] - at_cut['written_seq'])} |",
    f"| backlog at reconnect (written - acked) | {int(at_re['written_seq'] - at_re['acked_seq'])} |",
    f"| shore rows / distinct seq | {len(seqs)} / {len(distinct)} |",
    f"| P1 loss (written, not on shore at end) | {loss} |",
    f"| P2 duplicates (rows - distinct) | {dup} |",
    f"| resent records shore skipped as already stored | {skipped} |",
    f"| P3 gaps between shore min and max seq | {gaps} |",
    f"| P4 catch-up time (reconnect to backlog <= {marks['caught_up_backlog']}) | " + (f"{caught:.0f}s = {caught / 60:.1f}min |" if caught is not None else f"not reached within {marks['cap_s']}s |"),
    f"| first batch stored on shore after reconnect | " + (f"+{first_after - t_re:.1f}s |" if first_after else "none |"),
    f"| onboard disk at end of outage / max | {int(at_re['disk_bytes'])} / {int(max(r['disk_bytes'] for r in ship))} bytes |",
    f"| forwarder retries (total / during outage) | {int(ship[-1]['retries'])} / {int(outage_ship[-1]['retries'] - outage_ship[0]['retries']) if outage_ship else 0} |",
    f"| collector rejections (disk full) | {int(ship[-1]['rejected'])} |",
    f"| request body bytes sent by the forwarder | {int(ship[-1]['sent_body_bytes'])} |",
    "",
    "| seconds from reconnect | written | acked | backlog | disk bytes | retries |",
    "| --- | --- | --- | --- | --- | --- |",
]
step = 30
for r in ship:
    rel = r["ts"] - t_re
    if abs(rel / step - round(rel / step)) < 0.5 / step:
        lines.append(f"| {rel:+.0f} | {int(r['written_seq'])} | {int(r['acked_seq'])} | {int(r['written_seq'] - r['acked_seq'])} | {int(r['disk_bytes'])} | {int(r['retries'])} |")
text = "\n".join(lines)
print(text)
open(os.path.join(out, "result.md"), "w").write(text + "\n")
