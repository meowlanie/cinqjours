"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Cloud, Loader2, RefreshCw } from "lucide-react";
import { useSettings } from "@/lib/settings";
import {
  disconnectSync,
  downloadOlderCopy,
  resolveFirstConnect,
  syncNow,
  useSyncStatus,
  type SyncErrorKind,
} from "@/lib/sync/engine";
import { lastSyncedLabel } from "@/lib/sync/format";
import { Field } from "@/components/LanguagePickers";

const DOT: Record<string, string> = {
  success: "#5C7A5A",
  busy: "#B08D57",
  offline: "#6b665e",
  error: "#B5432E",
};

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ background: color }}
    />
  );
}

function Meta({ children }: { children: React.ReactNode }) {
  return (
    <p className="cj-mono text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]" role="status" aria-live="polite">
      {children}
    </p>
  );
}

function Primary({
  children,
  onClick,
  busy,
  icon,
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
  icon?: "refresh" | "cloud";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={busy ? "true" : undefined}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--text)] shadow transition hover:bg-[var(--accent-hover)] ${busy ? "cursor-default opacity-60" : ""}`}
    >
      {busy ? (
        <Loader2 size={15} className="animate-spin" aria-hidden />
      ) : icon === "cloud" ? (
        <Cloud size={15} aria-hidden />
      ) : icon === "refresh" ? (
        <RefreshCw size={15} aria-hidden />
      ) : null}
      {children}
    </button>
  );
}

function PrimaryLink({
  children,
  href,
  icon,
}: {
  children: React.ReactNode;
  href: string;
  icon?: "refresh" | "cloud";
}) {
  return (
    <a
      href={href}
      className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--text)] shadow transition hover:bg-[var(--accent-hover)]"
    >
      {icon === "cloud" ? <Cloud size={15} aria-hidden /> : icon === "refresh" ? <RefreshCw size={15} aria-hidden /> : null}
      {children}
    </a>
  );
}

function Ghost({ children, onClick, busy }: { children: React.ReactNode; onClick: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={busy ? "true" : undefined}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full border border-[#26222033] py-2.5 text-sm font-medium text-[var(--text)] transition hover:bg-[#26222008] ${busy ? "cursor-default opacity-60" : ""}`}
    >
      {children}
    </button>
  );
}

function reasonFor(error: SyncErrorKind | undefined, t: (k: string, f: string) => string): string | null {
  switch (error) {
    case "noAccount":
      return t("sync.error.noAccount", "No Google account is signed in. Connect Google Drive and choose an account.");
    case "consentDenied":
      return t("sync.error.consentDenied", "Access was not allowed. Sync needs its hidden folder in your Google Drive.");
    case "accessRevoked":
      return t("sync.error.accessRevoked", "Access was removed or the sign-in expired. Reconnect Google Drive.");
    case "network":
      return t("sync.error.network", "Could not reach Google Drive. Check your connection and try again.");
    case "driveFull":
      return t("sync.error.driveFull", "Your Google Drive is full. Free up space, then try again.");
    case "unknown":
      return t("sync.error.unknown", "Something went wrong. Try again.");
    default:
      return null;
  }
}

export function SyncCard() {
  const { t } = useSettings();
  const status = useSyncStatus();
  const [choice, setChoice] = useState<"local" | "cloud" | "merge" | null>(null);
  const [openRecovery, setOpenRecovery] = useState(false);
  const [notice] = useState<"denied" | "unavailable" | null>(() => {
    if (typeof window === "undefined") return null;
    const result = new URLSearchParams(window.location.search).get("sync");
    return result === "denied" || result === "unavailable" ? result : null;
  });

  // Strip the OAuth result from the address bar once. No state is set here, so
  // the URL rewrite does not cascade renders.
  useEffect(() => {
    if (!notice) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("sync") !== notice) return;
    params.delete("sync");
    const qs = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [notice]);

  // One Escape closes the disclosure; SettingsModal's handler closes the modal
  // on the next press. stopImmediatePropagation keeps a single press from doing
  // both, because this listener is registered before the parent's effect.
  useEffect(() => {
    if (!openRecovery) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenRecovery(false);
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openRecovery]);

  if (status.phase === "disabled") return null;

  const connecting = status.phase === "syncing";
  const lastSync = status.lastSync;
  const syncedLabel = lastSyncedLabel(lastSync, t);

  const meta =
    status.phase === "syncing"
      ? t("sync.syncing", "Syncing…")
      : status.phase === "offline"
        ? `${t("sync.offline", "Offline. Will sync when you are back online.")} · ${syncedLabel}`
        : syncedLabel;

  if (status.phase === "firstConnect") {
    const fc = status.firstConnect;
    const localEmpty = fc ? !fc.localHasState : false;
    const recommended = localEmpty ? "cloud" : "merge";
    const selected: "local" | "cloud" | "merge" = choice ?? recommended;
    const rows: Array<{ id: "local" | "cloud" | "merge"; title: string; note: string; disabled?: boolean }> = [
      {
        id: "local",
        title: t("sync.firstConnect.keep", "Keep this device"),
        note: t("sync.firstConnect.keepNote", "Replaces the Google Drive copy with this device's progress."),
        disabled: localEmpty,
      },
      {
        id: "cloud",
        title: t("sync.firstConnect.useCloud", "Use the Drive copy"),
        note: t("sync.firstConnect.useCloudNote", "Replaces this device's progress with the Google Drive copy."),
      },
      {
        id: "merge",
        title: t("sync.firstConnect.merge", "Merge both"),
        note: t("sync.firstConnect.mergeNote", "Keeps both. Where they differ, the newest version is kept."),
        disabled: localEmpty,
      },
    ];

    return (
      <Field label={t("sync.title", "Google Drive sync")}>
        <div className="rounded-lg border border-[var(--border-strong)] bg-white/60 p-4">
          <p className="text-[13px] leading-snug text-[var(--text)]">
            {t("sync.firstConnect.title", "Progress found in your Google Drive")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
            {t(
              "sync.firstConnect.body",
              "This Google Drive already has saved progress. Choose what to do with the two copies. Any copy that is replaced is saved in your Google Drive so you can recover it."
            )}
          </p>
          <div className="mt-3 space-y-2" role="radiogroup" aria-label={t("sync.firstConnect.title", "Progress found in your Google Drive")}>
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={selected === row.id}
                disabled={row.disabled}
                onClick={() => setChoice(row.id)}
                className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition ${
                  selected === row.id
                    ? "border-[#B08D5755] bg-[#B08D5714]"
                    : "border-[var(--border-strong)] hover:bg-[#26222005]"
                } ${row.disabled ? "cursor-not-allowed opacity-40" : ""}`}
              >
                <span
                  aria-hidden
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border ${selected === row.id ? "border-[#B08D57] bg-[#B08D57]" : "border-[#26222044]"}`}
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-[var(--text)]">{row.title}</span>
                    {row.id === recommended ? (
                      <span className="rounded-full border border-[#B08D5744] bg-[#B08D5714] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#7a5f30]">
                        {t("sync.firstConnect.recommended", "Recommended")}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-muted)]">{row.note}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Primary busy={connecting} onClick={() => void resolveFirstConnect(selected)}>
              {connecting ? t("sync.syncing", "Syncing…") : t("sync.firstConnect.continue", "Continue")}
            </Primary>
          </div>
        </div>
      </Field>
    );
  }

  if (status.phase === "disconnected") {
    return (
      <Field label={t("sync.title", "Google Drive sync")}>
        <div className="rounded-lg border border-[var(--border-strong)] bg-white/60 p-4">
          <p className="text-[13px] leading-snug text-[var(--text)]">
            {t("sync.promise", "Keep the same progress on your other devices.")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <PrimaryLink href="/api/sync/connect" icon="cloud">
              {t("sync.connect", "Connect Google Drive")}
            </PrimaryLink>
          </div>
          {notice ? (
            <p className="mt-2 text-xs leading-relaxed text-[#B5432E]">
              {notice === "denied"
                ? t("sync.error.consentDenied", "Access was not allowed. Sync needs its hidden folder in your Google Drive.")
                : t("sync.error.network", "Could not reach Google Drive. Check your connection and try again.")}
            </p>
          ) : null}
        </div>
      </Field>
    );
  }

  const dot =
    status.phase === "error"
      ? DOT.error
      : status.phase === "offline"
        ? DOT.offline
        : status.phase === "syncing"
          ? DOT.busy
          : status.conflicts > 0
            ? DOT.busy
            : DOT.success;

  const reason = reasonFor(status.error, t);
  const reconnect = Boolean(status.needsReconnect);
  const [emailLocal, emailDomain] = (status.account ?? "").split("@");

  return (
    <Field label={t("sync.title", "Google Drive sync")}>
      <div className="rounded-lg border border-[var(--border-strong)] bg-white/60 p-4" aria-busy={status.phase === "syncing"}>
        {status.account ? (
          <>
            <p className="cj-mono text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {t("sync.account", "Google account")}
            </p>
            <p
              className="line-clamp-2 text-[13px] leading-snug text-[var(--text)]"
              style={{ overflowWrap: "anywhere" }}
              title={status.account}
            >
              {emailLocal}
              {emailDomain ? (
                <>
                  <wbr />@{emailDomain}
                </>
              ) : null}
            </p>
          </>
        ) : (
          <p className="text-[13px] leading-snug text-[var(--text)]">{t("sync.connected", "Connected")}</p>
        )}
        <div className="mt-1 flex items-start gap-2">
          <Dot color={dot} />
          <Meta>{meta}</Meta>
        </div>
        {reason && status.phase === "error" ? (
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{reason}</p>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2">
          {reconnect ? (
            <PrimaryLink href="/api/sync/connect" icon="refresh">
              {t("sync.reconnect", "Reconnect")}
            </PrimaryLink>
          ) : (
            <Primary busy={status.phase === "syncing"} icon="refresh" onClick={() => void syncNow()}>
              {status.phase === "syncing"
                ? t("sync.syncing", "Syncing…")
                : status.phase === "error"
                  ? t("sync.retry", "Retry")
                  : t("sync.syncNow", "Sync now")}
            </Primary>
          )}
          <Ghost busy={status.phase === "syncing"} onClick={() => void disconnectSync()}>
            {t("sync.disconnect", "Disconnect")}
          </Ghost>
        </div>

        {status.conflicts > 0 ? (
          <div className="mt-3 rounded-lg border border-[#B08D5744] bg-[#B08D5714] p-3">
            <p className="text-xs leading-relaxed text-[var(--text)]">
              {status.conflicts === 1
                ? t("sync.conflict.one", "1 item changed on both devices. The newest version was kept.")
                : t("sync.conflict.many", "{n} items changed on both devices. The newest version of each was kept.").replace(
                    "{n}",
                    String(status.conflicts)
                  )}
            </p>
            <button
              type="button"
              onClick={() => setOpenRecovery((v) => !v)}
              aria-expanded={openRecovery}
              aria-controls="sync-recovery"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[var(--text)] underline decoration-[#B08D57] underline-offset-2"
            >
              {t("sync.recovery.toggle", "What happened")}
              <ChevronDown size={12} aria-hidden className={openRecovery ? "rotate-180" : ""} />
            </button>
            {openRecovery ? (
              <div id="sync-recovery" className="mt-1 space-y-1 text-xs leading-relaxed text-[var(--text-muted)]">
                <p>
                  {t(
                    "sync.recovery.note",
                    "A copy from before this sync is saved in your Google Drive. You can download it as a backup file."
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => void downloadOlderCopy()}
                  className="font-medium text-[var(--text)] underline decoration-[#B08D57] underline-offset-2"
                >
                  {t("sync.recovery.download", "Download the older copy")}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 border-t border-[var(--border)] pt-2">
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {t(
              "sync.privacy",
              "Your progress is stored in your own Google Drive. We do not keep a copy on our servers."
            )}{" "}
            <Link
              href="/privacy"
              className="underline decoration-[var(--border-strong)] underline-offset-2 transition hover:decoration-[var(--text)]"
            >
              {t("privacy.link.sync", "What sync stores")}
            </Link>
          </p>
        </div>
      </div>
    </Field>
  );
}
