"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useSettings } from "@/lib/settings";
import {
  UI_LANGUAGES,
  TARGET_LANGUAGES,
  TRANSLATION_LANGUAGES,
  LEVELS,
  type LangCode,
  type Level,
} from "@/lib/languages";

type TFn = (key: string, fallback: string) => string;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
      {children}
    </div>
  );
}

function LangSelect({
  value,
  onChange,
  options,
  t,
}: {
  value: LangCode;
  onChange: (l: LangCode) => void;
  options: LangCode[];
  t: TFn;
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          aria-current={value === o ? "true" : undefined}
          className={`flex h-9 flex-1 items-center justify-center rounded-full border text-sm font-medium leading-none transition ${
            value === o
              ? "border-[#B08D57] bg-[#B08D5726] text-[var(--text)]"
              : "border-[var(--border-strong)] text-[var(--text-muted)] hover:border-[#B08D5788] hover:text-[var(--text)]"
          }`}
        >
          {t(`lang.${o}`, o)}
        </button>
      ))}
    </div>
  );
}

export function OnboardingModal() {
  const { onboarded, completeOnboarding, t } = useSettings();
  const [ui, setUi] = useState<LangCode>("en");
  const [target, setTarget] = useState<LangCode>("en");
  const [trans, setTrans] = useState<LangCode>("en");
  const [level, setLevel] = useState<Level>("advanced");
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);

  if (!mounted) return null;
  if (onboarded) return null;

  const tp: TFn = (key, fallback) => t(key, fallback, ui);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--scrim-strong)] p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--primary-text)] p-6 shadow-2xl">
        <h2 className="cj-display text-2xl text-[var(--text)]">{tp("onboarding.title", "Welcome to Cinq jours")}</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{tp("onboarding.subtitle", "A five-day language learning routine that turns your favourite content into a structured curriculum.")}</p>

        <div className="mt-5 space-y-4">
          <Field label={tp("onboarding.ui", "Langue de l'interface")}>
            <LangSelect value={ui} onChange={setUi} options={UI_LANGUAGES} t={tp} />
          </Field>
          <Field label={tp("onboarding.target", "Langue à apprendre")}>
            <LangSelect value={target} onChange={setTarget} options={TARGET_LANGUAGES} t={tp} />
          </Field>
          <Field label={tp("onboarding.translation", "Langue de traduction")}>
            <LangSelect value={trans} onChange={setTrans} options={TRANSLATION_LANGUAGES} t={tp} />
          </Field>
          <Field label={tp("onboarding.level", "Niveau")}>
            <div className="flex h-9 items-stretch gap-0.5 rounded-full border border-[var(--border-strong)] px-1">
              {LEVELS.map((lv) => (
                <button
                  key={lv}
                  onClick={() => setLevel(lv)}
                  aria-current={level === lv ? "true" : undefined}
                  className={`flex flex-1 items-center justify-center rounded-full px-1 text-sm font-medium leading-none transition ${
                    level === lv
                      ? "font-semibold text-[var(--text)] underline decoration-[#B08D57] decoration-2 underline-offset-[3px]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {tp(`level.${lv}`, lv)}
                </button>
              ))}
            </div>
          </Field>
        </div>

        <button
          onClick={() =>
            completeOnboarding({
              uiLocale: ui,
              targetLang: target,
              translationLang: trans,
              level,
            })
          }
          className="mt-6 w-full rounded-full bg-[var(--accent)] py-3 text-sm font-medium text-[var(--text)] shadow-lg transition hover:bg-[var(--accent-hover)]"
        >
          {tp("onboarding.continue", "Let's Begin")}
        </button>
      </div>
    </div>
  );
}
