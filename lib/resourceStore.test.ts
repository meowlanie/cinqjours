import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { loadResourceStore, saveResourceStore } from "./resourceStore";

describe("resourceStore", () => {
  it("returns an empty list before anything is saved", async () => {
    expect(await loadResourceStore()).toEqual([]);
  });

  it("round-trips a resource list", async () => {
    const resources = [{ video_id: "a", title: "A" }];
    await saveResourceStore(resources);
    expect(await loadResourceStore()).toEqual(resources);
  });

  it("overwrites the previous snapshot", async () => {
    await saveResourceStore([{ video_id: "a" }]);
    await saveResourceStore([{ video_id: "b" }]);
    expect(await loadResourceStore()).toEqual([{ video_id: "b" }]);
  });
});
