import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Demo } from "@/src/data/demos/types";

export function DemoCatalog({ demos }: { demos: Demo[] }) {
  return (
    <section className="pt-10">
      <h1 className="text-[30px] font-semibold leading-[1.1] tracking-tight sm:text-[38px]">데모</h1>
      <p className="mt-3 max-w-[62ch] break-keep text-[15px] leading-[1.75] text-muted">
        공고 하나가 데모 하나입니다. 공고의 스택으로 다시 만든 시스템과 측정 결과를 봅니다.
      </p>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {demos.map((demo) => (
          <li key={demo.slug}>
            <Link
              href={`/${demo.slug}`}
              className="group flex h-full flex-col rounded-xl border border-line bg-panel p-5 transition-colors hover:border-accent/40"
            >
              <div className="flex items-center gap-3">
                {/* The logo is decorative here: the company name is the text right next to it. */}
                <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white p-2">
                  <Image src={demo.logo} alt="" width={32} height={32} unoptimized className="h-8 w-8" />
                </span>
                <span className="text-[17px] font-semibold tracking-tight">{demo.company}</span>
              </div>
              <p className="mt-4 text-[15px] font-medium leading-snug">{demo.role}</p>
              <p className="mt-1 text-[12px] text-muted">{demo.team}</p>
              <span className="mt-auto inline-flex items-center gap-1 pt-5 text-[12px] text-muted transition-colors group-hover:text-accent">
                데모 열기
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
