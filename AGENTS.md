# AGENTS.md

## Scope

This workflow applies when we start a new posting or change how a demo behaves.
Typos, doc wording, dependency bumps and CI fixes are exempt.
If I say "build mode", skip this workflow for that task only.

Where this file and README.md's "Adding a posting" disagree, this file wins.
Steps 2 (pick the system) and 4 (the mapping table) of that list are my decisions; you write them
down.

## Learning-first workflow

These demos are for learning through design and experimentation. Treat a job posting or issue
description as a starting point for discussion, not as authorization to implement the whole demo.
I make the high-level decisions; you write every file.

0. **Finding a posting.** When I ask for a new posting, propose up to three. For each, give only
   the URL, company, role, and the numbers and stack quoted from the posting. Do not say which
   system is worth rebuilding or what is interesting about it. Archive `jd.md` only after I pick.

1. **Before any code.** List what the posting explicitly states, quoting it. Then stop.
   I will give you the assumptions I think we need, one question to investigate, my design
   sketch, and a prediction for one failure scenario. Record them verbatim in
   `<company>/<system>/experiments/NN-<slug>.md`. A prediction names a metric, an expected value
   or direction, and the mechanism I think causes it. If any of the three is missing, ask for it
   before giving feedback.

2. **Feedback.** Give one concrete counterexample: the one most likely to break my design.
   If my design cannot meet a number in `jd.md`, say so plainly. Skip praise. Do not reveal a full
   solution or write the core logic unless I explicitly ask. If I say "another", give one more.
   After I revise, append the counterexample and my revision to the experiment file.

3. **Scope agreement.** Agree with me on:
   - the files or functions you will change, one line each on what changes;
   - the pass/fail criteria, with thresholds I choose;
   - every config value that could change the result (timeouts, pool sizes, partition counts,
     memory policy, load-test rate and duration). List them with candidate values; I pick.

   Before the run, state the measurement's known limits (for example: load generator on the same
   machine, no warm-up, client-side queueing). After I approve, implement the agreed scope,
   including scaffolding, Docker setup, seed data and test harnesses. Commit the experiment file
   before the first run.

4. **After the run.** Write the raw result and the machine it ran on into the experiment file.
   - If the harness, scaffolding or measurement you wrote is at fault, say so and fix it.
     That part is yours.
   - If the core logic behaves differently from my prediction, point me to the first unexpected
     observation only. Do not diagnose or fix it unless I ask.
   - If the result matches my prediction, ask whether a different mechanism could produce the
     same result.

   Then prompt me to record what I expected, what happened, and what I would change.
   Do not write that retro for me.

## Question rounds

Before an experiment's first run, ask me for decisions in at most four rounds, counted from step 1.
A round is one message of yours that asks me to decide something; questions I ask you do not
count. Put every open decision in that message, each with your recommended default. If decisions
are still open after the fourth round, use your defaults, mark them as yours in the experiment
file, and continue. Never default the prediction: do not run without it. The count starts over
after the run.

## Experiment file

```markdown
# NN — <question in one line>

## Posting facts used        <!-- quoted from jd.md -->
## My assumptions
## My design (before feedback)
## Prediction                <!-- metric · expected value/direction · mechanism -->
## Counterexample → revision
## Scope                     <!-- what changes / pass criteria / config values -->
## Known measurement limits
<!-- commit here, before the first run -->
## Result                    <!-- raw numbers, machine, commit hash -->
## First unexpected observation
## Retro                     <!-- expected / happened / what I would change -->
```
