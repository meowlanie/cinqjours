import type { Metadata } from "next";
import Link from "next/link";
import { copy } from "@/lib/publicCopy";
import { PublicReadingPage, inlineLinkClass } from "@/components/PublicShell";

export const metadata: Metadata = {
  title: copy("terms.meta.title", "Terms of use: Cinq jours"),
  description: copy(
    "terms.meta.description",
    "The short terms for using Cinq jours, a personal language-learning project.",
  ),
  alternates: { canonical: "/terms" },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="text-xl leading-snug text-[var(--text)]" style={{ fontFamily: "Georgia, serif" }}>
        {title}
      </h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

export default function TermsPage() {
  return (
    <PublicReadingPage
      kicker={copy("terms.updated", "Last updated: December 2026")}
      title={copy("terms.title", "Terms of use")}
    >
      <p>{copy("terms.intro", "")}</p>

      <Section title={copy("terms.service.title", "What Cinq jours is")}>
        <p>{copy("terms.service.body", "")}</p>
      </Section>

      <Section title={copy("terms.personal.title", "Who runs it")}>
        <p>{copy("terms.personal.body", "")}</p>
      </Section>

      <Section title={copy("terms.noWarranty.title", "No warranty")}>
        <p>{copy("terms.noWarranty.body", "")}</p>
      </Section>

      <Section title={copy("terms.thirdParty.title", "Other services")}>
        <p>{copy("terms.thirdParty.body", "")}</p>
        <p>{copy("terms.thirdParty.affiliation", "")}</p>
      </Section>

      <Section title={copy("terms.limit.title", "Limits")}>
        <p>{copy("terms.limit.body", "")}</p>
      </Section>

      <Section title={copy("terms.ai.title", "What it does not make")}>
        <p>{copy("terms.ai.body", "")}</p>
        <p>{copy("terms.media.body", "")}</p>
      </Section>

      <Section title={copy("terms.data.title", "Your data")}>
        <p>
          {copy("terms.data.body", "")}{" "}
          <Link href="/privacy" className={inlineLinkClass}>
            {copy("terms.data.link", "Read the privacy policy")}
          </Link>
        </p>
      </Section>

      <Section title={copy("terms.use.title", "Using it fairly")}>
        <p>{copy("terms.use.body", "")}</p>
        <p>{copy("terms.use.limits", "")}</p>
      </Section>

      <Section title={copy("terms.changes.title", "Changes")}>
        <p>{copy("terms.changes.body", "")}</p>
      </Section>

      <Section title={copy("terms.contact.title", "Questions")}>
        <p>{copy("terms.contact.body", "")}</p>
        <p>
          <a
            href="https://github.com/meowlanie/cinqjours/issues"
            target="_blank"
            rel="noreferrer"
            className={inlineLinkClass}
          >
            {copy("terms.contact.link", "Open an issue on GitHub")}
          </a>
        </p>
      </Section>
    </PublicReadingPage>
  );
}
