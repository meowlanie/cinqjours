import { NextResponse } from "next/server";
import { aiChat, parseJson } from "@/lib/ai";
import { llmName, inLang, apiMessage, type LangCode } from "@/lib/languages";
import { limitAiCalls } from "@/lib/rateLimit";

export const runtime = "nodejs";

function levelToFr(level?: string): string {
  switch (level) {
    case "beginner":
      return "de niveau débutant (A1-A2)";
    case "intermediate":
      return "de niveau intermédiaire (B1-B2)";
    case "advanced":
    default:
      return "de niveau avancé (C1-C2)";
  }
}

function levelGuidance(level?: string): string {
  switch (level) {
    case "beginner":
      return "Débutant (A1-A2) : vocabulaire fréquent, phrases courtes, un seul indice clair.";
    case "intermediate":
      return "Intermédiaire (B1-B2) : sens en contexte, collocations et temps courants, sans mots rares non expliqués.";
    case "advanced":
    default:
      return "Avancé (C1-C2) : nuance, registre, syntaxe et collocations précises ; distinguer des formulations proches.";
  }
}


interface ExerciseQuestion {
  type: string;
  category: string;
  label: string;
  q: string;
  options: string[];
  answer: string;
  explain: string;
  focus?: string;
}

interface NotebookVocab {
  word: string;
  def?: string;
  translation?: string;
  context?: string;
  type?: string;
}

interface PreviousExercise {
  type?: string;
  category?: string;
  q?: string;
  answer?: string;
  focus?: string;
  explain?: string;
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING" },
          category: { type: "STRING" },
          label: { type: "STRING" },
          q: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          answer: { type: "STRING" },
          explain: { type: "STRING" },
          focus: { type: "STRING" },
        },
        required: ["type", "category", "q", "answer", "explain", "focus"],
      },
    },
  },
  required: ["questions"],
};

function parseQuestions(qs: unknown[]): ExerciseQuestion[] {
  return qs.flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const q = raw as Record<string, unknown>;
    const questionText = (typeof q.q === "string" && q.q) ? q.q : (typeof q.question === "string" && q.question) ? q.question : "";
    if (!questionText) return [];
    if (typeof q.answer !== "string" || !q.answer.trim()) return [];
    const options = Array.isArray(q.options) ? (q.options as unknown[]).map(String).filter(Boolean).slice(0, 4) : [];
    const category = typeof q.category === "string" && q.category.toLowerCase().startsWith("gram") ? "grammar" : "vocab";
    return [{
      type: typeof q.type === "string" ? q.type : "qcm",
      category,
      label: typeof q.label === "string" ? q.label : "Question",
      q: questionText,
      options,
      answer: q.answer,
      explain: typeof q.explain === "string" ? q.explain : "",
      focus: typeof q.focus === "string" && q.focus.trim() ? q.focus.trim() : undefined,
    }];
  });
}

function normalizeText(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function exerciseKey(text: string): string {
  return normalizeText(text);
}

/** Compare lexical items while ignoring accents and common French inflections. */
function lexicalKey(text: string): string {
  return normalizeText(text)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.length > 4 ? token.replace(/(?:euses|euse|eux|iennes|ienne|iens|ien|elles|elle|els|ives|ive|if|antes|ante|ants|ant|eres|ere|ers|er|ees|ee|es|e)$/, "") : token)
    .join(" ");
}

function findNotebookWords(text: string, notebookVocab: NotebookVocab[]): string[] {
  const hay = lexicalKey(text);
  const hayTokens = hay.split(" ").filter(Boolean);
  const padded = ` ${hay} `;
  return notebookVocab
    .map((v) => v.word.trim())
    .filter((word) => {
      const needle = lexicalKey(word);
      if (!needle) return false;
      if (needle.includes(" ")) return padded.includes(` ${needle} `);
      return hayTokens.some((token) => token === needle || (needle.length >= 4 && Math.abs(token.length - needle.length) <= 3 && (token.startsWith(needle) || needle.startsWith(token))));
    });
}

function quotedFragments(text: string): string[] {
  return [...text.matchAll(/[«"“]([^»"”]{2,80})[»"”]/g)].map((m) => m[1].trim()).filter(Boolean);
}

/** Keys that identify the language point an exercise tests. */
function exerciseFocusKeys(exercise: PreviousExercise, notebookVocab: NotebookVocab[]): string[] {
  const text = [exercise.q, exercise.answer, exercise.explain].filter((s): s is string => Boolean(s?.trim())).join(" ");
  const explicit = exercise.focus ? [lexicalKey(exercise.focus)] : [];
  const fromNotebook = findNotebookWords(text, notebookVocab).map(lexicalKey);
  const quoted = quotedFragments(text).map(lexicalKey);
  const answer = exercise.answer ? [lexicalKey(exercise.answer)] : [];
  const keys = [...new Set([...explicit, ...fromNotebook, ...quoted, ...answer].filter(Boolean))];
  if (!keys.length && exercise.q) keys.push(exerciseKey(exercise.q));
  return keys;
}

/** Drop regenerated exercises that retest a previous word, expression, or grammar point. */
export function withoutRepeatedExercises<T extends { q: string; answer: string; focus?: string; explain?: string }>(questions: T[], previous: PreviousExercise[], notebookVocab: NotebookVocab[] = []): T[] {
  const seen = new Set(previous.flatMap((p) => exerciseFocusKeys(p, notebookVocab)));
  return questions.filter((q) => {
    const keys = exerciseFocusKeys(q, notebookVocab);
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

export async function POST(req: Request) {
  const limited = limitAiCalls(req, "exercises");
  if (limited) return limited;

  let body: { source?: string; notebookVocab?: NotebookVocab[]; previous?: PreviousExercise[]; target?: string; translation?: string; ui?: string; level?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: apiMessage("fr", "invalid_body") }, { status: 400 });
  }

  const source = (body.source || "").trim();
  const target = (body.target || "fr") as LangCode;
  const ui = (body.ui || "fr") as LangCode;
  const levelPhrase = levelToFr(body.level);
  const previous = Array.isArray(body.previous) ? body.previous.filter((p) => p && typeof p.q === "string") : [];
  const notebookVocab = (Array.isArray(body.notebookVocab) ? body.notebookVocab : [])
    .filter((v) => v && typeof v.word === "string" && v.word.trim())
    .map((v) => ({
      word: v.word.trim(),
      def: typeof v.def === "string" ? v.def.trim() : "",
      translation: typeof v.translation === "string" ? v.translation.trim() : "",
      context: typeof v.context === "string" ? v.context.trim() : "",
      type: typeof v.type === "string" ? v.type : "",
    }))
    .slice(0, 50);

  if (!source) return NextResponse.json({ error: apiMessage(target, "source_missing") }, { status: 400 });

  if (!process.env.DEEPSEEK_API_KEY) {
    return NextResponse.json({ questions: [], fallback: true });
  }

  const previousText = previous.length
    ? `\n\nDEJA GENERES :\n${previous.map((p, i) => {
        const focus = exerciseFocusKeys(p, notebookVocab).slice(0, 3).join(", ") || p.focus || p.answer || "";
        return `${i + 1}. [${p.category || "vocab"}/${p.type || "qcm"}] focus: ${focus} | ${p.q} (réponse : ${p.answer || ""})`;
      }).join("\n")}`
    : "";
  const notebookText = notebookVocab.length
    ? `\n\nCARNET :\n${notebookVocab.map((v, i) => `${i + 1}. ${v.word}${v.def ? ` — ${v.def}` : ""}${v.translation ? ` — ${v.translation}` : ""}${v.context ? ` — contexte : ${v.context}` : ""}`).join("\n")}`
    : "";

  try {
    let attempts = 0;
    while (attempts < 2) {
      attempts++;
      try {
        const raw = await aiChat([
          {
            role: "user",
            content: `TEXTE SOURCE ${inLang(target)} :
"""${source.slice(0, 5000)}"""
${previousText}${notebookText}

Crée 10 exercices de ${llmName(target)} langue étrangère, ${levelPhrase}. Réponds UNIQUEMENT en JSON : {"questions":[...]}.

RÈGLES (obligatoires ; remplacer tout exercice qui n'en respecte pas une) :
1. VALIDITÉ — l'exercice doit être correct, clair et corrigeable ; le contexte doit suffire pour répondre ; la question ne doit pas révéler la réponse ; un QCM a une seule option correcte, présente parmi les options.
2. NIVEAU — exigeant pour ce niveau, sans être hors de portée. Repère : ${levelGuidance(body.level)}
3. CARNET — vocabulaire : prioriser les entrées du carnet adaptées au niveau ; grammaire : partir du texte source.
4. NON-RÉPÉTITION — aucune expression (mot ou locution) ni aucun point de grammaire ne se répète, ni dans les DEJA GENERES ni dans le lot.

CONSTRUCTION :
- 5 category="vocab" + 5 category="grammar".
- Indiquer "focus" : le mot/expression ou le point de grammaire testé.
- Contenu étudié en ${llmName(target)} ; questions en ${llmName(target)} ou ${llmName(ui)} ; respecter le sens et la règle réels.
- S'appuyer sur le texte source pour le sens, le contexte et la règle.
- Choisir le type qui teste le mieux le focus, en variant quand plusieurs conviennent : qcm, fill, translation, sentence, synonyms, conjugation, reformulation, register, error_detection, word_formation, collocation.
- qcm/error_detection/collocation : 3-4 "options", avec "answer" identique à l'une d'elles ; autres types : "options"=[] et "answer"=réponse modèle.
- "explain" clair en ${inLang(ui)}.`,
          },
        ], { maxTokens: 5000, responseSchema: RESPONSE_SCHEMA });

        const parsed = parseJson(raw) as { questions?: unknown[] } | null;
        const qs = Array.isArray(parsed?.questions) ? parsed.questions : null;
        if (qs && qs.length) {
          const clean = withoutRepeatedExercises(parseQuestions(qs), previous, notebookVocab);
          const grammarCount = clean.filter((q) => q.category === "grammar").length;
          const vocabCount = clean.filter((q) => q.category === "vocab").length;
          if (clean.length && ((grammarCount >= 5 && vocabCount >= 5) || attempts >= 2)) {
            return NextResponse.json({ questions: clean, fallback: false });
          }
        }
        // réponse reçue mais aucun exercice valide : on réessaie une fois
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 429) {
          return NextResponse.json({ questions: [], fallback: true, quotaExceeded: true }, { status: 429 });
        }
        // autre erreur : on réessaie une fois
      }
    }
    return NextResponse.json({ questions: [], fallback: true });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 429) {
      return NextResponse.json({ questions: [], fallback: true, quotaExceeded: true }, { status: 429 });
    }
    return NextResponse.json({ questions: [], fallback: true });
  }
}
