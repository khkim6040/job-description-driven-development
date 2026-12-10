import { AlertTriangle, ArrowRight, Code2, FlaskConical, MousePointerClick, Scale, Target } from "lucide-react";
import { repoUrl } from "@/lib/repo";
import type { ComponentDetail, TopologyNode } from "@/src/data/demos/types";

function SectionTitle({
  index,
  icon: Icon,
  children,
}: {
  index: number;
  icon: typeof Target;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="mono inline-flex h-4 w-4 items-center justify-center rounded-full bg-panel-2 text-[9px] text-muted">
        {index}
      </span>
      <Icon className="h-3.5 w-3.5 text-muted" aria-hidden />
      <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{children}</h4>
    </div>
  );
}

export function Inspector({
  detail,
  selectedNode,
  onSelect,
  candidates,
}: {
  detail?: ComponentDetail;
  selectedNode?: TopologyNode;
  onSelect: (nodeId: string) => void;
  candidates: TopologyNode[];
}) {
  if (!detail) {
    return (
      <aside className="panel flex h-full flex-col rounded-2xl p-5">
        <div className="flex items-center gap-2 text-muted">
          <MousePointerClick className="h-4 w-4" aria-hidden />
          <span className="text-[12px] font-medium">노드를 클릭하면 여기에 근거가 열립니다</span>
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          각 노드는 네 가지를 답합니다: 어떤 JD 요구사항을 해결하는지, 왜 이 선택인지(대안 대비
          트레이드오프), 실험이 무엇을 측정했는지, 코드가 어디 있는지.
        </p>
        <ul className="mt-4 space-y-1.5">
          {candidates.slice(0, 8).map((node) => (
            <li key={node.id}>
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                className="group flex w-full items-center gap-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-left text-[12px] transition-colors hover:border-accent/50"
              >
                <span className="truncate">{node.label}</span>
                <ArrowRight className="ml-auto h-3 w-3 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </aside>
    );
  }

  return (
    <aside className="panel flex max-h-[720px] flex-col rounded-2xl">
      <header className="border-b border-line px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold leading-tight">{detail.name}</h3>
            <p className="mono mt-1 break-words text-[10px] leading-snug text-muted">{detail.stack}</p>
          </div>
          <a
            href={repoUrl(`karrot/ml-data-platform`)}
            target="_blank"
            rel="noreferrer"
            className="mono shrink-0 rounded-md border border-line px-1.5 py-1 text-[9.5px] text-muted transition-colors hover:text-accent"
            title="레포에서 이 컴포넌트의 코드 보기"
          >
            repo ↗
          </a>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-muted">{detail.role}</p>
      </header>

      <div className="scroll-slim min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <section>
          <SectionTitle index={1} icon={Target}>
            해결하는 JD 요구사항
          </SectionTitle>
          <ul className="space-y-1.5">
            {detail.jd.map((item) => (
              <li key={item} className="flex gap-2 text-[12px] leading-[1.65] text-ink/90">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <SectionTitle index={2} icon={Scale}>
            선택 이유 · 대안 대비 트레이드오프
          </SectionTitle>
          <div className="space-y-2.5">
            {detail.decisions.map((decision) => (
              <div key={decision.choice} className="rounded-lg border border-line bg-panel-2/70 p-2.5">
                <p className="text-[12px] font-semibold leading-snug">{decision.choice}</p>
                <p className="mono mt-1 text-[10px] text-muted">대안 · {decision.alternative}</p>
                <p className="mt-1.5 text-[11.5px] leading-[1.6] text-ink/80">{decision.reason}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle index={3} icon={FlaskConical}>
            실험 검증 결과
          </SectionTitle>
          <ul className="space-y-1.5">
            {detail.evidence.map((item) => (
              <li key={item} className="flex gap-2 text-[11.5px] leading-[1.65] text-ink/85">
                <span className="mono mt-[1px] shrink-0 text-[9px] text-emerald-600 dark:text-emerald-400">
                  ▸
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {detail.caveat ? (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-2.5">
            <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3 w-3" aria-hidden />
              이 노드가 증명하지 못하는 것
            </p>
            <p className="text-[11.5px] leading-[1.6] text-ink/80">{detail.caveat}</p>
          </div>
        ) : null}

        <section>
          <SectionTitle index={4} icon={Code2}>
            관련 소스 코드
          </SectionTitle>
          <ul className="space-y-1">
            {detail.sources.map((source) => (
              <li key={source.path}>
                <a
                  href={repoUrl(source.path)}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex min-w-0 items-start gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-panel-2"
                >
                  <ArrowRight className="mt-[3px] h-3 w-3 shrink-0 -rotate-45 text-muted" aria-hidden />
                  <span className="min-w-0">
                    <span className="mono block break-all text-[10.5px] leading-snug text-accent">
                      {source.label}
                    </span>
                    <span className="mono block break-all text-[9px] leading-snug text-muted">
                      {source.path}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {selectedNode ? (
        <footer className="mono border-t border-line px-4 py-2 text-[9.5px] text-muted">
          선택된 노드 · {selectedNode.label}
        </footer>
      ) : null}
    </aside>
  );
}
