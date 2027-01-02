# job-description-driven-development

Backend job postings describe systems under load — "100K+ rps at p99.9 under 30ms", "1,000+
features served through a feature store" — and those sentences hide the decisions that make them
work. **Job description-driven development** treats the posting as the specification: this
repository rebuilds the load-bearing parts of those systems as small, runnable local demos, and
writes down what the demo keeps, what it replaces, and what it cannot prove.

Each folder is one posting: the posting's original text archived next to a Dockerised system you
can start, load-test and break, plus an architecture note that maps every production component to
its local stand-in.

## Projects

| Folder | Company | Role | Posting | Focus | Stack (from the posting) |
| --- | --- | --- | --- | --- | --- |
| [`karrot/ml-data-platform`](karrot/ml-data-platform/) | Karrot (당근) | Software Engineer, Backend — Feed (ML Data Platform) | [6652141003](https://about.daangn.com/jobs/6652141003/) | Recommendation feature store: near-real-time stream ingestion, 1,000+ features, p99.9 ≤ 30ms serving, data-quality monitoring | Go, gRPC, Kotlin, Kafka, Redis |
| [`reddit/messaging`](reddit/messaging/) | Reddit | Senior Software Engineer - Messaging | [8106246](https://job-boards.greenhouse.io/reddit/jobs/8106246) | Messaging layer: whether producers are affected when one Kafka broker slows down | Golang, Python, C++, Java, Kafka, Kubernetes, Strimzi |
| [`rakuten-symphony/maritime-compliance`](rakuten-symphony/maritime-compliance/) | Rakuten Symphony Korea (라쿠텐심포니코리아) | (T&I) Backend Product Engineer | [388702](https://www.wanted.co.kr/wd/388702) | Ship audit records: carried to shore after a satellite outage with no loss and no duplicates | Python, Go, REST APIs, Kubernetes |

More postings go in as new top-level folders, one per company: `<company>/<system>`.

## Ground rules

- **Every demo strictly mirrors the tech stack stated in the original JD (no personal stack
  substitution).** If the posting says Go, gRPC, Kotlin, Kafka and Redis, the folders contain Go
  gRPC services, Kotlin producers and consumers, Kafka and Redis — not the author's favourite
  framework. Most managed services in a posting have a local form (DynamoDB Local, the Pub/Sub
  and BigQuery emulators, Beam's DirectRunner); a few have none (Vertex AI). Leaving any of them
  out is a scope decision, not a feasibility one, and the mapping table in `architecture.md` says
  so and states what the omission costs.
- **Every demo folder carries a `jd.md`.** It records the source URL, the date the posting was
  read (`Archived: YYYY-MM-DD`) and the posting text itself, in the posting's original language.
  The rest of the documentation is written in English; quoted posting text is not translated.
- **The posting is the specification.** When a demo and `jd.md` disagree, the demo is wrong.

## What is in each project

```
<company>/<system>/
├── jd.md                     # source URL, archive date, the posting text
├── README.md                 # what the posting asks, how to run it, how to load-test it
├── architecture.md           # spec-to-demo mapping, diagrams, latency budget, bottlenecks
├── docker-compose.yml        # the whole stack, one command
├── src/                      # one directory per service, in the posting's languages
├── loadtest/                 # k6 scenarios with SLA-shaped thresholds
```

The split is deliberate: **README is for running it, `architecture.md` is for arguing about it.**
The document that matters most is the mapping table at the top of `architecture.md`, because that
is where "what the posting claims" and "what this demo can show" are forced to meet.

## Running a project

Every project is self-contained. From its folder:

```bash
docker compose up -d --build     # stack up
docker compose ps                # wait for healthy
# project-specific examples are in that project's README
docker compose down              # stop (add -v to drop volumes)
```

Projects whose posting names Kubernetes run on [kind](https://kind.sigs.k8s.io) instead of Compose:
`experiments/01/run.py up` in the project folder creates the cluster and deploys `deploy/`.

Requirements: Docker with Compose v2, ~3GB of free RAM, and (optionally) a local
[k6](https://k6.io) for load tests that need a real client outside the Docker network.

## Conventions

- **Independent reconstructions.** No company code, no proprietary data, no scraped internal
  documents. Only what the posting states publicly, plus public engineering writing.
- **Synthetic data only.** Load generators and simulators create the traffic; nothing here touches
  a real user.
- **Numbers are labelled.** Every figure is either quoted from the posting or marked as an
  estimate with the reasoning shown. No measured claim is made that a run in this repository did
  not produce — and every measured run states what it ran on.
- **Failures are documented.** Each project's architecture note lists the bottlenecks it hits and
  what would break first, rather than implying the demo is production-shaped.

## Adding a posting

1. Archive the posting first: create `<company>/<system>/jd.md` with the URL, today's date and the
   full text. Everything downstream is checked against that file.
2. Pick a system whose shape is worth rebuilding (a throughput/latency number, a data path, a
   consistency problem).
3. Copy the folder skeleton above; keep `README.md`, `architecture.md`, `docker-compose.yml`,
   `src/`, `loadtest/` at the same level.
4. Write the mapping table first — production component, local substitute, what is preserved, what
   is lost. If a substitute cannot be justified in one row, the demo is too big.
5. Use the posting's languages and frameworks for each service, even when a familiar stack would
   be faster to write.
6. Name the load-test thresholds after the posting's own SLA, and say in the README which of them
   this machine can and cannot demonstrate.
7. Add the project to the table above.

## Disclaimer

These projects are independent study work. They are not affiliated with, endorsed by, or sourced
from the companies whose postings they reference. Job posting content is quoted only to the extent
needed to explain the architecture.
