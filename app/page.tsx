import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, FileText, Languages, Mic, PenLine, Video, Volume2 } from "lucide-react";
import { copy } from "@/lib/publicCopy";
import { EXTENSION_HANDOFF_KEY } from "@/lib/extensionHandoff";
import { PublicFooter, PublicHeader, PublicSkipLink } from "@/components/PublicShell";

// Public home page. Server component with no client boundary, so every sentence
// below is in the HTML that a crawler reads with JavaScript turned off. The app
// itself lives at /app.
//
// Layout follows leo's public-page spec: parchment ground, hairline-separated
// sections, the five days drawn as a route. The two font classes it uses
// (cj-formal, cj-mono) live in app/globals.css.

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

// The four interface languages, in the order the legend below lists them:
// English navy, French teal, German forest, Chinese vermillion. This is the
// single place on the public pages that hardcodes a language hue.
const PUBLIC_HUES = ["#1C4680", "#04637B", "#145F23", "#A52C0A"] as const;

const DAYS = ["comprehension", "pronunciation", "vocabulary", "writing", "speaking"] as const;

const DAY_ICONS = [BookOpen, Volume2, Languages, PenLine, Mic] as const;

// Teal is the only ink on the page, and the French hue the owner asked for.
// Public pages use literals because html[lang="en"] remaps the app's
// --background and --accent to navy and periwinkle.
const mono = "cj-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]";
const monoTeal = "cj-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#04637B]";
const displayH2 = "text-[26px] leading-[1.2] text-[var(--text)] sm:text-[30px]";

const focusOnPaper =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#262220] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)]";
const focusOnTeal =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4EEE0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#04637B]";

const heroPill = `inline-flex min-h-[44px] items-center rounded-full bg-[#04637B] px-6 text-sm font-medium text-[#F4EEE0] transition-colors duration-150 hover:bg-[#03566C] motion-reduce:transition-none ${focusOnPaper}`;
const closePill = `inline-flex min-h-[44px] items-center rounded-full bg-[#F4EEE0] px-6 text-sm font-medium text-[#04637B] transition-colors duration-150 hover:bg-white motion-reduce:transition-none ${focusOnTeal}`;

// An extension older than 1.0.7 still opens the bare origin to deliver a saved
// video, so this page catches that message before hydration, stores it, and goes
// to /app where the import can be applied. The bridge content script runs at
// document idle, after this parser-time listener exists, so no delivery is
// missed. Runs on the home page only.
const extensionHandoffScript = `
(function () {
  var key = ${JSON.stringify(EXTENSION_HANDOFF_KEY)};
  function forward(data) {
    if (!data || typeof data !== "object") return;
    if (data.type !== "cjq:import" && data.type !== "cjq:error") return;
    try { sessionStorage.setItem(key, JSON.stringify(data)); } catch (e) {}
    location.replace("/app");
  }
  window.addEventListener("message", function (event) { forward(event.data); });
})();
`;

const track = "bg-[rgba(4,99,123,0.28)]";
const bandRule = "bg-[rgba(4,99,123,0.25)]";

const serif = { fontFamily: "'Georgia', serif" } as const;

export default function HomePage() {
  // The legend carries its own label, "Languages:", so the label is emphasised
  // by splitting the one string on its first colon rather than by adding a
  // second key that could drift from the first.
  const languages = copy("home.languages", "Languages: English · Français · Deutsch · 中文");
  const colon = languages.indexOf(":");
  const languageLabel = colon > 0 ? languages.slice(0, colon + 1) : "";
  const languageNames = colon > 0 ? languages.slice(colon + 1) : languages;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: extensionHandoffScript }} />
      <PublicSkipLink />
      <PublicHeader />
      <main id="main" className="min-h-screen bg-[var(--paper)] text-[var(--text)]">
        <div className="mx-auto w-full max-w-[1040px] px-5 pb-10 pt-10 sm:px-8 sm:pb-16 sm:pt-16">
          {/* Hero: the name and the action on the left, the pitch on the right. */}
          <section aria-labelledby="hero-title">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,544px)] lg:items-start lg:gap-12">
              <div>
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
                <div className="mt-7 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
                  <Link href="/app" className={heroPill}>
                    {copy("home.cta.start", "Start your five days")}
                  </Link>
                </div>
              </div>
              <div>
                <p className="max-w-[46ch] text-[17px] leading-[1.6] text-[var(--text-muted)] sm:text-[18px] lg:mt-0 lg:max-w-[544px]">
                  {copy(
                    "home.hero.dek",
                    "Language learning in five days, from a video or a text you actually want to spend time with: comprehension, pronunciation, vocabulary and grammar, writing, and speaking, plus a journal and a notebook. It's built for people who'd rather learn from what they love than from a textbook.",
                  )}
                </p>

                {/* The four interface hues, exactly as wide as the legend under them.
                    max-w-full plus a wrapping legend keeps a long string from
                    pushing the page sideways at 360. */}
                <div className="mt-7 inline-block max-w-full">
                  <div className="flex h-[3px] w-full" aria-hidden="true">
                    {PUBLIC_HUES.map((hue) => (
                      <span key={hue} className="flex-1" style={{ backgroundColor: hue }} />
                    ))}
                  </div>
                  <p className="mt-3 break-keep text-[13px] leading-none text-[var(--text-muted)]">
                    {languageLabel ? (
                      <span className="font-bold">{languageLabel}</span>
                    ) : null}
                    {languageNames}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* The routine: five stations on one drawn track, then the journal panel. */}
          <section id="days" aria-labelledby="days-title" className="mt-10 scroll-mt-6 pb-10 sm:mt-14 sm:pb-14">
            <p className={monoTeal}>{copy("home.routine.eyebrow", "The routine")}</p>
            <h2 id="days-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.routine.title", "Five days, one step at a time")}
            </h2>
            {/* The track is a sibling of the list: an ol may only hold li. */}
            <div className="relative mt-6 sm:mt-8">
              <span
                aria-hidden="true"
                className={`absolute left-0 top-[15px] hidden h-[2px] lg:right-[calc(20%-35px)] lg:block ${track}`}
              />
              <ol className="lg:grid lg:grid-cols-5 lg:gap-6">
                {DAYS.map((day, index) => {
                  const Icon = DAY_ICONS[index];
                  return (
                    <li
                      key={day}
                      className="relative pb-7 pl-11 last:pb-0 lg:block lg:pb-0 lg:pl-0"
                    >
                      {index < DAYS.length - 1 ? (
                        <span
                          aria-hidden="true"
                          className={`absolute left-[15px] top-8 h-[calc(100%-32px)] w-[2px] lg:hidden ${bandRule}`}
                        />
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 z-[1] flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[#04637B] bg-[var(--paper)] text-[#04637B] lg:relative"
                      >
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <p
                        aria-hidden="true"
                        className={`${monoTeal} mt-2 leading-none lg:mt-4`}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </p>
                      <h3
                        className="mt-1 text-[18px] leading-[1.3] text-[var(--text)] lg:min-h-[47px]"
                        style={serif}
                      >
                        {copy(`home.day.${day}.title`, "")}
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--text-muted)] lg:text-[13px] lg:leading-[1.55]">
                        {copy(`home.day.${day}.body`, "")}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* The journal: a footnote under the route, not a sixth station.
                Label over title, sentence beside them, no box and no rule. */}
            <div className="mt-8 block lg:mt-11 lg:grid lg:grid-cols-[max-content_minmax(0,62ch)] lg:items-start lg:gap-x-12">
              <div>
                <p className={`${monoTeal} leading-none`}>{copy("home.routine.bonus", "Bonus")}</p>
                <h3 className="mt-2 text-[18px] leading-[1.3] text-[var(--text)]" style={serif}>
                  {copy("home.day.journal.title", "Journal")}
                </h3>
              </div>
              <p className="mt-2.5 text-[14px] leading-[1.6] text-[var(--text-muted)] lg:mt-0">
                {copy("home.day.journal.body", "")}
              </p>
            </div>
          </section>

          {/* What you can study from: the two inputs, side by side. */}
          <section
            aria-labelledby="sources-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <p className={monoTeal}>{copy("home.sources.eyebrow", "What you can study from")}</p>
            <h2 id="sources-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.sources.title", "Bring a video, or a text")}
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border)] border-t-[3px] border-t-[#04637B] bg-white/60 p-5 sm:p-6">
                <Video size={18} className="text-[#04637B]" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-medium text-[var(--text)]">
                  {copy("home.source.video.title", "A YouTube video")}
                </h3>
                <p className="mt-1 text-[14px] leading-[1.5] text-[var(--text-muted)]">
                  {copy("home.source.video.body", "")}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] border-t-[3px] border-t-[#04637B] bg-white/60 p-5 sm:p-6">
                <FileText size={18} className="text-[#04637B]" aria-hidden="true" />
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
                  <h3 className="text-[17px] leading-snug text-[var(--text)]" style={serif}>
                    {copy(`home.who.${n}.title`, "")}
                  </h3>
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

              <div className="rounded-lg border border-[var(--border)] border-t-[3px] border-t-[#04637B] bg-white/60 p-5 sm:p-6">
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
          <section
            aria-labelledby="faq-title"
            className="border-t border-[var(--border)] py-10 sm:py-14"
          >
            <p className={mono}>{copy("home.faq.eyebrow", "Questions")}</p>
            <h2 id="faq-title" className={`mt-2 ${displayH2}`} style={serif}>
              {copy("home.faq.title", "Before you start")}
            </h2>
            <div className="mt-6 max-w-[68ch] space-y-6">
              {(["1", "2", "3", "4", "5"] as const).map((n) => (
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
        </div>

        {/* Closing band: the page ends in the same teal the route is drawn with. */}
        <section className="bg-[#04637B] text-[#F4EEE0]">
          <div className="mx-auto w-full max-w-[1040px] px-5 py-12 sm:px-8 sm:py-16">
            <div className="lg:flex lg:items-end lg:justify-between lg:gap-16">
              <div>
                <h2
                  className="max-w-[20ch] text-[26px] leading-[1.15] text-[#F4EEE0] sm:text-[32px]"
                  style={serif}
                >
                  {copy("home.close.title", "Five days, one source.")}
                </h2>
                {/* Two lines by design: the break lives in the copy string, so each
                    language places it where its own sentence ends. */}
                <p className="mt-4 max-w-[42ch] whitespace-pre-line text-[15px] leading-[1.6] text-[rgba(244,238,224,0.90)]">
                  {copy("home.close.line", "Pick something you'd watch or read anyway.\nThe routine does the rest.")}
                </p>
              </div>
              <Link href="/app" className={`mt-7 lg:mt-0 ${closePill}`}>
                {copy("home.close.cta", "Start your five days")}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
