import type { Demo } from "./types";
import { karrotMlDataPlatform } from "./karrot-ml-data-platform";
import { redditMessaging } from "./reddit-messaging";

/**
 * The demo catalog.
 *
 * To add a posting: create `./<slug>.ts` exporting a `Demo` and add it here. The index cards,
 * the `/<slug>` routes and the topology view all read from this array, so nothing else changes.
 */
export const demos: Demo[] = [karrotMlDataPlatform, redditMessaging].sort((a, b) => a.order - b.order);

export function getDemo(slug: string): Demo | undefined {
  return demos.find((demo) => demo.slug === slug);
}

export type { Demo } from "./types";
export type * from "./types";
