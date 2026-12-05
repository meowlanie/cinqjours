import { describe, expect, it } from "vitest";
import {
  extractYouTubeId,
  groupIntoSentences,
  parsePastedText,
  parseTrackContent,
  requiresPoToken,
  selectCaptionTrack,
  type CaptionTrack,
} from "./transcript";

describe("requiresPoToken", () => {
  it("is true when the exp list contains xpe", () => {
    expect(requiresPoToken("https://x.test/c?exp=abc%2Cxpe%2Cdef")).toBe(true);
    expect(requiresPoToken("https://x.test/c?exp=abc,xpe,def")).toBe(true);
  });

  it("is false when the exp list lacks xpe or is absent", () => {
    expect(requiresPoToken("https://x.test/c?exp=abc%2Cdef")).toBe(false);
    expect(requiresPoToken("https://x.test/c?foo=bar")).toBe(false);
    expect(requiresPoToken("")).toBe(false);
  });

  it("falls back to a raw split when the exp value is not decodable", () => {
    expect(requiresPoToken("https://x.test/c?exp=%E0%A4%A")).toBe(false);
  });
});

describe("extractYouTubeId", () => {
  it("accepts a bare 11-character id", () => {
    expect(extractYouTubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("extracts the id from the supported URL shapes", () => {
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("returns null for empty or unrecognized input", () => {
    expect(extractYouTubeId("")).toBeNull();
    expect(extractYouTubeId("not a video")).toBeNull();
    expect(extractYouTubeId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeId("short")).toBeNull();
  });
});

describe("groupIntoSentences", () => {
  it("returns an empty list for no captions", () => {
    expect(groupIntoSentences([])).toEqual([]);
  });

  it("breaks on a natural pause and formats the timestamp", () => {
    const out = groupIntoSentences([
      { text: "Bonjour le monde.", offset: 0, duration: 1000 },
      { text: "Comment allez-vous ?", offset: 5000, duration: 1000 },
    ]);
    expect(out).toEqual([
      { t: "0:00", text: "Bonjour le monde." },
      { t: "0:05", text: "Comment allez-vous ?" },
    ]);
  });

  it("merges consecutive cues that are close together", () => {
    const out = groupIntoSentences([
      { text: "Bonjour", offset: 0, duration: 1000 },
      { text: "le monde.", offset: 1200, duration: 1000 },
    ]);
    expect(out).toEqual([{ t: "0:00", text: "Bonjour le monde." }]);
  });

  it("removes bracketed annotations and drops blank cues", () => {
    const out = groupIntoSentences([
      { text: "[Musique]", offset: 0, duration: 1000 },
      { text: "Salut !", offset: 2000, duration: 1000 },
    ]);
    expect(out).toEqual([{ t: "0:02", text: "Salut !" }]);
  });

  it("formats timestamps past one minute", () => {
    const out = groupIntoSentences([{ text: "Fin.", offset: 65000, duration: 1000 }]);
    expect(out[0]?.t).toBe("1:05");
  });
});

describe("parseTrackContent", () => {
  it("parses JSON3 events", () => {
    const input = JSON.stringify({
      events: [
        { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: "Hi " }, { utf8: "there" }] },
        { tStartMs: 2000, segs: [{ utf8: "again" }] },
      ],
    });
    expect(parseTrackContent(input)).toEqual([
      { text: "Hi there", offset: 0, duration: 1000 },
      { text: "again", offset: 2000, duration: 0 },
    ]);
  });

  it("parses srv3 <p t d> captions and decodes entities", () => {
    const input = '<timedtext><body><p t="1000" d="2000">Hello &amp; <s>world</s></p></body></timedtext>';
    expect(parseTrackContent(input)).toEqual([{ text: "Hello & world", offset: 1000, duration: 2000 }]);
  });

  it("parses legacy <text start dur> captions", () => {
    const input = '<transcript><text start="1.5" dur="2.25">Hi &#65;</text></transcript>';
    expect(parseTrackContent(input)).toEqual([{ text: "Hi A", offset: 1500, duration: 2250 }]);
  });

  it("throws for empty or unrecognized content", () => {
    expect(() => parseTrackContent("   ")).toThrow(/vides/);
    expect(() => parseTrackContent("definitely not captions")).toThrow(/non reconnu/);
  });
});

describe("parsePastedText", () => {
  it("returns an empty list for blank input", () => {
    expect(parsePastedText("  \n  ")).toEqual([]);
  });

  it("parses SubRip cue blocks", () => {
    const input = `1
00:00:01,000 --> 00:00:03,000
Bonjour tout le monde

2
00:00:04,500 --> 00:00:06,000
Salut`;
    expect(parsePastedText(input)).toEqual([
      { t: "00:01", text: "Bonjour tout le monde" },
      { t: "00:04", text: "Salut" },
    ]);
  });

  it("parses WebVTT cue blocks", () => {
    const input = `WEBVTT

00:00:01.000 --> 00:00:03.000
Bonjour`;
    expect(parsePastedText(input)).toEqual([{ t: "00:01", text: "Bonjour" }]);
  });

  it("parses timestamped lines where the timestamp shares the line", () => {
    expect(parsePastedText("0:01 Bonjour\n0:05 Salut")).toEqual([
      { t: "0:01", text: "Bonjour" },
      { t: "0:05", text: "Salut" },
    ]);
  });

  it("parses timestamp-only lines followed by their text", () => {
    expect(parsePastedText("0:01\nBonjour\n0:05\nSalut")).toEqual([
      { t: "0:01", text: "Bonjour" },
      { t: "0:05", text: "Salut" },
    ]);
  });

  it("groups plain text into sentences", () => {
    expect(parsePastedText("Bonjour le monde.\nSalut.")).toEqual([
      { t: "", text: "Bonjour le monde." },
      { t: "", text: "Salut." },
    ]);
  });

  it("splits YouTube inline timestamp markers", () => {
    const input = "Hello world0:000 secondsBonjour tout le monde0:052 minutes, 3 secondsFin";
    expect(parsePastedText(input)).toEqual([
      { t: "0:00", text: "Bonjour tout le monde" },
      { t: "0:05", text: "Fin" },
    ]);
  });

  it("parses raw JSON caption content through the track parser", () => {
    const input = JSON.stringify({
      events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: "Bonjour" }] }],
    });
    expect(parsePastedText(input)).toEqual([{ t: "0:00", text: "Bonjour" }]);
  });
});

describe("selectCaptionTrack", () => {
  const track = (languageCode: string, kind?: string): CaptionTrack => ({
    baseUrl: `https://x.test/${languageCode}`,
    languageCode,
    kind,
  });

  it("prefers a manual track in the requested language", () => {
    const tracks = [track("en"), track("fr", "asr"), track("fr")];
    expect(selectCaptionTrack(tracks, "fr-FR")).toBe(tracks[2]);
  });

  it("falls back to an auto-generated track in the requested language", () => {
    const tracks = [track("en"), track("fr", "asr")];
    expect(selectCaptionTrack(tracks, "fr")).toBe(tracks[1]);
  });

  it("falls back to English, then any manual track", () => {
    const tracks = [track("de", "asr"), track("en")];
    expect(selectCaptionTrack(tracks, null)).toBe(tracks[1]);
    const onlyAuto = [track("de", "asr"), track("es", "asr")];
    expect(selectCaptionTrack(onlyAuto, "it")).toBe(onlyAuto[0]);
  });
});
