import { describe, expect, it } from "vitest";
import { loadResourceStore, saveResourceStore } from "./resourceStore";

describe("resourceStore without IndexedDB", () => {
  it("degrades to an empty list and ignores writes", async () => {
    expect(typeof indexedDB).toBe("undefined");
    await expect(loadResourceStore()).resolves.toEqual([]);
    await expect(saveResourceStore([{ video_id: "a" }])).resolves.toBeUndefined();
  });
});
