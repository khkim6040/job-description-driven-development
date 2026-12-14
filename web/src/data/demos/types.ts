/**
 * Shape of a demo portfolio entry.
 *
 * One file per demo in `src/data/demos/` exports a `Demo`; `index.ts` collects them, so adding a
 * company means adding a data file — no component changes. Every string here is expected to be
 * traceable to a file in this repository (jd.md, architecture.md, README.md, experiments/), never
 * invented for the site.
 */

export type Verdict = "pass" | "fail" | "record";

export type ComparisonRow = {
  /** What is being held to account; omitted on a second measurement of the same claim. */
  claim?: string;
  /** The posting's figure, or the threshold this repository set for itself. */
  claimValue?: string;
  measured: string;
  /** The load, run and caveat the measurement was taken under. */
  condition: string;
  verdict: "pass" | "fail" | "not-reproduced" | "reduced";
};

export type NodeKind =
  | "client"
  | "service"
  | "store"
  | "broker"
  | "monitor"
  | "fault"
  | "observer"
  | "endpoint"
  | "env";

export type NodeEmphasis = "neutral" | "critical" | "bottleneck" | "faulted";

export type TopologyNode = {
  id: string;
  componentId: string;
  label: string;
  sublabel?: string;
  kind: NodeKind;
  emphasis?: NodeEmphasis;
  position: { x: number; y: number };
};

export type EdgeEmphasis = "flow" | "hot" | "fault" | "observe";

export type TopologyEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
  emphasis?: EdgeEmphasis;
  animated?: boolean;
  /** Handle ids from ServiceNode: sr/sl/sb (source) and tl/tr/tt (target). */
  sourceHandle?: string;
  targetHandle?: string;
};

export type ScenarioResultRow = {
  metric: string;
  value: string;
  threshold?: string;
  verdict?: Verdict;
};

export type Scenario = {
  id: string;
  label: string;
  intent: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  /** What the emphasis means in this scenario, one line each. */
  highlights: string[];
  result: {
    /** The repository document the rows were copied from, shown next to the title. */
    source: string;
    title: string;
    context: string;
    rows: ScenarioResultRow[];
    footnote?: string;
  };
};

export type Decision = {
  choice: string;
  alternative: string;
  reason: string;
};

export type SourceLink = {
  label: string;
  /** Path from the repository root. Files link to /blob, directories to /tree. */
  path: string;
};

export type ComponentDetail = {
  id: string;
  name: string;
  role: string;
  stack: string;
  /** The JD requirement this node answers, quoted or paraphrased from jd.md. */
  jd: string[];
  decisions: Decision[];
  /** Measured results only, each with its run or document as the origin. */
  evidence: string[];
  sources: SourceLink[];
  /** What this node does not prove, or which experiment never touched it. */
  caveat?: string;
};

export type NoteBlock =
  | { kind: "p"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "quote"; text: string; cite?: string }
  | { kind: "table"; headers: string[]; rows: string[][]; note?: string }
  | {
      kind: "items";
      items: { title: string; body: string; tone?: "good" | "warn" | "bad" }[];
    };

export type JdRow = {
  requirement: string;
  quote: string;
  implementation: string;
  evidence: string;
  status: "verified" | "partial" | "out";
};

export type Demo = {
  slug: string;
  order: number;
  company: string;
  role: string;
  team: string;
  postingUrl: string;
  archived: string;
  summary: string;
  stack: { group: string; items: string[] }[];
  /** The request paths as component names from docker-compose.yml; `hot` marks the one under the latency budget. */
  paths: { label: string; steps: string[]; hot?: boolean }[];
  /** Posting claims next to measurements, measured rows first, then this repository's own criteria. */
  comparison: { posting: ComparisonRow[]; own: ComparisonRow[] };
  /** Always-visible excerpt of the experiment: its question, the miss and the retro. */
  lead: NoteBlock[];
  jdRows: JdRow[];
  components: ComponentDetail[];
  scenarios: Scenario[];
  notes: { id: string; label: string; blocks: NoteBlock[] }[];
  reproduce: { label: string; code: string; note?: string }[];
  layout: { path: string; what: string }[];
};
