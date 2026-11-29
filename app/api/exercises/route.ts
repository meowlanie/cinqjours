import { NextResponse } from "next/server";
import { aiChat, parseJson } from "@/lib/ai";
import { llmName, inLang, apiMessage, type LangCode } from "@/lib/languages";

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


interface ExerciseQuestion {
  type: string;
  category: string;
  label: string;
  q: string;
  options: string[];
  answer: string;
  explain: string;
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
        },
        required: ["type", "category", "q", "answer", "explain"],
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
    }];
  });
}

interface NotebookVocab {
  word: string;
  def?: string;
  translation?: string;
  context?: string;
  type?: string;
}

export async function POST(req: Request) {
  let body: { source?: string; notebookVocab?: NotebookVocab[]; previous?: { type: string; q: string; answer: string }[]; target?: string; translation?: string; ui?: string; level?: string };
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
    ? `\n\nDEJA GENERES (ne pas repeter) :\n${previous.map((p, i) => `${i + 1}. [${p.type}] ${p.q} (réponse : ${p.answer})`).join("\n")}`
    : "";
  const notebookText = notebookVocab.length
    ? `\n\nCARNET — vocabulaire enregistré pour cette source, liste prioritaire :\n${notebookVocab.map((v, i) => `${i + 1}. ${v.word}${v.def ? ` — ${v.def}` : ""}${v.translation ? ` — ${v.translation}` : ""}${v.context ? ` — contexte : ${v.context}` : ""}`).join("\n")}`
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

RÈGLES :
- 5 category="vocab" + 5 category="grammar".
- Chaque exercice teste un point différent dans ${llmName(target)} ; ne jamais répéter un mot, une expression, un temps verbal ou un point de grammaire déjà couvert, dans les DEJA GENERES ou dans ce tour.
- Contenu étudié toujours en ${llmName(target)} ; questions peuvent être en ${llmName(ui)} ; rien d'inventé.
- Source : utiliser ses mots et sa grammaire pour vérifier sens, contexte et règle ; ajouter les mots/structures source nécessaires.
- CARNET si non vide : choisir d'abord ses entrées non déjà couvertes ; les 5 vocab ciblent ces entrées ; les 5 grammaire les utilisent comme support si possible.
- Regeneration si DEJA GENERES non vide : prioriser les entrées CARNET non couvertes, puis d'autres mots source ; ne pas revenir au même vocabulaire pour remplir 5+5.
- Repli source seulement si CARNET vide, pas assez d'entrées non couvertes pour 5+5 sans doublon, entrée invalide/insuffisante en ${llmName(target)}, ou pas de règle grammaticale fiable ; ne pas remplacer CARNET par source pour varier.
- Types variés : qcm, fill, translation, sentence, synonyms, conjugation, reformulation, register, error_detection, word_formation, collocation.
- qcm/error_detection/collocation : 3-4 "options", "answer" exact dans options ; autres : "options"=[] ; "answer"=réponse modèle.
- Chaque exercice exigeant (${levelPhrase}) ; "explain" clair en ${inLang(ui)}.`,
          },
        ], { maxTokens: 5000, responseSchema: RESPONSE_SCHEMA });

        const parsed = parseJson(raw) as { questions?: unknown[] } | null;
        const qs = Array.isArray(parsed?.questions) ? parsed.questions : null;
        if (qs && qs.length) {
          const clean = parseQuestions(qs);
          if (clean.length) return NextResponse.json({ questions: clean, fallback: false });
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
