import { CheckCircle2, CircleDot, CircleSlash, XCircle } from "lucide-react";
import { ui, type Lang } from "@/lib/i18n";
import type { ComparisonRow, Demo } from "@/src/data/demos/types";

const verdictMeta: Record<
  ComparisonRow["verdict"],
  { chip: string; value: string; icon: typeof CheckCircle2 }
> = {
  pass: {
    chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    value: "text-ink",
    icon: CheckCircle2,
  },
  fail: {
    chip: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    value: "text-rose-700 dark:text-rose-400",
    icon: XCircle,
  },
  "not-reproduced": {
    chip: "border-line bg-panel-2 text-muted",
    value: "text-ink",
    icon: CircleSlash,
  },
  reduced: {
    chip: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    value: "text-ink",
    icon: CircleDot,
  },
};

const columns = "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.75fr)_136px_minmax(0,1.6fr)]";

function VerdictChip({ verdict, lang }: { verdict: ComparisonRow["verdict"]; lang: Lang }) {
  const meta = verdictMeta[verdict];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[13px] font-medium ${meta.chip}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {ui[lang].comparison.verdict[verdict]}
    </span>
  );
}

function Group({
  title,
  headers,
  rows,
  lang,
}: {
  title: string;
  headers: string[];
  rows: ComparisonRow[];
  lang: Lang;
}) {
  return (
    <div role="table" aria-label={title}>
      <div role="row" className={`hidden gap-x-6 border-b border-line bg-panel-2 px-5 py-2.5 lg:grid ${columns}`}>
        {headers.map((header) => (
          <span key={header} role="columnheader" className="text-[13px] font-medium text-muted">
            {header}
          </span>
        ))}
      </div>
      <div role="rowgroup" className="divide-y divide-line">
        {rows.map((row) => (
          <div
            key={`${row.claim ?? ""}-${row.measured}`}
            role="row"
            className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 py-3.5 sm:px-5 lg:items-baseline lg:gap-x-6 ${columns}`}
          >
            <div role="cell" className="col-span-2 lg:col-span-1">
              {row.claim ? (
                <>
                  <span className="block text-[14px] leading-snug text-muted">{row.claim}</span>
                  <span className="mono block text-[15px] font-medium">{row.claimValue}</span>
                </>
              ) : (
                <span className="text-[14px] text-muted lg:hidden">{ui[lang].comparison.sameCriterion}</span>
              )}
            </div>
            <div role="cell" className={`mono text-[17px] font-semibold ${verdictMeta[row.verdict].value}`}>
              <span className="mb-0.5 block text-[13px] font-normal text-muted lg:hidden">{headers[1]}</span>
              {row.measured}
            </div>
            <div role="cell" className="self-end lg:self-auto">
              <VerdictChip verdict={row.verdict} lang={lang} />
            </div>
            <p role="cell" className="col-span-2 text-[14px] leading-relaxed text-muted lg:col-span-1">
              {row.condition}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Comparison({ demo, lang }: { demo: Demo; lang: Lang }) {
  const s = ui[lang].comparison;
  return (
    <section id="comparison" className="scroll-mt-20 pt-10">
      <h2 className="text-[20px] font-semibold tracking-tight">
          {s.title}
        </h2>

      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
        <Group
          title={s.title}
          headers={s.postingHeaders}
          rows={demo.comparison.posting}
          lang={lang}
        />
        <h3 className="border-y border-line bg-panel-2 px-4 py-2.5 text-[14px] font-semibold sm:px-5">
          {s.ownTitle}
        </h3>
        <Group
          title={s.ownTitle}
          headers={s.ownHeaders}
          rows={demo.comparison.own}
          lang={lang}
        />
      </div>
    </section>
  );
}
