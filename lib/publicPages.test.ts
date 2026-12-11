import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import en from "@/locales/en.json";

// The public pages exist so that a crawler with no JavaScript reads every word.
// A copy() key that is missing from locales/en.json renders the tiny fallback in
// the page source instead, which can quietly delete a whole section. This test
// makes that impossible to ship.

const ROOT = process.cwd();

const FILES = [
  "app/page.tsx",
  "app/terms/page.tsx",
  "app/privacy/page.tsx",
  "components/PublicShell.tsx",
  "components/SettingsModal.tsx",
];

const DICT: Record<string, string> = en as Record<string, string>;

function keysUsedIn(source: string): string[] {
  const literal = Array.from(source.matchAll(/(?:copy|tr)\(\s*"([a-zA-Z0-9_.]+)"/g)).map(
    (m) => m[1],
  );
  const templated = Array.from(source.matchAll(/(?:copy|tr)\(\s*`([^`]+)`/g)).map((m) => m[1]);
  const expanded: string[] = [];
  const DAYS = ["comprehension", "pronunciation", "vocabulary", "writing", "speaking"];
  for (const template of templated) {
    const substitutions = template.startsWith("home.day.")
      ? DAYS
      : template.startsWith("home.faq.")
        ? ["1", "2", "3", "4", "5"]
        : ["1", "2", "3"];
    for (const value of substitutions) {
      expanded.push(template.replace(/\$\{[^}]+\}/g, value));
    }
  }
  return [...literal, ...expanded];
}

describe("public pages", () => {
  it.each(FILES)("%s only asks for keys that exist in locales/en.json", (file) => {
    const source = readFileSync(`${ROOT}/${file}`, "utf8");
    const missing = keysUsedIn(source).filter((key) => typeof DICT[key] !== "string");
    expect(missing).toEqual([]);
  });

  it("has every day, learner and question the page renders", () => {
    const expected = [
      ...["comprehension", "pronunciation", "vocabulary", "writing", "speaking"].flatMap((day) => [
        `home.day.${day}.title`,
        `home.day.${day}.body`,
      ]),
      ...["1", "2", "3"].flatMap((n) => [`home.who.${n}.title`, `home.who.${n}.body`]),
      ...["1", "2", "3", "4", "5"].flatMap((n) => [`home.faq.${n}.q`, `home.faq.${n}.a`]),
    ];
    const missing = expected.filter((key) => typeof DICT[key] !== "string");
    expect(missing).toEqual([]);
  });

  it("carries no empty public-page string", () => {
    const empty = Object.entries(DICT)
      .filter(([key]) => /^(home|footer|terms|privacy|public)\./.test(key))
      .filter(([, value]) => value.trim() === "")
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });
});
