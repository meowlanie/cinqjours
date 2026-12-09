"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { X, Download, Save, Loader2 } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { UI_LANGUAGES, TARGET_LANGUAGES, TRANSLATION_LANGUAGES } from "@/lib/languages";
import { Field, LangSelect, LevelPicker } from "@/components/LanguagePickers";
import { collectBackup, restoreBackup, type BackupPayload } from "@/lib/storage";
import { SyncCard } from "@/components/SyncCard";
import { notifyImported } from "@/lib/sync/engine";

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    uiLocale,
    targetLang,
    translationLang,
    level,
    setUiLocale,
    setTargetLang,
    setTranslationLang,
    setLevel,
    t,
  } = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"export" | "import" | null>(null);

  // Settings had no Escape handler. SyncCard's recovery disclosure stops the
  // event while it is open, so one Escape closes the disclosure, the next
  // closes settings.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleExport = async () => {
    if (busy) return;
    setBusy("export");
    try {
      const payload = await collectBackup();
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cinq-jours-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    try {
      const payload = JSON.parse(await file.text()) as BackupPayload;
      if (!payload || typeof payload !== "object" || !payload.localStorage) throw new Error("bad payload");
      if (!window.confirm(t("v265", "Importing replaces your current data. Continue?"))) return;
      setBusy("import");
      await restoreBackup(payload);
      notifyImported();
      window.location.reload();
    } catch {
      window.alert(t("v266", "Invalid backup file."));
      setBusy(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--scrim-strong)] p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--primary-text)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="flex shrink-0 items-center justify-between px-6 pt-6">
          <h2 id="settings-title" className="cj-display text-2xl text-[var(--text)]">{t("settings.title", "Paramètres")}</h2>
          <button
            onClick={onClose}
            aria-label={t("settings.close", "Fermer")}
            className="rounded-full p-1 text-[var(--text-muted)] transition hover:bg-[var(--fill-muted)] hover:text-[var(--text)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cj-scrollbar min-h-0 flex-1 overflow-y-auto" style={{ scrollPaddingBottom: "16px" }}>
          <div className="mt-5 space-y-4 px-6 py-5">
            <Field label={t("settings.ui", "Langue de l'interface")}>
              <LangSelect value={uiLocale} onChange={setUiLocale} options={UI_LANGUAGES} />
            </Field>
            <Field label={t("settings.target", "Langue à apprendre")}>
              <LangSelect value={targetLang} onChange={setTargetLang} options={TARGET_LANGUAGES} />
            </Field>
            <Field label={t("settings.translation", "Langue de traduction")}>
              <LangSelect
                value={translationLang}
                onChange={setTranslationLang}
                options={TRANSLATION_LANGUAGES}
              />
            </Field>
            <Field label={t("settings.level", "Niveau")}>
              <LevelPicker value={level} onChange={setLevel} />
            </Field>
            <SyncCard />
            <Field label={t("v261", "Données")}>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={handleExport}
                  disabled={!!busy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--text)] shadow transition hover:bg-[var(--accent-hover)] disabled:opacity-60 sm:flex-1"
                >
                  {busy === "export" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  {t("v262", "Exporter mes données")}
                </button>
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={!!busy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--text)] shadow transition hover:bg-[var(--accent-hover)] disabled:opacity-60 sm:flex-1"
                >
                  {busy === "import" ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                  {t("v263", "Importer mes données")}
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportFile}
              />
            </Field>
          </div>
        </div>

        <div className="shrink-0 px-6 pb-6 pt-1">
          <div className="mb-2 flex items-center justify-center gap-3 text-xs text-[var(--text-muted)]">
            <Link
              href="/"
              className="inline-flex min-h-9 items-center underline-offset-2 transition hover:text-[var(--text)] hover:underline"
            >
              {t("settings.about", "About Cinq jours")}
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              href="/privacy"
              aria-label={t("privacy.settings.a11y", "Privacy policy")}
              className="inline-flex min-h-9 items-center underline-offset-2 transition hover:text-[var(--text)] hover:underline"
            >
              {t("privacy.settings.link", "Privacy")}
            </Link>
          </div>
          <button
            onClick={onClose}
            className="w-full rounded-full bg-[var(--background)] py-3 text-sm font-medium text-[var(--primary-text)] shadow-lg transition hover:bg-[var(--background-hover)]"
          >
            {t("settings.done", "Terminé")}
          </button>
        </div>
      </div>
    </div>
  );
}
