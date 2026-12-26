import type { LangCode } from "@/lib/languages";

const LOCALE_OF: Record<LangCode, string> = {
  fr: "fr-FR",
  en: "en-GB",
  de: "de-DE",
  zh: "zh-CN",
};

export function speechAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/* Chrome and Safari hand back an empty voice list until the real one loads
   asynchronously (voiceschanged). Without a cached, language-matched voice
   the browser silently speaks the target language in the UI voice — a French
   sentence with an English accent. So: keep the list warm and pick carefully. */
let voicesCache: SpeechSynthesisVoice[] = [];
let voicesWatched = false;
let currentAudio: HTMLAudioElement | null = null;

function refreshVoices(): void {
  const list = window.speechSynthesis.getVoices();
  if (list.length) voicesCache = list;
}

function watchVoices(): void {
  if (voicesWatched) return;
  voicesWatched = true;
  refreshVoices();
  try { window.speechSynthesis.addEventListener("voiceschanged", refreshVoices); } catch { /* ignore */ }
}

function pickVoice(locale: string): SpeechSynthesisVoice | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/_/g, "-");
  const prefix = norm(locale).slice(0, 2);
  const matching = voicesCache.filter((v) => norm(v.lang).startsWith(prefix));
  if (!matching.length) return undefined;
  const exact = matching.filter((v) => norm(v.lang) === norm(locale));
  const pool = exact.length ? exact : matching;
  // Local (on-device) voices are the natural-sounding ones; the network
  // voices are the flat, mechanical ones — prefer the former.
  return pool.find((v) => v.localService) ?? pool[0];
}

function speakNow(text: string, locale: string, onEnd?: () => void): void {
  try {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = locale;
    const voice = pickVoice(locale);
    if (voice) utter.voice = voice;
    utter.rate = 0.95;
    if (onEnd) {
      utter.onend = () => onEnd();
      utter.onerror = () => onEnd();
    }
    window.speechSynthesis.speak(utter);
  } catch {
    onEnd?.();
  }
}

/**
 * Read `text` aloud in the target language through the browser's built-in
 * speech synthesis — the last-resort voice. playProfessorVoice() prefers a
 * natural server voice and lands here when it can't. onEnd fires when
 * playback stops (immediately when synthesis is unavailable, so callers can
 * still settle UI).
 */
export function speakText(text: string, lang: LangCode, onEnd?: () => void): void {
  if (!speechAvailable() || !text.trim()) {
    onEnd?.();
    return;
  }
  try { if (currentAudio) { currentAudio.pause(); currentAudio = null; } } catch { /* ignore */ }
  try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  watchVoices();
  const locale = LOCALE_OF[lang] ?? lang;
  if (voicesCache.length === 0) {
    // Voice list still loading: retry once when it arrives so the very first
    // message doesn't get read in the wrong language accent.
    let settled = false;
    const go = () => {
      if (settled) return;
      settled = true;
      try { window.speechSynthesis.removeEventListener("voiceschanged", go); } catch { /* ignore */ }
      speakNow(text, locale, onEnd);
    };
    try { window.speechSynthesis.addEventListener("voiceschanged", go); } catch { /* ignore */ }
    window.setTimeout(go, 600);
    return;
  }
  speakNow(text, locale, onEnd);
}

/**
 * The professor's preferred voice: ask the server for a natural neural
 * recording of `text` and play it. `shouldPlay` is re-checked when the audio
 * lands, so a mute toggled while it streamed is respected. Any failure —
 * offline, quota, the route being cold — falls back to speakText(), so a
 * voice message is never lost, only slightly less human.
 */
export async function playProfessorVoice(text: string, lang: LangCode, shouldPlay?: () => boolean): Promise<void> {
  if (!text.trim()) return;
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    if (!blob.size || (shouldPlay && !shouldPlay())) return;
    stopSpeech();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    currentAudio = audio;
    const done = () => {
      if (currentAudio === audio) currentAudio = null;
      URL.revokeObjectURL(url);
    };
    audio.onended = done;
    audio.onerror = done;
    await audio.play();
  } catch {
    if (shouldPlay && !shouldPlay()) return;
    speakText(text, lang);
  }
}

export function stopSpeech(): void {
  if (currentAudio) {
    try { currentAudio.pause(); } catch { /* ignore */ }
    currentAudio = null;
  }
  if (speechAvailable()) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}
