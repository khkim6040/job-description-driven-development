import { ChevronRight } from "lucide-react";
import type { Demo } from "@/src/data/demos/types";

export function DemoCatalog({ demos, activeSlug }: { demos: Demo[]; activeSlug: string }) {
  return (
    <section id="demos" className="scroll-mt-20 pt-10">
      <div className="mb-3"><h2 className="text-[20px] font-semibold tracking-tight">데모 카탈로그</h2></div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {demos.map((demo, index) => {
          const active = demo.slug === activeSlug;
          return (
            <a
              key={demo.slug}
              href={active ? "#topology" : `#${demo.slug}`}
              className={[
                "group relative flex flex-col rounded-xl border p-4 transition-colors",
                active
                  ? "border-accent/60 bg-panel"
                  : "border-line bg-panel hover:border-accent/40",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-[12px] text-muted">
                  {String(index + 1).padStart(2, "0")} · {demo.company}
                </span>
                <span
                  className={[
                    "rounded-full px-2 py-0.5 text-[12px] font-medium",
                    active ? "bg-accent-soft text-accent" : "bg-panel-2 text-muted",
                  ].join(" ")}
                >
                  {active ? "보고 있는 중" : "데모"}
                </span>
              </div>
              <p className="mt-2 text-[14px] font-medium leading-snug">{demo.role}</p>
              <div className="mono mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                <span>아카이브 {demo.archived}</span>
                <span aria-hidden>·</span>
                <span>{demo.scenarios.length} 시나리오</span>
                <span aria-hidden>·</span>
                <span>{demo.components.length} 컴포넌트</span>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[12px] text-muted transition-colors group-hover:text-accent">
                {active ? "토폴로지로 이동" : "데모 열기"}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </span>
            </a>
          );
        })}

      </div>
    </section>
  );
}
