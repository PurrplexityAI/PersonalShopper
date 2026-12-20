import { createError } from "h3";

export const MCP_SESSION_COOKIE_NAME = "__ps_mcp_auth";
export const MCP_SESSION_TTL_SECONDS = 300; // 5 minutes

interface McpSessionPayload {
  sub: string;
  exp: number;
}

let devFallbackSecret: string | null = null;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function signHmacSha256(data: string, secret: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return new Uint8Array(sig);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

/**
 * Resolves the secret used to sign MCP OAuth tokens and the short-lived MCP session cookie.
 * Uses `NUXT_MCP_SECRET` (`runtimeConfig.mcpSecret`). In non-production environments,
 * falls back to an ephemeral in-memory 32-byte hex secret if unset.
 */
export function resolveMcpSecret(configuredSecret?: string): string {
  const secret = (configuredSecret ?? process.env.NUXT_MCP_SECRET ?? "").trim();
  if (secret.length >= 32) {
    return secret;
  }

  if (process.env.NODE_ENV === "production") {
    throw createError({
      statusCode: 500,
      statusMessage: "NUXT_MCP_SECRET must be configured and at least 32 characters in production",
    });
  }

  if (!devFallbackSecret) {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    devFallbackSecret = Array.from(randomBytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return devFallbackSecret;
}

export async function createMcpSessionToken(
  sub: string,
  secret: string,
  ttlSeconds: number = MCP_SESSION_TTL_SECONDS,
  nowMs: number = Date.now()
): Promise<string> {
  const payload: McpSessionPayload = {
    sub,
    exp: Math.floor(nowMs / 1000) + ttlSeconds,
  };
  const enc = new TextEncoder();
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = await signHmacSha256(payloadB64, secret);
  return `${payloadB64}.${toBase64Url(sig)}`;
}

export async function verifyMcpSessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): Promise<{ sub: string } | null> {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) {
    return null;
  }

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const providedSig = fromBase64Url(sigB64);
  if (!providedSig) return null;

  const expectedSig = await signHmacSha256(payloadB64, secret);
  if (!timingSafeEqual(providedSig, expectedSig)) {
    return null;
  }

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<McpSessionPayload>;
    if (typeof parsed.sub !== "string" || !parsed.sub) return null;
    if (typeof parsed.exp !== "number" || parsed.exp <= Math.floor(nowMs / 1000)) return null;
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

export function parseCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

/**
 * Reads the authenticated user `{ sub }` from the short-lived signed MCP session cookie
 * on an H3 v2 MCP event (using `event.req.headers`).
 */
export async function readMcpSessionUser(
  event: { req?: { headers?: { get?: (name: string) => string | null } } },
  configuredSecret?: string
): Promise<{ sub: string } | null> {
  const cookieHeader = event?.req?.headers?.get?.("cookie");
  const token = parseCookieValue(cookieHeader, MCP_SESSION_COOKIE_NAME);
  if (!token) return null;

  const secret = resolveMcpSecret(configuredSecret);
  return verifyMcpSessionToken(token, secret);
}
