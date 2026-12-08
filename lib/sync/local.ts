// Reads and writes the parts of local state that sync, without touching React.
// localStorage for settings and study state, IndexedDB for saved sources.
// Voice recordings are deliberately out of scope in v1.

import { loadResourceStore, saveResourceStore } from "@/lib/resourceStore";
import { removeLs, writeLs } from "@/lib/storage";
import { hashValue, isSyncableId, DELETED_HASH, type Entry, type EntryMap, type HashMap } from "./merge";

const RESOURCES_DB = "cjq";

export function lsId(key: string): string {
  return `ls:${key}`;
}

export function resId(videoId: string): string {
  return `res:${videoId}`;
}

export function idToLsKey(id: string): string | null {
  return id.startsWith("ls:") ? id.slice(3) : null;
}

function resourceKey(record: Record<string, unknown>): string {
  const raw = record.video_id ?? record.id;
  return raw === undefined || raw === null ? "" : String(raw);
}

async function readResources(): Promise<Record<string, unknown>[]> {
  return loadResourceStore();
}

/**
 * Snapshot of everything that syncs. `stamps` keeps the timestamp of unchanged
 * values stable so a no-op sync produces no remote write. Tombstones are
 * synthesised for keys that were present at the last sync and are now gone.
 */
export function collectEntries(
  base: HashMap,
  stamps: Record<string, number>,
  resources: Record<string, unknown>[],
  now: number
): EntryMap {
  const out: EntryMap = {};
  const seen = new Set<string>();

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const id = lsId(key);
      if (!isSyncableId(id)) continue;
      const value = window.localStorage.getItem(key);
      if (value === null) continue;
      const entry: Entry = { v: value, t: 0 };
      const h = hashValue(entry);
      entry.t = h === base[id] ? stamps[id] ?? now : now;
      out[id] = entry;
      seen.add(id);
    }
  } catch {
    /* storage unavailable */
  }

  for (const record of resources) {
    const key = resourceKey(record);
    if (!key) continue;
    const id = resId(key);
    const entry: Entry = { v: record, t: 0 };
    const h = hashValue(entry);
    entry.t = h === base[id] ? stamps[id] ?? now : now;
    out[id] = entry;
    seen.add(id);
  }

  for (const id of Object.keys(base)) {
    if (seen.has(id)) continue;
    if (!isSyncableId(id)) continue;
    // Reuse the stamp from the sync that first saw the delete. Without this the
    // tombstone is re-dated every sync and never ages out of the 60-day TTL.
    const t = base[id] === DELETED_HASH ? stamps[id] ?? now : now;
    out[id] = { t, d: true };
  }

  return out;
}

/**
 * Apply merged entries locally. Returns the ids that could not be written, so
 * the caller can keep them out of the new base and retry next time instead of
 * reporting a failed write as synced.
 *
 * `prune` removes local items that the incoming document does not contain. It is
 * used only by "Use the Drive copy", whose whole promise is replacing this
 * device's progress; a merge never prunes.
 */
export async function applyEntries(
  entries: EntryMap,
  ids: string[],
  opts: { prune?: boolean } = {}
): Promise<string[]> {
  const failed: string[] = [];
  const resourceUpdates = new Map<string, Entry>();

  if (opts.prune) {
    try {
      const stale: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const id = lsId(key);
        if (!isSyncableId(id)) continue;
        const entry = entries[id];
        if (!entry || entry.d) stale.push(key);
      }
      for (const key of stale) removeLs(key);
    } catch {
      /* storage unavailable */
    }
  }

  for (const id of ids) {
    const entry = entries[id];
    if (!entry) continue;
    const key = idToLsKey(id);
    if (key) {
      const ok = entry.d ? (removeLs(key), true) : writeLs(key, String(entry.v ?? ""));
      if (!ok) failed.push(id);
      continue;
    }
    if (id.startsWith("res:")) resourceUpdates.set(id.slice(4), entry);
  }

  if (resourceUpdates.size > 0 || opts.prune) {
    const current = opts.prune ? [] : await readResources();
    const byKey = new Map<string, Record<string, unknown>>();
    for (const rec of current) {
      const key = resourceKey(rec);
      if (key) byKey.set(key, rec);
    }
    for (const [key, entry] of resourceUpdates) {
      if (entry.d) byKey.delete(key);
      else if (entry.v && typeof entry.v === "object") {
        byKey.set(key, entry.v as Record<string, unknown>);
      }
    }
    await saveResourceStore(Array.from(byKey.values()));
  }

  return failed;
}

/** Everything that syncs right now, for the first-connect and debug paths. */
export async function collectAll(): Promise<{ entries: EntryMap; hasLocalState: boolean }> {
  const now = Date.now();
  const resources = await readResources();
  const entries = collectEntries({}, {}, resources, now);
  const hasLocalState = Object.keys(entries).some((id) => !entries[id].d);
  return { entries, hasLocalState };
}

export const RESOURCE_STORE_NAME = RESOURCES_DB;
