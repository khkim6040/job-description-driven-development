"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import {
  Cpu,
  Database,
  Eye,
  Gauge,
  Layers,
  Monitor,
  Server,
  Terminal,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { NodeEmphasis, NodeKind } from "@/src/data/demos/types";

export type JdddNodeData = {
  label: string;
  sublabel?: string;
  kind: NodeKind;
  emphasis: NodeEmphasis;
};

export type JdddNode = Node<JdddNodeData, "jddd">;

const iconByKind: Record<NodeKind, LucideIcon> = {
  client: Monitor,
  service: Server,
  store: Database,
  broker: Layers,
  monitor: Gauge,
  fault: Zap,
  observer: Eye,
  endpoint: Terminal,
  env: Cpu,
};

const accentByEmphasis: Record<NodeEmphasis, string> = {
  neutral: "text-muted",
  critical: "text-rose-500 dark:text-rose-400",
  bottleneck: "text-amber-500 dark:text-amber-400",
  faulted: "text-rose-500 dark:text-rose-400",
};

const ringByEmphasis: Record<NodeEmphasis, string> = {
  neutral: "border-line",
  critical: "border-rose-500/55 dark:border-rose-400/50",
  bottleneck: "border-amber-500/60 dark:border-amber-400/50",
  faulted: "border-rose-500/45 border-dashed dark:border-rose-400/40",
};

export function ServiceNode({ data, selected }: NodeProps<JdddNode>) {
  const Icon = iconByKind[data.kind] ?? Server;
  const emphasis = data.emphasis ?? "neutral";

  return (
    <div
      className={[
        "node-card w-[204px] rounded-xl border bg-panel px-3 py-2.5 shadow-sm transition-shadow",
        ringByEmphasis[emphasis],
        selected ? "shadow-md" : "",
      ].join(" ")}
    >
      <Handle id="tl" type="target" position={Position.Left} isConnectable={false} />
      <Handle id="tr" type="target" position={Position.Right} isConnectable={false} />
      <Handle id="tt" type="target" position={Position.Top} isConnectable={false} />
      <div className="flex items-start gap-2.5">
        <span
          className={[
            "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-panel-2",
            accentByEmphasis[emphasis],
          ].join(" ")}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold leading-tight tracking-tight">{data.label}</p>
          {data.sublabel ? (
            <p className="mono mt-1 break-words text-[10px] leading-[1.4] text-muted">{data.sublabel}</p>
          ) : null}
        </div>
      </div>
      <Handle id="sr" type="source" position={Position.Right} isConnectable={false} />
      <Handle id="sl" type="source" position={Position.Left} isConnectable={false} />
      <Handle id="sb" type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}
