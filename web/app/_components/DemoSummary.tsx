import { ArrowUpRight } from "lucide-react";
import type { Demo } from "@/src/data/demos/types";

export function DemoSummary({ demo }: { demo: Demo }) {
  return (
    <section id="top" className="scroll-mt-20 pt-10">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
        <span>공고 아카이브 {demo.archived}</span>
        <span aria-hidden>·</span>
        <a
          href={demo.postingUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-accent hover:underline"
        >
          공고 원문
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

      </div>
    </section>
  );
}
