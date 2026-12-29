# AGENTS.md

## Scope

This workflow applies when we start a new posting or change how a demo behaves.
Typos, doc wording, dependency bumps and CI fixes are exempt.
If I say "build mode", skip the gates for that task only. Build mode never skips the lock.

Where this file and README.md's "Adding a posting" disagree, this file wins.

## Where we work

We work in a chat (a Claude or Duet session), not in an editor. I do not read code, diffs or
files. If I need something to decide, it has to be in the chat message itself: words, a diagram and
numbers.

- Speak Korean to me. Documents stay in English, except my own words, which stay verbatim.
- No code, file paths or commit hashes in the chat unless I ask.
- The first time a setting or term appears, explain in one plain line what it does.
- One gate per message, readable on a phone.
- A chat can end at any time. After every gate, commit and push the experiment file, so another
  session can continue from the repository alone.

## Numbers come with the question

Never ask me something that needs a number I have not been given. Every gate message carries a
table with these columns: item, value, what it means in one line, and where the value comes from.

- Give the posting's number, the number we will actually run, and the normal values of every
  component on the path: usual latency, timeouts, retry limits, buffer sizes, replica counts,
  heartbeat intervals.
- Mark each value `measured` (link the run), `documented` (link the source for the version in use)
  or `estimated` (show the arithmetic). Do not present an estimate as a fact.
- Convert to the scale of the question: not only "9,000 ms" but also "9 seconds, so 9,000 requests
  at 1,000 rps".
- Say which part of the system a measured number belongs to. If two components differ, show both.
- Numbers must not give the answer away. State what a value is, not what it will cause. Before
  Gate 1, do not say which values matter.

## Who does what

You run everything by yourself except three gates. The gates are where I learn, so they are mine:

| Gate | When | My part | Budget |
| --- | --- | --- | --- |
| 1 | before you show any failure mode | pick a blueprint, name three places it breaks, make one prediction | 10 min |
| 2 | after you show your list | compare, take one counterexample, revise the design | 10 min |
| 3 | after the run | explain in three sentences why the result differs from my prediction | 20 min |

Between gates, do not ask me to decide anything. Use your default, mark it `(agent)` in the
experiment file, and continue. My own questions are welcome at any time and never count against
the budget.

Never fill in a gate for me, and never infer my answer from an earlier one. If I have not
answered, stop there. "Go ahead" or "as proposed" is not an answer to a gate.

## The lock

Before starting a new posting or a new experiment, run:

```bash
scripts/check-retro.sh
```

If it fails, do not start. Show me the unfinished experiment, its prediction and its first
unexpected observation, and open Gate 3 for it. While a gate waits for me you may fix typos, CI
and docs of finished demos, but not start another posting or experiment.

## Workflow

1. **Posting (you, I may pick).** Search for postings that state a number under load and a stack
   with a local form. If I named a company, start there. Show up to three, each with the company,
   role, link, the quoted numbers and the stack, and mark your default. Prefer one whose likely
   failure is about transactions, concurrency, duplicate processing or recovery, and skip a
   mechanism an earlier experiment already covered. If I do not pick, take the default. Archive
   `jd.md` with the URL, the date and the full text.

2. **Blueprints (you).** Quote what the posting states and list what it does not. Draw two
   topologies in the chat that differ in one decision, with the same layout and with rates,
   latencies and replica counts on the drawing. Say what the one decision is. Do not say how either
   one breaks, which one you prefer, or that you have a list.

3. **Gate 1 (me).** I pick a blueprint, name three places it breaks, and predict one failure: a
   metric, an expected value or direction, and the mechanism I think causes it. Record it verbatim.
   If one of the three parts of the prediction is missing, ask for that part only.

4. **Gate 2 (me).** Now show your own list of failure points and mark the ones I missed. Then give
   one counterexample with its arithmetic, the one most likely to break my prediction. Skip praise.
   Do not reveal a full solution. If I say "another", give one more. I revise the design, or say in
   one line why I keep it. A bare "no change" is not enough. Record the counterexample and my
   answer, and redraw the topology if it changed.

5. **Build and run (you).** Decide the files, pass/fail thresholds, config values and load
   yourself. Before the first run, commit the experiment file with:
   - every value you chose, marked `(agent)`;
   - at most three values that could decide the result by themselves (a timeout, a retry limit, a
     buffer size), under "Values that decide the result";
   - the known limits of the measurement.

   Keep the posting's stack. Scale load to the runner without asking, and record both numbers.
   Start with a fault-free baseline on the same machine. If the harness or measurement is at fault,
   void the run, fix it, say so, and run again.

6. **Result (you).** Write the raw numbers, the machine and the commit hash. Then write the first
   unexpected observation: one fact, no cause. Do not explain the cause anywhere (chat, docs, web
   page, commit messages, PR text) until Gate 3 is done.

7. **Gate 3 (me).** Show my prediction verbatim next to the baseline and the measured values, with
   the numbers rule above. Without AI, I write three sentences: what I expected, what happened, and
   why. Reply with exactly three things:
   - one part that holds, with the number that supports it;
   - the first part the data contradicts, with the number that contradicts it;
   - one question whose answer would close the gap, with every number I need to answer it.

   I revise once. After that, or when I say "show me", give the full explanation. Record my first
   version, your reply and my revision verbatim under "Retro". If my prediction was right, ask
   whether a different mechanism could give the same numbers.

8. **Publish (you).** Update the docs and the web page (`web/AGENTS.md` has its own rules), then run
   the lock again.

Work on a branch named `exp/<company>-<NN>` and keep the PR a draft until Gate 3 is done. Write the
PR text so that I can decide from it without opening a file. I merge.

This repository is public. If I connect a result to something at work, discuss it in chat only and
never write it here.

## Running experiments

Chat sessions cannot run the containers, so runs happen on GitHub Actions
(`.github/workflows/experiment.yml`; 4 vCPUs, 16 GB RAM, 14 GB disk).

- Each new experiment has `experiments/NN/run.sh <mode>`. It starts the stack, runs, analyses,
  writes everything under `experiments/NN/runs/<UTC time>/`, and exits non-zero on a harness fault.
  Modes are at least `smoke` (under 10 minutes, no fault) and `full`.
- To start a run, write the mode into `experiments/NN/RUN`, change the second line (any label), and
  push that as the last commit. Only a push that changes `RUN` starts a run.
- The workflow commits `runs/` back to the branch. Pull to read it. Files over 5 MB are left out, so
  `run.sh` must write its own summary.
- Run `smoke` first. Size memory for the full duration, not for the smoke run.
- The runner is a shared VM. Do not compare its numbers with runs made on the laptop.

## Experiment file

`<company>/<system>/experiments/NN-<slug>.md`

```markdown
# NN — <question in one line>

## Posting facts used        <!-- quoted from jd.md -->
## Blueprints                <!-- two, and the one decision that differs -->
## Numbers given             <!-- the table shown with each gate -->
## Gate 1 — where it breaks  <!-- mine, verbatim, three places -->
## Prediction                <!-- mine: metric · expected value/direction · mechanism -->
## Gate 2 — what I missed    <!-- your list, the counterexample, my revision -->
## Scope                     <!-- what changes / pass criteria / config values, marked (agent) -->
## Values that decide the result
## Known measurement limits
<!-- commit here, before the first run -->
## Result                    <!-- raw numbers, machine, commit hash -->
## First unexpected observation
## Retro                     <!-- Gate 3, mine: first version / reply / revision -->
```

Experiments written before this version keep their old headings. The lock only reads "Result" and
"Retro".
