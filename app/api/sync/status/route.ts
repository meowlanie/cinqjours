import { NextRequest, NextResponse } from "next/server";
import { isConfigured, readSession } from "@/lib/sync/google-server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const configured = isConfigured();
  const session = readSession(req);
  return NextResponse.json({
    configured,
    connected: Boolean(session && session.refreshToken),
    email: session?.email,
  });
}
