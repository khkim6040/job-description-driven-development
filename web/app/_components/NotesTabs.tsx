"use client";

import { useState } from "react";
import { ChevronDown, FlaskConical } from "lucide-react";
import type { Demo, NoteBlock } from "@/src/data/demos/types";

const toneDot: Record<"good" | "warn" | "bad", string> = {
  good: "bg-emerald-500",
  warn: "bg-amber-500",
  bad: "bg-rose-500",
};

function Block({ block }: { block: NoteBlock }) {
  switch (block.kind) {
    case "p":
      return <p className="text-[13px] leading-[1.85] text-ink/85">{block.text}</p>;
    case "bullets":
      return (
        <ul className="space-y-1.5">
          {block.items.map((item) => (
            <li key={item} className="flex gap-2 text-[12.5px] leading-[1.75] text-ink/85">
              <span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote className="rounded-r-lg border-l-2 border-accent/50 bg-panel-2/70 py-2 pl-3 pr-3">
          <p className="text-[12.5px] leading-[1.75] text-ink/85">{block.text}</p>
          {block.cite ? <cite className="mono mt-1.5 block text-[10px] not-italic text-muted">— {block.cite}</cite> : null}
        </blockquote>
      );
    case "table":
      return (
        <div>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-panel-2">
                  {block.headers.map((header) => (
                    <th
                      key={header}
                      className="mono px-3 py-2 text-[9.5px] font-medium uppercase tracking-[0.1em] text-muted"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {block.rows.map((row) => (
                  <tr key={row.join("|")}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={`${cellIndex}-${cell}`}
                        className={[
                          "px-3 py-2 text-[11.5px] leading-relaxed",
                          cellIndex === 0 ? "text-ink/90" : "mono text-muted",
                        ].join(" ")}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {block.note ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">{block.note}</p> : null}
        </div>
      );
    case "items":
      return (
        <div className="grid gap-2 md:grid-cols-2">
          {block.items.map((item) => (
            <div key={item.title} className="rounded-lg border border-line bg-panel-2/60 p-3">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${toneDot[item.tone ?? "good"]}`}
                  aria-hidden
                />
                {item.title}
              </p>
              <p className="mt-1 text-[11.5px] leading-[1.7] text-ink/80">{item.body}</p>
            </div>
          ))}
        </div>
      );
    default:
      return null;
  }
}

export function NotesTabs({ demo }: { demo: Demo }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(demo.notes[0]?.id ?? "");
  const current = demo.notes.find((note) => note.id === active) ?? demo.notes[0];

  return (
    <section id="notes" className="scroll-mt-20 pt-14">
      <div className="overflow-hidden rounded-2xl border border-line bg-panel">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-panel-2/60 sm:px-5"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-panel-2">
            <FlaskConical className="h-4 w-4 text-emerald-500" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold">실험 노트 · 트레이드오프 상세</span>
            <span className="block text-[11.5px] text-muted">
              30초 요약 아래에 두는 깊이 있는 층 — 질문·반증·결과·진단·결정 표·한계. 기본은 접힘.
            </span>
          </span>
          <span className="mono ml-auto hidden shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted sm:block">
            {demo.notes.length} tabs
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>

        {open ? (
          <div className="border-t border-line">
            <div
              role="tablist"
              aria-label="실험 노트 탭"
              className="scroll-slim flex gap-1 overflow-x-auto border-b border-line px-3 py-2"
            >
              {demo.notes.map((note) => {
                const isActive = note.id === current?.id;
                return (
                  <button
                    key={note.id}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => setActive(note.id)}
                    className={[
                      "shrink-0 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors",
                      isActive ? "bg-accent-soft text-accent" : "text-muted hover:text-ink",
                    ].join(" ")}
                  >
                    {note.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-4 px-4 py-4 sm:px-5">
              {current?.blocks.map((block, index) => (
                <Block key={`${current.id}-${index}`} block={block} />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
