import { CheckCircle2, CircleDot, CircleSlash, Quote, XCircle } from "lucide-react";
import type { ComparisonRow, Demo } from "@/src/data/demos/types";

const verdictMeta: Record<
  ComparisonRow["verdict"],
  { label: string; chip: string; value: string; icon: typeof CheckCircle2 }
> = {
  pass: {
    label: "통과",
    chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    value: "text-ink",
    icon: CheckCircle2,
  },
  fail: {
    label: "미달",
    chip: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    value: "text-rose-700 dark:text-rose-400",
    icon: XCircle,
  },
  "not-reproduced": {
    label: "미재현",
    chip: "border-line bg-panel-2 text-muted",
    value: "text-ink",
    icon: CircleSlash,
  },
  reduced: {
    label: "축소",
    chip: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    value: "text-ink",
    icon: CircleDot,
  },
};

const columns = "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.75fr)_88px_minmax(0,1.6fr)]";

function VerdictChip({ verdict }: { verdict: ComparisonRow["verdict"] }) {
  const meta = verdictMeta[verdict];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-medium ${meta.chip}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {meta.label}
    </span>
  );
}

function Group({
  title,
  headers,
  rows,
}: {
  title: string;
  headers: [string, string, string, string];
  rows: ComparisonRow[];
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
                <span className="text-[14px] text-muted lg:hidden">같은 기준, 다른 부하</span>
              )}
            </div>
            <div role="cell" className={`mono text-[17px] font-semibold ${verdictMeta[row.verdict].value}`}>
              <span className="mb-0.5 block text-[13px] font-normal text-muted lg:hidden">{headers[1]}</span>
              {row.measured}
            </div>
            <div role="cell" className="self-end lg:self-auto">
              <VerdictChip verdict={row.verdict} />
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

export function Comparison({ demo }: { demo: Demo }) {
  return (
    <section id="comparison" className="scroll-mt-20 pt-10">
      <h2 className="text-[20px] font-semibold tracking-tight">
          공고 주장과 측정
        </h2>

      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
        <Group
          title="공고 주장과 측정"
          headers={["공고 주장 (jd.md)", "측정값", "판정", "조건"]}
          rows={demo.comparison.posting}
        />
        <h3 className="border-y border-line bg-panel-2 px-4 py-2.5 text-[14px] font-semibold sm:px-5">
          이 레포가 정한 기준
        </h3>
        <Group
          title="이 레포가 정한 기준"
          headers={["기준", "측정값", "판정", "조건"]}
          rows={demo.comparison.own}
        />
      </div>

      <p className="mt-3 flex max-w-[80ch] gap-2 text-[13px] leading-relaxed text-muted">
        <Quote className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
        <span>
          공고 수치는 사양으로만 쓰였습니다. 재현한 것과 못 한 것을 나눠 적는 규칙은 레포 README의
          “Numbers are labelled”입니다. Run C·D는 README §6의 측정 런, 실험 01은 experiments/의 장애
          주입 실험입니다.
        </span>
      </p>
    </section>
  );
}
