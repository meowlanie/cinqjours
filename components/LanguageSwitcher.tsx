"use client";

import { useSettings } from "@/lib/settings";
import { UI_LANGUAGES } from "@/lib/languages";

export function LanguageSwitcher() {
  const { uiLocale, setUiLocale, t } = useSettings();
  return (
    <div
      className="flex h-[29px] items-center gap-0.5 rounded-full border border-[var(--cream-border)] px-1 text-[11px]"
      aria-label={t("settings.ui", "Langue de l'interface")}
    >
      {UI_LANGUAGES.map((l) => (
        <button
          key={l}
          onClick={() => setUiLocale(l)}
          title={t(`lang.${l}`, l)}
          aria-current={uiLocale === l ? "true" : undefined}
          className={`flex h-5 w-8 items-center justify-center text-[11px] font-medium leading-none transition ${
            uiLocale === l
              ? "font-semibold text-[var(--primary-text)] underline decoration-[#B08D57] decoration-2 underline-offset-[3px]"
              : "text-[var(--primary-text)]/55 hover:text-[var(--primary-text)]"
          }`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
