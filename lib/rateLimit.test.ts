/**
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import { limitAiCalls, take } from "@/lib/rateLimit";

const MINUTE = 60000;

describe("take", () => {
  it("lets a visitor spend a burst of light calls, then refuses the next one", () => {
    const now = Date.UTC(2026, 0, 1, 9, 0, 0);
    for (let i = 0; i < 100; i++) {
      expect(take("burst", 1, now).allowed).toBe(true);
    }

    const refused = take("burst", 1, now);

    expect(refused.allowed).toBe(false);
    expect(refused.retryAfter).toBeGreaterThan(0);
  });

  it("collects the cost of a heavy route in one call", () => {
    const now = Date.UTC(2026, 0, 1, 9, 0, 0);
    for (let i = 0; i < 10; i++) {
      expect(take("heavy", 10, now).allowed).toBe(true);
    }

    expect(take("heavy", 10, now).allowed).toBe(false);
  });

  it("lets the visitor back in after the wait it reported", () => {
    const now = Date.UTC(2026, 0, 1, 9, 0, 0);
    for (let i = 0; i < 100; i++) take("refill", 1, now);
    const refused = take("refill", 1, now);
    expect(refused.allowed).toBe(false);

    expect(take("refill", 1, now + refused.retryAfter * 1000).allowed).toBe(true);
  });

  it("keeps one visitor from spending the whole daily budget", () => {
    const start = Date.UTC(2026, 0, 1, 9, 0, 0);
    let now = start;
    for (let i = 0; i < 6; i++) {
      expect(take("day", 100, now).allowed).toBe(true);
      now += 10 * MINUTE;
    }

    const refused = take("day", 100, now);

    expect(refused.allowed).toBe(false);
    expect(refused.retryAfter).toBeGreaterThan(3600);
  });

  it("counts visitors apart", () => {
    const now = Date.UTC(2026, 0, 1, 9, 0, 0);
    for (let i = 0; i < 100; i++) take("alice", 1, now);

    expect(take("bob", 1, now).allowed).toBe(true);
  });
});

describe("limitAiCalls", () => {
  const call = () =>
    new Request("https://cinqjours.app/api/translate", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
    });

  it("passes a normal call through", () => {
    expect(limitAiCalls(call(), "translate")).toBeNull();
  });

  it("answers 429 with a retry delay once the allowance is gone", async () => {
    let refused: Response | null = null;
    for (let i = 0; i < 200 && !refused; i++) refused = limitAiCalls(call(), "translate");

    expect(refused).not.toBeNull();
    expect(refused!.status).toBe(429);
    expect(Number(refused!.headers.get("Retry-After"))).toBeGreaterThan(0);

    const body = await refused!.json();
    expect(body.quotaExceeded).toBe(true);
    expect(body.fallback).toBe(true);
  });
});
