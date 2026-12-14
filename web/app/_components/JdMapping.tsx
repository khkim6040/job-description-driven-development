import { CheckCircle2, CircleSlash, CircleDot } from "lucide-react";
import { ui, type Lang } from "@/lib/i18n";
import type { Demo, JdRow } from "@/src/data/demos/types";

const statusMeta: Record<
  JdRow["status"],
  { className: string; icon: typeof CheckCircle2 }
> = {
  verified: {
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  partial: {
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: CircleDot,
  },
  out: {
    className: "border-line bg-panel-2 text-muted",
    icon: CircleSlash,
  },
};

function StatusChip({ status, lang }: { status: JdRow["status"]; lang: Lang }) {
  const meta = statusMeta[status];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[12px] font-medium ${meta.className}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {ui[lang].jd.status[status]}
    </span>
  );
}

export function JdMapping({ demo, lang }: { demo: Demo; lang: Lang }) {
  const s = ui[lang].jd;
  return (
    <section id="jd-mapping" className="scroll-mt-20 pt-14">
      <div className="mb-5">
          <h2 className="text-[20px] font-semibold tracking-tight">
              {s.title}
            </h2>
      </div>

      <div className="mb-8 space-y-2.5">
        {demo.stack.map((group) => (
          <div key={group.group} className="grid items-baseline gap-x-3 gap-y-1.5 sm:grid-cols-[124px_minmax(0,1fr)]">
            <span className="text-[12px] text-muted">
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
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 border-b border-line bg-panel-2 px-5 py-2.5 lg:grid">
          {s.headers.map((label) => (
            <span key={label} className="text-[12px] text-muted">
              {label}
            </span>
          ))}
        </div>

        <div className="divide-y divide-line">
          {demo.jdRows.map((row, index) => (
            <div
              key={row.requirement}
              className="grid gap-x-6 gap-y-3 px-4 py-4 transition-colors hover:bg-panel-2/60 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-[12px] text-muted">{String(index + 1).padStart(2, "0")}</span>
                  <span className="text-[14px] font-medium leading-snug">{row.requirement}</span>
                  <StatusChip status={row.status} lang={lang} />
                </div>
                <blockquote className="mt-2 border-l-2 border-accent/40 pl-2.5 text-[12px] leading-relaxed text-muted">
                  “{row.quote}”
                </blockquote>
              </div>

              <div>
                <span className="mb-1 block text-[12px] text-muted lg:hidden">
                  {s.headers[1]}
                </span>
                <p className="text-[14px] leading-[1.7] text-ink/90">{row.implementation}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
