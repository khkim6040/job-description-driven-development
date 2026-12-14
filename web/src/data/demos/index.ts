import type { Lang } from "@/lib/i18n";
import type { Demo } from "./types";
import { karrotMlDataPlatform } from "./karrot-ml-data-platform";
import { redditMessaging } from "./reddit-messaging";

/**
 * The demo catalog.
 *
 * To add a posting: create `./<slug>.ts` exporting `localized(build)` and add it here. The index
 * cards, the `/<slug>` and `/ko/<slug>` routes and the topology view all read from this list, so
 * nothing else changes.
 */
const catalog = [karrotMlDataPlatform, redditMessaging];

export function getDemos(lang: Lang): Demo[] {
  return catalog.map((demo) => demo[lang]).sort((a, b) => a.order - b.order);
}

export function getDemo(lang: Lang, slug: string): Demo | undefined {
  return getDemos(lang).find((demo) => demo.slug === slug);
}

export type { Demo } from "./types";
export type * from "./types";
