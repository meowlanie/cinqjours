import { NextRequest, NextResponse } from "next/server";
import {
  STATE_COOKIE,
  clearStateCookie,
  exchangeCode,
  fetchEmail,
  isConfigured,
  redirectUriFor,
  setSessionCookie,
} from "@/lib/sync/google-server";

export const runtime = "nodejs";

// The sync card lives in the app, and only the app reads ?sync=, so the sign-in
// has to come back here rather than to the public home page.
function back(req: NextRequest, result: string) {
  return NextResponse.redirect(new URL(`/app?sync=${result}`, req.nextUrl.origin));
}

export async function GET(req: NextRequest) {
  if (!isConfigured()) return back(req, "unavailable");

  const params = req.nextUrl.searchParams;
  if (params.get("error")) return back(req, "denied");

  const code = params.get("code");
  const state = params.get("state");
  const expected = req.cookies.get(STATE_COOKIE)?.value;
  if (!code || !state || !expected || state !== expected) return back(req, "denied");

  const result = await exchangeCode(code, redirectUriFor(req));
  if (!result.ok) {
    const res = back(req, result.network ? "unavailable" : "denied");
    clearStateCookie(res);
    return res;
  }

  const email = await fetchEmail(result.tokens.accessToken);
  const res = back(req, "connected");
  setSessionCookie(res, { refreshToken: result.tokens.refreshToken ?? "", email });
  clearStateCookie(res);
  return res;
}
