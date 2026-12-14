#!/usr/bin/env node
// Checks the demo data files against the copy rules in web/AGENTS.md.
// Usage: node scripts/check-copy.mjs [file...]   (default: every demo file in src/data/demos)
//
// Both strings of a `t("한국어", "English")` pair are checked by the same rules.
//
// ponytail: scans the .ts source line by line instead of importing the data, so it reads the key
// from the text around each string. Import the data with a TS loader if that stops being enough.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "../src/data/demos");
const files = process.argv.length > 2
  ? process.argv.slice(2)
  : readdirSync(DIR).filter((f) => f.endsWith(".ts") && !["index.ts", "types.ts", "localize.ts"].includes(f)).map((f) => join(DIR, f));

// Rules that apply to every string.
const FORBIDDEN = [
  [/§/, "절 번호(§)"],
  [/README|\.md\b/, "저장소 문서 이름"],
  [/\bRun [A-Z]\b|실험 0\d|실행 \d|finding \d/, "실험·실행 번호"],
  [/[\w-]+\/[\w-]+\.(go|kt|py|js|ts|ya?ml|proto|lua)\b/, "파일 경로"],
];
// Keys whose strings keep full sentences: the top summary (~습니다.) and verbatim posting quotes.
const SENTENCE_KEYS = new Set(["summary", "quote"]);
// Keys that are identifiers or URLs, not copy.
const SKIP_KEYS = new Set(["id", "slug", "logo", "postingUrl", "source", "target", "sourceHandle", "targetHandle", "componentId", "kind", "emphasis", "verdict", "status"]);

const STRING = /"((?:[^"\\]|\\.)*)"/g;
let failures = 0;

for (const file of files) {
  // The key a string belongs to: the last `key:` before it on its line (strings blanked out so a
  // colon inside one does not count), else the last key seen on an earlier line. That covers
  // `key: t("ko", "en")`, `key:\n  t(\n "ko",\n "en")` and strings inside `key: [` arrays.
  let carriedKey = null;
  readFileSync(file, "utf8").split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*") || trimmed.startsWith("import ")) return;
    const lastKey = (code) => [...code.replace(STRING, '""').matchAll(/(\w+):/g)].pop()?.[1];
    for (const match of line.matchAll(STRING)) {
      const text = match[1];
      const key = lastKey(line.slice(0, match.index)) ?? carriedKey;
      if (SKIP_KEYS.has(key)) continue;
      const problems = FORBIDDEN.filter(([pattern]) => pattern.test(text)).map(([, name]) => name);
      if (!SENTENCE_KEYS.has(key)) {
        if (/\.$/.test(text)) problems.push("끝 마침표");
        if (/[가-힣]다\.?$|[가-힣]다\. /.test(text)) problems.push("'~다' 문장 끝(음슴체로)");
      }
      if (problems.length > 0) {
        failures += 1;
        console.error(`${file}:${index + 1}: ${problems.join(", ")}\n    ${text}`);
      }
    }
    carriedKey = lastKey(line) ?? carriedKey;
  });
}

if (failures > 0) {
  console.error(`\ncheck-copy: ${failures}건. 규칙은 web/AGENTS.md 참고`);
  process.exit(1);
}
console.log(`check-copy: ${files.length}개 파일 통과`);
