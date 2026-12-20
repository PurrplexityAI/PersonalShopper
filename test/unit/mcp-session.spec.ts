import { describe, it, expect } from "vitest";
import {
  createMcpSessionToken,
  verifyMcpSessionToken,
  parseCookieValue,
  readMcpSessionUser,
  MCP_SESSION_COOKIE_NAME,
} from "~~/server/utils/mcpSession";

const TEST_SECRET = "0123456789abcdef0123456789abcdef";

describe("mcpSession", () => {
  it("creates and verifies a valid signed session token", async () => {
    const now = Date.parse("2026-12-20T12:00:00.000Z");
    const token = await createMcpSessionToken("auth0|user-123", TEST_SECRET, 300, now);

    const verified = await verifyMcpSessionToken(token, TEST_SECRET, now + 60_000);
    expect(verified).toEqual({ sub: "auth0|user-123" });
  });

  it("rejects an expired token", async () => {
    const now = Date.parse("2026-12-20T12:00:00.000Z");
    const token = await createMcpSessionToken("auth0|user-123", TEST_SECRET, 60, now);

    const verified = await verifyMcpSessionToken(token, TEST_SECRET, now + 61_000);
    expect(verified).toBeNull();
  });

  it("rejects a tampered token or wrong secret", async () => {
    const now = Date.parse("2026-12-20T12:00:00.000Z");
    const token = await createMcpSessionToken("auth0|user-123", TEST_SECRET, 300, now);

    expect(await verifyMcpSessionToken(`${token}x`, TEST_SECRET, now)).toBeNull();
    expect(
      await verifyMcpSessionToken(token, "ffffffffffffffffffffffffffffffff", now)
    ).toBeNull();
  });

  it("reads the verified user from an H3 v2 event Cookie header", async () => {
    const token = await createMcpSessionToken("auth0|user-456", TEST_SECRET, 300);
    const cookieHeader = `foo=bar; ${MCP_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; baz=1`;

    expect(parseCookieValue(cookieHeader, MCP_SESSION_COOKIE_NAME)).toBe(token);

    const user = await readMcpSessionUser(
      { req: { headers: { get: (name) => (name === "cookie" ? cookieHeader : null) } } },
      TEST_SECRET
    );
    expect(user).toEqual({ sub: "auth0|user-456" });
  });
});
