import { NextRequest, NextResponse } from "next/server";
import { buildAuthUrl, isConfigured, setStateCookie } from "@/lib/sync/google-server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isConfigured()) {
    return NextResponse.json({ error: "sync is not configured" }, { status: 503 });
  }
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(buildAuthUrl(req, state));
  setStateCookie(res, state);
  return res;
}
