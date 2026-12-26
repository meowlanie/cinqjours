import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { limitAiCalls } from "@/lib/rateLimit";
import type { LangCode } from "@/lib/languages";

export const runtime = "nodejs";

/* Natural voice for the professor: Microsoft Edge's neural voices (free, no
   key). The browser's own speechSynthesis stays only as the client-side
   fallback in lib/speech.ts. */
const VOICE_OF: Record<LangCode, string> = {
  fr: "fr-FR-DeniseNeural",
  en: "en-GB-SoniaNeural",
  de: "de-DE-KatjaNeural",
  zh: "zh-CN-XiaoxiaoNeural",
};

const MAX_CHARS = 700;
const CACHE_MAX = 40;
/* Small LRU — « Réécouter » replays the same reply without a second synthesis. */
const cache = new Map<string, ArrayBuffer>();

export async function POST(req: Request) {
  const limited = limitAiCalls(req, "tts");
  if (limited) return limited;

  let body: { text?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_CHARS) : "";
  const lang: LangCode = typeof body.lang === "string" && body.lang in VOICE_OF ? (body.lang as LangCode) : "fr";
  if (!text) return NextResponse.json({ error: "Texte vide." }, { status: 400 });

  const key = `${lang}|${text}`;
  const hit = cache.get(key);
  if (hit) {
    return new NextResponse(hit, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });
  }

  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(VOICE_OF[lang], OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = await tts.toStream(text, {});
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (c: Buffer) => chunks.push(c));
      audioStream.on("end", resolve);
      audioStream.on("error", reject);
    });
    await tts.close();
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error("empty audio");
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, ab);
    return new NextResponse(ab, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });
  } catch {
    // The client falls back to the browser's own voice.
    return NextResponse.json({ error: "Voix indisponible.", fallback: true }, { status: 503 });
  }
}
