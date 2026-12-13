"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FlaskConical, Info, MousePointerClick } from "lucide-react";
import type { Demo, EdgeEmphasis, Scenario, ScenarioResultRow } from "@/src/data/demos/types";
import { Inspector } from "./Inspector";
import { ServiceNode, type JdddNode, type JdddNodeData } from "./ServiceNode";

const nodeTypes = { jddd: ServiceNode };

const edgeColor: Record<EdgeEmphasis, string> = {
  flow: "#94a3b8",
  hot: "#e8890c",
  fault: "#e11d48",
  observe: "#94a3b8",
};

const edgeLabel: Record<EdgeEmphasis, string> = {
  flow: "요청 · 이벤트",
  hot: "예산이 걸린 경로",
  fault: "주입된 장애",
  observe: "관측 · 진단",
};

const verdictStyle: Record<NonNullable<ScenarioResultRow["verdict"]>, string> = {
  pass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  fail: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  record: "border-line bg-panel-2 text-muted",
};

const verdictText: Record<NonNullable<ScenarioResultRow["verdict"]>, string> = {
  pass: "통과",
  fail: "실패",
  record: "기록",
};

function ResultBanner({ scenario }: { scenario: Scenario }) {
  const { result } = scenario;
  const emphasisUsed = useMemo(() => {
    const set = new Set<EdgeEmphasis>();
    scenario.edges.forEach((edge) => set.add(edge.emphasis ?? "flow"));
    return Array.from(set);
  }, [scenario]);

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel-2 px-4 py-2.5">
        <FlaskConical className="h-3.5 w-3.5 text-muted" aria-hidden />
        <h3 className="text-[14px] font-semibold">{result.title}</h3>
        <span className="ml-auto text-[12px] text-muted">
          실측 · {result.source}
        </span>
      </div>

      <div className="px-4 pt-3">
        <p className="text-[12px] leading-relaxed text-muted">{result.context}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {emphasisUsed.map((emphasis) => (
            <span key={emphasis} className="inline-flex items-center gap-1.5 text-[12px] text-muted">
              <span
                className="inline-block h-[2px] w-5 rounded-full"
                style={{
                  backgroundColor:
                    emphasis === "fault" || emphasis === "observe" ? undefined : edgeColor[emphasis],
                  backgroundImage:
                    emphasis === "fault" || emphasis === "observe"
                      ? `repeating-linear-gradient(90deg, ${edgeColor[emphasis]} 0 4px, transparent 4px 7px)`
                      : undefined,
                }}
                aria-hidden
              />
              {edgeLabel[emphasis]}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-y border-line bg-panel-2/60">
              <th className="px-4 py-1.5 text-[12px] font-medium text-muted">
                지표
              </th>
              <th className="px-4 py-1.5 text-[12px] font-medium text-muted">
                측정값
              </th>
              <th className="hidden px-4 py-1.5 text-[12px] font-medium text-muted sm:table-cell">
                기준
              </th>
              <th className="px-4 py-1.5 text-[12px] font-medium text-muted">
                판정
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {result.rows.map((row) => (
              <tr key={row.metric}>
                <td className="px-4 py-2 text-[12px] text-ink/85">{row.metric}</td>
                <td className="mono px-4 py-2 text-[12px]">
                  {row.value}
                  {row.threshold ? (
                    <span className="mt-0.5 block text-[12px] text-muted sm:hidden">기준 {row.threshold}</span>
                  ) : null}
                </td>
                <td className="mono hidden px-4 py-2 text-[12px] text-muted sm:table-cell">
                  {row.threshold ?? "—"}
                </td>
                <td className="px-4 py-2">
                  {row.verdict ? (
                    <span
                      className={`mono inline-flex whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[12px] ${verdictStyle[row.verdict]}`}
                    >
                      {verdictText[row.verdict]}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result.footnote ? (
        <p className="border-t border-line px-4 py-2.5 text-[12px] leading-relaxed text-muted">
          {result.footnote}
        </p>
      ) : null}
    </div>
  );
}

export function Topology({ demo }: { demo: Demo }) {
  const [scenarioId, setScenarioId] = useState(demo.scenarios[0]?.id ?? "");
  const scenario = demo.scenarios.find((item) => item.id === scenarioId) ?? demo.scenarios[0];

  const initialComponent =
    scenario?.nodes.find((node) => node.emphasis === "critical")?.componentId ??
    scenario?.nodes[0]?.componentId;

  const [selectedComponentId, setSelectedComponentId] = useState<string | undefined>(initialComponent);

  // On touch screens a drag over the canvas must scroll the page, so the canvas gives up panning
  // and node dragging there; the zoom buttons and the node list below still work.
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);

  const nodes: JdddNode[] = useMemo(
    () =>
      scenario.nodes.map((node) => {
        const data: JdddNodeData = {
          label: node.label,
          sublabel: node.sublabel,
          kind: node.kind,
          emphasis: node.emphasis ?? "neutral",
        };
        return {
          id: node.id,
          type: "jddd",
          position: node.position,
          data,
          selected: node.componentId === selectedComponentId,
        };
      }),
    [scenario, selectedComponentId],
  );

  const edges: Edge[] = useMemo(
    () =>
      scenario.edges.map((edge) => {
        const emphasis = edge.emphasis ?? "flow";
        const color = edgeColor[emphasis];
        const dashed = emphasis === "fault" || emphasis === "observe";
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle ?? "sr",
          targetHandle: edge.targetHandle ?? "tl",
          label: edge.label,
          animated: edge.animated,
          style: {
            stroke: color,
            strokeWidth: emphasis === "hot" ? 1.9 : 1.3,
            strokeDasharray: dashed ? "5 4" : undefined,
            opacity: emphasis === "observe" ? 0.85 : 1,
          },
          labelStyle: { fill: "var(--muted)", fontSize: 11 },
          labelBgStyle: { fill: "var(--panel)", fillOpacity: 0.92 },
          labelBgPadding: [5, 3] as [number, number],
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color },
        };
      }),
    [scenario],
  );

  const onNodeClick: NodeMouseHandler<JdddNode> = useCallback(
    (_event, node) => {
      const found = scenario.nodes.find((item) => item.id === node.id);
      if (found) setSelectedComponentId(found.componentId);
    },
    [scenario],
  );

  function chooseScenario(next: Scenario) {
    setScenarioId(next.id);
    const keep = next.nodes.find((node) => node.componentId === selectedComponentId);
    const fallback =
      next.nodes.find((node) => node.emphasis === "critical")?.componentId ?? next.nodes[0]?.componentId;
    setSelectedComponentId(keep?.componentId ?? fallback);
  }

  function chooseNode(nodeId: string) {
    const node = scenario.nodes.find((item) => item.id === nodeId);
    if (node) setSelectedComponentId(node.componentId);
  }

  const selectedComponent = demo.components.find((component) => component.id === selectedComponentId);

  return (
    <section id="topology" className="scroll-mt-20 pt-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight">
              인터랙티브 아키텍처 토폴로지
            </h2>
          <p className="mt-2 max-w-[74ch] text-[14px] leading-relaxed text-muted">
            docker-compose.yml과 architecture.md에 있는 컴포넌트만 배치했습니다. 시나리오를 바꾸면
            강조되는 경로와 하단의 실측 결과가 함께 바뀝니다.
          </p>
        </div>

        <div
          role="group"
          aria-label="시나리오 선택"
          className="inline-flex rounded-xl border border-line bg-panel p-1"
        >
          {demo.scenarios.map((item) => {
            const active = item.id === scenario.id;
            return (
              <button
                key={item.id}
                aria-pressed={active}
                type="button"
                onClick={() => chooseScenario(item)}
                className={[
                  "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                  active ? "bg-accent-soft text-accent" : "text-muted hover:text-ink",
                ].join(" ")}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px] xl:items-start">
        <div className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line px-4 py-3">
            <p className="max-w-[70ch] text-[13px] leading-relaxed text-ink/85">{scenario.intent}</p>
          </div>

          {/* Below 720px the graph would shrink past legibility, so the canvas scrolls sideways instead. */}
          <div className="scroll-slim overflow-x-auto" role="region" aria-label="아키텍처 토폴로지" tabIndex={0}>
          <div className="grid-bg h-[420px] w-full min-w-[720px] sm:h-[470px] xl:h-[500px]">
            <ReactFlow
              key={scenario.id}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodeClick={onNodeClick}
              fitView
              fitViewOptions={{ padding: 0.06, maxZoom: 1.15 }}
              minZoom={0.35}
              maxZoom={1.7}
              nodesConnectable={false}
              nodesDraggable={!touch}
              panOnDrag={!touch}
              zoomOnScroll={false}
              preventScrolling={false}
              proOptions={{ hideAttribution: false }}
              className={touch ? undefined : "[&_.react-flow__pane]:cursor-grab"}
            >
              <Controls
                position="bottom-right"
                showInteractive={false}
                className="!bottom-3 !right-3"
              />
            </ReactFlow>
          </div>
          </div>

          <div className="border-t border-line px-4 py-2.5">
            <p className="mb-1.5 text-[12px] text-muted">
              노드 선택
            </p>
            <div className="scroll-slim -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {scenario.nodes.map((node) => {
                const active = node.componentId === selectedComponentId;
                return (
                  <button
                    key={node.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedComponentId(node.componentId)}
                    className={[
                      "min-h-[44px] shrink-0 rounded-full border px-3 text-[13px] transition-colors xl:min-h-[30px]",
                      active
                        ? "border-accent/50 bg-accent-soft text-accent"
                        : "border-line bg-panel-2 text-muted",
                    ].join(" ")}
                  >
                    {node.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-line px-4 py-2.5">
            <ul className="space-y-1">
              {scenario.highlights.map((line) => (
                <li key={line} className="flex gap-2 text-[12px] leading-relaxed text-muted">
                  <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="mono mt-2 flex items-center gap-1.5 text-[12px] text-muted">
              <MousePointerClick className="h-3 w-3 shrink-0" aria-hidden />
              노드를 클릭하거나 위 목록에서 고르면 인스펙터에 근거가 열립니다 · 확대는 +/− 버튼
            </p>
          </div>
        </div>

        <div className="xl:sticky xl:top-[76px]">
          <Inspector
            detail={selectedComponent}
            onSelect={chooseNode}
            candidates={scenario.nodes}
          />
        </div>
      </div>

      <ResultBanner scenario={scenario} />

      <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          모든 수치는 jd.md(공고 주장) · README.md §6(측정 런 A–E) · experiments/01(실험 기록) ·
          architecture.md(추정)에서 왔습니다. 추정과 측정을 섞지 않으려고 표에 “추정”을 남겼습니다.
        </span>
      </p>
    </section>
  );
}
