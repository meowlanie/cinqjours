import type { Entry, EntryMap } from "./merge";

export interface SnapshotSummary {
  words: number;
  notes: number;
  journal: number;
  exercises: number;
  sources: number;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function hasValue(entry: Entry | undefined): boolean {
  if (!entry || entry.d || entry.v === undefined || entry.v === null) return false;
  if (typeof entry.v === "string") {
    const trimmed = entry.v.trim();
    return trimmed !== "" && trimmed !== "[]" && trimmed !== "{}";
  }
  if (Array.isArray(entry.v)) return entry.v.length > 0;
  if (typeof entry.v === "object") return Object.keys(entry.v as Record<string, unknown>).length > 0;
  return true;
}

function countArray(value: unknown): number {
  const parsed = parseJson(value);
  if (!Array.isArray(parsed)) return 0;
  return parsed.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const rec = item as Record<string, unknown>;
    if (typeof rec.word === "string") return rec.word.trim() !== "";
    return true;
  }).length;
}

function countNotes(value: unknown): number {
  const parsed = parseJson(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return 0;
  return Object.values(parsed as Record<string, unknown>).filter((v) => typeof v === "string" && v.trim() !== "").length;
}

const EXERCISE_PATTERNS: Array<[RegExp, string]> = [
  [/^cj-(?:text|correction)-summary-(.+)$/, "summary"],
  [/^cj-(?:text|correction)-writing-(.+)$/, "writing"],
  [/^cj-topic-writing-(.+)$/, "writing"],
  [/^cj-jour3-v2-(.+)$/, "quiz"],
  [/^cj-correction-audio-v2-(.+)$/, "oral1"],
  [/^cj-topic-speaking-(.+)$/, "speaking"],
  [/^cj-correction-day5-(.+)$/, "speaking"],
  [/^cj-(?:text|correction)-journal-(.+)$/, "journal"],
];

function exerciseKey(id: string): string | null {
  if (!id.startsWith("ls:")) return null;
  const key = id.slice(3);
  for (const [re, task] of EXERCISE_PATTERNS) {
    const match = re.exec(key);
    if (match) return `${task}:${match[1]}`;
  }
  return null;
}

export function summarizeEntries(entries: EntryMap): SnapshotSummary {
  const exercises = new Set<string>();
  let words = 0;
  let notes = 0;
  let journal = 0;
  let sources = 0;

  for (const [id, entry] of Object.entries(entries)) {
    if (id === "ls:cj-vocab") words = countArray(entry.v);
    else if (id === "ls:cj-notes") notes = countNotes(entry.v);
    else if (id === "ls:cj-journal-entries") journal = countArray(entry.v);
    else if (id.startsWith("res:")) {
      if (hasValue(entry)) sources += 1;
    } else {
      const task = exerciseKey(id);
      if (task && hasValue(entry)) exercises.add(task);
    }
  }

  return { words, notes, journal, exercises: exercises.size, sources };
}

export function hasStudyContent(entries: EntryMap): boolean {
  // Same test as the copy list's counts, so a listed copy always shows a
  // non-empty second line: anything outside the five counts (settings keys,
  // journal prompts, dictionary toggles) does not make a copy worth keeping.
  const s = summarizeEntries(entries);
  return s.words > 0 || s.notes > 0 || s.journal > 0 || s.exercises > 0 || s.sources > 0;
}
