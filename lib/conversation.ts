import { keepSpokenPunctuation } from "@/lib/languages";

export interface Segment {
  text: string;
  flagged: boolean;
  note: { type: string; label: string; comment: string } | null;
  correction?: string;
  suggestion?: string;
}

export interface ChatMsg {
  role: "ai" | "user";
  text: string;
  segments?: Segment[];
}

/** Messages for one conversation, newest last. */
export function conversationHistory(messages: ChatMsg[]): { role: "ai" | "user"; text: string }[] {
  return messages.map((m) => ({ role: m.role, text: m.text }));
}

/** Join the learner's turns in order — the corpus the end-of-chat report corrects. */
export function learnerTranscripts(messages: ChatMsg[]): string[] {
  return messages.filter((m) => m.role === "user" && m.text.trim()).map((m) => m.text.trim());
}

export function segmentsFromMessages(messages: ChatMsg[]): Segment[] {
  const out: Segment[] = [];
  for (const m of messages) {
    if (m.role === "user" && Array.isArray(m.segments)) out.push(...m.segments);
  }
  return out;
}

/** Merge corrected segments back into one text per learner turn, for the report. */
export function correctedTranscripts(messages: ChatMsg[]): { original: string; corrected: string }[] {
  return messages
    .filter((m) => m.role === "user" && Array.isArray(m.segments) && m.segments.length > 0)
    .map((m) => ({
      original: m.text,
      corrected: (m.segments as Segment[]).map((s) => s.correction || s.text).join(" "),
    }));
}

export function normalizeTurn(parsed: unknown): { reply: string; segments: Segment[] } {
  if (!parsed || typeof parsed !== "object") return { reply: "", segments: [] };
  const p = parsed as { reply?: unknown; segments?: unknown };
  const reply = typeof p.reply === "string" ? p.reply.trim() : "";

  const rawSegments = Array.isArray(p.segments) ? p.segments : [];
  const segments: Segment[] = rawSegments
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object" && typeof (s as Record<string, unknown>).text === "string" && String((s as Record<string, unknown>).text).trim().length > 0)
    .map((s) => {
      const text = String(s.text).trim();
      const noteObj = s.note && typeof s.note === "object" ? (s.note as Record<string, unknown>) : null;
      return keepSpokenPunctuation({
        text,
        flagged: Boolean(s.flagged),
        note: noteObj && typeof noteObj.type === "string"
          ? { type: noteObj.type, label: String(noteObj.label ?? ""), comment: String(noteObj.comment ?? "") }
          : null,
        correction: typeof s.correction === "string" && s.correction.trim() ? s.correction.trim() : text,
        suggestion: typeof s.suggestion === "string" && s.suggestion.trim() ? s.suggestion.trim() : undefined,
      });
    });

  return { reply, segments };
}

export const CONVERSATION_STORAGE_PREFIX = "cj-conversation-day5-";

export function conversationStorageKey(sourceSeg: string): string {
  return `${CONVERSATION_STORAGE_PREFIX}${sourceSeg}`;
}
