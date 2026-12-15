import Link from "next/link";
import { Github } from "lucide-react";
import { hrefFor, LANGS, ui, type Lang } from "@/lib/i18n";
import { REPO_URL } from "@/lib/repo";
import { ThemeToggle } from "./ThemeToggle";

function Glyph() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="h-8 w-8 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M8 9.5 16 5l8 4.5v9L16 23l-8-4.5z" className="text-accent" opacity="0.55" />
      <circle cx="8" cy="9.5" r="2.2" className="text-accent" />
      <circle cx="24" cy="9.5" r="2.2" className="text-accent" />
      <circle cx="16" cy="23" r="2.2" className="text-accent" />
      <path d="M8 9.5h16M8 9.5 16 23l8-13.5" className="text-muted" opacity="0.7" />
    </svg>
  );
}

/** `slug` is the demo being shown, so the language links land on the same page. */
export function Header({ lang, slug }: { lang: Lang; slug?: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas">
      <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 sm:gap-4 sm:px-7">
        {/* min-w-0 lets the title shrink and truncate instead of pushing the controls off screen. */}
        <Link href={hrefFor(lang)} className="flex min-w-0 items-center gap-2.5">
          <Glyph />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[15px] font-semibold tracking-tight">
              JDDD<span className="hidden sm:inline"> Architecture</span>
            </span>
            <span className="mono hidden truncate text-[12px] uppercase tracking-[0.14em] text-muted md:block">
              Job-Description-Driven Development
            </span>
          </span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 w-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-panel text-[14px] font-medium text-muted transition-colors hover:text-ink sm:w-auto sm:px-3"
          >
            <Github className="h-[15px] w-[15px]" aria-hidden />
            <span className="hidden lg:inline">khkim6040/job-description-driven-development</span>
            <span className="sr-only sm:not-sr-only lg:hidden">GitHub</span>
          </a>
          <nav aria-label={ui[lang].language} className="inline-flex h-9 items-center rounded-lg border border-line bg-panel p-0.5">
            {LANGS.map((item) => (
              <Link
                key={item.lang}
                href={hrefFor(item.lang, slug)}
                lang={item.lang}
                aria-current={item.lang === lang ? "true" : undefined}
                className={[
                  "whitespace-nowrap rounded-md px-2 py-1 text-[13px] font-medium transition-colors sm:px-2.5",
                  item.lang === lang ? "bg-accent-soft text-accent" : "text-muted hover:text-ink",
                ].join(" ")}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <ThemeToggle label={ui[lang].theme} />
        </div>
      </div>
    </header>
  );
}
