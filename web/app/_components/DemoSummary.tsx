import { ArrowUpRight, Beaker, Quote, Target } from "lucide-react";
import type { Demo, StatBadge } from "@/src/data/demos/types";

const toneClass: Record<NonNullable<StatBadge["tone"]>, string> = {
  default: "text-ink",
  good: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
  bad: "text-rose-600 dark:text-rose-400",
};

export function DemoSummary({ demo }: { demo: Demo }) {
  return (
    <section id="top" className="scroll-mt-20 pt-10">
      <div className="mono flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] uppercase tracking-[0.18em] text-muted">
        <span>Demo 01</span>
        <span aria-hidden>·</span>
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

      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
        <div>
          <h1 className="text-[30px] font-semibold leading-[1.1] tracking-tight sm:text-[38px]">
            {demo.company}
          </h1>
          <p className="mt-1.5 text-[15px] font-medium text-muted sm:text-[17px]">{demo.role}</p>
          <p className="mono mt-1 text-[11px] text-muted">{demo.team}</p>
          <p className="mt-5 max-w-[62ch] text-[14.5px] leading-[1.75] text-ink/90">{demo.summary}</p>

          <div className="mt-6 space-y-2.5">
            {demo.stack.map((group) => (
              <div key={group.group} className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                <span className="mono w-[124px] shrink-0 whitespace-nowrap text-[10.5px] uppercase tracking-[0.1em] text-muted">
                  {group.group}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {group.items.map((item) => (
                    <span
                      key={item}
                      className="rounded-md border border-line bg-panel px-1.5 py-0.5 text-[11.5px] text-ink/90"
                    >
                      {item}
                    </span>
                  ))}
                </span>
                {group.note ? (
                  <span className="text-[11px] text-muted">{group.note}</span>
                ) : null}
              </div>
            ))}
          </div>

          <ol className="mt-7 grid gap-2 sm:grid-cols-3">
            {[
              { step: "30초", what: "공고 수치와 이 레포가 측정한 수치를 나란히" },
              { step: "3분", what: "JD 문장별 구현·근거 매핑표" },
              { step: "깊이", what: "토폴로지 노드 클릭 → 트레이드오프·실험·코드" },
            ].map((item, index) => (
              <li key={item.step} className="rounded-lg border border-line bg-panel/60 px-3 py-2">
                <span className="mono text-[9.5px] uppercase tracking-[0.14em] text-accent">
                  {String(index + 1).padStart(2, "0")} · {item.step}
                </span>
                <p className="mt-1 text-[11.5px] leading-snug text-muted">{item.what}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-amber-500" aria-hidden />
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              공고가 말한 수치
            </h2>
            <span className="mono ml-auto text-[10px] text-muted">jd.md</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
            {demo.jdNumbers.map((stat) => (
              <div key={stat.label}>
                <dt className="text-[10.5px] uppercase tracking-wide text-muted">{stat.label}</dt>
                <dd className="mono text-[15px] font-medium">{stat.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-5 flex items-center gap-2 border-t border-line pt-4">
            <Beaker className="h-4 w-4 text-emerald-500" aria-hidden />
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
              이 레포가 측정한 수치
            </h2>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {demo.measuredNumbers.map((stat) => (
              <div key={stat.label} className="rounded-lg bg-panel-2 px-3 py-2">
                <dt className="text-[10.5px] text-muted">{stat.label}</dt>
                <dd className={`mono text-[15px] font-semibold ${toneClass[stat.tone ?? "default"]}`}>
                  {stat.value}
                </dd>
                {stat.note ? <p className="mt-0.5 text-[10.5px] leading-snug text-muted">{stat.note}</p> : null}
              </div>
            ))}
          </dl>

          <p className="mt-4 flex gap-2 border-t border-line pt-3 text-[10.5px] leading-relaxed text-muted">
            <Quote className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span>
              공고 수치는 사양으로만 쓰였습니다. 재현한 것과 못 한 것을 나눠 적는 규칙은 레포
              README의 “Numbers are labelled”입니다.
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
