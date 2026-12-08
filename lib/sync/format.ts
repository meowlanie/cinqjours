// "Synced 2 minutes ago" in the active UI language. Uses the sync.* keys from
// locales/*.json so the four locales keep their own plural rules.

export type Translate = (key: string, fallback: string) => string;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function lastSyncedLabel(lastSync: number | undefined, t: Translate, now = Date.now()): string {
  if (!lastSync) return t("sync.notSynced", "Not synced yet");
  const ms = Math.max(0, now - lastSync);

  if (ms < MINUTE) return t("sync.lastSynced.justNow", "Synced just now");

  if (ms < HOUR) {
    const n = Math.max(1, Math.floor(ms / MINUTE));
    return n === 1
      ? t("sync.lastSynced.minutes.one", "Synced 1 minute ago")
      : t("sync.lastSynced.minutes.other", "Synced {n} minutes ago").replace("{n}", String(n));
  }

  if (ms < DAY) {
    const n = Math.max(1, Math.floor(ms / HOUR));
    return n === 1
      ? t("sync.lastSynced.hours.one", "Synced 1 hour ago")
      : t("sync.lastSynced.hours.other", "Synced {n} hours ago").replace("{n}", String(n));
  }

  if (ms < 2 * DAY) return t("sync.lastSynced.yesterday", "Synced yesterday");

  const n = Math.floor(ms / DAY);
  return t("sync.lastSynced.days.other", "Synced {n} days ago").replace("{n}", String(n));
}
