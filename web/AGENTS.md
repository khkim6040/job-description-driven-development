# AGENTS.md — web/

Rules for the demo pages. They were decided by the author on 2026-12-14 while the Reddit page was
built; follow them when writing or editing a file in `src/data/demos/`. What the pages contain
and why is in [`PRODUCT.md`](PRODUCT.md) ("Capabilities and Constraints"); this file covers how
the copy is written. The root [`AGENTS.md`](../AGENTS.md) workflow does not apply to page copy.

## Structure

- The root page is one card per demo: company logo, company name, position, team. No heading, no
  description.
- A demo page is, in order: summary with the request paths → 공고 대 측정 → 실험이 던진 질문 →
  JD mapping → topology with inspector and result table → 남은 것들. Do not add a section.
- A new demo is one data file (both languages), one entry in `index.ts` and one logo in
  `public/logos/`. If a demo
  seems to need a new field or component, ask first.

## A demo page stands on its own

- Do not link to or name anything in the repository: no `README`, `architecture.md`, section
  numbers (`§6`), file paths (`cmd/server/main.go`), run ids.
- Do not use experiment or run numbers (`실험 01`, `Run C`, `실행 3`). Say the condition instead:
  `400 rps · 2분`, `결함 없는 창 1–3`, `장애 주입`.
- If a fact lives in a repository document, restate it in a few words. Every number must still be
  copied from a file in this repository.
- No explanatory paragraphs, measurement-condition sentences, reproduce commands or folder
  layout.

## Two languages

- English is the default at `/` and `/<slug>`; Korean is at `/ko` and `/ko/<slug>`. The header
  switch links to the same page in the other language.
- A demo file exports `localized((t) => ({ … }))`. Every string a reader sees goes through
  `t("한국어", "English")`, so the two versions cannot drift apart in structure. Strings with no
  Korean in them (`post-service`, `≤ 5 ms`, `Go · gRPC`) are written once, without `t`.
- Posting quotes stay verbatim in the posting's language on both versions, including a quote
  inside a longer string: translate what follows the quote, not the quote.
- Interface strings (section titles, table headers, verdict labels) live in `lib/i18n.ts`, not in
  components.
- Write the English as its own copy, not word for word: the same facts and numbers, in fragments
  a native reader would write.

## Sentences

- The rules below hold in both languages. In English: the summary is one full sentence with a
  period; everything else is a fragment or short sentence with no final period.

- The summary at the top is one sentence ending in `~습니다.`
- Everything else ends in 음슴체 with no final period: `재현하지 않았음`, `DB가 없음`,
  `응답함`, `추정임`. A period stays between two sentences in one string, not after the last.
- Posting quotes are verbatim, in the posting's language, punctuation included.
- 실험이 던진 질문 holds quotes only: the experiment's question, then the prediction or the
  retro. Use refined wording, not the author's first-draft phrasing, and no source line under the
  quote. When the wording differs from the experiment file, change the file too and note there
  that only the wording changed.
- `team` is the team name only: no employment type, no location.

## Words

| Use | Not |
| --- | --- |
| 한도 (`30ms 한도`) | 예산, for a latency budget |
| 한계점 | 무릎 (knee) |
| 실행 | 런 |
| 지연 측정 (the highlighted path) | 예산이 걸린 경로 |
| 남은 것들 | 아직 답하지 못한 것 |
| 이 데모가 정한 기준 | 이 레포가 정한 기준 |

`예산` is still right for a quota or a retry budget (`호출 서비스별 초당 예산`, `재시도 예산`).

## Check

`npm run check:copy` scans the demo data files for repository references, experiment and run
numbers, file paths, a final period and a `~다` ending. `npm run build` runs it first, so a
violation fails the Vercel build. It cannot judge word choice or whether a quote is refined; those
are on the writer.

`next build` and a running `next dev` share `.next/`. While the dev server is up, verify with
`npm run check:copy`, `npx tsc --noEmit` and `npx eslint app src lib` instead of building.
