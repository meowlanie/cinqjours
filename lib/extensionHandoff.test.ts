import { beforeEach, describe, expect, it } from "vitest";
import { EXTENSION_HANDOFF_KEY, takeExtensionHandoff } from "@/lib/extensionHandoff";

// The home page stores an extension delivery here and sends the tab to /app.
// These tests hold the two sides of that contract: a delivery survives the trip
// once, and anything else is dropped instead of replayed into the app.

describe("extension handoff", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("returns an import that the home page forwarded, and clears it", () => {
    const delivery = {
      type: "cjq:import",
      videoId: "dQw4w9WgXcQ",
      title: "A video",
      rawTrack: "<transcript><text>bonjour</text></transcript>",
    };
    window.sessionStorage.setItem(EXTENSION_HANDOFF_KEY, JSON.stringify(delivery));

    expect(takeExtensionHandoff()).toEqual(delivery);
    expect(window.sessionStorage.getItem(EXTENSION_HANDOFF_KEY)).toBeNull();
    expect(takeExtensionHandoff()).toBeNull();
  });

  it("returns an error delivery, so the app can show the same toast", () => {
    const delivery = { type: "cjq:error", videoId: null, code: "no-captions", detail: null };
    window.sessionStorage.setItem(EXTENSION_HANDOFF_KEY, JSON.stringify(delivery));

    expect(takeExtensionHandoff()).toEqual(delivery);
  });

  it("drops a stored message that is not an extension delivery", () => {
    window.sessionStorage.setItem(EXTENSION_HANDOFF_KEY, JSON.stringify({ type: "cjq:pong" }));

    expect(takeExtensionHandoff()).toBeNull();
    expect(window.sessionStorage.getItem(EXTENSION_HANDOFF_KEY)).toBeNull();
  });

  it("drops unreadable storage without throwing", () => {
    window.sessionStorage.setItem(EXTENSION_HANDOFF_KEY, "{not json");

    expect(takeExtensionHandoff()).toBeNull();
  });

  it("is null when the home page forwarded nothing", () => {
    expect(takeExtensionHandoff()).toBeNull();
  });
});
