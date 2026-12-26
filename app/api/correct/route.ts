import { NextResponse } from "next/server";
import { aiChat, parseJson } from "@/lib/ai";
import { professorOf, inLang, correctionCategoryLabel, apiMessage, keepSpokenPunctuation, isStyleSuggestion, punctuationRule, registerStyleRule, type CorrectionTask, type LangCode } from "@/lib/languages";
import { limitAiCalls } from "@/lib/rateLimit";

export const runtime = "nodejs";

type Task = CorrectionTask;

interface Segment {
  text: string;
  flagged: boolean;
  note: { type: string; label: string; comment: string } | null;
  correction?: string;
  suggestion?: string;
}

function fallbackSegments(text: string): Segment[] {
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  return sentences.map((s) => ({ text: s, flagged: false, note: null, correction: s }));
}

export function buildPrompt(task: Task, userText: string, sourceText: string, target: LangCode = "fr", translation: LangCode = "en") {
  const source = sourceText.trim();

  const labels = {
    grammar: correctionCategoryLabel(translation, "grammar"),
    spelling: correctionCategoryLabel(translation, "spelling"),
    conjugation: correctionCategoryLabel(translation, "conjugation"),
    agreement: correctionCategoryLabel(translation, "agreement"),
    syntax: correctionCategoryLabel(translation, "syntax"),
    vocabulary: correctionCategoryLabel(translation, "vocabulary"),
  };

  // French target keeps the original French instructions verbatim.
  if (target === "fr") {
    const taskDescFr: Record<Task, string> = {
      summary: "L'apprenant a rédigé un résumé (80-120 mots) d'un texte source.",
      writing: "L'apprenant a rédigé un texte argumentatif (120-180 mots) en lien avec un texte source.",
      speaking: "Voici la transcription d'un enregistrement oral de l'apprenant.",
      journal: "L'apprenant a rédigé une entrée de journal personnel.",
    };
    const sourceBlock = source.trim()
      ? `

TEXTE SOURCE (${inLang(target)}) :
"""${source.trim().slice(0, 6000)}"""

Utilise ce texte source comme référence : signale les phrases qui le contredisent ou n'en rendent pas fidèlement le contenu ; une reformulation correcte n'est pas une erreur.`
      : "";

    const errorsFr = task === "speaking"
      ? "orthographe, grammaire, conjugaison, accord, vocabulaire incorrect, syntaxe"
      : "orthographe, grammaire, conjugaison, accord, ponctuation, vocabulaire incorrect, syntaxe";

    return `${professorOf(target)}. ${taskDescFr[task]}

TEXTE DE L'APPRENANT :
"""${userText}"""${sourceBlock}

Corrige uniquement les erreurs objectives vérifiables : ${errorsFr}${source.trim() ? ", infidélité au texte source" : ""}.

En cas de doute, laisse flagged=false.
${registerStyleRule(task, "fr")}
${punctuationRule(task, "fr")}

Découpe le texte en phrases. Pour chaque phrase :
- "text" : la phrase originale INCHANGÉE.
- "correction" : la phrase corrigée (identique à "text" si aucune erreur objective).
- "flagged" : true si la phrase contient au moins une erreur objective.
  - "note" : si flagged=true, un objet JSON {"type":"<grammaire/orthographe/conjugaison/accord/syntaxe/vocabulaire${source.trim() ? "/infidélité au texte source" : ""}>", "label":"<étiquette courte, en ${inLang(translation)}>", "comment":"<explication concise du point corrigé, en ${inLang(translation)}>"}. Sinon null.
- "suggestion" : seulement si la phrase est correcte (flagged=false) mais maladroite, lourde ou peu naturelle — une reformulation plus fluide, jamais une correction. Sur une phrase signalée avec une faute : null.

Réponds UNIQUEMENT en JSON : {"segments":[...]}`;
  }

  const taskDesc: Record<Task, string> = {
    summary: "The learner wrote a summary (80-120 words) of a source text.",
    writing: "The learner wrote an argumentative text (120-180 words) related to a source text.",
    speaking: "Here is the transcript of the learner's oral recording.",
    journal: "The learner wrote a personal journal entry.",
  };

  const sourceBlock = source.trim()
    ? `

SOURCE TEXT (${inLang(target)}):
"""${source.trim().slice(0, 6000)}"""

Use this source text as a reference: flag sentences that contradict it or do not faithfully reflect its content; a correct reformulation is not an error.`
    : "";

  const errors = task === "speaking"
    ? "spelling, grammar, conjugation, agreement, incorrect vocabulary, syntax"
    : "spelling, grammar, conjugation, agreement, punctuation, incorrect vocabulary, syntax";
  const styleNote = registerStyleRule(task, "en");

  const britishSpelling = target === "en" || translation === "en"
    ? "  - Prefer British spelling (e.g. colour, organise, centre); American variants are also accepted.\n"
    : "";

  return `${professorOf(target)}. ${taskDesc[task]}

LEARNER'S TEXT:
"""${userText}"""${sourceBlock}

Correct only objective, verifiable errors: ${errors}${source.trim() ? ", lack of faithfulness to the source text" : ""}.

When in doubt, set flagged=false.
${britishSpelling}${styleNote}
${punctuationRule(task, "en")}

Split the text into sentences. For each sentence:
- "text": the original sentence UNCHANGED.
- "correction": the corrected sentence (identical to "text" if no objective error).
- "flagged": true if the sentence contains at least one objective error.
  - "note": if flagged=true, an object {"type":"<grammar/spelling/conjugation/agreement/syntax/vocabulary${source.trim() ? "/faithfulness" : ""}>", "label":"<short label, in ${inLang(translation)}>", "comment":"<concise explanation of the correction, in ${inLang(translation)}>"}. Otherwise null.
- "suggestion": only when the sentence is correct (flagged=false) but awkward, heavy or unnatural — a more fluent rephrasing, never a correction. On a flagged sentence: null.

Use these category labels in ${inLang(translation)}: grammar = "${labels.grammar}", spelling = "${labels.spelling}", conjugation = "${labels.conjugation}", agreement = "${labels.agreement}", syntax = "${labels.syntax}", vocabulary = "${labels.vocabulary}".

Respond ONLY in JSON: {"segments":[...]}`;
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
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
  required: ["segments"],
};

export async function POST(req: Request) {
  const limited = limitAiCalls(req, "correct");
  if (limited) return limited;

  let body: { task?: Task; text?: string; source?: string; target?: string; translation?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: apiMessage("fr", "invalid_body") }, { status: 400 });
  }

  const task = body.task || "summary";
  const userText = (body.text || "").trim();
  const source = (body.source || "").trim();
  const target = (body.target || "fr") as LangCode;
  const translation = (body.translation || "en") as LangCode;
  if (!userText) return NextResponse.json({ error: apiMessage(target, "text_missing") }, { status: 400 });

  if (!process.env.DEEPSEEK_API_KEY) {
    return NextResponse.json({ segments: fallbackSegments(userText), fallback: true });
  }

  try {
    const raw = await aiChat([
      { role: "user", content: buildPrompt(task, userText, source, target, translation) },
    ], { maxTokens: 8000, responseSchema: RESPONSE_SCHEMA });

    const parsed = parseJson(raw) as { segments?: Segment[] } | null;

    if (!parsed || !Array.isArray(parsed.segments)) {
      return NextResponse.json({ segments: fallbackSegments(userText), fallback: true });
    }

    const safeSegments = parsed.segments
      .filter((s) => s && typeof s.text === "string" && s.text.trim())
      .map((s) => {
        const segment = {
          text: s.text.trim(),
          flagged: Boolean(s.flagged),
          note: s.note && typeof s.note === "object" ? s.note : null,
          correction: typeof s.correction === "string" && s.correction.trim() ? s.correction.trim() : s.text.trim(),
          suggestion: typeof s.suggestion === "string" && s.suggestion.trim() ? s.suggestion.trim() : undefined,
        };
        return task === "speaking" ? keepSpokenPunctuation(segment) : { ...segment, suggestion: isStyleSuggestion(segment) ? segment.suggestion : undefined };
      });

    return NextResponse.json({
      segments: safeSegments.length > 0 ? safeSegments : fallbackSegments(userText),
      fallback: false,
    });
  } catch (err) {
    console.log("[correct] ERROR:", err instanceof Error ? err.message : err);
    const status = (err as { status?: number })?.status;
    if (status === 429) {
      return NextResponse.json({
        segments: fallbackSegments(userText),
        fallback: true,
        quotaExceeded: true,
        message: apiMessage(target, "quota"),
      }, { status: 429 });
    }
    return NextResponse.json({
      segments: fallbackSegments(userText),
      fallback: true,
      error: err instanceof Error ? err.message : apiMessage(target, "ai_error"),
    });
  }
}
