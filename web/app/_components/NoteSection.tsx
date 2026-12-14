import type { NoteBlock } from "@/src/data/demos/types";

function Block({ block }: { block: NoteBlock }) {
  switch (block.kind) {
    case "p":
      return <p className="text-[14px] leading-[1.85] text-ink/85">{block.text}</p>;
    case "bullets":
      return (
        <ul className="space-y-1.5">
          {block.items.map((item) => (
            <li key={item} className="flex gap-2 text-[14px] leading-[1.75] text-ink/85">
              <span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote className="rounded-lg border border-line bg-panel-2/70 px-3 py-2">
          <p className="text-[14px] leading-[1.75] text-ink/85">{block.text}</p>
          {block.cite ? <cite className="mt-1.5 block text-[12px] not-italic text-muted">— {block.cite}</cite> : null}
        </blockquote>
      );
    default:
      return null;
  }
}

/** A titled run of note blocks. */
export function NoteSection({
  id,
  title,
  blocks,
}: {
  id: string;
  title: string;
  blocks: NoteBlock[];
}) {
  return (
    <section id={id} className="scroll-mt-20 pt-14">
      <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
      <div className="mt-4 max-w-[80ch] space-y-4">
        {blocks.map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </div>
    </section>
  );
}
