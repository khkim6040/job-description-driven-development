"use client";

import { Moon, Sun } from "lucide-react";

/**
 * Flips the `dark` class on <html> and remembers the choice.
 * Both icons are always rendered and CSS decides which one is visible, so there is no
 * server/client mismatch and no state to hydrate.
 */
export function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");
    root.classList.toggle("dark", next);
    try {
      localStorage.setItem("jddd-theme", next ? "dark" : "light");
    } catch {
      /* private mode: the class still flips for this page view */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="다크/라이트 모드 전환"
      title="다크/라이트 모드 전환"
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel text-muted transition-colors hover:text-ink"
    >
      <Moon className="hidden h-[17px] w-[17px] dark:block" aria-hidden />
      <Sun className="h-[17px] w-[17px] dark:hidden" aria-hidden />
    </button>
  );
}
