import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hrefFor, ui, type Lang } from "@/lib/i18n";
import { getDemo, getDemos } from "@/src/data/demos";
import { Comparison } from "./Comparison";
import { DemoCatalog } from "./DemoCatalog";
import { DemoSummary } from "./DemoSummary";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { JdMapping } from "./JdMapping";
import { NoteSection } from "./NoteSection";
import { Topology } from "./Topology";

// The two pages of the site, shared by the English routes (`/`, `/<slug>`) and the Korean ones
// (`/ko`, `/ko/<slug>`). The root layout declares English, so each page sets its own `lang`.

const languages = (slug?: string) => ({ en: hrefFor("en", slug), ko: hrefFor("ko", slug) });

export function indexMetadata(lang: Lang): Metadata {
  return { ...ui[lang].meta, alternates: { languages: languages() } };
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

export function demoParams() {
  return getDemos("en").map((demo) => ({ slug: demo.slug }));
}

export function demoMetadata(lang: Lang, slug: string): Metadata {
  const demo = getDemo(lang, slug);
  if (!demo) return {};
  return {
    title: `${demo.company} · ${demo.role} — JDDD Architecture`,
    description: demo.summary,
    alternates: { languages: languages(slug) },
  };
}

export function DemoPage({ lang, slug }: { lang: Lang; slug: string }) {
  const demo = getDemo(lang, slug);
  if (!demo) notFound();
  return (
    <div className="min-h-screen" lang={lang}>
      <Header lang={lang} slug={slug} />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoSummary demo={demo} lang={lang} />
        <Comparison demo={demo} lang={lang} />
        <NoteSection id="question" title={ui[lang].question} blocks={demo.lead} />
        <JdMapping demo={demo} lang={lang} />
        <hr className="mt-20 border-line" />
        <Topology demo={demo} lang={lang} />
        <NoteSection id="open" title={ui[lang].open} blocks={demo.open} />
      </main>
      <Footer archived={demo.archived} lang={lang} />
    </div>
  );
}
