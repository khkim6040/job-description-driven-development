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
  /** The load and run the measurement was taken under, a few words. */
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
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  result: {
    /** The repository document the rows were copied from, shown next to the title. */
    source: string;
    title: string;
    rows: ScenarioResultRow[];
  };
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
  sources: SourceLink[];
  /** What this node does not prove, or which experiment never touched it. */
  caveat?: string;
};

export type NoteBlock =
  | { kind: "p"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "quote"; text: string; cite?: string };

export type JdRow = {
  requirement: string;
  quote: string;
  implementation: string;
  status: "verified" | "partial" | "out";
};

export type Demo = {
  slug: string;
  /** The demo's directory from the repository root, e.g. `karrot/ml-data-platform`. */
  repoDir: string;
  order: number;
  company: string;
  /** Path under `public/`, shown on the index card. */
  logo: string;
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
  /** What the demo did not reproduce or answer; closes the page. */
  open: NoteBlock[];
  reproduce: { label: string; code: string }[];
  layout: { path: string; what: string }[];
};
