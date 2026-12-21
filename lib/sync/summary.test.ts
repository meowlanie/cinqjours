import { describe, expect, it } from "vitest";
import { summarizeEntries } from "./summary";
import type { EntryMap } from "./merge";

const NOW = 1_800_000_000_000;

describe("summarizeEntries", () => {
  it("counts what a person saved in a copy, not internal keys", () => {
    const entries: EntryMap = {
      "ls:cj-lang": { v: "fr", t: NOW },
      "ls:cj-vocab": {
        v: JSON.stringify([{ word: "bonjour" }, { word: "merci" }, { word: "  " }]),
        t: NOW,
      },
      "ls:cj-notes": { v: JSON.stringify({ bonjour: "hello", vide: "" }), t: NOW },
      "ls:cj-journal-entries": {
        v: JSON.stringify([{ id: "j1", text: "ma journée" }, { id: "j2", text: "hier" }]),
        t: NOW,
      },
      "ls:cj-text-summary-vid1": { v: "mon résumé", t: NOW },
      "ls:cj-correction-summary-vid1": { v: JSON.stringify({ segments: [] }), t: NOW },
      "ls:cj-text-writing-vid1": { v: "mon texte", t: NOW },
      "ls:cj-jour3-v2-vid1": { v: JSON.stringify({ answers: { 0: "a" } }), t: NOW },
      "ls:cj-correction-audio-v2-vid1": { v: JSON.stringify({ segments: [{ text: "oral" }] }), t: NOW },
      "ls:cj-topic-speaking-vid1": { v: JSON.stringify({ topic: "voyage" }), t: NOW },
      "ls:cj-correction-day5-vid1": { v: JSON.stringify({ segments: [{ text: "spoken" }] }), t: NOW },
      "ls:cj-text-journal-none": { v: "brouillon", t: NOW },
      "res:vid1": { v: { video_id: "vid1", title: "Source" }, t: NOW },
      "ls:cj-topic-writing-vid2": { v: "", t: NOW },
      "ls:cj-vocab-expiring": { v: "ignored", t: NOW, d: true },
    };

    expect(summarizeEntries(entries)).toEqual({
      words: 2,
      notes: 1,
      journal: 2,
      exercises: 6,
      sources: 1,
    });
  });

  it("returns zeros for an untouched or deleted copy", () => {
    expect(summarizeEntries({})).toEqual({ words: 0, notes: 0, journal: 0, exercises: 0, sources: 0 });
    expect(
      summarizeEntries({
        "ls:cj-vocab": { v: "[]", t: NOW },
        "ls:cj-journal-entries": { v: "[]", t: NOW },
        "ls:cj-notes": { v: "{}", t: NOW },
        "ls:cj-correction-day5-vid1": { t: NOW, d: true },
      })
    ).toEqual({ words: 0, notes: 0, journal: 0, exercises: 0, sources: 0 });
  });
});
