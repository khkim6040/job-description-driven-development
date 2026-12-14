import { AlertTriangle, ArrowRight, Code2, MousePointerClick, Target } from "lucide-react";
import { repoUrl } from "@/lib/repo";
import type { ComponentDetail, TopologyNode } from "@/src/data/demos/types";

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: typeof Target;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 text-muted" aria-hidden />
      <h4 className="text-[12px] font-semibold text-muted">{children}</h4>
    </div>
  );
}

export function Inspector({
  detail,
  onSelect,
  candidates,
}: {
  detail?: ComponentDetail;
  onSelect: (nodeId: string) => void;
  candidates: TopologyNode[];
}) {
  if (!detail) {
    return (
      <aside className="panel flex h-full flex-col rounded-2xl p-5">
        <div className="flex items-center gap-2 text-muted">
          <MousePointerClick className="h-4 w-4" aria-hidden />
          <span className="text-[13px] font-medium">노드를 선택하세요</span>
        </div>
        <ul className="mt-4 space-y-1.5">
          {candidates.slice(0, 8).map((node) => (
            <li key={node.id}>
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                className="group flex w-full items-center gap-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-left text-[13px] transition-colors hover:border-accent/50"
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
    <aside className="panel flex flex-col rounded-2xl xl:max-h-[720px]">
      <header className="border-b border-line px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold leading-tight">{detail.name}</h3>
            <p className="mono mt-1 break-words text-[12px] leading-snug text-muted">{detail.stack}</p>
          </div>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">{detail.role}</p>
      </header>

      <div className="scroll-slim min-h-0 flex-1 space-y-5 px-4 py-4 xl:overflow-y-auto">
        <section>
          <SectionTitle icon={Target}>
            해결하는 JD 요구사항
          </SectionTitle>
          <ul className="space-y-1.5">
            {detail.jd.map((item) => (
              <li key={item} className="flex gap-2 text-[13px] leading-[1.65] text-ink/90">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {detail.caveat ? (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-2.5">
            <p className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3 w-3" aria-hidden />
              이 노드가 증명하지 못하는 것
            </p>
            <p className="text-[12px] leading-[1.6] text-ink/80">{detail.caveat}</p>
          </div>
        ) : null}

        {detail.sources.length > 0 ? (
        <section>
          <SectionTitle icon={Code2}>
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
                    <span className="mono block break-all text-[12px] leading-snug text-accent">
                      {source.label}
                    </span>
                    <span className="mono block break-all text-[12px] leading-snug text-muted">
                      {source.path}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
        ) : null}
      </div>
    </aside>
  );
}
