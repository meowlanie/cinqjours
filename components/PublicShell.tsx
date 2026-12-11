import Link from "next/link";
import { Logo } from "@/components/Logo";
import { copy } from "@/lib/publicCopy";

// Shared chrome for the public pages (home, privacy, terms). Plain presentational
// components on purpose: no hooks and no browser APIs, so they render inside a
// server component and inside the client privacy page alike.
//
// Public routes are a parchment-and-hairline document variant of the app: no
// language hue, no shell, no sidebar. Never use var(--background) or var(--accent)
// here, because html[lang="en"] maps those to navy and periwinkle for the app.

const wordmarkClass = "cj-formal text-xl leading-none text-[var(--text)]";
export const inlineLinkClass =
  "underline decoration-[#B08D5744] underline-offset-2 hover:decoration-[#B08D57]";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#262220] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)]";

export function PublicSkipLink() {
  return (
    <a
      href="#main"
      className={`sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[var(--text)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--primary-text)] ${focusRing}`}
    >
      {copy("public.skip", "Skip to content")}
    </a>
  );
}

export function PublicHeader() {
  return (
    <header className="border-b border-[var(--border)] bg-[var(--paper)]">
      <div className="mx-auto flex min-h-14 w-full max-w-[1040px] items-center px-5 sm:min-h-[72px] sm:px-8">
        <Link href="/" className={`inline-flex items-center gap-2.5 sm:gap-3 ${focusRing}`}>
          <Logo size={28} alt="" />
          <span className="flex flex-col justify-center sm:flex-row sm:items-center">
            <span className={wordmarkClass}>{copy("home.wordmark", "Cinq jours")}</span>
            <span className="mt-1 text-[13px] leading-none text-[var(--text-muted)] sm:ml-7 sm:mt-0">
              {copy("home.tagline", "A five-day language learning routine")}
            </span>
          </span>
        </Link>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--paper)]">
      <div className="mx-auto w-full max-w-[1040px] px-5 py-10 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <span className="cj-formal text-lg leading-none text-[var(--text)]">
            {copy("home.wordmark", "Cinq jours")}
          </span>
          <p className="max-w-[46ch] text-[13px] text-[var(--text-muted)]">
            {copy("footer.note", "Cinq jours is a personal project by Melanie Sun.")}
          </p>
        </div>
        <nav
          aria-label={copy("footer.nav.a11y", "Legal and contact")}
          className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[var(--text-muted)]"
        >
          <Link href="/privacy" className={`inline-flex min-h-9 items-center underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--text)] ${focusRing}`}>
            {copy("footer.privacy", "Privacy policy")}
          </Link>
          <Link href="/terms" className={`inline-flex min-h-9 items-center underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--text)] ${focusRing}`}>
            {copy("footer.terms", "Terms of use")}
          </Link>
          <a
            href="https://github.com/meowlanie/cinqjours/issues"
            target="_blank"
            rel="noreferrer"
            className={`inline-flex min-h-9 items-center underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--text)] ${focusRing}`}
          >
            {copy("footer.issues", "Report a problem")}
          </a>
        </nav>
      </div>
    </footer>
  );
}

/** A reading page: legal copy at a comfortable measure inside the parchment. */
export function PublicReadingPage({
  kicker,
  title,
  children,
}: {
  kicker?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <PublicSkipLink />
      <PublicHeader />
      <main id="main" className="min-h-screen bg-[var(--paper)] md:py-10">
        <div className="mx-auto w-full max-w-[640px] px-5 py-10 sm:px-8 sm:py-14 md:rounded-2xl md:p-9 md:shadow-[inset_0_0_0_1px_var(--border)]">
          <Link
            href="/"
            className={`inline-flex min-h-9 items-center gap-1.5 text-[13px] text-[var(--text-muted)] transition hover:text-[var(--text)] ${focusRing}`}
          >
            <span aria-hidden="true">←</span>
            {copy("public.back", "Back to home")}
          </Link>
          {kicker ? (
            <p className="cj-mono mt-6 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {kicker}
            </p>
          ) : null}
          <h1
            className="mt-2 text-[32px] leading-tight text-[var(--text)] sm:text-[38px]"
            style={{ fontFamily: "'Georgia', serif" }}
          >
            {title}
          </h1>
          <div className="mt-8 max-w-[68ch] space-y-4 text-[15px] leading-[1.6] text-[var(--text)]">
            {children}
          </div>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
