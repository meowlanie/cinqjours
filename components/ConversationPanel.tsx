"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Square, Volume2, VolumeX, ChevronDown, ChevronUp, ChevronLeft, PenLine, Play, Loader2, NotebookPen, MessagesSquare, FileWarning, RotateCcw } from "lucide-react";
import { t, getLangCodes, getUiLocale } from "@/lib/settings";
import { writeLs } from "@/lib/storage";
import { speakText, stopSpeech, speechAvailable } from "@/lib/speech";
import { conversationStorageKey, type ChatMsg, type Segment } from "@/lib/conversation";

const MAX_TURNS = 20;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

function cleanToken(token: string): string {
  return token
    .replace(/^(d|l|n|m|t|s|j|c|qu)['’]/i, "")
    .replace(/^[.,!?;:«»"'’()…]+/, "")
    .replace(/[.,!?;:«»"'’()…]+$/, "");
}

type PanelMsg = ChatMsg & { id: number };

interface WordPopup {
  word: string;
  context: string;
  x: number;
  y: number;
  loading: boolean;
  def?: string;
  translation?: string;
  base?: string;
  pos?: string;
  saved: boolean;
}

export function ConversationPanel({
  sourceText,
  sourceId,
  level,
  addVocab,
  savedWords,
  removeVocabByWord,
}: {
  sourceText: string;
  sourceId: string | null;
  level: string;
  addVocab: (e: { word: string; def: string; context?: string; translation?: string; sourceId?: string; surface?: string; type?: "vocab" | "phrase" | "correction" }) => void;
  savedWords: Set<string>;
  removeVocabByWord: (word: string) => void;
}) {
  const storageKey = conversationStorageKey(sourceId || "none");

  const [messages, setMessages] = useState<PanelMsg[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed?.messages) ? parsed.messages : [];
    } catch { return []; }
  });
  const [started, setStarted] = useState(messages.length > 0);
  const [aiThinking, setAiThinking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [ended, setEnded] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [popup, setPopup] = useState<WordPopup | null>(null);
  const [sentencePopup, setSentencePopup] = useState<{ text: string; x: number; y: number; busy: boolean } | null>(null);
  const sentenceRef = useRef<HTMLDivElement | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Voice reply draft state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null); // transcript awaiting send
  const [editing, setEditing] = useState(false); // transcript shown in an editor before sending
  const [typing, setTyping] = useState(false);
  const [typeText, setTypeText] = useState("");
  const [sending, setSending] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const idSeq = useRef(0);
  // Unique, sortable ids — created in event handlers, never during render.
  const nextId = () => {
    if (idSeq.current === 0) idSeq.current = Math.max(Date.now(), ...messages.map((m) => m.id), 0);
    return ++idSeq.current;
  };

  useEffect(() => {
    if (started && messages.length > 0) {
      try { writeLs(storageKey, JSON.stringify({ messages })); } catch { /* ignore */ }
    }
  }, [messages, storageKey, started]);

  useEffect(() => () => { stopSpeech(); }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, aiThinking, draft, recording]);

  useEffect(() => {
    if (!toast && !errorToast) return;
    const id = setTimeout(() => { setToast(null); setErrorToast(null); }, 2600);
    return () => clearTimeout(id);
  }, [toast, errorToast]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) setPopup(null);
      if (sentenceRef.current && !sentenceRef.current.contains(e.target as Node)) setSentencePopup(null);
    };
    if (popup || sentencePopup) document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [popup, sentencePopup]);

  const corrections = useMemo(
    () => messages.flatMap((m) => (m.role === "user" && Array.isArray(m.segments) ? m.segments.filter((s) => s.flagged && s.correction && s.correction !== s.text) : [])),
    [messages]
  );
  const suggestionsCount = useMemo(
    () => messages.reduce((n, m) => n + (m.role === "user" && Array.isArray(m.segments) ? m.segments.filter((s) => s.suggestion && s.suggestion !== s.text).length : 0), 0),
    [messages]
  );

  const say = (text: string) => {
    if (muted || !speechAvailable()) return;
    speakText(text, getLangCodes().targetLang);
  };

  const requestTurn = async (history: PanelMsg[], latest: string, firstTurn: boolean): Promise<boolean> => {
    setAiThinking(true);
    try {
      const res = await fetch("/api/conversation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: sourceText,
          history: history.map((m) => ({ role: m.role, text: m.text })),
          latest,
          firstTurn,
          target: getLangCodes().targetLang,
          translation: getLangCodes().translationLang,
          level,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.quotaExceeded || data?.error) {
        setErrorToast(res.status === 429 || data?.quotaExceeded ? t("v223", "Quota IA dépassé — réessayez plus tard.") : (data?.error || t("v224", "Service IA indisponible — réessayez plus tard.")));
        return false;
      }
      const reply = typeof data.reply === "string" ? data.reply.trim() : "";
      if (!reply) {
        setErrorToast(data.fallback ? t("v224", "Service IA indisponible — réessayez plus tard.") : (data?.error || t("v224", "Service IA indisponible — réessayez plus tard.")));
        return false;
      }
      setMessages((prev) => [...prev, { id: nextId(), role: "ai" as const, text: reply }].slice(-MAX_TURNS));
      say(reply);
      if (!firstTurn && Array.isArray(data.segments) && data.segments.length > 0) {
        setMessages((prev) => {
          const next = [...prev];
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].role === "user") { next[i] = { ...next[i], segments: data.segments as Segment[] }; break; }
          }
          return next;
        });
      }
      return true;
    } catch {
      setErrorToast(t("v100", "Erreur réseau lors de la correction audio."));
      return false;
    } finally {
      setAiThinking(false);
    }
  };

  const start = async () => {
    if (!sourceText.trim()) return;
    setStarted(true);
    setEnded(false);
    setShowReport(false);
    const ok = await requestTurn([], "", true);
    if (!ok) setStarted(false);
  };

  const restart = () => {
    stopSpeech();
    setMessages([]);
    setRevealed(new Set());
    setEnded(false);
    setShowReport(false);
    setDraft(null);
    try { window.localStorage.removeItem(storageKey); } catch { /* ignore */ }
    void requestTurn([], "", true);
  };

  /* ---- recording ---- */
  const beginRecording = async () => {
    setErrorToast(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        setTranscribing(true);
        try {
          const audio = await blobToDataUrl(blob);
          const res = await fetch("/api/correct-audio", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audio, transcribeOnly: true, target: getLangCodes().targetLang, translation: getUiLocale() }),
          });
          const data = await res.json().catch(() => ({}));
          const transcript = typeof data.transcript === "string" ? data.transcript.trim() : "";
          if (transcript) { setDraft(transcript); setEditing(false); }
          else setErrorToast(data?.error || t("v325", "Nothing was heard — try again."));
        } catch {
          setErrorToast(t("v100", "Erreur réseau lors de la correction audio."));
        } finally {
          setTranscribing(false);
          setRecording(false);
        }
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
      setDraft(null);
    } catch {
      setErrorToast(t("v10", "Le micro n'est pas accessible dans cet aperçu (permissions bloquées).\n        Dans un navigateur classique (Chrome/Firefox), ce bouton enregistre votre voix et permet une réécoute immédiate."));
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
  };

  const sendText = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    const userMsg: PanelMsg = { id: nextId(), role: "user", text: clean };
    setMessages((prev) => [...prev, userMsg].slice(-MAX_TURNS));
    setDraft(null);
    setEditing(false);
    setTyping(false);
    setTypeText("");
    await requestTurn(messages.concat(userMsg), clean, false);
    setSending(false);
  };

  /* ---- notebook capture from AI transcript ---- */
  const lookupWord = async (e: React.MouseEvent, token: string, context: string) => {
    const clean = cleanToken(token);
    if (!clean) return;
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    const popupW = 264;
    const vw = document.documentElement.clientWidth;
    const x = Math.max(8, Math.min(rect.left - 40, vw - popupW - 16));
    let y = rect.bottom + 8;
    if (y + 220 > window.innerHeight) y = Math.max(8, rect.top - 220);
    const saved = savedWords.has(stripPunctLower(clean));
    setPopup({ word: clean, context, x, y, loading: true, saved, translation: undefined, def: undefined, base: clean });
    const target = getLangCodes().targetLang;
    try {
      const res = await fetch("/api/dictionary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: clean, sentence: context, target, translation: getLangCodes().translationLang, ui: getUiLocale() }),
      });
      if (res.ok) {
        const data = await res.json();
        setPopup((p) => (p && p.word === clean ? { ...p, loading: false, def: data.def, translation: data.translation, base: data.base || clean, pos: data.pos } : p));
      } else {
        setPopup((p) => (p && p.word === clean ? { ...p, loading: false, def: t("v0", "Explication indisponible — réessayez.") } : p));
      }
    } catch {
      setPopup((p) => (p && p.word === clean ? { ...p, loading: false, def: t("v0", "Explication indisponible — réessayez.") } : p));
    }
  };

  const popupAddRemove = () => {
    if (!popup) return;
    const word = stripPunctLower(popup.base || popup.word);
    if (popup.saved) {
      removeVocabByWord(word);
      setPopup({ ...popup, saved: false });
      setToast(t("v106", "Supprimer"));
      return;
    }
    addVocab({
      word: stripPunctLower(popup.base || popup.word),
      surface: popup.word,
      def: popup.def || t("v0", "Explication indisponible — réessayez."),
      translation: popup.translation || "",
      context: popup.context,
      sourceId: sourceId ?? undefined,
      type: "vocab",
    });
    setPopup({ ...popup, saved: true });
    setToast(`« ${popup.word} » ${t("v147", "ajouté au carnet")}`);
  };

  const addCorrectionToCarnet = (s: Segment) => {
    addVocab({ word: s.correction || s.text, def: s.note?.comment || t("v56", "Correction enregistrée."), context: s.text, type: "correction" });
    setToast(t("v57", "Correction ajoutée au carnet"));
  };

  const onTranscriptMouseUp = () => {
    const sel = window.getSelection();
    const text = sel && sel.toString().trim();
    if (text && text.split(/\s+/).length > 1 && sel && sel.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      setPopup(null);
      setSentencePopup({ text, x: Math.max(8, Math.min(rect.left + rect.width / 2 - 110, vw - 236)), y: Math.max(8, rect.top - 64), busy: false });
    } else {
      setSentencePopup(null);
    }
  };

  const addSentenceToCarnet = async () => {
    if (!sentencePopup || sentencePopup.busy) return;
    setSentencePopup({ ...sentencePopup, busy: true });
    const sentence = sentencePopup.text;
    let translation = "";
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence, source: getLangCodes().targetLang, target: getLangCodes().translationLang }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.translation === "string") translation = data.translation.trim();
    } catch { /* saved without translation */ }
    const context = [...messages].reverse().find((m) => m.role === "ai" && m.text.includes(sentence))?.text || sentence;
    addVocab({ word: sentence, def: translation || t("v20", "Traduction indisponible — réessayez."), translation, context, sourceId: sourceId ?? undefined, type: "phrase" });
    setToast(`« ${sentence.slice(0, 40)}${sentence.length > 40 ? "…" : ""} » ${t("v147", "ajouté au carnet")}`);
    setSentencePopup(null);
    window.getSelection()?.removeAllRanges();
  };

  const transcriptVisible = (id: number) => revealed.has(id);
  const toggleReveal = (id: number) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderTokens = (text: string) =>
    text.split(/(\s+)/).map((tok, i) => {
      if (/^\s+$/.test(tok)) return <span key={i}>{tok}</span>;
      const isSaved = savedWords.has(stripPunctLower(cleanToken(tok)));
      return (
        <span
          key={i}
          role="button"
          tabIndex={0}
          onClick={(e) => void lookupWord(e, tok, text)}
          onKeyDown={(e) => { if (e.key === "Enter") void lookupWord(e as unknown as React.MouseEvent, tok, text); }}
          className={`cursor-pointer rounded px-0.5 transition hover:bg-[#B08D5722] ${isSaved ? "text-[#7a5f30] underline decoration-dotted underline-offset-2" : ""}`}
        >
          {tok}
        </span>
      );
    });

  const empty = messages.length === 0;

  return (
    <aside className="flex w-full shrink-0 flex-col rounded-xl border border-[var(--border)] bg-[var(--paper)] xl:w-1/2 xl:self-start xl:sticky xl:top-4" aria-label={t("v326", "Conversation")}>
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <MessagesSquare size={15} className="text-[#B08D57]" />
          <p className="cj-mono text-[10px] uppercase tracking-wider text-[#B08D57]">{t("v326", "Conversation")}</p>
        </div>
        {started && !ended && !empty && (
          <button
            onClick={() => { setEnded(true); setShowReport(false); stopSpeech(); }}
            className="flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] transition hover:opacity-80"
          >
            <Square size={11} /> {t("v327", "End conversation")}
          </button>
        )}
      </div>

      {!started && (
        <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          <p className="text-sm leading-relaxed text-[var(--text-muted)]">{t("v328", "Discuss the source out loud with the professor.")}</p>
          {sourceText.trim() ? (
            <button
              onClick={() => void start()}
              disabled={aiThinking}
              className="flex items-center gap-2 rounded-full bg-[var(--background)] px-5 py-2.5 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-40"
            >
              {aiThinking ? <Loader2 size={15} className="animate-spin" /> : <Volume2 size={15} />}
              {t("v329", "Start the conversation")}
            </button>
          ) : (
            <div className="w-full rounded-lg border border-[#B08D5744] bg-[#B08D5714] px-4 py-3 text-left text-sm text-[#7a5f30]">
              {t("v330", "Import a source first — the conversation is about its content.")}
            </div>
          )}
        </div>
      )}

      {started && (
        <>
          <div ref={scrollRef} className="cj-scrollbar max-h-[46vh] min-h-[180px] flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.map((m) => (
              <div key={m.id} className={`cj-fade-in flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "ai" ? (
                  <div className="max-w-[85%]">
                    <button
                      onClick={() => toggleReveal(m.id)}
                      className={`flex w-full items-center gap-2 rounded-2xl rounded-tl-md border px-3 py-2 text-left transition ${transcriptVisible(m.id) ? "border-[#B08D5766] bg-[var(--surface)]" : "border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90"}`}
                      aria-expanded={transcriptVisible(m.id)}
                    >
                      <Volume2 size={14} className="shrink-0 text-[var(--accent-text)]" />
                      <span className="flex items-center gap-[2px]" aria-hidden>
                        {[3, 6, 9, 6, 4].map((h, i) => <span key={i} className="w-[3px] rounded-full bg-[var(--accent-text)]" style={{ height: h, opacity: 0.7 }} />)}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--accent-text)]">
                        {transcriptVisible(m.id) ? t("v331", "Hide transcript") : t("v332", "Voice message — tap for transcript")}
                      </span>
                      {transcriptVisible(m.id) ? <ChevronUp size={13} className="ml-auto shrink-0 text-[var(--text-muted)]" /> : <ChevronDown size={13} className="ml-auto shrink-0 text-[var(--text-muted)]" />}
                    </button>
                    {transcriptVisible(m.id) && (
                      <div onMouseUp={onTranscriptMouseUp} className="mt-1.5 rounded-2xl rounded-tl-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed text-[var(--text)]">
                        {renderTokens(m.text)}
                        {speechAvailable() && (
                          <button onClick={() => say(m.text)} className="mt-1 flex items-center gap-1 text-[10px] text-[var(--text-muted)] transition hover:text-[var(--text)]">
                            <Volume2 size={11} /> {t("v333", "Play again")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-[var(--background)] px-3 py-2 text-sm leading-relaxed text-[var(--primary-text)]">
                    {m.text}
                  </div>
                )}
              </div>
            ))}
            {aiThinking && (
              <div className="flex items-center gap-1.5 pl-1 text-xs text-[var(--text-muted)]">
                <Loader2 size={12} className="animate-spin" /> {t("v334", "The professor is replying…")}
              </div>
            )}
          </div>

          {!ended && (
            <div className="border-t border-[var(--border)] px-4 py-3">
              {transcribing ? (
                <p className="flex items-center justify-center gap-1.5 py-2 text-xs text-[var(--text-muted)]">
                  <Loader2 size={13} className="animate-spin" /> {t("v335", "Transcribing…")}
                </p>
              ) : draft !== null && !editing ? (
                <div className="space-y-2">
                  <p className="cj-mono text-[10px] uppercase tracking-wider text-[#B08D57]">{t("v316", "Transcript")}</p>
                  <div className="max-h-24 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed text-[var(--text)] cj-scrollbar">
                    {draft}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void sendText(draft)}
                      disabled={!draft.trim() || sending}
                      className="flex items-center gap-1.5 rounded-full bg-[var(--background)] px-4 py-2 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-40"
                    >
                      {sending ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {t("v336", "Send directly")}
                    </button>
                    <button
                      onClick={() => setEditing(true)}
                      disabled={sending}
                      className="flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-80 disabled:opacity-40"
                    >
                      <PenLine size={13} /> {t("v337", "Edit transcript first")}
                    </button>
                    <button
                      onClick={() => setDraft(null)}
                      disabled={sending}
                      className="flex items-center gap-1 text-xs text-[var(--text-muted)] transition hover:text-[var(--text)] disabled:opacity-40"
                    >
                      <RotateCcw size={12} /> {t("v338", "Discard")}
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)]">{t("v321", "Automatic transcription may contain mistakes. Review it first if accuracy matters.")}</p>
                </div>
              ) : draft !== null ? (
                <div className="space-y-2">
                  <p className="cj-mono text-[10px] uppercase tracking-wider text-[#B08D57]">{t("v316", "Transcript")}</p>
                  <textarea
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={3}
                    spellCheck={false}
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[#B08D57]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void sendText(draft)}
                      disabled={!draft.trim() || sending}
                      className="flex items-center gap-1.5 rounded-full bg-[var(--background)] px-4 py-2 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-40"
                    >
                      {sending ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {t("v318", "Use this transcript")}
                    </button>
                    <button
                      onClick={() => setEditing(false)}
                      disabled={sending}
                      className="flex items-center gap-1 text-xs text-[var(--text-muted)] transition hover:text-[var(--text)] disabled:opacity-40"
                    >
                      <ChevronLeft size={12} /> {t("v320", "Back")}
                    </button>
                  </div>
                </div>
              ) : typing ? (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={typeText}
                    onChange={(e) => setTypeText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void sendText(typeText); }}
                    placeholder={t("v339", "Write your reply…")}
                    className="min-w-0 flex-1 rounded-lg border border-[#B08D5744] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[#B08D57] focus:outline-none"
                  />
                  <button
                    onClick={() => void sendText(typeText)}
                    disabled={!typeText.trim() || sending}
                    className="flex items-center gap-1 rounded-full border border-[#5C7A5A44] bg-[#5C7A5A14] px-3 py-2 text-xs font-medium text-[#4a6b49] transition enabled:hover:bg-[#5C7A5A28] disabled:opacity-40"
                  >
                    <Play size={13} /> {t("v354", "Send")}
                  </button>
                  <button onClick={() => { setTyping(false); setTypeText(""); }} className="text-[var(--text-muted)] transition hover:text-[var(--text)]" aria-label={t("v320", "Back")}>
                    <Square size={14} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => (recording ? stopRecording() : void beginRecording())}
                    disabled={aiThinking || sending}
                    className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition disabled:opacity-40 ${recording ? "bg-[#B5432E] text-white hover:bg-[#9c3a27]" : "bg-[var(--background)] text-[var(--primary-text)] hover:bg-[var(--background-hover)]"}`}
                  >
                    {recording ? <><span className="cj-rec-dot h-2 w-2 rounded-full bg-[var(--primary-text)]" /> <Square size={14} /> {t("v340", "Finish")}</> : <><Mic size={15} /> {t("v341", "Speak")}</>}
                  </button>
                  <button
                    onClick={() => { setTyping(true); setRecording(false); if (recorderRef.current?.state === "recording") recorderRef.current.stop(); }}
                    disabled={aiThinking || sending}
                    className="rounded-full p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill-muted)] hover:text-[var(--text)] disabled:opacity-40"
                    title={t("v339", "Write your reply…")}
                    aria-label={t("v339", "Write your reply…")}
                  >
                    <PenLine size={15} />
                  </button>
                  {speechAvailable() && (
                    <button onClick={() => setMuted((m) => !m)} className="rounded-full p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill-muted)] hover:text-[var(--text)]" aria-label={muted ? t("v342", "Unmute") : t("v343", "Mute")} title={muted ? t("v342", "Unmute") : t("v343", "Mute")}>
                      {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                  )}
                </div>
              )}
              {!recording && !transcribing && draft === null && !typing && (
                <p className="mt-1.5 text-center text-[10px] text-[var(--text-muted)]">
                  {t("v344", "Tap the bubble to play a voice message; click a word to see its meaning.")}
                </p>
              )}
            </div>
          )}

          {ended && (
            <div className="border-t border-[var(--border)] px-4 py-3">
              {!showReport ? (
                <div className="flex flex-col items-center gap-2">
                  <button
                    onClick={() => setShowReport(true)}
                    className="flex items-center gap-2 rounded-full bg-[var(--background)] px-5 py-2.5 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)]"
                  >
                    <FileWarning size={15} /> {t("v345", "Generate the report")}
                  </button>
                  <button onClick={restart} className="flex items-center gap-1 text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]">
                    <RotateCcw size={12} /> {t("v346", "Talk again")}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="cj-mono text-[10px] uppercase tracking-wider text-[#B5432E]">{t("v347", "Conversation report")}</p>
                    <button onClick={restart} className="flex items-center gap-1 text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]">
                      <RotateCcw size={12} /> {t("v346", "Talk again")}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {corrections.length === 0
                      ? t("v348", "No corrections — well spoken!")
                      : t("v349", "{n} corrections").replace("{n}", String(corrections.length))}
                    {suggestionsCount > 0 && corrections.length > 0 ? ` · ${t("v350", "{n} style suggestions").replace("{n}", String(suggestionsCount))}` : ""}
                  </p>
                  {corrections.length > 0 && (
                    <ul className="max-h-[40vh] space-y-2 overflow-y-auto cj-scrollbar">
                      {corrections.map((s, i) => (
                        <li key={i} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[13px]">
                          <p className="text-[var(--text-muted)] line-through decoration-[#B5432E] decoration-1">{s.text}</p>
                          <p className="mt-0.5 font-medium text-[#3f5a3d]">{s.correction}</p>
                          {s.note && (
                            <p className="mt-1 text-[11px] italic text-[#8a3626]">
                              <span className="cj-mono mr-1 rounded border border-[#B5432E44] bg-[#B5432E0d] px-1 py-0.5 text-[9px] uppercase not-italic">{s.note.label}</span>
                              {s.note.comment}
                            </p>
                          )}
                          <button onClick={() => addCorrectionToCarnet(s)} className="mt-1.5 flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] transition hover:bg-[var(--accent-soft)]">
                            + {t("v19", "Carnet")}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {popup && (
        <div
          ref={popupRef}
          className="cj-fade-in fixed z-40 w-[264px] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl"
          style={{ left: popup.x, top: popup.y }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="cj-display text-[15px] font-semibold text-[var(--text)]">{popup.word}</p>
            {popup.pos && <span className="text-[10px] italic text-[var(--text-muted)]">{popup.pos}</span>}
          </div>
          {popup.loading ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-[var(--text-muted)]"><Loader2 size={11} className="animate-spin" /> {t("v351", "Looking it up…")}</p>
          ) : (
            <>
              {popup.translation && <p className="mt-0.5 text-xs text-[#7a5f30]">{popup.translation}</p>}
              <p className="mt-1 text-[13px] leading-snug text-[var(--text)]">{popup.def}</p>
              <button
                onClick={popupAddRemove}
                className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${popup.saved ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--background)] text-[var(--primary-text)] hover:bg-[var(--background-hover)]"}`}
              >
                {popup.saved ? <><Check size={12} /> {t("v352", "In the notebook — tap to remove")}</> : <>+ {t("v353", "Add to notebook")}</>}
              </button>
            </>
          )}
        </div>
      )}

      {sentencePopup && (
        <div ref={sentenceRef} className="cj-fade-in fixed z-40 w-[228px] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl" style={{ left: sentencePopup.x, top: sentencePopup.y }}>
          <p className="line-clamp-2 text-[12px] italic leading-snug text-[var(--text)]">« {sentencePopup.text} »</p>
          <button
            onClick={() => void addSentenceToCarnet()}
            disabled={sentencePopup.busy}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-50"
          >
            {sentencePopup.busy ? <Loader2 size={12} className="animate-spin" /> : <NotebookPen size={12} />} {t("v353", "Add to notebook")}
          </button>
        </div>
      )}

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#5C7A5A] px-4 py-1.5 text-xs font-medium text-white shadow-lg cj-fade-in">{toast}</div>
      )}
      {errorToast && (
        <div role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#B5432E] px-4 py-1.5 text-xs font-medium text-white shadow-lg cj-fade-in">{errorToast}</div>
      )}
    </aside>
  );
}

function Check(props: { size?: number }) {
  return <svg width={props.size ?? 12} height={props.size ?? 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>;
}

function stripPunctLower(token: string): string {
  return token.toLowerCase().replace(/^[.,!?;:«»"'’()…]+/, "").replace(/[.,!?;:«»"'’()…]+$/, "");
}
