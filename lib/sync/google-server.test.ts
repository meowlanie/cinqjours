import { afterEach, describe, expect, it, vi } from "vitest";
import { exchangeCode, refreshAccessToken } from "./google-server";

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      })
    )
  );
}

describe("google token exchange", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the tokens on success", async () => {
    respond(200, { access_token: "at", refresh_token: "rt", expires_in: 3599 });
    const result = await refreshAccessToken("rt");
    expect(result).toEqual({ ok: true, tokens: { accessToken: "at", refreshToken: "rt", expiresIn: 3599 } });
  });

  it("treats a rejected grant as non-network, so the cookie is cleared", async () => {
    respond(400, { error: "invalid_grant" });
    expect(await refreshAccessToken("rt")).toEqual({ ok: false, network: false });
  });

  it("treats an unreachable google as network, so the cookie is kept", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("connect timeout"))));
    expect(await exchangeCode("code", "http://x/cb")).toEqual({ ok: false, network: true });
  });

  it("treats a 200 without an access token as a failure", async () => {
    respond(200, { scope: "drive.appdata" });
    expect(await exchangeCode("code", "http://x/cb")).toEqual({ ok: false, network: false });
  });
});
