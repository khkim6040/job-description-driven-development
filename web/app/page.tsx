import { DemoCatalog } from "./_components/DemoCatalog";
import { Footer } from "./_components/Footer";
import { Header } from "./_components/Header";
import { demos } from "@/src/data/demos";

export default function Page() {
  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoCatalog demos={demos} />
      </main>
      <Footer />
    </div>
  );
}
