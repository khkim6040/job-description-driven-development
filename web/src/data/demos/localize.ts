import type { Lang } from "@/lib/i18n";
import type { Demo } from "./types";

/** Picks one of a Korean / English pair. Demo files write every translatable string through it. */
export type T = (ko: string, en: string) => string;

/** Builds a demo once per language, so the structure is written once and only the strings differ. */
export function localized(build: (t: T) => Demo): Record<Lang, Demo> {
  return { en: build((_ko, en) => en), ko: build((ko) => ko) };
}
