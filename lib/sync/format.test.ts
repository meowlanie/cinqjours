import { describe, expect, it } from "vitest";
import { lastSyncedLabel } from "./format";

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const t = (key: string, fallback: string) => `${key}|${fallback}`;

describe("lastSyncedLabel", () => {
  it("uses the not-synced string before the first sync", () => {
    expect(lastSyncedLabel(undefined, t)).toContain("sync.notSynced");
  });

  it("uses just-now under a minute", () => {
    expect(lastSyncedLabel(NOW - 30_000, t, NOW)).toContain("sync.lastSynced.justNow");
  });

  it("uses the singular minute and hour forms", () => {
    expect(lastSyncedLabel(NOW - 61_000, t, NOW)).toContain("sync.lastSynced.minutes.one");
    expect(lastSyncedLabel(NOW - 61 * 60_000, t, NOW)).toContain("sync.lastSynced.hours.one");
    expect(lastSyncedLabel(NOW - 26 * HOUR, t, NOW)).toContain("sync.lastSynced.yesterday");
  });

  it("fills the count into the plural forms", () => {
    expect(lastSyncedLabel(NOW - 5 * 60_000, t, NOW)).toContain("|Synced 5 minutes ago");
    expect(lastSyncedLabel(NOW - 3 * HOUR, t, NOW)).toContain("|Synced 3 hours ago");
    expect(lastSyncedLabel(NOW - 4 * DAY, t, NOW)).toContain("|Synced 4 days ago");
  });

  it("says yesterday only in the second day", () => {
    expect(lastSyncedLabel(NOW - 30 * HOUR, t, NOW)).toContain("sync.lastSynced.yesterday");
    expect(lastSyncedLabel(NOW - 3 * DAY, t, NOW)).not.toContain("sync.lastSynced.yesterday");
  });
});
