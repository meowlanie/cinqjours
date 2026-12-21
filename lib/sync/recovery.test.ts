import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSyncStatus, listOlderCopies, resolveFirstConnect, restoreOlderCopy, startSync, stopSync, syncNow } from "./engine";
import { writeMeta } from "./meta";

const NOW = Date.now();

interface Stored {
  id: string;
  name: string;
  createdTime: string;
  body: string;
}

let files: Stored[];
let nextId: number;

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

function mockDrive() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = String(input);
      const url = new URL(raw, "https://example.test");
      const method = init?.method ?? "GET";

      if (url.pathname === "/api/sync/status") {
        return json({ configured: true, connected: true, email: "a@b.c" });
      }
      if (url.pathname === "/api/sync/token") {
        return json({ accessToken: "token", expiresIn: 3600, email: "a@b.c" });
      }
      if (url.pathname === "/drive/v3/files" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { name: string };
        const file: Stored = {
          id: `nf${nextId++}`,
          name: body.name,
          createdTime: new Date(NOW + nextId * 1000).toISOString(),
          body: "",
        };
        files.push(file);
        return json({ id: file.id, name: file.name, createdTime: file.createdTime });
      }
      if (url.pathname.startsWith("/upload/drive/v3/files/")) {
        const id = url.pathname.split("/").pop() ?? "";
        const file = files.find((f) => f.id === id);
        if (!file) return new Response("missing", { status: 404 });
        file.body = String(init?.body ?? "");
        return new Response("", { status: 200 });
      }
      if (url.pathname === "/drive/v3/files" && method === "GET") {
        const q = url.searchParams.get("q") ?? "";
        if (q.includes("contains 'cj-sync-snapshot-'")) {
          return json({
            files: files
              .filter((f) => f.name.startsWith("cj-sync-snapshot-"))
              .sort((a, b) => b.name.localeCompare(a.name))
              .map((f) => ({ id: f.id, name: f.name, createdTime: f.createdTime, modifiedTime: f.createdTime })),
          });
        }
        return json({
          files: files
            .filter((f) => f.name === "cj-sync-state.json")
            .map((f) => ({ id: f.id, name: f.name, modifiedTime: f.createdTime })),
        });
      }
      if (url.pathname.startsWith("/drive/v3/files/") && method === "GET") {
        const id = url.pathname.split("/")[4] ?? "";
        const file = files.find((f) => f.id === id);
        if (!file) return new Response("missing", { status: 404 });
        return new Response(file.body, { status: 200 });
      }
      if (url.pathname.startsWith("/drive/v3/files/") && method === "DELETE") {
        const id = url.pathname.split("/").pop() ?? "";
        files = files.filter((f) => f.id !== id);
        return new Response("", { status: 204 });
      }
      return new Response(`unexpected ${method} ${raw}`, { status: 500 });
    })
  );
}

describe("sync recovery", () => {
  beforeEach(() => {
    window.localStorage.clear();
    files = [
      {
        id: "f1",
        name: "cj-sync-state.json",
        createdTime: new Date(NOW - 60_000).toISOString(),
        body: JSON.stringify({
          v: 1,
          device: "dev_other",
          writtenAt: new Date(NOW - 60_000).toISOString(),
          entries: {
            "ls:cj-lang": { v: "en", t: NOW - 60_000 },
          },
        }),
      },
    ];
    nextId = 1;
    window.localStorage.setItem("cj-vocab", JSON.stringify([{ word: "bonjour", def: "hello" }]));
    window.localStorage.setItem("cj-journal-entries", JSON.stringify([{ id: "j1", text: "ma journée", correction: { segments: [{ text: "ma journée", correction: "Ma journée." }] } }]));
    window.localStorage.setItem("cj-topic-speaking-none", JSON.stringify({ topic: "parle de toi" }));
    window.localStorage.setItem("cj-correction-summary-none", JSON.stringify({ segments: [{ text: "résumé", correction: "Résumé." }] }));
    window.localStorage.setItem("cj-correction-writing-none", JSON.stringify({ segments: [{ text: "texte", correction: "Texte." }] }));
    window.localStorage.setItem("cj-jour3-v2-none", JSON.stringify({ sourceText: "source", questions: [], answers: {}, checked: true }));
    window.localStorage.setItem("cj-correction-audio-v2-none", JSON.stringify({ segments: [{ text: "oral un", correction: "Oral un." }] }));
    window.localStorage.setItem("cj-correction-day5-none", JSON.stringify({ segments: [{ text: "oral cinq", correction: "Oral cinq." }] }));
    window.localStorage.setItem("cj-correction-journal-audio", JSON.stringify({ segments: [{ text: "journal oral", correction: "Journal oral." }] }));
    writeMeta({ device: "dev_me", base: {}, stamps: {} });
    mockDrive();
  });

  afterEach(() => {
    stopSync();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("keeps a recoverable copy before using the Drive copy and restores it", async () => {
    startSync();
    await until(() => getSyncStatus().phase === "firstConnect");

    await resolveFirstConnect("cloud");
    await until(() => getSyncStatus().phase === "connected");

    // Replacing the device with an older Drive copy removes local keys.
    expect(window.localStorage.getItem("cj-vocab")).toBeNull();
    expect(window.localStorage.getItem("cj-journal-entries")).toBeNull();

    const copies = await listOlderCopies();
    const replaced = copies.find((c) => c.kind === "replaced-by-drive");
    expect(replaced).toBeTruthy();
    expect(replaced!.summary).toEqual({ words: 1, notes: 0, journal: 1, exercises: 6, sources: 0 });

    const ok = await restoreOlderCopy(replaced!.id);
    expect(ok).toBe(true);
    expect(window.localStorage.getItem("cj-vocab")).toContain("bonjour");
    expect(window.localStorage.getItem("cj-journal-entries")).toContain("ma journée");
    expect(window.localStorage.getItem("cj-topic-speaking-none")).toContain("parle de toi");
    for (const key of [
      "cj-correction-summary-none",
      "cj-correction-writing-none",
      "cj-jour3-v2-none",
      "cj-correction-audio-v2-none",
      "cj-correction-day5-none",
      "cj-correction-journal-audio",
    ]) {
      expect(window.localStorage.getItem(key), key).not.toBeNull();
    }
    const doc = JSON.parse(files.find((f) => f.name === "cj-sync-state.json")!.body) as {
      entries: Record<string, { v?: string }>;
    };
    expect(doc.entries["ls:cj-vocab"].v).toContain("bonjour");
    expect(doc.entries["ls:cj-journal-entries"].v).toContain("ma journée");
    expect(doc.entries["ls:cj-correction-audio-v2-none"].v).toContain("Oral un");
    expect(doc.entries["ls:cj-correction-day5-none"].v).toContain("Oral cinq");
    expect(doc.entries["ls:cj-correction-journal-audio"].v).toContain("Journal oral");
  });


  it("hides and removes copies with no study content", async () => {
    files.push({
      id: "empty",
      name: "cj-sync-snapshot-2026-12-21T10-00-00-000Z-pre-merge.json",
      createdTime: new Date(NOW - 30_000).toISOString(),
      body: JSON.stringify({
        v: 1,
        device: "dev_other",
        writtenAt: new Date(NOW - 30_000).toISOString(),
        entries: { "ls:cj-lang": { v: "en", t: NOW - 30_000 } },
      }),
    });

    const copies = await listOlderCopies();

    expect(copies.find((c) => c.id === "empty")).toBeFalsy();
    expect(files.find((f) => f.id === "empty")).toBeFalsy();
  });

  it("does not save a snapshot when this device has no study content to keep", async () => {
    window.localStorage.clear();
    window.localStorage.setItem("cj-lang", "en");
    startSync();
    await until(() => getSyncStatus().phase === "firstConnect");

    await resolveFirstConnect("cloud");
    await until(() => getSyncStatus().phase === "connected");

    expect(files.some((f) => f.name.includes("-replaced-by-drive.json"))).toBe(false);
  });

  it("keeps a recoverable local copy before a remote delete removes an item", async () => {
    startSync();
    await until(() => getSyncStatus().phase === "firstConnect");
    await resolveFirstConnect("merge");
    await until(() => getSyncStatus().phase === "connected");

    const doc = files.find((f) => f.name === "cj-sync-state.json")!;
    const parsed = JSON.parse(doc.body) as { entries: Record<string, unknown> };
    parsed.entries["ls:cj-vocab"] = { t: Date.now() + 60_000, d: true };
    doc.body = JSON.stringify(parsed);

    await syncNow();
    expect(window.localStorage.getItem("cj-vocab")).toBeNull();

    const copies = await listOlderCopies();
    const beforeDelete = copies.find((c) => c.kind === "before-delete");
    expect(beforeDelete).toBeTruthy();
    const saved = files.find((f) => f.id === beforeDelete!.id)!;
    expect(saved.body).toContain("bonjour");
  });
});
