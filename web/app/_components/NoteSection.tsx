import type { NoteBlock } from "@/src/data/demos/types";
import { Block } from "./NotesTabs";

/** A titled run of note blocks that is always open, unlike the tabbed notes. */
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
