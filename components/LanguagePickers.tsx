"use client";

import { type ReactNode } from "react";
import {
  UI_LANGUAGES,
  TARGET_LANGUAGES,
  TRANSLATION_LANGUAGES,
  LEVELS,
  type LangCode,
  type Level,
} from "@/lib/languages";
import { t } from "@/lib/settings";

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
      {children}
    </div>
  );
}

export function InlineField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
      {children}
    </div>
  );
}

export function LangSelect({
  value,
  onChange,
  options,
}: {
  value: LangCode;
  onChange: (l: LangCode) => void;
  options: LangCode[];
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          aria-current={value === o ? "true" : undefined}
          className={`flex h-9 w-11 items-center justify-center rounded-full border text-[13px] font-medium leading-none transition ${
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

export function LevelPicker({
  value,
  onChange,
}: {
  value: Level;
  onChange: (l: Level) => void;
}) {
  return (
    <div className="flex gap-2">
      {LEVELS.map((lv) => (
        <button
          key={lv}
          onClick={() => onChange(lv)}
          aria-current={value === lv ? "true" : undefined}
          className={`flex h-9 flex-1 items-center justify-center rounded-full border px-2 text-[13px] font-medium leading-none transition ${
            value === lv
              ? "border-[#B08D57] bg-[#B08D5726] text-[var(--text)]"
              : "border-[var(--border-strong)] text-[var(--text-muted)] hover:border-[#B08D5788] hover:text-[var(--text)]"
          }`}
        >
          {t(`level.${lv}`, lv)}
        </button>
      ))}
    </div>
  );
}

export { UI_LANGUAGES, TARGET_LANGUAGES, TRANSLATION_LANGUAGES };
