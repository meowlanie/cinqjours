import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Video } from "lucide-react";
import { copy } from "@/lib/publicCopy";
import { PublicFooter, PublicHeader, PublicSkipLink } from "@/components/PublicShell";

// Public home page. Server component with no client boundary, so every sentence
// below is in the HTML that a crawler reads with JavaScript turned off. The app
// itself lives at /app.
//
// Layout follows leo's public-page spec: parchment ground, hairline-separated
// sections, no language hue. The two font classes it uses (cj-formal, cj-mono)
// live in app/globals.css.

export const metadata: Metadata = {
  title: copy("home.meta.title", "Cinq jours: language learning in five days"),
  description: copy(
    "home.meta.description",
    "Turn a video or a text into a five-day language learning routine: corrections, exercises, speaking practice and a notebook. No account needed.",
  ),
  alternates: { canonical: "https://cinqjours.app/" },
  openGraph: {
    title: copy("home.meta.title", "Cinq jours: language learning in five days"),
    description: copy(
      "home.meta.description",
      "Turn a video or a text into a five-day language learning routine: corrections, exercises, speaking practice and a notebook. No account needed.",
    ),
    url: "https://cinqjours.app/",
    siteName: "Cinq jours",
    type: "website",
  },
};

// The four interface languages, as their own speakers write them. This is the
// single place on the public pages that hardcodes a language hue.
const PUBLIC_HUES = ["#04637B", "#145F23", "#1C4680", "#A52C0A"] as const;

const DAYS = ["comprehension", "pronunciation", "vocabulary", "writing", "speaking"] as const;

const mono = "cj-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]";
const displayH2 = "text-[26px] leading-[1.2] text-[var(--text)] sm:text-[30px]";
const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B08D57] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)]";
const primaryPill =
  "inline-flex min-h-[44px] items-center rounded-full bg-[var(--text)] px-6 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--text-strong)]";
const serif = { fontFamily: "'Georgia', serif" } as const;

export default function HomePage() {
  return (
    <>
      <PublicSkipLink />
      <PublicHeader />
      <main id="main" className="min-h-screen bg-[var(--paper)] text-[var(--text)]">
        <div className="mx-auto w-full max-w-[1040px] px-5 sm:px-8">
          {/* Hero: what it is, then the five days beside it on desktop. */}
          <div className="py-10 sm:py-16 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
            <section aria-labelledby="hero-title" className="lg:flex lg:flex-col">
              <h1
                id="hero-title"
                className="max-w-[15ch] text-[34px] leading-[1.1] text-[var(--text)] sm:text-[44px] lg:text-[52px]"
                style={serif}
              >
                {copy("home.h1", "Cinq jours")}
                <span className="sr-only">
                  {copy("home.h1.context", ": language learning in five days")}
                </span>
              </h1>
              <p className="mt-4 max-w-[46ch] text-[17px] leading-[1.6] text-[var(--text-muted)] sm:text-[18px]">
                {copy(
                  "home.hero.dek",
                  "Language learning in five days, from a video or a text you choose: comprehension, pronunciation, vocabulary and grammar, writing, and speaking. It is made for self-directed learners who prefer to learn from content they love rather than from textbooks.",
                )}
              </p>
              <div className="mt-7 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
                <Link href="/app" className={`${primaryPill} ${focusRing}`}>
                  {copy("home.cta.start", "Start your five days")}
                </Link>
              </div>
              <div className="lg:mt-auto">
                <div className="mt-7 flex h-[3px] w-full max-w-[180px]" aria-hidden="true">
                  {PUBLIC_HUES.map((hue) => (
                    <span key={hue} className="flex-1" style={{ backgroundColor: hue }} />
                  ))}
                </div>
                <p className="mt-3 text-[13px] text-[var(--text-muted)]">
                  {copy("home.languages", "Interface: English · Français · Deutsch · 中文")}
                </p>
              </div>
            </section>

            <section id="days" aria-labelledby="days-title" className="mt-10 scroll-mt-6 lg:mt-0">
              <p className={mono}>{copy("home.routine.eyebrow", "The routine")}</p>
              <h2 id="days-title" className={`mt-2 ${displayH2}`} style={serif}>
                {copy("home.routine.title", "Five days, one step at a time")}
              </h2>
              <ol className="mt-6">
                {DAYS.map((day, index) => (
                  <li
                    key={day}
                    className="grid grid-cols-[40px_1fr] gap-4 border-t border-[var(--border)] py-4 last:border-b"
                  >
                    <span aria-hidden="true" className={`${mono} pt-1`}>{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h3 className="text-[18px] leading-snug text-[var(--text)]" style={serif}>
                        {copy(`home.day.${day}.title`, "")}
                      </h3>
                      <p className="mt-1 text-[14px] leading-[1.5] text-[var(--text-muted)]">
                        {copy(`home.day.${day}.body`, "")}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          {/* What you can study from: the two inputs, side by side. */}
          <section
            aria-labelledby="sources-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <p className={mono}>{copy("home.sources.eyebrow", "What you can study from")}</p>
            <h2 id="sources-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.sources.title", "Bring a video, or a text")}
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border)] bg-white/60 p-5">
                <Video size={18} className="text-[var(--text-muted)]" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--text)]">
                  {copy("home.source.video.title", "A YouTube video")}
                </h3>
                <p className="mt-1 text-[14px] leading-[1.5] text-[var(--text-muted)]">
                  {copy("home.source.video.body", "")}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-white/60 p-5">
                <FileText size={18} className="text-[var(--text-muted)]" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--text)]">
                  {copy("home.source.text.title", "Your own text")}
                </h3>
                <p className="mt-1 text-[14px] leading-[1.5] text-[var(--text-muted)]">
                  {copy("home.source.text.body", "")}
                </p>
              </div>
            </div>
          </section>

          {/* Who it is for: exactly three learner types. */}
          <section
            aria-labelledby="who-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <p className={mono}>{copy("home.who.eyebrow", "Who it is for")}</p>
            <h2 id="who-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.who.title", "Three kinds of learner")}
            </h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-8">
              {(["1", "2", "3"] as const).map((n) => (
                <div
                  key={n}
                  className="border-t border-[var(--border)] pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:first:border-l-0 sm:first:pl-0"
                >
                  <p className="text-[17px] leading-snug text-[var(--text)]" style={serif}>
                    {copy(`home.who.${n}.title`, "")}
                  </p>
                  <p className="mt-1 text-[14px] leading-[1.5] text-[var(--text-muted)]">
                    {copy(`home.who.${n}.body`, "")}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Your work, and Drive. The section Google reads hardest, so prose. */}
          <section
            aria-labelledby="work-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <p className={mono}>{copy("home.work.eyebrow", "Your work")}</p>
            <h2 id="work-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.work.title", "Where your work lives")}
            </h2>
            <div className="mt-6 max-w-[68ch] space-y-6">
              <div>
                <h3 className="text-[15px] font-medium text-[var(--text)]">
                  {copy("home.work.device.title", "In this browser")}
                </h3>
                <p className="mt-1 text-[15px] leading-[1.6] text-[var(--text-muted)]">
                  {copy(
                    "home.work.device.body",
                    "Progress, notes, saved words, journal entries and recordings stay in this browser. A video link goes to our server when the extension is not there or cannot read the video, and your text leaves only when a feature needs it: a correction, an exercise, a translation or speaking feedback. Nothing of yours is kept on our servers.",
                  )}
                </p>
              </div>

              <div className="rounded-lg border border-[var(--border-muted)] bg-white/60 p-5 sm:p-6">
                <p className={mono}>{copy("home.work.optional", "Optional")}</p>
                <h3 className="mt-2 text-[15px] font-medium text-[var(--text)]">
                  {copy("home.work.drive.title", "If you connect Google Drive")}
                </h3>
                <p className="mt-1 text-[15px] leading-[1.6] text-[var(--text-muted)]">
                  {copy("home.work.drive.body", "")}
                </p>
              </div>

            </div>
          </section>

          {/* A policy claim, so its own heading: this is the list a reviewer scans
              for when checking what the app never does with your data. */}
          <section
            aria-labelledby="never-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <h2 id="never-title" className={displayH2} style={serif}>
              {copy("home.never.title", "What you will not find here")}
            </h2>
            <ul className="mt-6 max-w-[68ch] list-disc space-y-2 pl-5 text-[15px] leading-[1.6] text-[var(--text-muted)] marker:text-[var(--text-muted)]">
              <li>{copy("home.never.ads", "No ads.")}</li>
              <li>{copy("home.never.tracking", "")}</li>
              <li>{copy("home.never.selling", "")}</li>
            </ul>
          </section>

          {/* Questions: visible answers, never behind a click. */}
          <section aria-labelledby="faq-title" className="border-t border-[var(--border)] py-10 sm:py-14">
            <p className={mono}>{copy("home.faq.eyebrow", "Questions")}</p>
            <h2 id="faq-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.faq.title", "Before you start")}
            </h2>
            <div className="mt-6 max-w-[68ch] space-y-6">
              {(["1", "2", "3", "4"] as const).map((n) => (
                <div key={n}>
                  <h3 className="text-[15px] font-medium text-[var(--text)]">
                    {copy(`home.faq.${n}.q`, "")}
                  </h3>
                  <p className="mt-1 text-[15px] leading-[1.6] text-[var(--text-muted)]">
                    {copy(`home.faq.${n}.a`, "")}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Closing band: the single action, once, inverted. */}
          <section className="border-t border-[var(--border)] py-10 sm:py-14">
            <div className="rounded-2xl bg-[var(--text)] px-6 py-10 text-center sm:px-10 sm:py-14">
              <h2
                className="text-[26px] leading-[1.2] text-[var(--primary-text)] sm:text-[32px]"
                style={serif}
              >
                {copy("home.close.title", "Five days, one source.")}
              </h2>
              <p className="mx-auto mt-3 max-w-[56ch] text-[15px] leading-[1.6] text-[var(--primary-text)] opacity-80">
                {copy("home.close.line", "Pick something you would watch or read anyway. The routine does the rest.")}
              </p>
              <Link
                href="/app"
                className={`mt-6 inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary-text)] px-6 text-sm font-medium text-[var(--text)] transition hover:bg-[var(--paper)] ${focusRing}`}
              >
                {copy("home.close.cta", "Start your five days")}
              </Link>
            </div>
          </section>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
