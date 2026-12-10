import { FolderTree, TerminalSquare } from "lucide-react";
import { repoUrl } from "@/lib/repo";
import type { Demo } from "@/src/data/demos/types";

export function Reproduce({ demo }: { demo: Demo }) {
  return (
    <section id="reproduce" className="scroll-mt-20 pt-14">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-4 py-2.5">
            <TerminalSquare className="h-3.5 w-3.5 text-muted" aria-hidden />
            <h2 className="text-[12.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              직접 돌려보기
            </h2>
          </div>
          <div className="divide-y divide-line">
            {demo.reproduce.map((item) => (
              <div key={item.label} className="px-4 py-3">
                <p className="text-[12px] font-medium">{item.label}</p>
                <pre className="mono mt-2 overflow-x-auto rounded-lg bg-panel-2 px-3 py-2.5 text-[10.5px] leading-[1.7] text-ink/85">
                  <code>{item.code}</code>
                </pre>
                {item.note ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">{item.note}</p> : null}
              </div>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-4 py-2.5">
            <FolderTree className="h-3.5 w-3.5 text-muted" aria-hidden />
            <h2 className="text-[12.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              데모 폴더 구조
            </h2>
            <a
              href={repoUrl("karrot/ml-data-platform")}
              target="_blank"
              rel="noreferrer"
              className="mono ml-auto text-[10px] text-accent hover:underline"
            >
              karrot/ml-data-platform ↗
            </a>
          </div>
          <ul className="divide-y divide-line">
            {demo.layout.map((row) => (
              <li key={row.path} className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:items-baseline sm:gap-3">
                <a
                  href={repoUrl(`karrot/ml-data-platform/${row.path}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="mono shrink-0 text-[11px] text-accent hover:underline sm:w-[42%]"
                >
                  {row.path}
                </a>
                <span className="text-[11px] leading-relaxed text-muted">{row.what}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
