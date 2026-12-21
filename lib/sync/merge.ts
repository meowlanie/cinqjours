// Three-way merge for cross-device sync.
// Pure functions, no network, no storage. The caller supplies local state, the
// last Drive copy, and the hashes from the last successful sync.
//
// Why hashes and not timestamps alone: phones drift. A local edit made at
// 09:00 on a device whose clock is four minutes slow must still beat an
// unchanged remote value stamped 09:02. Timestamps only break ties.

export const DELETED_HASH = "~del";

export interface Entry {
  v?: unknown;
  t: number;
  d?: boolean;
}

export type EntryMap = Record<string, Entry>;
export type HashMap = Record<string, string>;

export type Conflict = {
  id: string;
  kept: "local" | "remote";
  dropped: Entry;
};

export interface MergeOptions {
  now?: number;
  /** Tombstones older than this are dropped. Default 60 days. */
  ttlMs?: number;
}

export interface MergeResult {
  merged: EntryMap;
  nextBase: HashMap;
  conflicts: Conflict[];
  appliedLocally: string[];
  pushed: string[];
}

const SYNCED_PREFIX = "cj-";
const DENY_EXACT = new Set([
  "cj-storage-full",
  "cj-cleanup-v1",
  "cj-daystate-migrated",
]);
const DENY_PREFIXES = ["cj-dict-cache", "cj-trans-cache", "cj-sync-", "cj-daystate-"];

/** `ls:<localStorage key>`, `res:<video id>`. Audio is out of scope in v1. */
export function isSyncableId(id: string): boolean {
  if (id.startsWith("res:")) return true;
  if (!id.startsWith("ls:")) return false;
  const key = id.slice(3);
  if (!key.startsWith(SYNCED_PREFIX)) return false;
  if (DENY_EXACT.has(key)) return false;
  return !DENY_PREFIXES.some((p) => key.startsWith(p));
}

// Order-stable JSON so two devices hash the same value identically.
function stable(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  const rec = v as Record<string, unknown>;
  return (
    "{" +
    Object.keys(rec)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + stable(rec[k]))
      .join(",") +
    "}"
  );
}

// FNV-1a. Not crypto; only needs to notice a change.
function fnv(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function isEmptyContainer(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") {
    const s = value.trim();
    return s === "" || s === "[]" || s === "{}";
  }
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length === 0;
  return false;
}

export function hashValue(entry: Entry | null | undefined): string | null {
  if (!entry) return null;
  if (entry.d) return DELETED_HASH;
  const s = stable(entry.v);
  return fnv(s) + ":" + s.length;
}

export function merge(
  local: EntryMap,
  remote: EntryMap,
  base: HashMap,
  opts: MergeOptions = {}
): MergeResult {
  const now = opts.now ?? Date.now();
  const ttl = opts.ttlMs ?? 60 * 24 * 60 * 60 * 1000;
  const merged: EntryMap = {};
  const conflicts: Conflict[] = [];

  const ids = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);

  for (const id of ids) {
    if (!isSyncableId(id)) continue;

    const l = local?.[id] ?? null;
    const r = remote?.[id] ?? null;
    const lh = hashValue(l);
    const rh = hashValue(r);
    const b = base?.[id] ?? null;
    let keep: Entry | null = null;

    if (lh === rh) {
      keep = l ?? r;
    } else if (lh === null) {
      keep = r;
    } else if (rh === null) {
      keep = l;
    } else {
      const localChanged = lh !== b;
      const remoteChanged = rh !== b;
      if (localChanged && !remoteChanged) {
        keep = l;
      } else if (!localChanged && remoteChanged) {
        keep = r;
      } else if (b === null && !l.d && !r.d && isEmptyContainer(l.v) && !isEmptyContainer(r.v)) {
        // First connect: an empty scaffold written by a page load must never
        // beat real progress already in Google Drive.
        keep = r;
      } else {
        // Both moved. Newest stamp wins; local breaks a tie because it is the
        // device in hand. The loser is reported so the caller can keep a copy.
        keep = (r.t ?? 0) > (l.t ?? 0) ? r : l;
        conflicts.push({
          id,
          kept: keep === l ? "local" : "remote",
          dropped: keep === l ? r : l,
        });
      }
    }

    if (!keep) continue;
    if (keep.d && now - (keep.t ?? 0) > ttl) continue; // prune old tombstones
    merged[id] = keep;
  }

  const appliedLocally: string[] = [];
  const pushed: string[] = [];
  for (const id of Object.keys(merged)) {
    if (hashValue(merged[id]) !== hashValue(local?.[id])) appliedLocally.push(id);
    if (hashValue(merged[id]) !== hashValue(remote?.[id])) pushed.push(id);
  }

  const nextBase: HashMap = {};
  for (const id of Object.keys(merged)) nextBase[id] = hashValue(merged[id]) as string;

  return { merged, nextBase, conflicts, appliedLocally, pushed };
}
