import type { Metadata } from "next";
import { hrefFor, ui, type Lang } from "@/lib/i18n";
import { getDemos } from "@/src/data/demos";
import { DemoCatalog } from "./DemoCatalog";
import { Footer } from "./Footer";
import { Header } from "./Header";

// The index, shared by `/` and `/ko`. Kept apart from DemoPage so the cards do not load the
// topology's client bundle.

export function indexMetadata(lang: Lang): Metadata {
  return { ...ui[lang].meta, alternates: { languages: { en: hrefFor("en"), ko: hrefFor("ko") } } };
}

export function IndexPage({ lang }: { lang: Lang }) {
  return (
    <div className="min-h-screen" lang={lang}>
      <Header lang={lang} />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoCatalog demos={getDemos(lang)} lang={lang} />
      </main>
      <Footer lang={lang} />
    </div>
  );
}
