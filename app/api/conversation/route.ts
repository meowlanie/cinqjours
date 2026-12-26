import { NextResponse } from "next/server";
import { aiChat, parseJson } from "@/lib/ai";
import { professorOf, inLang, apiMessage, registerStyleRule, punctuationRule, correctionCategoryLabel, type LangCode } from "@/lib/languages";
import { limitAiCalls } from "@/lib/rateLimit";
import { normalizeTurn, type ChatMsg } from "@/lib/conversation";

export const runtime = "nodejs";

const LEVEL_HINT: Record<string, string> = {
  beginner: "Use simple, high-frequency words and short sentences (A1-A2). Ask one concrete question at a time.",
  intermediate: "Use natural everyday language (B1-B2).",
  advanced: "Use rich, idiomatic language (C1-C2) and open-ended questions.",
};

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    reply: { type: "STRING" },
    segments: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          correction: { type: "STRING" },
          flagged: { type: "BOOLEAN" },
          note: {
            type: "OBJECT",
            nullable: true,
            properties: {
              type: { type: "STRING" },
              label: { type: "STRING" },
              comment: { type: "STRING" },
            },
            required: ["type", "label", "comment"],
          },
          suggestion: { type: "STRING", nullable: true },
        },
        required: ["text", "correction", "flagged", "note"],
      },
    },
  },
  required: ["reply", "segments"],
};

export function buildPrompt(opts: {
  source: string;
  history: ChatMsg[];
  latest: string;
  firstTurn: boolean;
  target: LangCode;
  translation: LangCode;
  level: string;
}): string {
  const labels = {
    grammar: correctionCategoryLabel(opts.translation, "grammar"),
    spelling: correctionCategoryLabel(opts.translation, "spelling"),
    conjugation: correctionCategoryLabel(opts.translation, "conjugation"),
    agreement: correctionCategoryLabel(opts.translation, "agreement"),
    syntax: correctionCategoryLabel(opts.translation, "syntax"),
    vocabulary: correctionCategoryLabel(opts.translation, "vocabulary"),
  };
  const historyBlock = opts.history
    .map((m) => `${m.role === "ai" ? "PROFESSOR" : "LEARNER"}: ${m.text}`)
    .join("\n")
    .slice(0, 6000);

  const correctionBlock = opts.firstTurn
    ? `The learner has not spoken yet. Return "segments": [].`
    : `The learner's LAST spoken message (transcribed, so expect transcription noise) is:
"""${opts.latest}"""

Split that last message into sentences and correct only objective, verifiable errors: spelling, grammar, conjugation, agreement, incorrect vocabulary, syntax. Transcription artifacts (a word mis-heard) are NOT errors — when in doubt, flagged=false.
${punctuationRule("speaking", "en")}
${registerStyleRule("speaking", "en")}
For each sentence:
- "text": the sentence unchanged.
- "correction": the corrected sentence (identical to "text" if no objective error).
- "flagged": true only if the sentence contains at least one objective error.
- "note": if flagged=true, {"type":"<grammar/spelling/conjugation/agreement/syntax/vocabulary>", "label":"<short label>", "comment":"<concise explanation, in ${inLang(opts.translation)}>"}. Otherwise null.
Use these category labels in ${inLang(opts.translation)}: grammar = "${labels.grammar}", spelling = "${labels.spelling}", conjugation = "${labels.conjugation}", agreement = "${labels.agreement}", syntax = "${labels.syntax}", vocabulary = "${labels.vocabulary}".
Add "suggestion" (a more natural spoken reformulation) ONLY when the sentence has no objective error (flagged=false). A suggestion rephrases — it never fixes grammar, spelling or conjugation. If flagged=true, "suggestion" must be null.`;

  return `You are ${professorOf(opts.target)}, chatting with a learner about a text they are studying. Speak ${inLang(opts.target)} only.
Level: ${LEVEL_HINT[opts.level] ?? LEVEL_HINT.advanced}

SOURCE TEXT (${inLang(opts.target)}):
"""${opts.source.slice(0, 6000)}"""

CONVERSATION SO FAR:
${historyBlock || "(none — you open the conversation)"}

${correctionBlock}

Then write your NEXT message to the learner ("reply", 1-3 sentences):
- react briefly and warmly to what the learner said (on the very first turn, greet them and introduce what you want to discuss);
- then ask exactly ONE question about the source content (ideas, opinions, details) to keep the conversation going;
- never mention corrections, grammar or scores in "reply"; corrections are silent and appear later in a report.

Respond ONLY in JSON: {"reply":"...", "segments":[...]}`;
}

export async function POST(req: Request) {
  const limited = limitAiCalls(req, "conversation");
  if (limited) return limited;

  let body: { source?: string; history?: ChatMsg[]; latest?: string; firstTurn?: boolean; target?: string; translation?: string; level?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: apiMessage("fr", "invalid_body") }, { status: 400 });
  }

  const source = (body.source || "").trim();
  const target = (body.target || "fr") as LangCode;
  const translation = (body.translation || "en") as LangCode;
  const firstTurn = body.firstTurn === true;
  const latest = (body.latest || "").trim();
  const history = Array.isArray(body.history)
    ? body.history
        .filter((m) => m && typeof m.text === "string" && m.text.trim() && (m.role === "ai" || m.role === "user"))
        .slice(-12)
    : [];

  if (!source) return NextResponse.json({ error: apiMessage(target, "source_missing") }, { status: 400 });
  if (!firstTurn && !latest) return NextResponse.json({ error: apiMessage(target, "text_missing") }, { status: 400 });

  if (!process.env.DEEPSEEK_API_KEY) {
    return NextResponse.json({ reply: "", segments: [], fallback: true });
  }

  try {
    const raw = await aiChat(
      [{ role: "user", content: buildPrompt({ source, history, latest, firstTurn, target, translation, level: body.level || "advanced" }) }],
      { maxTokens: 4000, responseSchema: RESPONSE_SCHEMA }
    );
    const parsed = parseJson(raw);
    const turn = normalizeTurn(parsed);
    if (!turn.reply) {
      return NextResponse.json({ reply: "", segments: turn.segments, fallback: true });
    }
    return NextResponse.json({ reply: turn.reply, segments: turn.segments, fallback: false });
  } catch (err) {
    console.error("[conversation] ERROR:", err instanceof Error ? err.message : err);
    const status = (err as { status?: number })?.status;
    if (status === 429) {
      return NextResponse.json({ reply: "", segments: [], fallback: true, quotaExceeded: true, message: apiMessage(target, "quota") }, { status: 429 });
    }
    return NextResponse.json({ reply: "", segments: [], fallback: true, error: err instanceof Error ? err.message : apiMessage(target, "ai_error") });
  }
}
