import { describe, it, expect, vi, beforeEach } from "vitest";
import type { H3Event } from "h3";
import { ApiClient } from "@auth0/auth0-api-js";
import { resolveAuth } from "~~/server/utils/auth";

function createEventWithAuthHeader(authorization?: string): H3Event {
  return {
    node: {
      req: {
        headers: authorization ? { authorization } : {},
      },
    },
    headers: new Headers(authorization ? { authorization } : {}),
  } as unknown as H3Event;
}

describe("resolveAuth (Auth0 JWT verification)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null userId when Authorization header is missing", async () => {
    const verifySpy = vi.spyOn(ApiClient.prototype, "verifyAccessToken");
    const result = await resolveAuth(createEventWithAuthHeader());

    expect(result).toEqual({ userId: null });
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("returns null userId when Authorization header is not Bearer", async () => {
    const verifySpy = vi.spyOn(ApiClient.prototype, "verifyAccessToken");
    const result = await resolveAuth(createEventWithAuthHeader("Basic abc123"));

    expect(result).toEqual({ userId: null });
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("returns claims.sub when ApiClient verifies the Bearer token", async () => {
    const verifySpy = vi
      .spyOn(ApiClient.prototype, "verifyAccessToken")
      .mockResolvedValueOnce({ sub: "auth0|user-42" });

    const result = await resolveAuth(createEventWithAuthHeader("Bearer valid.jwt.token"));

    expect(verifySpy).toHaveBeenCalledWith({ accessToken: "valid.jwt.token" });
    expect(result).toEqual({ userId: "auth0|user-42" });
  });

  it("returns null userId when token verification rejects", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(ApiClient.prototype, "verifyAccessToken").mockRejectedValueOnce(
      new Error("jwt expired")
    );

    const result = await resolveAuth(createEventWithAuthHeader("Bearer expired.jwt.token"));

    expect(result).toEqual({ userId: null });
    expect(warnSpy).toHaveBeenCalled();
  });
});
