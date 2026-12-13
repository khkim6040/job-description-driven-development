import { Comparison } from "./_components/Comparison";
import { DemoCatalog } from "./_components/DemoCatalog";
import { DemoSummary } from "./_components/DemoSummary";
import { Footer } from "./_components/Footer";
import { Header } from "./_components/Header";
import { JdMapping } from "./_components/JdMapping";
import { NoteSection } from "./_components/NoteSection";
import { NotesTabs } from "./_components/NotesTabs";
import { Reproduce } from "./_components/Reproduce";
import { Topology } from "./_components/Topology";
import { demos } from "@/src/data/demos";

export default function Page() {
  const demo = demos[0];
  // The limits note, minus its estimate table, closes the page.
  const open = (demo.notes.find((note) => note.id === "limits")?.blocks ?? []).filter(
    (block) => block.kind !== "table",
  );

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoSummary demo={demo} />
        <Comparison demo={demo} />
        <NoteSection id="question" title="실험이 던진 질문" blocks={demo.lead} />
        <JdMapping demo={demo} />
        <p className="mt-14 border-t border-line pt-4 text-[14px] text-muted">
          여기부터는 면접관용 심화 자료입니다.
        </p>
        <Topology demo={demo} />
        <NotesTabs demo={demo} />
        <Reproduce demo={demo} />
        <NoteSection id="open" title="아직 답하지 못한 것" blocks={open} />
        {demos.length > 1 ? <DemoCatalog demos={demos} activeSlug={demo.slug} /> : null}
      </main>
      <Footer archived={demo.archived} />
    </div>
  );
}
