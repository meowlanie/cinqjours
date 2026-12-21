// Minimal Google Drive client for the hidden app folder.
// Scope: https://www.googleapis.com/auth/drive.appdata (non-sensitive).
// The access token comes from /api/sync/token; this module never sees the
// refresh token.

import type { EntryMap } from "./merge";

export interface SyncDoc {
  v: 1;
  device: string;
  writtenAt: string;
  entries: EntryMap;
}

export type DriveErrorKind = "auth" | "quota" | "network" | "unknown";

export class DriveError extends Error {
  kind: DriveErrorKind;
  status?: number;
  constructor(kind: DriveErrorKind, message: string, status?: number) {
    super(message);
    this.name = "DriveError";
    this.kind = kind;
    this.status = status;
  }
}

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const DOC_NAME = "cj-sync-state.json";
export const SNAPSHOT_PREFIX = "cj-sync-snapshot-";

export interface DriveFile {
  id: string;
  name?: string;
  createdTime?: string;
  modifiedTime?: string;
}

function classify(status: number, body: string): DriveError {
  if (status === 401) return new DriveError("auth", "access token rejected", status);
  if (status === 403 && /storageQuota|quotaExceeded/i.test(body)) {
    return new DriveError("quota", "drive is full", status);
  }
  if (status === 403 || status === 404) {
    return new DriveError("auth", "drive refused the request", status);
  }
  if (status >= 500) return new DriveError("network", "drive is unavailable", status);
  return new DriveError("unknown", `drive returned ${status}`, status);
}

export class DriveClient {
  private token: string;

  constructor(token: string) {
    this.token = token;
  }

  private async request(
    url: string,
    init: RequestInit = {},
    kind: "json" | "text" | "none" = "json"
  ): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new DriveError("network", "could not reach google drive");
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw classify(res.status, body);
    }
    if (kind === "none") return null;
    if (kind === "text") return res.text();
    return res.json();
  }

  async findDocFile(): Promise<DriveFile | null> {
    const params = new URLSearchParams({
      spaces: "appDataFolder",
      q: `name = '${DOC_NAME}' and trashed = false`,
      fields: "files(id,name,modifiedTime)",
      pageSize: "5",
    });
    const data = (await this.request(`${API}/files?${params}`)) as { files?: DriveFile[] };
    return data.files && data.files.length > 0 ? data.files[0] : null;
  }

  async readDoc(fileId: string): Promise<SyncDoc> {
    const text = (await this.request(`${API}/files/${fileId}?alt=media`, {}, "text")) as string;
    const parsed = JSON.parse(text) as Partial<SyncDoc>;
    if (!parsed || typeof parsed !== "object" || !parsed.entries) {
      throw new DriveError("unknown", "sync file is not readable");
    }
    return {
      v: 1,
      device: typeof parsed.device === "string" ? parsed.device : "unknown",
      writtenAt: typeof parsed.writtenAt === "string" ? parsed.writtenAt : new Date(0).toISOString(),
      entries: parsed.entries as EntryMap,
    };
  }

  private async createFile(name: string, body: string): Promise<string> {
    const meta = await this.request(`${API}/files`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, parents: ["appDataFolder"] }),
    });
    const id = (meta as DriveFile).id;
    await this.request(
      `${UPLOAD}/files/${id}?uploadType=media`,
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body },
      "none"
    );
    return id;
  }

  private async updateFile(fileId: string, body: string): Promise<void> {
    await this.request(
      `${UPLOAD}/files/${fileId}?uploadType=media`,
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body },
      "none"
    );
  }

  async writeDoc(doc: SyncDoc, fileId?: string): Promise<string> {
    const body = JSON.stringify(doc);
    if (fileId) {
      await this.updateFile(fileId, body);
      return fileId;
    }
    const existing = await this.findDocFile();
    if (existing) {
      await this.updateFile(existing.id, body);
      return existing.id;
    }
    return this.createFile(DOC_NAME, body);
  }

  async writeSnapshot(doc: SyncDoc, label: string): Promise<void> {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await this.createFile(`${SNAPSHOT_PREFIX}${stamp}-${label}.json`, JSON.stringify(doc));
    await this.pruneSnapshots(10);
  }

  async listSnapshots(): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      spaces: "appDataFolder",
      q: `name contains '${SNAPSHOT_PREFIX}' and trashed = false`,
      fields: "files(id,name,createdTime,modifiedTime)",
      orderBy: "name desc",
      pageSize: "20",
    });
    const data = (await this.request(`${API}/files?${params}`)) as { files?: DriveFile[] };
    return data.files ?? [];
  }

  async readSnapshot(fileId: string): Promise<SyncDoc> {
    return this.readDoc(fileId);
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.request(`${API}/files/${fileId}`, { method: "DELETE" }, "none");
  }

  private async pruneSnapshots(keep: number): Promise<void> {
    try {
      const files = await this.listSnapshots();
      for (const f of files.slice(keep)) await this.deleteFile(f.id);
    } catch {
      /* pruning is best effort */
    }
  }
}
