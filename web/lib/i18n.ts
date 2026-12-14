/**
 * Languages and the interface strings that are not demo content.
 * English is the default and lives at `/`; Korean lives under `/ko`. The language is part of the
 * address, so a link from a résumé opens in the language it was written for.
 */
export type Lang = "en" | "ko";

export const LANGS: { lang: Lang; label: string }[] = [
  { lang: "en", label: "EN" },
  { lang: "ko", label: "한국어" },
];

/** The address of the index (no slug) or of a demo in the given language. */
export function hrefFor(lang: Lang, slug?: string): string {
  return `${lang === "ko" ? "/ko" : ""}${slug ? `/${slug}` : ""}` || "/";
}

const en = {
  meta: {
    title: "JDDD Architecture — Job-Description-Driven Development",
    description:
      "A backend portfolio that proves a job posting's problems with real architecture and experiments. Topology and measured results for each posting.",
  },
  language: "Language",
  theme: "Toggle dark and light mode",
  catalog: { heading: "Demos", open: "Open demo" },
  summary: { archived: "Posting archived", posting: "Original posting", toTopology: "See it in the topology ↓" },
  comparison: {
    title: "Posting claims and measurements",
    postingHeaders: ["Posting claim", "Measured", "Verdict", "Condition"],
    ownTitle: "Criteria this demo set",
    ownHeaders: ["Criterion", "Measured", "Verdict", "Condition"],
    sameCriterion: "Same criterion, different load",
    verdict: { pass: "Pass", fail: "Miss", "not-reproduced": "Not reproduced", reduced: "Scaled down" },
  },
  question: "The experiment's question",
  jd: {
    title: "JD requirements ↔ my implementation",
    headers: ["What the posting asks", "Implementation"],
    status: { verified: "Rebuilt · verified", partial: "Partly rebuilt", out: "Out of scope" },
  },
  topology: {
    title: "Interactive architecture topology",
    chooseScenario: "Choose a scenario",
    canvas: "Architecture topology",
    selectNode: "Select a node",
    measured: "Measured",
    columns: { metric: "Metric", value: "Measured", threshold: "Threshold", verdict: "Verdict" },
    edge: { flow: "Requests · events", hot: "Latency measured", fault: "Injected fault", observe: "Observation · diagnosis" },
    verdict: { pass: "Pass", fail: "Fail", record: "Record" },
  },
  inspector: { jd: "JD requirements it answers", caveat: "What this node does not prove" },
  open: "What remains",
};

const ko: typeof en = {
  meta: {
    title: "JDDD Architecture — Job-Description-Driven Development",
    description:
      "공고(JD)의 문제를 실제 아키텍처와 실험으로 증명하는 백엔드 포트폴리오. 공고별 데모의 토폴로지와 실측 결과.",
  },
  language: "언어",
  theme: "다크/라이트 모드 전환",
  catalog: { heading: "데모", open: "데모 열기" },
  summary: { archived: "공고 아카이브", posting: "공고 원문", toTopology: "토폴로지에서 보기 ↓" },
  comparison: {
    title: "공고 주장과 측정",
    postingHeaders: ["공고 주장", "측정값", "판정", "조건"],
    ownTitle: "이 데모가 정한 기준",
    ownHeaders: ["기준", "측정값", "판정", "조건"],
    sameCriterion: "같은 기준, 다른 부하",
    verdict: { pass: "통과", fail: "미달", "not-reproduced": "미재현", reduced: "축소" },
  },
  question: "실험이 던진 질문",
  jd: {
    title: "JD 요구사항 ↔ 내 구현",
    headers: ["공고가 요구한 것", "구현"],
    status: { verified: "재현 · 검증", partial: "부분 재현", out: "범위 제외" },
  },
  topology: {
    title: "인터랙티브 아키텍처 토폴로지",
    chooseScenario: "시나리오 선택",
    canvas: "아키텍처 토폴로지",
    selectNode: "노드 선택",
    measured: "실측",
    columns: { metric: "지표", value: "측정값", threshold: "기준", verdict: "판정" },
    edge: { flow: "요청 · 이벤트", hot: "지연 측정", fault: "주입된 장애", observe: "관측 · 진단" },
    verdict: { pass: "통과", fail: "실패", record: "기록" },
  },
  inspector: { jd: "해결하는 JD 요구사항", caveat: "이 노드가 증명하지 못하는 것" },
  open: "남은 것들",
};

export const ui: Record<Lang, typeof en> = { en, ko };
