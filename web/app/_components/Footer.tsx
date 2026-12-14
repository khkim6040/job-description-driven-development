import { Github } from "lucide-react";
import { REPO_URL } from "@/lib/repo";

export function Footer({ archived }: { archived?: string }) {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-7">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="max-w-[64ch]">
            <p className="mono text-[12px] uppercase tracking-[0.18em] text-muted">
              JDDD Architecture · Job-Description-Driven Development
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-muted">
              독립적인 학습 작업이며, 공고를 참조한 회사와 제휴·보증 관계가 없습니다.
            </p>
          </div>
          <div className="mono flex flex-col gap-2 text-[12px] text-muted">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ink transition-colors hover:text-accent"
            >
              <Github className="h-3.5 w-3.5" aria-hidden />
              khkim6040/job-description-driven-development
            </a>
            {archived ? <span>공고 아카이브 · {archived}</span> : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
