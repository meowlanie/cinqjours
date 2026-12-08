"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { t } from "@/lib/settings";
import type { LangCode } from "@/lib/languages";

const UI_LOCALES: LangCode[] = ["en", "fr", "de", "zh"];

function storedLocale(): LangCode {
  try {
    const v = window.localStorage.getItem("cj-lang");
    if (v && (UI_LOCALES as string[]).includes(v)) return v as LangCode;
  } catch {
    /* storage blocked: keep English */
  }
  return "en";
}

// The page is read-only: no external store to subscribe to. The client snapshot
// is read from localStorage so the first client render already has the right
// language; the server snapshot stays English.
const noSubscribe = () => () => {};
const serverLocale = () => "en" as LangCode;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="cj-privacy-display text-xl leading-snug text-[var(--text)]">{title}</h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

function Block({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h3 className="font-medium text-[var(--text)]">{title}</h3>
      <p className="mt-1">{body}</p>
    </div>
  );
}

export default function PrivacyPage() {
  const locale = useSyncExternalStore(noSubscribe, storedLocale, serverLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const tr = (key: string, fallback: string) => t(key, fallback, locale);

  return (
    <main className="min-h-screen bg-[var(--paper)]">
      <style>{`
        .cj-privacy { font-family: var(--font-inter), sans-serif; }
        .cj-privacy-display { font-family: 'Georgia', serif; }
        .cj-privacy-mono { font-family: var(--font-mono), monospace; }
      `}</style>
      <div className="mx-auto w-full max-w-[640px] px-5 py-10 sm:px-8 sm:py-14 md:my-10 md:rounded-2xl md:p-9 md:shadow-[inset_0_0_0_1px_var(--border)]">
        <div className="cj-privacy max-w-[68ch]">
          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-1.5 text-[13px] text-[var(--text-muted)] transition hover:text-[var(--text)]"
          >
            <ArrowLeft size={16} aria-hidden />
            {tr("privacy.back", "Back to Cinq jours")}
          </Link>

          <h1 className="cj-privacy-display mt-5 text-[32px] leading-tight text-[var(--text)] sm:text-[38px]">
            {tr("privacy.title", "Privacy at Cinq jours")}
          </h1>
          <p className="cj-privacy-mono mt-2 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            {tr("privacy.updated", "Last updated: December 2026")}
          </p>

          <div className="mt-8 space-y-4 text-[15px] leading-[1.6] text-[var(--text)]">
            <p>
              {tr(
                "privacy.intro",
                "This page explains what Cinq jours keeps in your browser, what leaves your device, and the choices you have."
              )}
            </p>
            <p>
              {tr(
                "privacy.who",
                "Cinq jours is a personal project by Melanie Sun. It has no user accounts, and your learning data is not stored on our servers, unless the optional shared library is switched on for this copy of the app."
              )}
            </p>

            <Section title={tr("privacy.device.title", "What stays on your device")}>
              <p>
                {tr(
                  "privacy.device.body",
                  "Your day progress, notebook notes, saved words, corrected texts, journal entries, imported texts and transcripts, voice recordings, and your language and level settings all stay in this browser first."
                )}
              </p>
              <p>
                {tr(
                  "privacy.device.storage",
                  "Small items, like progress and notes, use your browser's local storage. Larger items, like imported texts and recordings, use IndexedDB, a browser storage area for larger files."
                )}
              </p>
            </Section>

            <Section title={tr("privacy.leave.title", "What leaves your device")}>
              <p>
                {tr(
                  "privacy.leave.intro",
                  "Most of the app works offline. Content leaves your device only when you use one of the features below."
                )}
              </p>
              <div className="space-y-5">
                <Block
                  title={tr("privacy.leave.ai.title", "AI corrections and feedback")}
                  body={tr(
                    "privacy.leave.ai.body",
                    "When you ask for a correction, exercises, or speaking feedback, your text is sent through our server to an AI provider that prepares the reply. The access key stays on our server."
                  )}
                />
                <Block
                  title={tr("privacy.leave.youtube.title", "YouTube import")}
                  body={tr(
                    "privacy.leave.youtube.body",
                    "When you paste a YouTube link, our server fetches that video's public subtitles and uses them to build your exercises."
                  )}
                />
                <Block
                  title={tr("privacy.leave.dictionary.title", "Dictionary connection")}
                  body={tr(
                    "privacy.leave.dictionary.body",
                    "If you connect a dictionary account (frdic, eudic, or godic), the words and notes you save are sent there. It is off until you connect it, and you can disconnect at any time."
                  )}
                />
                <Block
                  title={tr("privacy.leave.drive.title", "Google Drive sync")}
                  body={tr(
                    "privacy.leave.drive.body",
                    "If you connect Drive, your progress file is saved in a hidden app folder in your Drive. The app can access only that folder, not your other files. The sign-in token is kept in a secure cookie, not in the page. Sync is off until you connect it."
                  )}
                />
              </div>
            </Section>

            <Section title={tr("privacy.not.title", "What we do not do")}>
              <ul className="list-disc space-y-1 pl-5">
                <li>{tr("privacy.not.ads", "No ads.")}</li>
                <li>{tr("privacy.not.tracking", "No analytics or tracking scripts.")}</li>
                <li>{tr("privacy.not.selling", "We do not sell your data or share it for advertising.")}</li>
                <li>
                  {tr(
                    "privacy.not.cookies",
                    "No third-party cookies, apart from the ones Google sets when you connect Drive."
                  )}
                </li>
              </ul>
            </Section>

            <Section title={tr("privacy.control.title", "Your data, your control")}>
              <div className="space-y-5">
                <Block
                  title={tr("privacy.control.export.title", "Export and import")}
                  body={tr(
                    "privacy.control.export.body",
                    "Settings has Export my data, which downloads a backup file. Import data restores a backup, and replaces what is on this device."
                  )}
                />
                <Block
                  title={tr("privacy.control.drive.title", "Disconnect Drive")}
                  body={tr(
                    "privacy.control.drive.body",
                    "Disconnecting stops sync and signs you out of Google. It deletes nothing. Your progress file and any pre-merge copies stay in your Drive."
                  )}
                />
                <Block
                  title={tr("privacy.control.clear.title", "Remove everything from a device")}
                  body={tr(
                    "privacy.control.clear.body",
                    "To remove your data from this device, clear this site's data in your browser. This removes the local copy, not the copy in your Drive."
                  )}
                />
              </div>
            </Section>

            <Section title={tr("privacy.contact.title", "Questions")}>
              <p>
                {tr(
                  "privacy.contact.body",
                  "For questions about this page, open an issue on GitHub. Issues are public, so please do not include personal details."
                )}
              </p>
              <p>
                <a
                  href="https://github.com/meowlanie/cinqjours/issues"
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-[var(--accent-border)] underline-offset-2 hover:decoration-[var(--text)]"
                >
                  {tr("privacy.contact.link", "Open an issue on GitHub")}
                </a>
              </p>
            </Section>
          </div>
        </div>
      </div>
    </main>
  );
}
