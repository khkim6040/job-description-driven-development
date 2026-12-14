import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ui, type Lang } from "@/lib/i18n";
import type { Demo } from "@/src/data/demos/types";

export function DemoSummary({ demo, lang }: { demo: Demo; lang: Lang }) {
  const s = ui[lang].summary;
  return (
    <section id="top" className="scroll-mt-20 pt-10">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
        <span>{s.archived} {demo.archived}</span>
        <span aria-hidden>·</span>
        <a
          href={demo.postingUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-accent hover:underline"
        >
          {s.posting}
          <ArrowUpRight className="h-3 w-3" aria-hidden />
        </a>
      </div>

      <div className="mt-3">
          <h1 className="text-[30px] font-semibold leading-[1.1] tracking-tight sm:text-[38px]">
            {demo.company}
          </h1>
          <p className="mt-1.5 text-[15px] font-medium text-muted sm:text-[17px]">{demo.role}</p>
          <p className="mt-1 text-[12px] text-muted">{demo.team}</p>
          <p className="mt-5 max-w-[62ch] text-pretty break-keep text-[15px] leading-[1.75] text-ink/90">{demo.summary}</p>

          <div className="mt-6 space-y-2">
            {demo.paths.map((path) => (
              <div key={path.label} className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[124px_minmax(0,1fr)]">
                <span className="text-[12px] text-muted">{path.label}</span>
                <ol className="flex flex-wrap items-center gap-1.5">
                  {path.steps.map((step, index) => (
                    <li key={step} className="flex items-center gap-1.5">
                      {index > 0 ? <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden /> : null}
                      <span
                        className={[
                          "rounded-md border px-2 py-1 text-[13px]",
                          path.hot ? "border-accent/50 bg-accent-soft text-accent" : "border-line bg-panel text-ink/90",
                        ].join(" ")}
                      >
                        {step}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
            <a href="#topology" className="inline-block pt-1 text-[12px] text-accent hover:underline">
              {s.toTopology}
            </a>
          </div>
      </div>
    </section>
  );
}
