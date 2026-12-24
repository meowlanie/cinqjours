// Sync engine: pull the Drive copy, merge, apply locally, push. Owns the status
// the settings card renders and the triggers (open, focus, edit, interval).
// No React state lives here on purpose: the app re-reads its stores on reload.

import { useSyncExternalStore } from "react";
import { loadResourceStore } from "@/lib/resourceStore";
import { hashValue, isSyncableId, merge, type EntryMap, type HashMap, type MergeResult } from "./merge";
import { applyEntries, collectEntries, idToLsKey } from "./local";
import { readMeta, resetMeta, writeMeta, type SyncMeta } from "./meta";
import { DriveClient, DriveError } from "./drive";
import type { BackupPayload } from "@/lib/storage";
import { hasStudyContent, summarizeEntries, type SnapshotSummary } from "./summary";

export type SyncErrorKind =
  | "noAccount"
  | "consentDenied"
  | "accessRevoked"
  | "network"
  | "driveFull"
  | "unknown";

// Preview-only demo mode. NEXT_PUBLIC_CJ_SYNC_DEMO=1 makes the sync card show
// sample copies on a machine without Google credentials. The flag is unset for
// production builds, so these branches fold away at build time.
const SYNC_DEMO = process.env.NEXT_PUBLIC_CJ_SYNC_DEMO === "1";

const DEMO_COPIES: OlderCopy[] = [
  {
    id: "demo-1",
    name: "cj-sync-snapshot-2026-12-23T21:04-pre-merge.json",
    createdAt: "2026-12-23T21:04:00Z",
    kind: "pre-merge",
    summary: { words: 12, notes: 5, journal: 2, exercises: 5, sources: 1 },
  },
  {
    id: "demo-2",
    name: "cj-sync-snapshot-2026-12-21T23:05-replaced-by-drive.json",
    createdAt: "2026-12-21T23:05:00Z",
    kind: "replaced-by-drive",
    summary: { words: 4, notes: 0, journal: 1, exercises: 2, sources: 0 },
  },
  {
    id: "demo-3",
    name: "cj-sync-snapshot-2026-12-19T09:12-before-delete.json",
    createdAt: "2026-12-19T09:12:00Z",
    kind: "before-delete",
  },
];

export type SyncPhase = "disabled" | "disconnected" | "connected" | "syncing" | "offline" | "firstConnect" | "error";

export interface SyncStatus {
  phase: SyncPhase;
  account?: string;
  lastSync?: number;
  conflicts: number;
  error?: SyncErrorKind;
  needsReconnect?: boolean;
  firstConnect?: { localHasState: boolean; remoteCount: number };
}

export type CopyLabel =
  | "pre-merge"
  | "replaced-by-device"
  | "replaced-by-drive"
  | "before-delete"
  | "before-restore"
  | "other";

export interface OlderCopy {
  id: string;
  name: string;
  createdAt?: string;
  kind: CopyLabel;
  summary?: SnapshotSummary;
}

let snapshot: SyncStatus = { phase: "disabled", conflicts: 0 };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>): void {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSyncStatus(): SyncStatus {
  return snapshot;
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSync, getSyncStatus, () => snapshot);
}

class SyncFailure extends Error {
  kind: SyncErrorKind;
  auth: boolean;
  constructor(kind: SyncErrorKind, auth = false) {
    super(kind);
    this.kind = kind;
    this.auth = auth;
  }
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let busy = false;
let started = false;
let onApplied: (() => void) | null = null;
let dirtySince: number | null = null;
let lastResourceCheck = 0;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  let res: Response;
  try {
    res = await fetch("/api/sync/token", { method: "POST", cache: "no-store" });
  } catch {
    throw new SyncFailure("network");
  }
  if (res.status === 401) throw new SyncFailure("accessRevoked", true);
  if (!res.ok) throw new SyncFailure("network");
  const data = (await res.json()) as { accessToken?: string; expiresIn?: number; email?: string };
  if (!data.accessToken) throw new SyncFailure("unknown");
  cachedToken = {
    value: data.accessToken,
    expiresAt: Date.now() + (data.expiresIn ?? 3600) * 1000,
  };
  return data.accessToken;
}

function hashes(entries: EntryMap): HashMap {
  const out: HashMap = {};
  for (const [id, entry] of Object.entries(entries)) {
    const h = hashValue(entry);
    if (h) out[id] = h;
  }
  return out;
}

function commitMeta(meta: SyncMeta, entries: EntryMap, failed: string[], keep: HashMap): SyncMeta {
  const failedSet = new Set(failed);
  const stamps: Record<string, number> = {};
  for (const [id, entry] of Object.entries(entries)) {
    if (failedSet.has(id)) {
      if (meta.stamps[id]) stamps[id] = meta.stamps[id];
      continue;
    }
    stamps[id] = entry.t;
  }
  const next: SyncMeta = {
    ...meta,
    base: keep,
    stamps,
    lastSync: Date.now(),
  };
  writeMeta(next);
  return next;
}

function baseWithout(full: HashMap, failed: string[]): HashMap {
  if (failed.length === 0) return full;
  const out: HashMap = { ...full };
  for (const id of failed) delete out[id];
  return out;
}

function localHasState(entries: EntryMap): boolean {
  return Object.values(entries).some((e) => !e.d);
}

function copyKind(name: string): CopyLabel {
  for (const kind of ["pre-merge", "replaced-by-device", "replaced-by-drive", "before-delete", "before-restore"] as const) {
    if (name.endsWith(`-${kind}.json`)) return kind;
  }
  return "other";
}

function localDoc(meta: SyncMeta, entries: EntryMap) {
  return { v: 1 as const, device: meta.device, writtenAt: new Date().toISOString(), entries };
}

async function writeStudySnapshot(
  drive: DriveClient,
  doc: { v: 1; device: string; writtenAt: string; entries: EntryMap },
  label: string
): Promise<void> {
  if (!hasStudyContent(doc.entries)) return;
  await drive.writeSnapshot(doc, label);
}

function hasDestructiveApply(local: EntryMap, merged: EntryMap, appliedLocally: string[]): boolean {
  return appliedLocally.some((id) => {
    const before = local[id];
    const after = merged[id];
    return Boolean(before && !before.d && (!after || after.d));
  });
}

function remoteCount(entries: EntryMap): number {
  return Object.values(entries).filter((e) => !e.d).length;
}

function handleFailure(e: unknown): void {
  if (e instanceof SyncFailure) {
    if (e.auth) cachedToken = null;
    setStatus({
      phase: e.kind === "network" ? "offline" : "error",
      error: e.kind,
      needsReconnect: e.auth,
    });
    return;
  }
  if (e instanceof DriveError) {
    if (e.kind === "auth") cachedToken = null;
    setStatus({
      phase: e.kind === "network" ? "offline" : "error",
      error:
        e.kind === "auth"
          ? "accessRevoked"
          : e.kind === "quota"
            ? "driveFull"
            : e.kind === "network"
              ? "network"
              : "unknown",
      needsReconnect: e.kind === "auth",
    });
    return;
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  setStatus({ phase: offline ? "offline" : "error", error: offline ? "network" : "unknown" });
}

export async function syncNow(): Promise<void> {
  if (SYNC_DEMO) return;
  if (busy) return;
  if (snapshot.phase === "disabled" || snapshot.phase === "disconnected") return;
  if (snapshot.phase === "firstConnect") return;

  busy = true;
  setStatus({ phase: "syncing" });
  try {
    const meta = readMeta();
    const token = await getAccessToken();
    const drive = new DriveClient(token);
    const resources = await loadResourceStore();
    const now = Date.now();
    const local = collectEntries(meta.base, meta.stamps, resources, now);
    const file = await drive.findDocFile();

    if (!file) {
      const doc = { v: 1 as const, device: meta.device, writtenAt: new Date().toISOString(), entries: local };
      const fileId = await drive.writeDoc(doc);
      const next = commitMeta({ ...meta, fileId }, local, [], hashes(local));
      setStatus({ phase: "connected", lastSync: next.lastSync, conflicts: 0, error: undefined, needsReconnect: false });
      return;
    }

    const remote = await drive.readDoc(file.id);
    const remoteEntries = remote.entries ?? {};

    if (Object.keys(meta.base).length === 0 && localHasState(local) && remoteCount(remoteEntries) > 0) {
      setStatus({
        phase: "firstConnect",
        firstConnect: { localHasState: true, remoteCount: remoteCount(remoteEntries) },
      });
      return;
    }

    const result: MergeResult = merge(local, remoteEntries, meta.base);
    if (result.conflicts.length > 0) await writeStudySnapshot(drive, remote, "pre-merge");
    if (hasDestructiveApply(local, result.merged, result.appliedLocally)) {
      await writeStudySnapshot(drive, localDoc(meta, local), "before-delete");
    }

    const failed = result.appliedLocally.length
      ? await applyEntries(result.merged, result.appliedLocally)
      : [];

    const shouldWrite = result.pushed.length > 0 || failed.length > 0 || result.conflicts.length > 0;
    let fileId = file.id;
    if (shouldWrite) {
      fileId = await drive.writeDoc(
        { v: 1, device: meta.device, writtenAt: new Date().toISOString(), entries: result.merged },
        file.id
      );
    }

    const next = commitMeta({ ...meta, fileId }, result.merged, failed, baseWithout(result.nextBase, failed));
    setStatus({
      phase: "connected",
      lastSync: next.lastSync,
      conflicts: result.conflicts.length,
      error: undefined,
      needsReconnect: false,
    });

    if (result.appliedLocally.length > failed.length) onApplied?.();
  } catch (e) {
    handleFailure(e);
  } finally {
    busy = false;
  }
}

export async function resolveFirstConnect(choice: "local" | "cloud" | "merge"): Promise<void> {
  if (busy) return;
  busy = true;
  setStatus({ phase: "syncing" });
  try {
    const meta = readMeta();
    const token = await getAccessToken();
    const drive = new DriveClient(token);
    const resources = await loadResourceStore();
    const now = Date.now();
    const local = collectEntries({}, {}, resources, now);

    const file = await drive.findDocFile();
    if (!file) {
      const fileId = await drive.writeDoc({ v: 1, device: meta.device, writtenAt: new Date().toISOString(), entries: local });
      const next = commitMeta({ ...meta, fileId }, local, [], hashes(local));
      setStatus({ phase: "connected", lastSync: next.lastSync, conflicts: 0, firstConnect: undefined });
      return;
    }

    const remote = await drive.readDoc(file.id);
    const remoteEntries = remote.entries ?? {};

    if (choice === "cloud") {
      const localDoc = { v: 1 as const, device: meta.device, writtenAt: new Date().toISOString(), entries: local };
      await writeStudySnapshot(drive, localDoc, "replaced-by-drive");
      const failed = await applyEntries(remoteEntries, Object.keys(remoteEntries), { prune: true });
      const next = commitMeta({ ...meta, fileId: file.id }, remoteEntries, failed, baseWithout(hashes(remoteEntries), failed));
      setStatus({ phase: "connected", lastSync: next.lastSync, conflicts: 0, firstConnect: undefined });
      onApplied?.();
      return;
    }

    if (choice === "local") {
      await writeStudySnapshot(drive, remote, "replaced-by-device");
      const fileId = await drive.writeDoc(
        { v: 1, device: meta.device, writtenAt: new Date().toISOString(), entries: local },
        file.id
      );
      const next = commitMeta({ ...meta, fileId }, local, [], hashes(local));
      setStatus({ phase: "connected", lastSync: next.lastSync, conflicts: 0, firstConnect: undefined });
      return;
    }

    const result = merge(local, remoteEntries, {}, { now });
    if (result.conflicts.length > 0) await writeStudySnapshot(drive, remote, "pre-merge");
    if (hasDestructiveApply(local, result.merged, result.appliedLocally)) {
      await writeStudySnapshot(drive, localDoc(meta, local), "before-delete");
    }
    const failed = result.appliedLocally.length
      ? await applyEntries(result.merged, result.appliedLocally)
      : [];
    const fileId = await drive.writeDoc(
      { v: 1, device: meta.device, writtenAt: new Date().toISOString(), entries: result.merged },
      file.id
    );
    const next = commitMeta({ ...meta, fileId }, result.merged, failed, baseWithout(result.nextBase, failed));
    setStatus({
      phase: "connected",
      lastSync: next.lastSync,
      conflicts: result.conflicts.length,
      firstConnect: undefined,
    });
    if (result.appliedLocally.length > failed.length) onApplied?.();
  } catch (e) {
    handleFailure(e);
    setStatus({ firstConnect: snapshot.firstConnect });
  } finally {
    busy = false;
  }
}

export async function disconnectSync(): Promise<void> {
  if (SYNC_DEMO) {
    setStatus({ phase: "disconnected", account: undefined, lastSync: undefined, conflicts: 0, error: undefined });
    return;
  }
  try {
    await fetch("/api/sync/disconnect", { method: "POST" });
  } catch {
    /* the cookie may already be gone */
  }
  cachedToken = null;
  const meta = readMeta();
  writeMeta({ device: meta.device, base: {}, stamps: {} });
  setStatus({ phase: "disconnected", account: undefined, lastSync: undefined, conflicts: 0, error: undefined });
}

/** After a backup import: push everything again instead of merging against stale hashes. */
export function notifyImported(): void {
  resetMeta();
}

function toBackup(doc: { entries: EntryMap }): BackupPayload {
  const ls: Record<string, string> = {};
  const resources: Record<string, unknown>[] = [];
  for (const [id, entry] of Object.entries(doc.entries)) {
    if (entry.d) continue;
    const key = idToLsKey(id);
    if (key) {
      ls[key] = String(entry.v ?? "");
      continue;
    }
    if (id.startsWith("res:") && entry.v && typeof entry.v === "object") {
      resources.push(entry.v as Record<string, unknown>);
    }
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    localStorage: ls,
    resources,
    journalAudio: {},
  };
}

export async function listOlderCopies(): Promise<OlderCopy[]> {
  if (SYNC_DEMO) return DEMO_COPIES;
  const token = await getAccessToken();
  const drive = new DriveClient(token);
  const files = await drive.listSnapshots();
  const copies = await Promise.all(
    files.map(async (f): Promise<OlderCopy | null> => {
      const name = f.name ?? "";
      let summary: SnapshotSummary | undefined;
      let hasContent = true;
      try {
        const entries = (await drive.readSnapshot(f.id)).entries ?? {};
        summary = summarizeEntries(entries);
        hasContent = hasStudyContent(entries);
      } catch {
        /* a copy with unreadable contents can still be restored */
      }
      if (!hasContent) {
        try {
          await drive.deleteFile(f.id);
        } catch {
          /* cleanup is best effort */
        }
        return null;
      }
      return {
        id: f.id,
        name,
        createdAt: f.createdTime ?? f.modifiedTime,
        kind: copyKind(name),
        summary,
      };
    })
  );
  return copies.filter((copy): copy is OlderCopy => copy !== null);
}

export async function restoreOlderCopy(fileId: string): Promise<boolean> {
  if (SYNC_DEMO) return false;
  if (busy) return false;
  busy = true;
  setStatus({ phase: "syncing" });
  try {
    const meta = readMeta();
    const token = await getAccessToken();
    const drive = new DriveClient(token);
    const resources = await loadResourceStore();
    const now = Date.now();
    await writeStudySnapshot(drive, localDoc(meta, collectEntries({}, {}, resources, now)), "before-restore");

    const copy = await drive.readSnapshot(fileId);
    const entries = copy.entries ?? {};
    const ids = Object.keys(entries).filter((id) => isSyncableId(id) && !entries[id].d);
    const failed = ids.length ? await applyEntries(entries, ids) : [];

    const restoredResources = await loadResourceStore();
    const local = collectEntries({}, {}, restoredResources, Date.now());
    const file = await drive.findDocFile();
    const remoteEntries = file ? (await drive.readDoc(file.id)).entries ?? {} : {};
    const newestRemote = Math.max(0, ...Object.values(remoteEntries).map((e) => e.t ?? 0));
    const restoreStamp = Math.max(Date.now(), newestRemote + 1);
    for (const entry of Object.values(local)) entry.t = Math.max(entry.t, restoreStamp);
    const result = merge(local, remoteEntries, {}, { now: restoreStamp });
    if (result.conflicts.length > 0) {
      await writeStudySnapshot(drive, localDoc(meta, remoteEntries), "pre-merge");
    }
    const newFileId = await drive.writeDoc(localDoc(meta, result.merged), file?.id);
    const next = commitMeta({ ...meta, fileId: newFileId }, result.merged, failed, baseWithout(result.nextBase, failed));
    setStatus({ phase: "connected", lastSync: next.lastSync, conflicts: 0, error: undefined, needsReconnect: false });
    return true;
  } catch (e) {
    handleFailure(e);
    return false;
  } finally {
    busy = false;
  }
}

export async function downloadOlderCopy(fileId?: string): Promise<boolean> {
  if (SYNC_DEMO) return false;
  try {
    const token = await getAccessToken();
    const drive = new DriveClient(token);
    const files = await drive.listSnapshots();
    if (files.length === 0) return false;
    const chosen = fileId ?? files[0].id;
    const doc = await drive.readSnapshot(chosen);
    const blob = new Blob([JSON.stringify(toBackup(doc))], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cinq-jours-older-copy-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch (e) {
    handleFailure(e);
    return false;
  }
}

function hasLocalChanges(): boolean {
  const meta = readMeta();
  if (!meta.lastSync) return false;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const id = `ls:${key}`;
      if (!isSyncableId(id)) continue;
      const value = window.localStorage.getItem(key);
      if (value === null) {
        if (id in meta.base) return true;
        continue;
      }
      if (!(id in meta.base)) return true;
      if (hashValue({ v: value, t: 0 }) !== meta.base[id]) return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function hasResourceChanges(): Promise<boolean> {
  const meta = readMeta();
  if (!meta.lastSync) return false;
  const resources = await loadResourceStore();
  for (const record of resources) {
    const raw = record.video_id ?? record.id;
    if (raw === undefined || raw === null) continue;
    const id = `res:${String(raw)}`;
    if (!(id in meta.base)) return true;
    if (hashValue({ v: record, t: 0 }) !== meta.base[id]) return true;
  }
  return false;
}

function visible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

const TRIGGER_INTERVAL = 60_000;
const DIRTY_INTERVAL = 5_000;
const EDIT_QUIET_MS = 8_000;

let stopFns: Array<() => void> = [];

export function startSync(opts: { onApplied?: () => void } = {}): () => void {
  if (started) return stopSync;
  started = true;
  onApplied = opts.onApplied ?? null;

  void (async () => {
    if (SYNC_DEMO) {
      setStatus({ phase: "connected", account: "demo@preview.local", lastSync: Date.now(), conflicts: 0 });
      return;
    }
    let status: { configured?: boolean; connected?: boolean; email?: string } = {};
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" });
      status = res.ok ? ((await res.json()) as typeof status) : {};
    } catch {
      /* offline at boot: stay quiet until the first focus */
    }

    if (!status.configured) {
      setStatus({ phase: "disabled", conflicts: 0 });
      return;
    }
    if (!status.connected) {
      setStatus({ phase: "disconnected", conflicts: 0 });
      return;
    }

    const meta = readMeta();
    setStatus({ phase: "connected", account: status.email, lastSync: meta.lastSync, conflicts: 0 });
    void syncNow();
  })();

  const onFocus = () => {
    if (snapshot.phase === "disabled" || snapshot.phase === "disconnected") return;
    if (!visible()) return;
    void syncNow();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") onFocus();
  };
  const onOnline = () => {
    if (snapshot.phase === "offline" || snapshot.phase === "error") {
      void syncNow();
    }
  };
  const onOffline = () => {
    if (snapshot.phase === "connected" || snapshot.phase === "syncing") {
      setStatus({ phase: "offline", error: "network" });
    }
  };

  window.addEventListener("focus", onFocus);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisibility);

  const pull = window.setInterval(() => {
    if (!visible()) return;
    if (snapshot.phase === "disabled" || snapshot.phase === "disconnected" || snapshot.phase === "firstConnect") return;
    void syncNow();
  }, TRIGGER_INTERVAL);

  const dirty = window.setInterval(() => {
    if (!visible() || busy) return;
    if (snapshot.phase !== "connected" && snapshot.phase !== "offline" && snapshot.phase !== "error") return;
    if (!hasLocalChanges()) {
      dirtySince = null;
      return;
    }
    const now = Date.now();
    if (dirtySince === null) dirtySince = now;
    if (now - dirtySince >= EDIT_QUIET_MS) {
      dirtySince = null;
      void syncNow();
    }
  }, DIRTY_INTERVAL);

  const resources = window.setInterval(() => {
    if (!visible() || busy) return;
    if (snapshot.phase !== "connected") return;
    const now = Date.now();
    if (now - lastResourceCheck < 15_000) return;
    lastResourceCheck = now;
    void hasResourceChanges().then((changed) => {
      if (changed) void syncNow();
    });
  }, DIRTY_INTERVAL);

  stopFns = [
    () => window.removeEventListener("focus", onFocus),
    () => window.removeEventListener("online", onOnline),
    () => window.removeEventListener("offline", onOffline),
    () => document.removeEventListener("visibilitychange", onVisibility),
    () => window.clearInterval(pull),
    () => window.clearInterval(dirty),
    () => window.clearInterval(resources),
  ];

  return stopSync;
}

export function stopSync(): void {
  for (const fn of stopFns) fn();
  stopFns = [];
  started = false;
  busy = false;
  dirtySince = null;
}
