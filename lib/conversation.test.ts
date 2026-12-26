import { describe, expect, it } from "vitest";
import { normalizeTurn, segmentsFromMessages, correctedTranscripts, learnerTranscripts, conversationStorageKey, type ChatMsg } from "@/lib/conversation";
import { isStyleSuggestion } from "@/lib/languages";

describe("normalizeTurn", () => {
  it("returns empty turn for unusable payloads", () => {
    expect(normalizeTurn(null)).toEqual({ reply: "", segments: [] });
    expect(normalizeTurn("nope")).toEqual({ reply: "", segments: [] });
    expect(normalizeTurn({})).toEqual({ reply: "", segments: [] });
  });

  it("keeps a valid reply and trims it", () => {
    const turn = normalizeTurn({ reply: "  Bonjour !  ", segments: [] });
    expect(turn.reply).toBe("Bonjour !");
  });

  it("drops malformed segments and keeps valid ones", () => {
    const turn = normalizeTurn({
      reply: "Ok",
      segments: [
        null,
        { text: "   " },
        42,
        { text: "Je suis allé plage.", flagged: true, note: { type: "grammaire", label: "Grammaire", comment: "Il manque l'article." }, correction: "Je suis allé à la plage." },
      ],
    });
    expect(turn.segments).toHaveLength(1);
    expect(turn.segments[0].correction).toBe("Je suis allé à la plage.");
    expect(turn.segments[0].note?.label).toBe("Grammaire");
  });

  it("collapses punctuation-only corrections (spoken register)", () => {
    const turn = normalizeTurn({
      reply: "Ok",
      segments: [
        { text: "J'aime lire, beaucoup.", correction: "J'aime lire beaucoup.", flagged: true, note: { type: "syntaxe", label: "Syntax", comment: "x" } },
      ],
    });
    expect(turn.segments[0].flagged).toBe(false);
    expect(turn.segments[0].correction).toBe("J'aime lire, beaucoup.");
    expect(turn.segments[0].note).toBeNull();
  });

  it("keeps accent corrections as real errors", () => {
    const turn = normalizeTurn({
      reply: "Ok",
      segments: [{ text: "Ou tu vas ?", correction: "Où tu vas ?", flagged: true, note: { type: "orthographe", label: "Spelling", comment: "accent" } }],
    });
    expect(turn.segments[0].flagged).toBe(true);
  });
});

describe("conversation message helpers", () => {
  const messages: ChatMsg[] = [
    { role: "ai", text: "Bonjour ! Qu'avez-vous retenu ?" },
    { role: "user", text: "J'ai appri beaucoup.", segments: [
      { text: "J'ai appri beaucoup.", flagged: true, correction: "J'ai appris beaucoup.", note: { type: "conjugaison", label: "Conjugaison", comment: "participe passé" } },
    ] },
    { role: "ai", text: "Super. Et votre avis ?" },
    { role: "user", text: "C'est intéressant.", segments: [
      { text: "C'est intéressant.", flagged: false, correction: "C'est intéressant.", note: null },
    ] },
  ];

  it("lists learner turns in order", () => {
    expect(learnerTranscripts(messages)).toEqual(["J'ai appri beaucoup.", "C'est intéressant."]);
  });

  it("collects per-turn segments for the report", () => {
    const segs = segmentsFromMessages(messages);
    expect(segs).toHaveLength(2);
    expect(segs.filter((s) => s.flagged)).toHaveLength(1);
  });

  it("builds corrected transcripts preserving order", () => {
    const corrected = correctedTranscripts(messages);
    expect(corrected[0]).toEqual({ original: "J'ai appri beaucoup.", corrected: "J'ai appris beaucoup." });
    expect(corrected).toHaveLength(2);
  });

  it("names the storage key per resource", () => {
    expect(conversationStorageKey("abc123")).toBe("cj-conversation-day5-abc123");
  });
});

describe("style-suggestion rule", () => {
  it("drops the suggestion on a flagged, grammatically corrected sentence", () => {
    const turn = normalizeTurn({
      reply: "Ok",
      segments: [{
        text: "Ça exige quand même la volonté.",
        flagged: true,
        note: { type: "grammar", label: "Grammaire", comment: "« exiger de la volonté »." },
        correction: "Ça exige quand même de la volonté.",
        suggestion: "Ça demande quand même de la volonté.",
      }],
    });
    expect(turn.segments[0].flagged).toBe(true);
    expect(turn.segments[0].suggestion).toBeUndefined();
  });

  it("keeps the suggestion when the sentence itself was clean", () => {
    const turn = normalizeTurn({
      reply: "Ok",
      segments: [{
        text: "Il conseille de prendre du recul et ne pas croire ce qui est dit.",
        flagged: false,
        note: null,
        suggestion: "Il conseille de prendre du recul et de ne pas croire tout ce qu'on nous dit.",
      }],
    });
    expect(turn.segments[0].suggestion).toBe("Il conseille de prendre du recul et de ne pas croire tout ce qu'on nous dit.");
    expect(isStyleSuggestion(turn.segments[0])).toBe(true);
  });

  it("rejects duplicate or empty suggestions", () => {
    expect(isStyleSuggestion({ text: "Pareil.", flagged: false, correction: "Pareil.", suggestion: "Pareil." })).toBe(false);
    expect(isStyleSuggestion({ text: "Pareil.", flagged: false, correction: "Pareil.", suggestion: "  " })).toBe(false);
    expect(isStyleSuggestion({ text: "Pareil.", flagged: true, correction: "Corrigé.", suggestion: "Autrement." })).toBe(false);
  });
});
