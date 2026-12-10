import { Github } from "lucide-react";
import { REPO_URL } from "@/lib/repo";

export function Footer({ archived }: { archived: string }) {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-7">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="max-w-[64ch]">
            <p className="mono text-[10px] uppercase tracking-[0.18em] text-muted">
              JDDD Architecture · Job-Description-Driven Development
            </p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
              독립적인 학습 작업입니다. 공고를 참조한 회사와 제휴·보증·출처 관계가 없고, 회사 코드나
              내부 문서는 쓰지 않았습니다. 모든 트래픽과 사용자는 합성 데이터입니다. 공고 수치는
              사양으로만 인용했고, 측정값은 이 레포의 런이 실제로 만든 값입니다.
            </p>
          </div>
          <div className="mono flex flex-col gap-2 text-[11px] text-muted">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ink transition-colors hover:text-accent"
            >
              <Github className="h-3.5 w-3.5" aria-hidden />
              khkim6040/job-description-driven-development
            </a>
            <span>공고 아카이브 · {archived}</span>
            <span>Next.js · @xyflow/react · Tailwind CSS</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
