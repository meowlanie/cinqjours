import { describe, expect, it } from "vitest";
import { merge, hashValue, isSyncableId, type Entry, type EntryMap, type HashMap } from "./merge";

// Stamps sit near `now` because tombstones are pruned against it.
const NOW = 1_800_000_000_000;
const at = (n: number) => NOW - 10_000 + n;
const ent = (v: unknown, t: number): Entry => ({ v, t });
const del = (t: number): Entry => ({ t, d: true });
const base = (doc: EntryMap): HashMap => {
  const out: HashMap = {};
  for (const [id, e] of Object.entries(doc)) out[id] = hashValue(e) as string;
  return out;
};

describe("isSyncableId", () => {
  it("syncs every exercise, journal and oral correction key used by the app", () => {
    const keys = [
      "ls:cj-vocab",
      "ls:cj-notes",
      "ls:cj-text-summary-vid1",
      "ls:cj-correction-summary-vid1",
      "ls:cj-text-writing-vid1",
      "ls:cj-correction-writing-vid1",
      "ls:cj-topic-writing-vid1",
      "ls:cj-jour3-v2-vid1",
      "ls:cj-topic-speaking-vid1",
      "ls:cj-correction-audio-v2-vid1",
      "ls:cj-correction-day5-vid1",
      "ls:cj-journal-entries",
      "ls:cj-journal-prompt",
      "ls:cj-text-journal-none",
      "ls:cj-correction-journal-none",
      "ls:cj-correction-journal-audio",
      "res:dQw4w9WgXcQ",
    ];
    for (const key of keys) expect(isSyncableId(key), key).toBe(true);
  });

  it("syncs user state and resources, not caches or sync bookkeeping", () => {
    expect(isSyncableId("ls:cj-notes")).toBe(true);
    expect(isSyncableId("ls:cj-brand-new-feature-state")).toBe(true);
    expect(isSyncableId("res:dQw4w9WgXcQ")).toBe(true);
    expect(isSyncableId("ls:cj-dict-cache")).toBe(false);
    expect(isSyncableId("ls:cj-trans-cache")).toBe(false);
    expect(isSyncableId("ls:cj-sync-meta")).toBe(false);
    expect(isSyncableId("ls:cj-sync-state")).toBe(false);
    expect(isSyncableId("ls:cj-storage-full")).toBe(false);
    expect(isSyncableId("ls:cj-daystate-abc")).toBe(false);
    expect(isSyncableId("ls:other-app")).toBe(false);
    expect(isSyncableId("audio:xyz")).toBe(false);
  });
});

describe("merge", () => {
  it("pushes local keys on the first sync", () => {
    const local: EntryMap = { "ls:cj-notes": ent("[a]", at(10)), "res:vid1": ent({ id: "vid1" }, at(10)) };
    const r = merge(local, {}, {}, { now: NOW });
    expect(Object.keys(r.merged).sort()).toEqual(["ls:cj-notes", "res:vid1"]);
    expect(r.pushed.sort()).toEqual(["ls:cj-notes", "res:vid1"]);
    expect(r.appliedLocally).toEqual([]);
    expect(r.conflicts).toEqual([]);
  });

  it("applies a remote-only key on a device that never had it", () => {
    const remote: EntryMap = { "ls:cj-notes": ent("[remote]", at(10)) };
    const r = merge({}, remote, {}, { now: NOW });
    expect(r.appliedLocally).toEqual(["ls:cj-notes"]);
    expect(r.pushed).toEqual([]);
  });

  it("keeps a local edit while the remote side is quiet", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(10)) };
    const local: EntryMap = { "ls:cj-notes": ent("[edited here]", at(20)) };
    const r = merge(local, synced, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[edited here]");
    expect(r.pushed).toEqual(["ls:cj-notes"]);
    expect(r.appliedLocally).toEqual([]);
  });

  it("applies a remote edit while this device is quiet", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(10)) };
    const remote: EntryMap = { "ls:cj-notes": ent("[edited there]", at(20)) };
    const r = merge(synced, remote, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[edited there]");
    expect(r.appliedLocally).toEqual(["ls:cj-notes"]);
    expect(r.pushed).toEqual([]);
  });

  it("keeps the newest when both sides edited, and reports the loser", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(10)) };
    const local: EntryMap = { "ls:cj-notes": ent("[laptop]", at(30)) };
    const remote: EntryMap = { "ls:cj-notes": ent("[phone]", at(40)) };
    const r = merge(local, remote, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[phone]");
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0].kept).toBe("remote");
    expect(r.conflicts[0].dropped.v).toBe("[laptop]");
  });

  it("does not lose a local edit when the device clock is behind", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(50)) };
    const local: EntryMap = { "ls:cj-notes": ent("[written on the train]", at(10)) };
    const r = merge(local, synced, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[written on the train]");
    expect(r.conflicts).toEqual([]);
  });

  it("propagates a delete instead of resurrecting the item", () => {
    const synced: EntryMap = { "ls:cj-topic-writing-abc": ent("space", at(10)) };
    const local: EntryMap = { "ls:cj-topic-writing-abc": del(at(20)) };
    const r = merge(local, synced, base(synced), { now: NOW });
    expect(r.merged["ls:cj-topic-writing-abc"].d).toBe(true);
    expect(r.pushed).toEqual(["ls:cj-topic-writing-abc"]);
  });

  it("lets a newer delete beat a stale edit", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(10)) };
    const local: EntryMap = { "ls:cj-notes": del(at(50)) };
    const remote: EntryMap = { "ls:cj-notes": ent("[edit from phone]", at(40)) };
    const r = merge(local, remote, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].d).toBe(true);
    expect(r.conflicts).toHaveLength(1);
  });

  it("lets a newer edit resurrect a deleted item", () => {
    const synced: EntryMap = { "ls:cj-notes": ent("[old]", at(10)) };
    const local: EntryMap = { "ls:cj-notes": ent("[typed again]", at(60)) };
    const remote: EntryMap = { "ls:cj-notes": del(at(50)) };
    const r = merge(local, remote, base(synced), { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[typed again]");
  });

  it("prunes tombstones older than the ttl and keeps fresh ones", () => {
    const day = 24 * 60 * 60 * 1000;
    const local: EntryMap = { "ls:cj-a": del(NOW - 61 * day), "ls:cj-b": del(NOW - 2 * day) };
    const r = merge(local, {}, {}, { now: NOW });
    expect(Object.keys(r.merged)).toEqual(["ls:cj-b"]);
  });

  it("is idempotent", () => {
    const local: EntryMap = { "ls:cj-notes": ent("[]", at(10)), "res:v1": ent({ id: "v1" }, at(10)) };
    const first = merge(local, {}, {}, { now: NOW });
    const second = merge(first.merged, first.merged, first.nextBase, { now: NOW });
    expect(second.appliedLocally).toEqual([]);
    expect(second.pushed).toEqual([]);
    expect(second.conflicts).toEqual([]);
  });

  it("does not call identical values with different stamps a conflict", () => {
    const local: EntryMap = { "ls:cj-notes": ent("[same]", at(10)) };
    const remote: EntryMap = { "ls:cj-notes": ent("[same]", at(99)) };
    const r = merge(local, remote, base(local), { now: NOW });
    expect(r.conflicts).toEqual([]);
    expect(r.pushed).toEqual([]);
    expect(r.appliedLocally).toEqual([]);
  });

  it("gives this device the tie on a first connect", () => {
    const local: EntryMap = { "ls:cj-notes": ent("[device a]", at(10)) };
    const remote: EntryMap = { "ls:cj-notes": ent("[device b]", at(10)) };
    const r = merge(local, remote, {}, { now: NOW });
    expect(r.merged["ls:cj-notes"].v).toBe("[device a]");
    expect(r.conflicts).toHaveLength(1);
  });

  it("keeps real Drive progress over empty mounted defaults on a first connect", () => {
    const local: EntryMap = {
      "ls:cj-vocab": ent("[]", at(30)),
      "ls:cj-notes": ent("{}", at(30)),
      "ls:cj-journal-entries": ent("[]", at(30)),
      "ls:cj-text-journal-none": ent("", at(30)),
    };
    const remote: EntryMap = {
      "ls:cj-vocab": ent('[{"word":"bonjour"}]', at(10)),
      "ls:cj-notes": ent('{"bonjour":"hello"}', at(10)),
      "ls:cj-journal-entries": ent('[{"id":"1"}]', at(10)),
      "ls:cj-text-journal-none": ent("mon texte", at(10)),
    };
    const r = merge(local, remote, {}, { now: NOW });
    expect(r.merged["ls:cj-vocab"].v).toBe('[{"word":"bonjour"}]');
    expect(r.merged["ls:cj-notes"].v).toBe('{"bonjour":"hello"}');
    expect(r.merged["ls:cj-journal-entries"].v).toBe('[{"id":"1"}]');
    expect(r.merged["ls:cj-text-journal-none"].v).toBe("mon texte");
    expect(r.conflicts).toEqual([]);
  });
});
