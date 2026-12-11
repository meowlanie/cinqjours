import type { Metadata } from "next";
import { copy } from "@/lib/publicCopy";
import { PublicReadingPage, inlineLinkClass } from "@/components/PublicShell";

// Public page, English only, like the home page and the terms page: every
// sentence is in the HTML that a crawler reads with JavaScript turned off.
export const metadata: Metadata = {
  title: copy("privacy.meta.title", "Privacy at Cinq jours"),
  description: copy(
    "privacy.meta.description",
    "What Cinq jours keeps in your browser, what leaves your device, the Google user data the app uses if you connect Drive, and what it never does with your data.",
  ),
  alternates: { canonical: "/privacy" },
};

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 first:mt-0">
      <h2 className="text-xl leading-snug text-[var(--text)]" style={{ fontFamily: "Georgia, serif" }}>
        {title}
      </h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

function Block({
  title,
  body,
  foot,
}: {
  title: string;
  body: string;
  foot?: string;
}) {
  return (
    <div>
      <h3 className="font-medium text-[var(--text)]">{title}</h3>
      <p className="mt-1">{body}</p>
      {foot ? (
        <code className="cj-mono mt-2 block break-all text-[10px] text-[var(--text-muted)] sm:text-[11px]">
          {foot}
        </code>
      ) : null}
    </div>
  );
}

// The policy name stays a clickable link for a reader while the sentence around
// it is a single string, so the disclosure reads whole when the anchor is ignored.
function WithPolicyLink({ text }: { text: string }) {
  const phrase = "Google API Services User Data Policy";
  const at = text.indexOf(phrase);
  if (at === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a
        href="https://developers.google.com/terms/api-services-user-data-policy"
        target="_blank"
        rel="noreferrer"
        className={inlineLinkClass}
      >
        {phrase}
      </a>
      {text.slice(at + phrase.length)}
    </>
  );
}

export default function PrivacyPage() {
  return (
    <PublicReadingPage
      kicker={copy("privacy.updated", "Last updated: December 2026")}
      title={copy("privacy.title", "Privacy at Cinq jours")}
    >
      <p>
        {copy(
          "privacy.intro",
          "This page explains what Cinq jours keeps in your browser, what leaves your device, and the choices you have. If you connect Google Drive, it also states what Google user data the app uses, how it is used, and how you remove it."
        )}
      </p>

      <Section title={copy("privacy.controller.title", "Who is responsible for your data")}>
        <p>
          {copy(
            "privacy.controller.body",
            "Cinq jours is run by Melanie Sun, who decides what the app does with data and is the controller in the sense of the GDPR. The site is at cinqjours.app. There is no company behind it and no staff."
          )}
        </p>
      </Section>

      <Section id="what-stays-on-your-device" title={copy("privacy.device.title", "What stays on your device")}>
        <p>
          {copy(
            "privacy.device.body",
            "Your day progress, notebook notes, saved words, corrected texts, journal entries, imported texts and transcripts, voice recordings, and your language and level settings all stay in this browser first. Drive sync copies only your progress file."
          )}
        </p>
        <p>
          {copy(
            "privacy.device.storage",
            "Small items, like progress and notes, use your browser's local storage. Larger items, like imported texts and recordings, use IndexedDB, a browser storage area for larger files."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.leave.title", "What leaves your device")}>
        <p>
          {copy(
            "privacy.leave.intro",
            "Most of the app works offline. Content leaves your device only when you use one of the features below."
          )}
        </p>
        <div className="space-y-5">
          <Block
            title={copy("privacy.leave.ai.title", "AI corrections and feedback")}
            body={copy(
              "privacy.leave.ai.body",
              "When you ask for a correction, exercises, or speaking feedback, your text is sent through our server to an AI provider that prepares the reply."
            )}
          />
          <Block
            title={copy("privacy.leave.transcribe.title", "Speaking practice")}
            body={copy(
              "privacy.leave.transcribe.body",
              "When you record yourself, the audio goes to our server and on to the speech-to-text service that writes it down."
            )}
          />
          <Block
            title={copy("privacy.leave.grammar.title", "Grammar check")}
            body={copy(
              "privacy.leave.grammar.body",
              "A grammar check sends the sentence you are checking to LanguageTool, which returns suggestions."
            )}
          />
          <Block
            title={copy("privacy.leave.youtube.title", "YouTube import")}
            body={copy(
              "privacy.leave.youtube.body",
              "Pasting a YouTube link sends that link off your device, and in both cases your browser also asks YouTube for the video's title. With the extension, your signed-in tab reads the video's public subtitles and our server is not involved. Without it, or when it cannot read the video, the link and the language you are learning go to our server, which asks YouTube instead."
            )}
          />
          <Block
            title={copy("privacy.leave.dictionary.title", "Dictionary connection")}
            body={copy(
              "privacy.leave.dictionary.body",
              "If you connect a dictionary account (frdic, eudic, or godic), the words and notes you save are sent there."
            )}
          />
          <Block
            title={copy("privacy.leave.drive.title", "Google Drive sync")}
            body={copy(
              "privacy.leave.drive.body",
              "If you connect Drive, Google asks which permissions to give. Two confirm the account you signed in with and its email address, used only to show which account is connected; one gives the app a hidden folder of its own in your Drive. Your progress file is saved in that folder, the only part of your Drive the app can see. It holds your progress, notes, saved words, journal entries, settings and imported texts, and never your voice recordings. It is saved so you can pick up the same work on another device."
            )}
            foot={copy(
              "privacy.leave.drive.scope",
              "https://www.googleapis.com/auth/drive.appdata"
            )}
          />
        </div>
      </Section>

      <Section title={copy("privacy.providers.title", "Who handles data for us")}>
        <p>
          {copy(
            "privacy.providers.intro",
            "Cinq jours runs on a small number of services. Each one receives only what the feature you used needs."
          )}
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            {copy(
              "privacy.providers.deepseek",
              "DeepSeek prepares text corrections, translations, exercises and feedback."
            )}
          </li>
          <li>
            {copy(
              "privacy.providers.mistral",
              "Mistral AI turns your speaking recordings into text."
            )}
          </li>
          <li>
            {copy(
              "privacy.providers.languagetool",
              "LanguageTool returns grammar suggestions."
            )}
          </li>
          <li>
            {copy(
              "privacy.providers.vercel",
              "Vercel hosts the site and runs the server that passes your request on. Its logs record the request itself, not the content of your session."
            )}
          </li>
          <li>
            <WithPolicyLink
              text={copy(
                "privacy.providers.google",
                "Google provides Drive, and only if you connect it. Your progress file stays in your own Drive, and your browser reads it from there: it does not pass through our server, which only carries the sign-in. No one reads your progress file except where keeping the service secure or meeting the law requires it. Our use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements."
              )}
            />
          </li>
        </ul>
      </Section>

      <Section title={copy("privacy.transfers.title", "Where data is processed")}>
        <p>
          {copy(
            "privacy.transfers.body",
            "The services above are based in the European Union, the United States and China, so a request you start may be processed outside your country. Each one is chosen for the task and receives only the text it needs."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.retention.title", "How long things are kept")}>
        <p>
          {copy(
            "privacy.retention.body",
            "What you make stays in your browser until you clear it or change browser. Nothing of it is kept on a server of ours. The services above keep a request only as long as they need it to answer, under their own policies, except the speech-to-text service, which keeps audio for up to 30 days to check for abuse. Your progress file in Drive stays there until you remove Cinq jours from your Google account, and we keep no copy of it. The sign-in token in your browser expires six months after you connect, or as soon as you disconnect."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.control.title", "Your data, your control")}>
        <p>{copy("privacy.control.lead", "You can export your data, stop Drive sync, disconnect a dictionary, and remove your data from a device.")}</p>
        <div className="space-y-5">
          <Block
            title={copy("privacy.control.export.title", "Export and import")}
            body={copy(
              "privacy.control.export.body",
              "Settings has Export my data, which downloads a backup file. Import data restores a backup, and replaces what is on this device."
            )}
          />
          <Block
            title={copy("privacy.control.drive.title", "Disconnect Drive")}
            body={copy(
              "privacy.control.drive.body",
              "Disconnecting stops sync and removes the sign-in token from this browser. It deletes nothing. Your progress file and any pre-merge copies stay in your Drive, in a folder the Drive interface does not show. To delete them, remove Cinq jours from your Google account at myaccount.google.com/permissions. Google deletes an app's hidden folder when the app is removed from the account."
            )}
          />
          <Block
            title={copy("privacy.control.clear.title", "Remove everything from a device")}
            body={copy(
              "privacy.control.clear.body",
              "To remove your data from this device, clear this site's data in your browser. This removes the local copy, not the copy in your Drive."
            )}
          />
        </div>
      </Section>

      <Section title={copy("privacy.rights.title", "Your rights")}>
        <p>
          {copy(
            "privacy.rights.body",
            "If you are in the EU or the UK, you have the right to ask for a copy of anything held about you, to have it corrected or deleted, to object to how it is used, and to complain to a data protection authority in your country."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.not.title", "What we do not do")}>
        <ul className="list-disc space-y-1 pl-5">
          <li>{copy("privacy.not.ads", "No ads.")}</li>
          <li>{copy("privacy.not.tracking", "No analytics or tracking scripts.")}</li>
          <li>{copy("privacy.not.selling", "We do not sell your data or share it for advertising.")}</li>
          <li>
            {copy(
              "privacy.not.google",
              "We do not sell Google user data, share it with data brokers, or use it for advertising or to work out credit-worthiness."
            )}
          </li>
          <li>
            {copy(
              "privacy.not.ai",
              "No data from a Google API is used to develop, improve or train machine-learning or AI models."
            )}
          </li>
          <li>
            {copy(
              "privacy.not.ncii",
              "It does not create images, video or audio of people, and it does not use any Google API for generated intimate or sexual imagery."
            )}
          </li>
          <li>
            {copy(
              "privacy.not.cookies",
              "No third-party cookies, apart from the ones Google sets for the YouTube player when you open a video."
            )}
          </li>
        </ul>
      </Section>

      <Section title={copy("privacy.security.title", "Security")}>
        <p>
          {copy(
            "privacy.security.body",
            "The site is served over HTTPS, so Google user data travels encrypted. The keys for the AI services sit on our server and never reach your browser. The Drive sign-in token is kept in a cookie that the page cannot read, and the app's access to your Drive is limited to its own hidden folder. Google encrypts files in Drive at rest. There is no database behind Cinq jours and no copy of your progress file on our side, and nothing you type is stored in an account, so there is no account to break into."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.children.title", "Children")}>
        <p>
          {copy(
            "privacy.children.body",
            "Cinq jours is not directed at children. It is meant for learners old enough to manage their own browser data and, if they connect one, their own Google account."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.changes.title", "Changes to this page")}>
        <p>
          {copy(
            "privacy.changes.body",
            "This page changes when the app does. The date at the top is the last time it changed, and a change in how data is handled is noted in the release that makes it."
          )}
        </p>
      </Section>

      <Section title={copy("privacy.contact.title", "Questions")}>
        <p>
          {copy(
            "privacy.contact.body",
            "For questions about this page, open an issue on GitHub. Issues are public, so please do not include personal details."
          )}
        </p>
        <p>
          <a
            href="https://github.com/meowlanie/cinqjours/issues"
            target="_blank"
            rel="noreferrer"
            className={inlineLinkClass}
          >
            {copy("privacy.contact.link", "Open an issue on GitHub")}
          </a>
        </p>
      </Section>
    </PublicReadingPage>
  );
}
