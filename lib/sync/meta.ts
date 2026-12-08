// Per-device sync bookkeeping: which hashes were true at the last successful
// sync, the stable timestamp of each unchanged value, and which Drive file is
// ours. Values are never stored here, only hashes, so it stays small.

import type { HashMap } from "./merge";

export interface SyncMeta {
  device: string;
  fileId?: string;
  lastSync?: number;
  base: HashMap;
  stamps: Record<string, number>;
}

const META_KEY = "cj-sync-meta";

function newDeviceId(): string {
  try {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return "dev_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "dev_" + Math.random().toString(16).slice(2, 10);
  }
}

export function emptyMeta(): SyncMeta {
  return { device: newDeviceId(), base: {}, stamps: {} };
}

export function readMeta(): SyncMeta {
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    if (!parsed || typeof parsed !== "object") return emptyMeta();
    return {
      device: typeof parsed.device === "string" ? parsed.device : newDeviceId(),
      fileId: typeof parsed.fileId === "string" ? parsed.fileId : undefined,
      lastSync: typeof parsed.lastSync === "number" ? parsed.lastSync : undefined,
      base: parsed.base && typeof parsed.base === "object" ? parsed.base : {},
      stamps: parsed.stamps && typeof parsed.stamps === "object" ? parsed.stamps : {},
    };
  } catch {
    return emptyMeta();
  }
}

export function writeMeta(meta: SyncMeta): void {
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* quota: the next sync recomputes from scratch */
  }
}

/** Forget what was synced, keep the device id. Used after a backup import. */
export function resetMeta(): SyncMeta {
  const meta = readMeta();
  const next: SyncMeta = { device: meta.device, base: {}, stamps: {} };
  writeMeta(next);
  return next;
}
