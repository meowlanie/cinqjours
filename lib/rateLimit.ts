import { NextResponse } from "next/server";
import { apiMessage } from "@/lib/languages";

const COST = {
  "correct-audio": 10,
  exercises: 6,
  correct: 5,
  conversation: 5,
  evaluate: 4,
  transcribe: 3,
  topic: 3,
  "correct-system": 2,
  dictionary: 1,
  tts: 2,
  potoken: 1,
  translate: 1,
} as const;

export type CostedRoute = keyof typeof COST;

const BURST = 100;
const REFILL_PER_MINUTE = 30;
const DAILY = 600;
const MAX_KEYS = 5000;

interface Allowance {
  tokens: number;
  updatedAt: number;
  day: string;
  spent: number;
}

const allowances = new Map<string, Allowance>();

function dayOf(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function prune(now: number) {
  if (allowances.size < MAX_KEYS) return;
  const day = dayOf(now);
  for (const [key, allowance] of allowances) {
    if (allowance.day !== day || allowance.tokens >= BURST) allowances.delete(key);
  }
}

export interface Verdict {
  allowed: boolean;
  retryAfter: number;
}

export function take(key: string, cost: number, now = Date.now()): Verdict {
  const day = dayOf(now);
  let allowance = allowances.get(key);
  if (!allowance) {
    prune(now);
    allowance = { tokens: BURST, updatedAt: now, day, spent: 0 };
    allowances.set(key, allowance);
  }

  if (allowance.day !== day) {
    allowance.day = day;
    allowance.spent = 0;
  }

  const elapsedMinutes = Math.max(0, now - allowance.updatedAt) / 60000;
  allowance.tokens = Math.min(BURST, allowance.tokens + elapsedMinutes * REFILL_PER_MINUTE);
  allowance.updatedAt = now;

  if (allowance.spent + cost > DAILY) {
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    return { allowed: false, retryAfter: Math.ceil((midnight.getTime() - now) / 1000) };
  }

  if (allowance.tokens < cost) {
    const waitSeconds = Math.ceil(((cost - allowance.tokens) / REFILL_PER_MINUTE) * 60);
    return { allowed: false, retryAfter: Math.max(1, waitSeconds) };
  }

  allowance.tokens -= cost;
  allowance.spent += cost;
  return { allowed: true, retryAfter: 0 };
}

function clientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function limitAiCalls(req: Request, route: CostedRoute): NextResponse | null {
  const verdict = take(clientKey(req), COST[route]);
  if (verdict.allowed) return null;
  return NextResponse.json(
    { error: apiMessage("en", "quota"), fallback: true, quotaExceeded: true },
    { status: 429, headers: { "Retry-After": String(verdict.retryAfter) } }
  );
}
