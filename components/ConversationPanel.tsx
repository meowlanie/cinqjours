"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Square, Pause, Play, Plus, Check, Volume2, VolumeX, ChevronDown, ChevronUp, ChevronLeft, PenLine, Loader2, MessagesSquare, RotateCcw, Send, X } from "lucide-react";
import { t, getLangCodes, getUiLocale } from "@/lib/settings";
import { writeLs } from "@/lib/storage";
import { playProfessorVoice, stopSpeech } from "@/lib/speech";
import { conversationStorageKey, type ChatMsg, type Segment } from "@/lib/conversation";
import { useTranscriptPopups, stripPunct, getSavedSentenceIndices, decorationClass } from "@/components/TranscriptPopups";
import { isStyleSuggestion } from "@/lib/languages";

const MAX_TURNS = 20;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

type PanelMsg = ChatMsg & { id: number };

export function ConversationPanel({
  sourceText,
  sourceId,
  level,
  addVocab,
  savedWords,
  savedSentences,
  savedCorrections,
  notes,
  setNote,
  removeVocabByWord,
}: {
  sourceText: string;
  sourceId: string | null;
  level: string;
  addVocab: (e: { word: string; def: string; context?: string; translation?: string; sourceId?: string; surface?: string; type?: "vocab" | "phrase" | "correction" }) => void;
  savedWords: Set<string>;
  savedSentences: string[];
  savedCorrections: Set<string>;
  notes: Record<string, string>;
  setNote: (word: string, note: string) => void;
  removeVocabByWord: (word: string) => void;
}) {
  const storageKey = conversationStorageKey(sourceId || "none");

  const initial = useMemo(() => {
    if (typeof window === "undefined") return { messages: [] as PanelMsg[], ended: false };
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      const messages = Array.isArray(parsed?.messages) ? parsed.messages : [];
      // The corrections report outlives tab switches (meowlanie 2026-12-27):
      // it stays until « Reparler », so its flag is stored with the messages.
      return { messages, ended: parsed?.ended === true && messages.length > 0 };
    } catch { return { messages: [] as PanelMsg[], ended: false }; }
  }, [storageKey]);

  const [messages, setMessages] = useState<PanelMsg[]>(initial.messages);
  const [started, setStarted] = useState(initial.messages.length > 0);
  const [aiThinking, setAiThinking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [ended, setEnded] = useState(initial.ended);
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
  const idSeq = useRef(0);
  // Unique, sortable ids — created in event handlers, never during render.
  const nextId = () => {
    if (idSeq.current === 0) idSeq.current = Math.max(Date.now(), ...messages.map((m) => m.id), 0);
    return ++idSeq.current;
  };

  useEffect(() => {
    if (started && messages.length > 0) {
      try { writeLs(storageKey, JSON.stringify({ messages, ended })); } catch { /* ignore */ }
    }
  }, [messages, storageKey, started, ended]);

  /* ---- recording — same gestures as the day-1 recorder: tap to pause and
     resume, hold 2 s to finish. Refs declared up front so the unmount effect
     below can reach them. ---- */
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    stopSpeech();
    if (timerRef.current) clearInterval(timerRef.current);
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, aiThinking, draft, recording]);

  useEffect(() => {
    if (!toast && !errorToast) return;
    const id = setTimeout(() => { setToast(null); setErrorToast(null); }, 2600);
    return () => clearTimeout(id);
  }, [toast, errorToast]);

  // Same transcript interaction as the Day 1 source: dictionary, phrase
  // translation, note, carnet — including the same solid card.
  const { onWordClick, handleMouseUp, popups } = useTranscriptPopups({
    notes, setNote, addVocab, savedWords, savedSentences, removeVocabByWord,
    sourceId, notify: setToast,
    fullText: () => messages.filter((m) => m.role === "ai").map((m) => m.text).join(" "),
    cardZClass: "z-40",
  });

  // Day 1's report split, kept verbatim: real corrections, plus style
  // suggestions for turns that were correct but awkward.
  const corrections = useMemo(
    () => messages.flatMap((m) => (m.role === "user" && Array.isArray(m.segments) ? m.segments.filter((s) => s.flagged && s.correction && s.correction !== s.text) : [])),
    [messages]
  );
  const suggestions = useMemo(
    () => messages.flatMap((m) => (m.role === "user" && Array.isArray(m.segments) ? m.segments.filter(isStyleSuggestion) : [])),
    [messages]
  );

  // The latest mute choice, read at speech time — a reply that was already in
  // flight must respect a toggle made while "The professor is replying…".
  const mutedRef = useRef(false);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

  const say = (text: string) => {
    if (mutedRef.current) return;
    void playProfessorVoice(text, getLangCodes().targetLang, () => !mutedRef.current);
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
    const ok = await requestTurn([], "", true);
    if (!ok) setStarted(false);
  };

  const restart = () => {
    stopSpeech();
    setMessages([]);
    setRevealed(new Set());
    setEnded(false);
    setDraft(null);
    try { window.localStorage.removeItem(storageKey); } catch { /* ignore */ }
    void requestTurn([], "", true);
  };

  /* ---- recording — same gestures as the day-1 recorder: tap to pause and
     resume, hold 2 s to finish ---- */
  const clearHoldTimer = () => {
    if (holdTimerRef.current) { clearTimeout(holdTimerRef.current); holdTimerRef.current = null; }
  };
  const clearTickTimer = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const beginRecording = async () => {
    setErrorToast(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        clearTickTimer();
        clearHoldTimer();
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
          setPaused(false);
          setSeconds(0);
          setHolding(false);
        }
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
      setPaused(false);
      setSeconds(0);
      clearTickTimer();
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setDraft(null);
    } catch {
      setErrorToast(t("v10", "Le micro n'est pas accessible dans cet aperçu (permissions bloquées).\n        Dans un navigateur classique (Chrome/Firefox), ce bouton enregistre votre voix et permet une réécoute immédiate."));
    }
  };

  const stopRecording = () => {
    clearTickTimer();
    clearHoldTimer();
    recorderRef.current?.stop();
  };

  const togglePause = () => {
    const mr = recorderRef.current;
    if (!mr) return;
    if (mr.state === "recording") {
      mr.pause();
      setPaused(true);
      clearTickTimer();
    } else if (mr.state === "paused") {
      mr.resume();
      setPaused(false);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    }
  };

  const onRecordPointerDown = () => {
    setHolding(true);
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      stopRecording();
    }, 2000);
  };

  const onRecordPointerUp = () => {
    setHolding(false);
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
      togglePause();
    }
  };

  const cancelRecordHold = () => {
    setHolding(false);
    clearHoldTimer();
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

  const addCorrectionToCarnet = (s: Segment) => {
    addVocab({ word: s.correction || s.text, def: s.note?.comment || t("v56", "Correction enregistrée."), context: s.text, type: "correction" });
    setToast(t("v57", "Correction ajoutée au carnet"));
  };

  // The day-1 carnet toggle, same markup and keys as CorrectedCopy's rows:
  // saved → tick + accent shade, pressing again removes. One function, one look.
  const CarnetButton = ({ s }: { s: Segment }) => {
    const textToCheck = (s.correction || s.text).toLowerCase();
    const isSaved = savedCorrections.has(textToCheck);
    return isSaved ? (
      <button
        onClick={() => removeVocabByWord(textToCheck)}
        className="mt-1.5 flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] transition hover:bg-[var(--accent-soft)]"
        title={t("v106", "Supprimer")}
      >
        <Check size={11} />  {t("v19", "Carnet")}
      </button>
    ) : (
      <button
        onClick={() => addCorrectionToCarnet(s)}
        className="mt-1.5 flex items-center gap-1 rounded-full border border-[#B08D5744] bg-[#B08D5714] px-2 py-0.5 text-[11px] font-medium text-[#7a5f30] transition hover:bg-[#B08D5728]"
        title={t("v18", "Ajouter au carnet")}
      >
        <Plus size={11} />  {t("v19", "Carnet")}
      </button>
    );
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

  // Day 1's decoration ladder — saved word gold, noted word blue, saved or
  // noted sentence soft wash — and the same word-click popover.
  const notedSentences = useMemo(
    () => Object.keys(notes).filter((k) => k.split(/\s+/).length > 1),
    [notes]
  );

  const renderTokens = (text: string) => {
    const savedIdx = getSavedSentenceIndices(text, savedSentences);
    const notedIdx = getSavedSentenceIndices(text, notedSentences);
    let wordPos = 0;
    if (getLangCodes().targetLang === "zh") {
      return Array.from(new Intl.Segmenter("zh", { granularity: "word" }).segment(text)).map(({ segment }, j) => {
        const idx = wordPos++;
        const cls = decorationClass({
          isSavedWord: savedWords.has(stripPunct(segment)),
          hasNote: notes[stripPunct(segment)],
          inSavedSentence: savedIdx.has(idx),
          inNotedSentence: notedIdx.has(idx),
        });
        return (
          <span key={j} onClick={(e) => onWordClick(e, segment, text)} className={`cursor-pointer transition hover:bg-[#C1974B33] ${cls}`}>
            {segment}
          </span>
        );
      });
    }
    return text.split(/(\s+)/).map((token, j) => {
      if (token.trim() === "") {
        const inSavedRun = savedIdx.has(wordPos - 1) && savedIdx.has(wordPos);
        const inNotedRun = notedIdx.has(wordPos - 1) && notedIdx.has(wordPos);
        return (
          <span key={j} className={inSavedRun ? "bg-[#B08D5733]" : inNotedRun ? "bg-[#4A90D933]" : ""}>
            {token}
          </span>
        );
      }
      const idx = wordPos++;
      const cls = decorationClass({
        isSavedWord: savedWords.has(stripPunct(token)),
        hasNote: notes[stripPunct(token)],
        inSavedSentence: savedIdx.has(idx),
        inNotedSentence: notedIdx.has(idx),
      });
      return (
        <span key={j} onClick={(e) => onWordClick(e, token, text)} className={`cursor-pointer transition hover:bg-[#C1974B33] ${cls}`}>
          {token}
        </span>
      );
    });
  };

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
            onClick={() => { setEnded(true); stopSpeech(); }}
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
                      <span className="flex items-center gap-[2px]" aria-hidden>
                        {[3, 6, 9, 6, 4].map((h, i) => <span key={i} className="w-[3px] rounded-full bg-[var(--accent-text)]" style={{ height: h, opacity: 0.7 }} />)}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--accent-text)]">
                        {transcriptVisible(m.id) ? t("v331", "Hide transcript") : t("v332", "Voice message — tap for transcript")}
                      </span>
                      {transcriptVisible(m.id) ? <ChevronUp size={13} className="ml-auto shrink-0 text-[var(--text-muted)]" /> : <ChevronDown size={13} className="ml-auto shrink-0 text-[var(--text-muted)]" />}
                    </button>
                    {transcriptVisible(m.id) && (
                      <div onMouseUp={handleMouseUp} className="mt-1.5 rounded-2xl rounded-tl-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed text-[var(--text)]">
                        {renderTokens(m.text)}
                        <button onClick={() => say(m.text)} className="mt-1 flex items-center gap-1 text-[10px] text-[var(--text-muted)] transition hover:text-[var(--text)]">
                          <Volume2 size={11} /> {t("v333", "Play again")}
                        </button>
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
                <p className="flex items-center justify-center py-2 text-xs text-[var(--text-muted)]" aria-label={t("v335", "Transcribing…")} role="status">
                  <Loader2 size={13} className="animate-spin" />
                </p>
              ) : draft !== null && !editing ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void sendText(draft)}
                      disabled={!draft.trim() || sending}
                      className="flex items-center gap-1.5 rounded-full bg-[var(--background)] px-4 py-2 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-40"
                    >
                      {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} {t("v336", "Send directly")}
                    </button>
                    <button
                      onClick={() => setEditing(true)}
                      disabled={sending}
                      className="flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-80 disabled:opacity-40"
                    >
                      <PenLine size={13} /> {t("v337", "Review transcript first")}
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
                      {sending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} {t("v318", "Use this transcript")}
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
                    title={t("v354", "Send")}
                    aria-label={t("v354", "Send")}
                  >
                    {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  </button>
                  <button onClick={() => { setTyping(false); setTypeText(""); }} className="text-[var(--text-muted)] transition hover:text-[var(--text)]" aria-label={t("v320", "Back")} title={t("v320", "Back")}>
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  {recording ? (
                    <button
                      onPointerDown={onRecordPointerDown}
                      onPointerUp={onRecordPointerUp}
                      onPointerLeave={cancelRecordHold}
                      onPointerCancel={cancelRecordHold}
                      className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition select-none touch-none ${
                        !paused ? "bg-[#B5432E] text-white hover:bg-[#9c3a27]" : "bg-[var(--background)] text-[var(--primary-text)] hover:bg-[var(--background-hover)]"
                      } ${holding ? "scale-95 opacity-80" : ""}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${!paused ? "cj-rec-dot bg-[var(--primary-text)]" : "bg-[var(--background)]"}`} />
                      {!paused ? <Pause size={14} /> : <Play size={14} />}
                      {holding ? t("v205", "Finish…") : !paused ? t("v243", "Pause") : t("v206", "Resume")} · {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
                    </button>
                  ) : (
                    <button
                      onClick={() => void beginRecording()}
                      disabled={aiThinking || sending}
                      className="flex items-center gap-2 rounded-full bg-[var(--background)] px-5 py-2.5 text-sm font-medium text-[var(--primary-text)] transition hover:bg-[var(--background-hover)] disabled:opacity-40"
                    >
                      <Mic size={15} /> {t("v341", "Speak")}
                    </button>
                  )}
                  <button
                    onClick={() => { setTyping(true); setRecording(false); setPaused(false); clearTickTimer(); clearHoldTimer(); if (recorderRef.current?.state === "recording" || recorderRef.current?.state === "paused") recorderRef.current.stop(); }}
                    disabled={aiThinking || sending}
                    className="rounded-full p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill-muted)] hover:text-[var(--text)] disabled:opacity-40"
                    title={t("v339", "Write your reply…")}
                    aria-label={t("v339", "Write your reply…")}
                  >
                    <PenLine size={15} />
                  </button>
                  <button onClick={() => { if (!muted) stopSpeech(); setMuted((m) => !m); }} className="rounded-full p-2 text-[var(--text-muted)] transition hover:bg-[var(--fill-muted)] hover:text-[var(--text)]" aria-label={muted ? t("v342", "Unmute") : t("v343", "Mute")} title={muted ? t("v342", "Unmute") : t("v343", "Mute")}>
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                </div>
              )}
              {recording ? (
                <p className="mt-1.5 text-center text-[10px] text-[var(--text-muted)]">{t("v11", "Tap briefly to pause · hold 2 s to finish")}</p>
              ) : (!transcribing && draft === null && !typing && (
                <p className="mt-1.5 text-center text-[10px] text-[var(--text-muted)]">
                  {t("v344", "Press \"End conversation\" to generate your corrections report.")}
                </p>
              ))}
            </div>
          )}

          {ended && (
            <div className="border-t border-[var(--border)] px-4 py-3">
              <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="cj-mono text-[10px] uppercase tracking-wider text-[#B5432E]">{t("v347", "Conversation report")}</p>
                    <button onClick={restart} className="flex items-center gap-1 text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]">
                      <RotateCcw size={12} /> {t("v346", "Talk again")}
                    </button>
                  </div>
                  {corrections.length === 0 && suggestions.length === 0 && (
                    <p className="text-xs text-[var(--text-muted)]">{t("v348", "No corrections — well spoken!")}</p>
                  )}
                  {(corrections.length > 0 || suggestions.length > 0) && (
                    <ul className="max-h-[40vh] space-y-2 overflow-y-auto cj-scrollbar">
                      {corrections.map((s, i) => (
                        <li key={`c-${i}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[13px]">
                          <p className="text-[var(--text-muted)] line-through decoration-[#B5432E] decoration-1">{s.text}</p>
                          <p className="mt-0.5 font-medium text-[#3f5a3d]">{s.correction}</p>
                          <p className="mt-1 text-[11px] italic text-[#8a3626]">
                            <span className="cj-mono mr-1 rounded border border-[#B5432E44] bg-[#B5432E0d] px-1 py-0.5 text-[9px] uppercase not-italic">{s.note?.label || t("v220", "Correction")}</span>
                            {s.note?.comment || t("v17", "Correction effectuée.")}
                          </p>
                          <CarnetButton s={s} />
                        </li>
                      ))}
                      {suggestions.map((s, i) => (
                        <li key={`s-${i}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[13px]">
                          <p className="text-[var(--text-muted)]">"{s.text}"</p>
                          <p className="mt-0.5 font-medium text-[#3f5a3d]">
                            <span className="cj-mono mr-1 rounded border border-[#5C7A5A44] bg-[#5C7A5A0d] px-1 py-0.5 text-[9px] uppercase">{t("v222", "Style")}</span>
                            {s.suggestion}
                          </p>
                          {s.note?.comment && (
                            <p className="mt-1 text-[11px] italic text-[#3f5a3d]">{s.note.comment}</p>
                          )}
                          <CarnetButton s={s} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
            </div>
          )}
        </>
      )}

      {popups}

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#5C7A5A] px-4 py-1.5 text-xs font-medium text-white shadow-lg cj-fade-in">{toast}</div>
      )}
      {errorToast && (
        <div role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#B5432E] px-4 py-1.5 text-xs font-medium text-white shadow-lg cj-fade-in">{errorToast}</div>
      )}
    </aside>
  );
}
