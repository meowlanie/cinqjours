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

/**
 * Read `text` aloud in the target language through the browser's built-in
 * speech synthesis — the AI's "voice message". No server TTS exists in this
 * app, so the voice is the platform's own. onEnd fires when playback stops
 * (immediately when synthesis is unavailable, so callers can still settle UI).
 */
export function speakText(text: string, lang: LangCode, onEnd?: () => void): void {
  if (!speechAvailable() || !text.trim()) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = LOCALE_OF[lang] ?? lang;
    const prefix = utter.lang.slice(0, 2).toLowerCase();
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(prefix));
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

export function stopSpeech(): void {
  if (speechAvailable()) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}
