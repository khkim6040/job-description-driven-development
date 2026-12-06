# reverse-engineering-jobs

Backend job postings describe systems under load — "100K+ rps at p99.9 under 30ms", "1,000+
features served through a feature store" — and those sentences hide the decisions that make them
work. This repository rebuilds the load-bearing parts of those systems as small, runnable local
demos, and writes down what the demo keeps, what it replaces, and what it cannot prove.

Each folder is one posting: a Dockerised system you can start, load-test and break, plus an
architecture note that maps every production component to its local stand-in.

## Projects

| Folder | Company | Role | Posting | Focus | Stack |
| --- | --- | --- | --- | --- | --- |
| [`karrot/ml-data-platform`](karrot/ml-data-platform/) | Karrot (당근) | Software Engineer, Backend — Feed (ML Data Platform) | [6652141003](https://about.daangn.com/jobs/6652141003/) | Recommendation feature store: near-real-time stream ingestion, 1,000+ features, p99.9 ≤ 30ms serving, data-quality monitoring | Kotlin, Spring WebFlux, Kafka (Redpanda), Redis, k6 |

More postings go in as new top-level folders, one per company: `<company>/<system>`.

## What is in each project

```
<company>/<system>/
├── README.md                 # what the posting asks, how to run it, how to load-test it
├── architecture.md           # spec-to-demo mapping, diagrams, latency budget, bottlenecks
├── docker-compose.yml        # the whole stack, one command
├── src/                      # the service (build files at this level, sources under src/src)
└── loadtest/                 # k6 scenarios with SLA-shaped thresholds
```

The split is deliberate: **README is for running it, `architecture.md` is for arguing about it.**
The document that matters most is the mapping table at the top of `architecture.md`, because that
is where "what the posting claims" and "what this demo can show" are forced to meet.

## Running a project

Every project is self-contained. From its folder:

```bash
docker compose up -d --build     # stack up
docker compose ps                # wait for healthy
# project-specific curl examples are in that project's README
docker compose down              # stop (add -v to drop volumes)
```

Requirements: Docker with Compose v2, ~3GB of free RAM, and (optionally) a local
[k6](https://k6.io) for load tests that need a real client outside the Docker network.

## Conventions

- **Independent reconstructions.** No company code, no proprietary data, no scraped internal
  documents. Only what the posting states publicly, plus public engineering writing.
- **Synthetic data only.** Load generators and simulators create the traffic; nothing here touches
  a real user.
- **Numbers are labelled.** Every figure is either quoted from the posting or marked as an estimate
  with the reasoning shown. No measured claim is made that a run in this repository did not
  produce.
- **Failures are documented.** Each project's architecture note lists the bottlenecks it hits and
  what would break first, rather than implying the demo is production-shaped.

## Adding a posting

1. Pick a posting whose system has a shape worth rebuilding (a throughput/latency number, a data
   path, a consistency problem).
2. Copy the folder skeleton above; keep `README.md`, `architecture.md`, `docker-compose.yml`,
   `src/`, `loadtest/` at the same level.
3. Write the mapping table first — production component, local substitute, what is preserved, what
   is lost. If a substitute cannot be justified in one row, the demo is too big.
4. Name the load test thresholds after the posting's own SLA, and say in the README which of them
   this machine can and cannot demonstrate.
5. Add the project to the table above.

## Disclaimer

These projects are independent study work. They are not affiliated with, endorsed by, or sourced
from the companies whose postings they reference. Job posting content is quoted only to the extent
needed to explain the architecture.
