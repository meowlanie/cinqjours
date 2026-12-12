import { describe, expect, it } from "vitest";
import { openingTranslation, translationFor, translationSettled } from "./sentenceTranslation";

describe("sentence translation popup", () => {
  it("shows a cached translation as soon as its phrase opens", () => {
    const opened = openingTranslation("allé au marché", { "allé au marché": "gone to the market" });

    expect(translationFor(opened, "allé au marché")).toEqual({
      text: "allé au marché",
      status: "ready",
      translation: "gone to the market",
    });
  });

  it("shows no translation of another phrase while a new one loads", () => {
    const first = translationSettled("allé au marché", "gone to the market");
    const second = openingTranslation("Bonjour, je suis", {});

    expect(translationFor(first, "Bonjour, je suis")).toBeNull();
    expect(translationFor(second, "Bonjour, je suis")).toEqual({
      text: "Bonjour, je suis",
      status: "pending",
    });
  });

  it("keeps a phrase's own translation once it arrives", () => {
    const settled = translationSettled("Bonjour, je suis", "Hello, I am");

    expect(translationFor(settled, "Bonjour, je suis")).toEqual({
      text: "Bonjour, je suis",
      status: "ready",
      translation: "Hello, I am",
    });
    expect(translationFor(settled, "allé au marché")).toBeNull();
  });

  it("drops the unavailable message once a later phrase translates", () => {
    const failed = translationSettled("Bonjour, je suis", null);
    expect(failed.status).toBe("unavailable");

    expect(translationFor(failed, "allé au marché")).toBeNull();
    expect(translationFor(translationSettled("allé au marché", "gone"), "allé au marché"))
      .toEqual({ text: "allé au marché", status: "ready", translation: "gone" });
  });

  it("treats a missing phrase as nothing to show", () => {
    expect(translationFor(null, "Bonjour, je suis")).toBeNull();
  });
});
