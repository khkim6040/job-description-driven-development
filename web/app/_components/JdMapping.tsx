import { CheckCircle2, CircleSlash, CircleDot } from "lucide-react";
import type { Demo, JdRow } from "@/src/data/demos/types";

const statusMeta: Record<
  JdRow["status"],
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  verified: {
    label: "재현 · 검증",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  partial: {
    label: "부분 재현",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: CircleDot,
  },
  out: {
    label: "범위 제외",
    className: "border-line bg-panel-2 text-muted",
    icon: CircleSlash,
  },
};

function StatusChip({ status }: { status: JdRow["status"] }) {
  const meta = statusMeta[status];
  const Icon = meta.icon;
  return (
    <span
      className={`mono inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[12px] font-medium ${meta.className}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {meta.label}
    </span>
  );
}

export function JdMapping({ demo }: { demo: Demo }) {
  return (
    <section id="jd-mapping" className="scroll-mt-20 pt-14">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold">
              JD 요구사항 ↔ 내 구현
            </h2>
          <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-muted">
            공고 문장을 그대로 인용하고, 그 문장에 대응하는 구현과 근거를 같은 줄에 둡니다. 근거가
            없는 줄은 만들지 않았습니다.
          </p>
        </div>
        <p className="mono text-[12px] leading-relaxed text-muted">
          검증 = 측정으로 확인 · 부분 재현 = 형태는 같고 규모는 축소 · 범위 제외 = 손실을 §2에 명시
        </p>
      </div>

      <div className="mb-5 space-y-2.5">
        {demo.stack.map((group) => (
          <div key={group.group} className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
            <span className="w-[124px] shrink-0 whitespace-nowrap text-[12px] text-muted">
              {group.group}
            </span>
            <span className="flex flex-wrap gap-1.5">
              {group.items.map((item) => (
                <span
                  key={item}
                  className="rounded-md border border-line bg-panel px-1.5 py-0.5 text-[12px] text-ink/90"
                >
                  {item}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <div className="hidden grid-cols-[minmax(0,1.05fr)_minmax(0,1.1fr)_minmax(0,1.1fr)] gap-6 border-b border-line bg-panel-2 px-5 py-2.5 lg:grid">
          {["공고가 요구한 것", "구현", "근거 (측정 · 문서)"].map((label) => (
            <span key={label} className="text-[12px] text-muted">
              {label}
            </span>
          ))}
        </div>

        <div className="divide-y divide-line">
          {demo.jdRows.map((row, index) => (
            <div
              key={row.requirement}
              className="grid gap-x-6 gap-y-3 px-4 py-4 transition-colors hover:bg-panel-2/60 sm:px-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.1fr)_minmax(0,1.1fr)]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-[12px] text-muted">{String(index + 1).padStart(2, "0")}</span>
                  <span className="text-[14px] font-medium leading-snug">{row.requirement}</span>
                  <StatusChip status={row.status} />
                </div>
                <blockquote className="mt-2 border-l-2 border-accent/40 pl-2.5 text-[12px] leading-relaxed text-muted">
                  “{row.quote}”
                </blockquote>
              </div>

              <div>
                <span className="mb-1 block text-[12px] text-muted lg:hidden">
                  구현
                </span>
                <p className="text-[14px] leading-[1.7] text-ink/90">{row.implementation}</p>
              </div>

              <div>
                <span className="mb-1 block text-[12px] text-muted lg:hidden">
                  근거
                </span>
                <p className="text-[14px] leading-[1.7] text-muted">{row.evidence}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
