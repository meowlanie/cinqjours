// Extension deliveries that land on the public home page instead of /app.
//
// The app moved from "/" to "/app" in 1.0.7 of the extension. An installed copy
// older than that still opens the bare origin to deliver an import, so the home
// page catches that message and forwards it here through sessionStorage before
// going to /app. The key is shared with the inline script in app/page.tsx; the
// app reads it once on mount.

export const EXTENSION_HANDOFF_KEY = "cjq:handoff";

export type ExtensionMessage = {
  type?: string;
  videoId?: string;
  title?: string | null;
  rawTrack?: string;
  requestId?: string;
  code?: string;
  detail?: string | null;
};

/** Reads and clears the forwarded delivery. Junk is dropped, not replayed. */
export function takeExtensionHandoff(): ExtensionMessage | null {
  try {
    const raw = window.sessionStorage.getItem(EXTENSION_HANDOFF_KEY);
    if (raw === null) return null;
    window.sessionStorage.removeItem(EXTENSION_HANDOFF_KEY);
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    const type = (data as { type?: unknown }).type;
    if (type !== "cjq:import" && type !== "cjq:error") return null;
    return data as ExtensionMessage;
  } catch {
    return null;
  }
}
