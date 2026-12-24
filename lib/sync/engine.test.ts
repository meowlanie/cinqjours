import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSyncStatus, resolveFirstConnect, startSync, stopSync } from "./engine";
import { readMeta, writeMeta } from "./meta";

const NOW = Date.now();
const LOCAL_NOTES = JSON.stringify({ bonjour: "salut" });
const REMOTE_DOC = {
  v: 1,
  device: "dev_other",
  writtenAt: new Date(NOW - 60_000).toISOString(),
  entries: {
    "ls:cj-notes": { v: JSON.stringify({ merci: "thanks" }), t: NOW - 60_000 },
    "ls:cj-topic-a": { v: "travel", t: NOW - 60_000 },
  },
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

async function until(check: () => boolean, ms = 2000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > ms) throw new Error("condition not reached");
    await new Promise((r) => setTimeout(r, 10));
  }
}

const writes: string[] = [];
const created: string[] = [];

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("/api/sync/status")) {
        return json({ configured: true, connected: true, email: "a@b.c" });
      }
      if (url.includes("/api/sync/token")) {
        return json({ accessToken: "token", expiresIn: 3600, email: "a@b.c" });
      }
      if (url.includes("/upload/drive/v3/files")) {
        writes.push(String(init?.body ?? ""));
        return new Response("", { status: 200 });
      }
      if (url.includes("name+contains") || url.includes("name%20contains") || url.includes("name contains")) {
        return json({ files: [] });
      }
      if (url.includes("/files?") && url.includes("appDataFolder")) {
        return json({ files: [{ id: "f1", name: "cj-sync-state.json" }] });
      }
      if (url.includes("/files/f1?alt=media")) {
        return new Response(JSON.stringify(REMOTE_DOC), { status: 200 });
      }
      if (method === "POST" && url.endsWith("/files")) {
        created.push(String(init?.body ?? ""));
        return json({ id: "new-file" });
      }
      return new Response(`unexpected ${method} ${url}`, { status: 500 });
    })
  );
}

describe("sync engine", () => {
  beforeEach(() => {
    window.localStorage.clear();
    writes.length = 0;
    created.length = 0;
    writeMeta({ device: "dev_me", base: {}, stamps: {} });
    window.localStorage.setItem("cj-notes", LOCAL_NOTES);
    window.localStorage.setItem("cj-only-here", "1");
    mockFetch();
  });

  afterEach(() => {
    stopSync();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("asks before merging when the drive already has progress", async () => {
    startSync();
    await until(() => getSyncStatus().phase === "firstConnect");
    const status = getSyncStatus();
    expect(status.firstConnect).toEqual({ localHasState: true, remoteCount: 2 });

    await resolveFirstConnect("merge");
    await until(() => getSyncStatus().phase === "connected");

    // Local progress survived, the remote-only topic arrived, and the local-only
    // key was not dropped by a merge.
    expect(window.localStorage.getItem("cj-notes")).toBe(LOCAL_NOTES);
    expect(window.localStorage.getItem("cj-topic-a")).toBe("travel");
    expect(window.localStorage.getItem("cj-only-here")).toBe("1");

    // A conflict was kept as a snapshot before the destructive merge.
    expect(created.some((body) => body.includes("pre-merge"))).toBe(true);
    // The merged document carries both sides.
    const docWrite = [...writes].reverse().find((body) => body.includes("cj-only-here"));
    expect(docWrite).toBeTruthy();
    const doc = JSON.parse(docWrite ?? "{}") as { entries?: Record<string, unknown> };
    expect(Object.keys(doc.entries ?? {}).sort()).toEqual(["ls:cj-notes", "ls:cj-only-here", "ls:cj-topic-a"]);
    expect(readMeta().lastSync).toBeTypeOf("number");
  });
});
