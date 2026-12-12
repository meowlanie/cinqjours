export type SentenceTranslation =
  | { text: string; status: "pending" }
  | { text: string; status: "ready"; translation: string }
  | { text: string; status: "unavailable" };

export function openingTranslation(
  text: string,
  cache: Record<string, string>
): SentenceTranslation {
  const cached = cache[text];
  return cached ? { text, status: "ready", translation: cached } : { text, status: "pending" };
}

export function translationSettled(
  text: string,
  translation: string | null
): SentenceTranslation {
  return translation ? { text, status: "ready", translation } : { text, status: "unavailable" };
}

export function translationFor(
  state: SentenceTranslation | null,
  text: string
): SentenceTranslation | null {
  return state && state.text === text ? state : null;
}
