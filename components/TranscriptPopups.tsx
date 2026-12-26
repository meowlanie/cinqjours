"use client";

import { useEffect, useRef, useState } from "react";
import { X, Loader2, Check, Plus, PenLine } from "lucide-react";
import { t, getLangCodes, getUiLocale } from "@/lib/settings";
import { writeLs, capEntries, DICT_CACHE_KEY, TRANS_CACHE_KEY } from "@/lib/storage";
import { openingTranslation, translationFor, translationSettled, type SentenceTranslation } from "@/lib/sentenceTranslation";

/* ------------------------------------------------------------------
   The transcript word/sentence interaction — ONE implementation.
   Day 1 source transcript and the Day 5 voice-message transcript both
   use this: dictionary lookup, phrase translation, note, notebook.
   Do not fork it — if a caller needs a different surface, pass
   cardBackground / cardZClass.
------------------------------------------------------------------- */

interface PopupEntry {
  word: string;
  base: string;
  pos: string;
  translation?: string;
  def: string;
  example: string | null;
  context?: string;
  note?: string;
  x: number;
  y: number;
  loading?: boolean;
  aiUnavailable?: boolean;
}

export function stripPunct(token: string) {
  return token.toLowerCase()
    .replace(/^(d|l|n|m|t|s|j|c|qu)['\u2019]/, "")
    .replace(/^[.,!?;:«»"'\u2019()]+/, "")
    .replace(/[.,!?;:«»"'\u2019()]+$/, "");
}

// Strips punctuation without lowercasing — used where the original case must be kept
// (e.g. German nouns are capitalized).
export function stripPunctKeepCase(token: string) {
  return token
    .replace(/^(d|l|n|m|t|s|j|c|qu)['\u2019]/, "")
    .replace(/^[.,!?;:«»"'\u2019()]+/, "")
    .replace(/[.,!?;:«»"'\u2019()]+$/, "");
}

// German nouns are capitalized; the dictionary model sometimes returns them lowercased,
// so we restore the capital when the part-of-speech indicates a noun.
export function normalizeWordCase(base: string | undefined, pos: string | undefined, target: string): string {
  if (!base || target !== "de") return base || "";
  const p = (pos || "").toLowerCase();
  if (p.includes("substantiv") || p.includes("nomen") || p.includes("noun")) {
    return base.charAt(0).toUpperCase() + base.slice(1);
  }
  return base;
}

/** Find word indices (0-based, among non-whitespace tokens) that belong to any saved sentence. */
export function getSavedSentenceIndices(lineText: string, savedSentences: string[]): Set<number> {
  const indices = new Set<number>();
  const tokens = lineText.split(/\s+/).filter(Boolean);
  for (const s of savedSentences) {
    const sWords = s.split(/\s+/).filter(Boolean);
    if (sWords.length < 2) continue;
    for (let i = 0; i + sWords.length <= tokens.length; i++) {
      let match = true;
      for (let j = 0; j < sWords.length; j++) {
        if (stripPunct(tokens[i + j]) !== stripPunct(sWords[j])) { match = false; break; }
      }
      if (match) {
        for (let j = 0; j < sWords.length; j++) indices.add(i + j);
      }
    }
  }
  return indices;
}

/** Global rule for every carnet capture button (meowlanie 2026-12-26): plus + gold when
 * unset → tick + accent shade once saved, pressing again cancels. Both shades live here
 * so no capture button anywhere can drift from the other. */
export const CARNET_BTN_UNSAVED = "border-[#B08D5744] bg-[#B08D5714] text-[#7a5f30] transition hover:bg-[#B08D5728]";
export const CARNET_BTN_SAVED = "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] transition hover:bg-[var(--accent-soft)]";

/** The shared token-highlight ladder: saved word > noted word > saved sentence > noted sentence. */
export function decorationClass(f: { isSavedWord: boolean; hasNote: unknown; inSavedSentence: boolean; inNotedSentence: boolean }): string {
  if (f.isSavedWord) return "bg-[#B08D5755]";
  if (f.hasNote) return "bg-[#4A90D955]";
  if (f.inSavedSentence) return "bg-[#B08D5733]";
  if (f.inNotedSentence) return "bg-[#4A90D933]";
  return "";
}

const STATIC_DICTIONARY: Record<string, Omit<PopupEntry, "word" | "x" | "y">> = {
  "négligeons": { base: "négliger", pos: "verbe", def: "Ne pas accorder assez d'attention à quelque chose.", example: "Ici : un sujet dont on ne s'occupe pas assez." },
  "perturbent": { base: "perturber", pos: "verbe", def: "Troubler, déranger le fonctionnement normal.", example: "Les écrans perturbent la production de mélatonine." },
  "mélatonine": { base: "la mélatonine", pos: "nom, f.", def: "Hormone qui régule le cycle du sommeil.", example: "Sa production est perturbée par la lumière bleue des écrans." },
};

const GENERIC_DEF = (word: string) => ({
  base: word,
  pos: "—",
  translation: "",
  def: t("v0", "Explication indisponible — réessayez."),
  example: null,
});

const DICT_CACHE_MAX = 1500;
const TRANS_CACHE_MAX = 1000;

export function useTranscriptPopups({
  notes,
  setNote,
  addVocab,
  savedWords,
  savedSentences,
  removeVocabByWord,
  sourceId,
  notify,
  fullText,
  cardBackground = "var(--primary-text)",
  cardZClass = "",
}: {
  notes: Record<string, string>;
  setNote: (word: string, note: string) => void;
  addVocab: (e: { word: string; def: string; context?: string; translation?: string; sourceId?: string; surface?: string; type?: "vocab" | "phrase" | "correction" }) => void;
  savedWords: Set<string>;
  savedSentences: string[];
  removeVocabByWord: (word: string) => void;
  sourceId?: string | null;
  notify: (msg: string) => void;
  /** Whole running text — used to recover the full sentence a selected phrase belongs to. */
  fullText: () => string;
  /** Popover card surface. The solid Day 1 card by default; both views use it as-is. */
  cardBackground?: string;
  /** Optional z-index class for the two popovers (defaults: word z-20, sentence z-30). */
  cardZClass?: string;
}) {
  const [popup, setPopup] = useState<PopupEntry | null>(null);
  const [popupLoading, setPopupLoading] = useState(false);
  const [sentencePopup, setSentencePopup] = useState<{ text: string; x: number; y: number } | null>(null);
  const [sentenceTranslation, setSentenceTranslation] = useState<SentenceTranslation | null>(null);
  const [selNoteEditing, setSelNoteEditing] = useState(false);
  const [selNoteDraft, setSelNoteDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [noteEditing, setNoteEditing] = useState(false);
  const dictCache = useRef<Record<string, Omit<PopupEntry, "word" | "x" | "y">>>(STATIC_DICTIONARY);
  const transCache = useRef<Record<string, string>>({});
  const popupRef = useRef<HTMLDivElement | null>(null);
  const sentenceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("cj-dict-cache");
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          dictCache.current = { ...STATIC_DICTIONARY, ...saved };
        }
      }
      const rawT = window.localStorage.getItem("cj-trans-cache");
      if (rawT) {
        const savedT = JSON.parse(rawT);
        if (savedT && typeof savedT === "object") {
          transCache.current = savedT;
        }
      }
    } catch { /* ignore */ }
  }, []);

  const persistDictCache = () => {
    writeLs(DICT_CACHE_KEY, JSON.stringify(capEntries(dictCache.current, DICT_CACHE_MAX)));
  };
  const persistTransCache = () => {
    writeLs(TRANS_CACHE_KEY, JSON.stringify(capEntries(transCache.current, TRANS_CACHE_MAX)));
  };

  // A popover must not outlive a click somewhere else in the column.
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) setPopup(null);
      if (sentenceRef.current && !sentenceRef.current.contains(e.target as Node)) setSentencePopup(null);
    };
    if (popup || sentencePopup) document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [popup, sentencePopup]);

  useEffect(() => {
    if (!sentencePopup) return;
    const text = sentencePopup.text;
    const opened = openingTranslation(text, transCache.current);
    setSentenceTranslation(opened);
    if (opened.status === "ready") return;
    let cancelled = false;
    fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sentence: text, source: getLangCodes().targetLang, target: getLangCodes().translationLang }),
    })
      .then(async (r) => {
        if (r.status === 429) return null;
        const data = await r.json().catch(() => null);
        const tr = typeof data?.translation === "string" ? data.translation.trim() : "";
        return tr || null;
      })
      .catch(() => null)
      .then((tr) => {
        if (cancelled) return;
        if (tr) {
          transCache.current[text] = tr;
          persistTransCache();
        }
        setSentenceTranslation(translationSettled(text, tr));
      });
    return () => { cancelled = true; };
  }, [sentencePopup]);

  const sentenceTranslationView = sentencePopup
    ? translationFor(sentenceTranslation, sentencePopup.text)
    : null;

  const lookupWord = async (word: string, sentence: string, pos: { x: number; y: number }) => {
    const clean = word.replace(/^[.,!?;:«»"'()…]+/, "").replace(/[.,!?;:«»"'()…]+$/, "");
    const target = getLangCodes().targetLang;
    const withCase = (e: Partial<PopupEntry>): PopupEntry => ({ ...e, base: normalizeWordCase(e.base, e.pos, target) } as unknown as PopupEntry);
    const key = stripPunct(clean);
    const note = notes[key.toLowerCase()] ?? undefined;
    const cached = dictCache.current[key];
    if (cached) {
      setPopup({ ...withCase(cached), word: clean, x: pos.x, y: pos.y, context: sentence, note });
    } else {
      setPopupLoading(true);
      setPopup({ ...withCase(GENERIC_DEF(clean)), word: clean, x: pos.x, y: pos.y, loading: true, context: sentence, note });
      try {
        const res = await fetch("/api/dictionary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ word: stripPunctKeepCase(clean), sentence, target, translation: getLangCodes().translationLang, ui: getUiLocale() }),
        });
        if (res.status === 429) {
          setPopup({ ...withCase({ base: clean, pos: "—", translation: "", def: t("v0", "Explication indisponible — réessayez."), example: null }), word: clean, x: pos.x, y: pos.y, loading: false, context: sentence, note, aiUnavailable: true });
        } else if (res.ok) {
          const data = await res.json();
          const norm = withCase(data);
          dictCache.current[key] = norm;
          persistDictCache();
          setPopup({ ...norm, word: clean, x: pos.x, y: pos.y, loading: false, context: sentence, note });
        } else {
          setPopup({ ...withCase(GENERIC_DEF(clean)), word: clean, x: pos.x, y: pos.y, loading: false, context: sentence, note });
        }
      } catch {
        setPopup({ ...withCase({ base: clean, pos: "—", translation: "", def: t("v0", "Explication indisponible — réessayez."), example: null }), word: clean, x: pos.x, y: pos.y, loading: false, context: sentence, note, aiUnavailable: true });
      } finally {
        setPopupLoading(false);
      }
    }
  };

  const onWordClick = (e: React.MouseEvent, token: string, sentence: string) => {
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    const popupW = 288;
    const popupH = 420;
    const vw = document.documentElement.clientWidth;
    const x = Math.max(8, Math.min(rect.left, vw - popupW - 16));
    let y = rect.bottom + 8;
    if (y + popupH > window.innerHeight) y = Math.max(8, rect.top - popupH);
    setSentencePopup(null);
    setNoteEditing(false);
    lookupWord(token, sentence, { x, y });
  };

  const handleMouseUp = () => {
    const sel = window.getSelection();
    const text = sel && sel.toString().trim();
    if (text && text.length > 1) {
      const targetLang = getLangCodes().targetLang;
      const isMultiWord = targetLang === "zh"
        ? Array.from(new Intl.Segmenter("zh", { granularity: "word" }).segment(text)).length > 1
        : text.split(/\s+/).length > 1;
      if (isMultiWord) {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        setSentencePopup({ text, x: rect.left + rect.width / 2, y: rect.top });
        setSelNoteEditing(false);
      } else {
        setSentencePopup(null);
      }
    } else {
      setSentencePopup(null);
    }
  };

  const saveSentenceToCarnet = () => {
    if (!sentencePopup) return;
    const sel = sentencePopup.text.trim();
    const sentences = fullText().split(/(?<=[.!?])\s+/);
    const found = sentences.find((s) => s.toLowerCase().includes(sel.toLowerCase()));
    const context = found ? found.trim() : sentencePopup.text;
    const savedTranslation = sentenceTranslationView?.status === "ready" ? sentenceTranslationView.translation : "";
    addVocab({ word: sentencePopup.text, def: savedTranslation || t("v20", "Traduction indisponible — réessayez."), translation: savedTranslation, context, sourceId: sourceId ?? undefined, type: "phrase" });
    notify(`« ${sentencePopup.text.slice(0, 40)}${sentencePopup.text.length > 40 ? "…" : ""} » ${t("v147","ajouté au carnet")}`);
  };

  const saveSentenceNote = () => {
    if (!sentencePopup) return;
    const note = selNoteDraft.trim();
    setNote(sentencePopup.text, note);
    setSelNoteEditing(false);
    notify(note ? t("v22", "Note enregistrée") : t("v23", "Note supprimée"));
  };

  const savePopupWord = () => {
    if (!popup) return;
    const target = getLangCodes().targetLang;
    const word = stripPunctKeepCase(normalizeWordCase(popup.base || popup.word, popup.pos, target));
    const surface = stripPunctKeepCase(popup.word);
    addVocab({ word, surface, def: popup.aiUnavailable ? t("v0", "Explication indisponible — réessayez.") : popup.def, translation: popup.translation || "", context: popup.context, sourceId: sourceId ?? undefined, type: "vocab" });
    notify(`« ${word} » ${t("v147","ajouté au carnet")}`);
  };

  const saveNote = () => {
    if (!popup) return;
    const note = noteDraft.trim();
    setNote(popup.word, note);
    setPopup({ ...popup, note: note || undefined });
    setNoteEditing(false);
  };

  const popups = (
    <>
      {sentencePopup && (
        <div
          ref={sentenceRef}
          style={{
            left: Math.max(8, Math.min(sentencePopup.x - 160, document.documentElement.clientWidth - 336)),
            top: Math.max(8, Math.min(sentencePopup.y - 8, window.innerHeight - 300)),
            backgroundColor: cardBackground,
          }}
          className={`fixed ${cardZClass || "z-30"} w-80 overflow-y-auto overflow-x-hidden rounded-lg border border-[var(--border)] p-4 text-[var(--text)] shadow-2xl cj-fade-in`}
        >
          <div className="mb-1 flex items-start justify-between gap-2">
            <p className="cj-display text-[15px] leading-snug">{sentencePopup.text}</p>
            <button onClick={() => setSentencePopup(null)} className="shrink-0 text-[var(--placeholder)] hover:text-[var(--text)]">
              <X size={15} />
            </button>
          </div>
          <p className="mt-2 text-xs italic text-[var(--text-muted)]">
            {sentenceTranslationView?.status === "ready" ? (
              <>{t("v44", "Traduction :")} <span className="text-[#B08D57]">{sentenceTranslationView.translation}</span></>
            ) : sentenceTranslationView?.status === "unavailable" ? (
              <span className="not-italic text-sm text-[#4a453f]">{t("v20", "Traduction indisponible — réessayez.")}</span>
            ) : (
              <span className="flex items-center gap-1"><Loader2 size={12} className="animate-spin" />  {t("v43", "Traduction en cours…")}</span>
            )}
          </p>

          <div className="mt-3 border-t border-[var(--border)] pt-2">
            {selNoteEditing ? (
              <div>
                <textarea
                  autoFocus
                  value={selNoteDraft}
                  onChange={(e) => setSelNoteDraft(e.target.value)}
                  rows={2}
                  placeholder={t("v45", "Votre note personnelle…")}
                  className="w-full rounded border border-[#B08D5733] bg-[var(--paper)] p-2 text-xs text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[#B08D57]"
                />
                <div className="mt-1 flex justify-end gap-2">
                  <button onClick={() => setSelNoteEditing(false)} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]">{t("v215", "Annuler")}</button>
                  <button onClick={saveSentenceNote} className="text-xs font-medium text-[#7a5f30] hover:text-[var(--text)]">{t("v46", "Enregistrer")}</button>
                </div>
              </div>
            ) : notes[sentencePopup.text.toLowerCase()] ? (
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs italic leading-relaxed text-[#7a5f30]">{notes[sentencePopup.text.toLowerCase()]}</p>
                <button
                  onClick={() => { setSelNoteDraft(notes[sentencePopup.text.toLowerCase()] || ""); setSelNoteEditing(true); }}
                  className="shrink-0 text-[11px] text-[#B08D57] hover:text-[#7a5f30]"
                >
                  {t("v201", "Modifier")}
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setSelNoteDraft(""); setSelNoteEditing(true); }}
                className="flex items-center gap-1 text-[11px] text-[#B08D57] hover:text-[#7a5f30]"
              >
                <PenLine size={11} />  {t("v47", "Ajouter une note")}
              </button>
            )}
          </div>

          <button
            onClick={savedSentences.includes(sentencePopup.text.toLowerCase())
              ? () => removeVocabByWord(sentencePopup.text.toLowerCase())
              : saveSentenceToCarnet}
            title={savedSentences.includes(sentencePopup.text.toLowerCase()) ? t("v106", "Supprimer") : undefined}
            className={`mt-3 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${savedSentences.includes(sentencePopup.text.toLowerCase()) ? CARNET_BTN_SAVED : CARNET_BTN_UNSAVED}`}
          >
            {savedSentences.includes(sentencePopup.text.toLowerCase()) ? (
              <><Check size={13} />  {t("v48", "Ajouté au carnet")}</>
            ) : (
              <><Plus size={13} />  {t("v18", "Ajouter au carnet")}</>
            )}
          </button>
        </div>
      )}

      {popup && (
        <div
          ref={popupRef}
          style={{
            left: Math.max(8, Math.min(popup.x ?? 200, document.documentElement.clientWidth - 296)),
            top: Math.max(8, Math.min(popup.y ?? 0, window.innerHeight - 440)),
            backgroundColor: cardBackground,
          }}
          className={`fixed ${cardZClass || "z-20"} max-h-[80vh] w-72 overflow-y-auto overflow-x-hidden rounded-lg border border-[var(--border)] p-4 text-[var(--text)] shadow-2xl cj-fade-in`}
        >
          <div className="mb-1 flex items-start justify-between gap-2">
            <div>
              <p className="cj-display text-lg">{stripPunctKeepCase(normalizeWordCase(popup.base || popup.word, popup.pos, getLangCodes().targetLang))}</p>
              {popup.pos && popup.pos !== "—" && (
                <p className="cj-mono text-[10px] uppercase tracking-wide text-[#B08D57]">{popup.pos}</p>
              )}
            </div>
            <button onClick={() => setPopup(null)} className="text-[var(--placeholder)] hover:text-[var(--text)]">
              <X size={15} />
            </button>
          </div>
          {popupLoading ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-[#4a453f]">
              <Loader2 size={14} className="animate-spin" />  {t("v49", "Analyse en cours…")}
            </p>
          ) : (
            <>
              {popup.translation && <p className="mt-2 text-sm font-medium text-[#B08D57]">{popup.translation}</p>}
              <p className="mt-1 text-sm text-[#4a453f]">{popup.def}</p>
              {popup.example && <p className="mt-1.5 text-xs italic text-[var(--text-muted)]">{popup.example}</p>}
            </>
          )}

          <div className="mt-3 border-t border-[var(--border)] pt-2">
            {noteEditing ? (
              <div>
                <textarea
                  autoFocus
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  rows={2}
                  placeholder={t("v45", "Votre note personnelle…")}
                  className="w-full rounded border border-[#B08D5733] bg-[var(--paper)] p-2 text-xs text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[#B08D57]"
                />
                <div className="mt-1 flex justify-end gap-2">
                  <button onClick={() => setNoteEditing(false)} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]">{t("v215", "Annuler")}</button>
                  <button onClick={saveNote} className="text-xs font-medium text-[#7a5f30] hover:text-[var(--text)]">{t("v46", "Enregistrer")}</button>
                </div>
              </div>
            ) : popup.note ? (
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs italic leading-relaxed text-[#7a5f30]">{popup.note}</p>
                <button
                  onClick={() => { setNoteDraft(popup.note || ""); setNoteEditing(true); }}
                  className="shrink-0 text-[11px] text-[#B08D57] hover:text-[#7a5f30]"
                >
                  {t("v201", "Modifier")}
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setNoteDraft(""); setNoteEditing(true); }}
                className="flex items-center gap-1 text-[11px] text-[#B08D57] hover:text-[#7a5f30]"
              >
                <PenLine size={11} />  {t("v47", "Ajouter une note")}
              </button>
            )}
          </div>

          <button
            onClick={savedWords.has(stripPunct(popup.base || popup.word))
              ? () => removeVocabByWord(stripPunct(popup.base || popup.word))
              : savePopupWord}
            disabled={popupLoading && !savedWords.has(stripPunct(popup.base || popup.word))}
            title={savedWords.has(stripPunct(popup.base || popup.word)) ? t("v106", "Supprimer") : undefined}
            className={`mt-3 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${savedWords.has(stripPunct(popup.base || popup.word)) ? CARNET_BTN_SAVED : CARNET_BTN_UNSAVED}`}
          >
            {savedWords.has(stripPunct(popup.base || popup.word)) ? (
              <><Check size={13} />  {t("v48", "Ajouté au carnet")}</>
            ) : (
              <><Plus size={13} />  {t("v18", "Ajouter au carnet")}</>
            )}
          </button>
        </div>
      )}
    </>
  );

  return { onWordClick, handleMouseUp, popups };
}
