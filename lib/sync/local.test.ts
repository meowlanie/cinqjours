import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { applyEntries, collectEntries, lsId } from "./local";
import { DELETED_HASH, hashValue, type EntryMap } from "./merge";

const NOW = 1_800_000_000_000;

function put(key: string, value: string) {
  window.localStorage.setItem(key, value);
}

function clearLocal() {
  window.localStorage.clear();
}

describe("collectEntries", () => {
  beforeEach(clearLocal);

  it("keeps the old stamp for a value that has not changed since the last sync", () => {
    put("cj-notes", "[a]");
    put("cj-other", "x");
    const old = { v: "[a]", t: NOW - 5_000 };
    const base = { [lsId("cj-notes")]: hashValue(old) as string };
    const out = collectEntries(base, { [lsId("cj-notes")]: old.t }, [], NOW);
    expect(out[lsId("cj-notes")].t).toBe(old.t);
    expect(out[lsId("cj-other")].t).toBe(NOW);
  });

  it("re-dates a value that changed", () => {
    put("cj-notes", "[b]");
    const old = { v: "[a]", t: NOW - 5_000 };
    const base = { [lsId("cj-notes")]: hashValue(old) as string };
    const out = collectEntries(base, { [lsId("cj-notes")]: old.t }, [], NOW);
    expect(out[lsId("cj-notes")].t).toBe(NOW);
  });

  it("keeps the deletion stamp on a key that is still gone", () => {
    const base = { [lsId("cj-gone")]: DELETED_HASH };
    const stamps = { [lsId("cj-gone")]: NOW - 10_000 };
    const out = collectEntries(base, stamps, [], NOW);
    expect(out[lsId("cj-gone")]).toEqual({ t: NOW - 10_000, d: true });
  });

  it("skips keys that are not user progress", () => {
    put("cj-dict-cache", "{}");
    put("cj-sync-meta", "{}");
    put("random", "x");
    put("cj-notes", "[]");
    const out = collectEntries({}, {}, [], NOW);
    expect(Object.keys(out)).toEqual([lsId("cj-notes")]);
  });
});

describe("applyEntries", () => {
  beforeEach(clearLocal);

  it("writes remote values and ignores tombstones", async () => {
    await applyEntries(
      {
        "ls:cj-notes": { v: "[remote]", t: NOW },
        "ls:cj-topic-a": { t: NOW, d: true },
      },
      ["ls:cj-notes", "ls:cj-topic-a"]
    );
    expect(window.localStorage.getItem("cj-notes")).toBe("[remote]");
    expect(window.localStorage.getItem("cj-topic-a")).toBeNull();
  });

  it("removes local-only progress when replacing with the Drive copy", async () => {
    put("cj-notes", "[local]");
    put("cj-extra", "keep me out");
    put("cj-dict-cache", "{}");
    const entries: EntryMap = { "ls:cj-notes": { v: "[cloud]", t: NOW } };
    await applyEntries(entries, Object.keys(entries), { prune: true });
    expect(window.localStorage.getItem("cj-notes")).toBe("[cloud]");
    expect(window.localStorage.getItem("cj-extra")).toBeNull();
    // A cache key is not user progress, so replacing progress must not touch it.
    expect(window.localStorage.getItem("cj-dict-cache")).toBe("{}");
  });
});
