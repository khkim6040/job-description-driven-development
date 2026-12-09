import { DemoCatalog } from "./_components/DemoCatalog";
import { DemoSummary } from "./_components/DemoSummary";
import { Footer } from "./_components/Footer";
import { Header } from "./_components/Header";
import { JdMapping } from "./_components/JdMapping";
import { NotesTabs } from "./_components/NotesTabs";
import { Reproduce } from "./_components/Reproduce";
import { Topology } from "./_components/Topology";
import { demos } from "@/src/data/demos";

export default function Page() {
  const demo = demos[0];

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoCatalog demos={demos} activeSlug={demo.slug} />
        <DemoSummary demo={demo} />
        <JdMapping demo={demo} />
        <Topology demo={demo} />
        <NotesTabs demo={demo} />
        <Reproduce demo={demo} />
      </main>
      <Footer archived={demo.archived} />
    </div>
  );
}
