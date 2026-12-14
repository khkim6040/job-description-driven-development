# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: hiring staff and recruiters at the companies whose postings the demos rebuild. They
arrive from a résumé or application link during screening, are not necessarily backend
specialists, and spend a short time on the page. (Confirmed by the author, 2026-12-13. This
supersedes the "interviewer-facing" wording in `web/README.md`.)

Secondary, not confirmed as a design target: the backend engineers who run the interview, and
the author rereading their own experiments.

## Product Purpose

The site presents the demos in this repository, one posting per page: the two request paths that
were rebuilt, the posting's own numbers next to what was measured, a table mapping each
requirement to the implementation behind it, and an interactive architecture topology.

Success: the reader leaves with concrete interview questions — a design decision, a trade-off or
a failed experiment they want the author to explain. (Confirmed, 2026-12-13.)

Handoff (decided 2026-12-13): one page, two depths. The recruiter reads the top — summary with the
two request paths, claim versus measured, the experiment's question, the mapping table — and
forwards the same link; the technical interviewer continues below a rule into the topology and
the open questions.

## Positioning

The job posting is the specification. Each demo keeps the posting's stack exactly, rebuilds the
load-bearing part of the system locally, and publishes what the run measured next to what the
posting claims — including where the demo misses.

## Operating Context

- Reached by link from a résumé or application; read alongside the original posting.
- The GitHub repository (`khkim6040/job-description-driven-development`) is the source of truth;
  the site links into its files and directories.
- Deployed on Vercel at jddd-web.vercel.app, Root Directory `web`, `main` auto-deploys.

## Capabilities and Constraints

- **Binding (confirmed): every number on the page is copied from a file in this repository** —
  `jd.md`, the demo `README.md`, `experiments/`, `architecture.md` — and estimates are labelled
  as estimates. Nothing is invented for presentation.
- Index (decided 2026-12-14): the root page is a card per demo showing the company logo and the
  position; each card opens the demo at `/<slug>`.
- Demo page: summary with the serving and ingest path strip → claim versus measured (measured
  rows first) → the experiment's question → JD mapping (requirement and implementation) → rule →
  topology with scenario tabs, component inspector and result table → open questions.
- Core only (decided 2026-12-14): the page carries no explanatory prose, measurement-condition
  sentences, evidence column, decision rationale, experiment notes, reproduce commands or folder
  layout. Those live in the repository — `README.md`, `architecture.md`, `experiments/`.
- Self-contained (decided 2026-12-14): a demo page does not link to or name the repository's
  documents (`README §6`, `architecture.md §2`, experiment files). At most it restates the fact in
  a few words. The inspector carries no source links either; the header and footer link to the
  repository. Measurement conditions survive as a few words in the comparison
  table's condition column.
- Content lives only in `src/data/demos/`; a posting is added as one data file plus a catalog entry.
- Terminology: JD / posting, demo, scenario, experiment, mapping table, verdict (pass / fail /
  record), requirement status (verified / partial / out).
- Two languages (decided 2026-12-14): English is the default at `/`, Korean is under `/ko`, and a
  switch in the header links between them. The language is part of the address, so a résumé link
  opens in the language it was written for. Posting quotes stay in the posting's language.
- Current state, not confirmed as binding: fully static build with no environment variables; failed experiments shown
  as failures; light and dark themes.
- `karrot/ml-data-platform` and `reddit/messaging` are on the site.

## Brand Commitments

- Name: "JDDD Architecture", expansion "Job-Description-Driven Development".
- Tagline: "JD의 문제를 실제 아키텍처와 실험으로 증명하는 백엔드 포트폴리오". Used only in the
  page metadata (search results, link previews); removed from the header on 2026-12-14.
- No footer disclaimer (removed by the author's decision, 2026-12-14). The index shows company
  logos without a no-affiliation statement.

## Evidence on Hand

- `karrot/ml-data-platform/`: `jd.md`, `README.md`, `architecture.md`, `experiments/`.
- `web/src/data/demos/karrot-ml-data-platform.ts`: the site's copy of that evidence.
- `reddit/`: experiment 01 with three recorded runs, not yet on the site.
- None exist and none may be fabricated: testimonials, employer logos or endorsements,
  production benchmarks, user counts.

## Product Principles

1. The posting is the specification; where a demo and `jd.md` disagree, the demo is wrong.
2. A number without a file behind it does not go on the page.
3. The page exists to provoke a question in an interview, not to close one.
4. A reader who is not a backend specialist must still be able to tell what was claimed, what
   was built and what was measured.
