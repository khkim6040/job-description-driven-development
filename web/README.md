# JDDD Architecture — interactive portfolio

An interviewer-facing site for the demos in this repository. One posting becomes one page:
the JD's own numbers, a mapping table from each requirement to the implementation behind it,
an interactive architecture topology built from `docker-compose.yml` and `architecture.md`, and
the measured results from `experiments/`.

Demo 01 is [`karrot/ml-data-platform`](../karrot/ml-data-platform/); demo 02 is
[`reddit/messaging`](../reddit/messaging/). The root page lists them as cards (company logo and
position); each demo lives at `/<slug>`.

## Stack

- Next.js 15 (App Router, TypeScript) — fully static, no environment variables
- Tailwind CSS (system/Noto Sans KR font stack, class-based dark mode)
- [`@xyflow/react`](https://reactflow.dev) (React Flow) for the topology
- `lucide-react` for icons

## Run locally

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

Production check (this is what CI/Vercel runs):

```bash
npm run build      # compiles, lint-checks and static-exports every route
npm start          # serve the build on :3000
```

Node 20+ is enough; the build needs no network access beyond `npm install`.

## Deploy on Vercel

1. Import `khkim6040/job-description-driven-development`.
2. Set **Root Directory** to `web`.
3. Keep the detected framework (Next.js) and the default build command (`next build`).
4. Do not add environment variables — there are none.

The same steps work on any static host after `next build`, since every route is prerendered.

## Adding a posting (demo)

The page reads a catalog, not hard-coded content:

```
src/data/demos/
├── types.ts                    # Demo, Scenario, ComponentDetail, NoteBlock, …
├── localize.ts                 # t(ko, en) and localized(): one structure, two languages
├── index.ts                    # the catalog: add your demo here
├── karrot-ml-data-platform.ts  # demo 01
└── reddit-messaging.ts         # demo 02
```

1. Create `src/data/demos/<company>-<system>.ts` exporting `localized((t) => ({ … }))`, with
   every reader-facing string written as `t("한국어", "English")`.
2. Add it to the `demos` array in `index.ts`.
3. Put the company logo in `public/logos/` and point `Demo.logo` at it.
4. Write the copy by the rules in [`AGENTS.md`](AGENTS.md); `npm run check:copy` (also run by
   `npm run build`) fails on the ones a script can catch.
5. Nothing else changes: the index card, the `/<slug>` route, scenario tabs, topology and
   inspector all render from that file. Order is controlled by `Demo.order`.

Each demo file carries its own scenarios (`nodes`, `edges` with handle ids `sr`/`sl`/`sb` for
source and `tl`/`tr`/`tt` for target), the component inspector content and the note blocks.

## The rule this site follows

Every number on the page is copied from a file in this repository — `jd.md` for what the posting
claims, `README.md §6` for measured runs, `experiments/01-p999-when-a-dependency-slows.md` for the
experiment, `architecture.md` for estimates — and estimates are labelled as estimates. Nothing is
invented for presentation, including the parts where the demo misses the posting's numbers
(P1/P2 in experiment 01 failed and the page says so).

## Layout

| Path | Contents |
| --- | --- |
| `app/page.tsx`, `app/ko/page.tsx` | Index in English and Korean: one card per demo with the company logo and position |
| `app/[slug]/page.tsx`, `app/ko/[slug]/page.tsx` | Demo page in English and Korean; both render `app/_components/DemoPage.tsx`: summary with path strip → claim vs measured → experiment question → JD mapping → topology → open questions |
| `app/_components/` | Section components; `Topology.tsx` + `ServiceNode.tsx` + `Inspector.tsx` are the client-side diagram |
| `app/globals.css` | Theme tokens (light/dark), the canvas grid, React Flow skin |
| `src/data/demos/` | Demo data — the only place content lives |
| `public/logos/` | Company logos for the index cards |
| `lib/i18n.ts` | Languages, addresses per language and the interface strings |
| `lib/repo.ts` | The repository URL used by the header and footer |
