import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  isConfigured,
  readSession,
  refreshAccessToken,
} from "@/lib/sync/google-server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isConfigured()) {
    return NextResponse.json({ error: "sync is not configured" }, { status: 503 });
  }
  const session = readSession(req);
  if (!session || !session.refreshToken) {
    const res = NextResponse.json({ error: "not connected" }, { status: 401 });
    clearSessionCookie(res);
    return res;
  }

  const result = await refreshAccessToken(session.refreshToken);
  if (!result.ok) {
    if (result.network) {
      // Google was unreachable. Keep the cookie: the grant is probably fine.
      return NextResponse.json({ error: "google unreachable" }, { status: 503 });
    }
    // invalid_grant: revoked, expired, or signed out of the google account.
    const res = NextResponse.json({ error: "reconnect needed" }, { status: 401 });
    clearSessionCookie(res);
    return res;
  }

  return NextResponse.json({
    accessToken: result.tokens.accessToken,
    expiresIn: result.tokens.expiresIn,
    email: session.email,
  });
}
