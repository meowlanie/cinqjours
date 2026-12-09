import en from "@/locales/en.json";

// Public pages are rendered on the server so that crawlers and reviewers that
// run no JavaScript still read every word. They read the English dictionary
// directly instead of lib/settings, which is a client module.
const DICT: Record<string, string> = en as Record<string, string>;

export function copy(key: string, fallback: string): string {
  const value = DICT[key];
  return typeof value === "string" ? value : fallback;
}
