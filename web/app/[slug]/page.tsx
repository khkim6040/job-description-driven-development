import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Comparison } from "../_components/Comparison";
import { DemoSummary } from "../_components/DemoSummary";
import { Footer } from "../_components/Footer";
import { Header } from "../_components/Header";
import { JdMapping } from "../_components/JdMapping";
import { NoteSection } from "../_components/NoteSection";
import { Reproduce } from "../_components/Reproduce";
import { Topology } from "../_components/Topology";
import { demos, getDemo } from "@/src/data/demos";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return demos.map((demo) => ({ slug: demo.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const demo = getDemo((await params).slug);
  return demo ? { title: `${demo.company} · ${demo.role} — JDDD Architecture`, description: demo.summary } : {};
}

export default async function DemoPage({ params }: Props) {
  const demo = getDemo((await params).slug);
  if (!demo) notFound();
  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-7">
        <DemoSummary demo={demo} />
        <Comparison demo={demo} />
        <NoteSection id="question" title="실험이 던진 질문" blocks={demo.lead} />
        <JdMapping demo={demo} />
        <hr className="mt-20 border-line" />
        <Topology demo={demo} />
        <Reproduce demo={demo} />
        <NoteSection id="open" title="아직 답하지 못한 것" blocks={demo.open} />
      </main>
      <Footer archived={demo.archived} />
    </div>
  );
}
