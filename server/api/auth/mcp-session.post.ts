import { createError, setCookie } from "h3";
import { defineApiHandler } from "../../utils/apiHandler";
import {
  createMcpSessionToken,
  MCP_SESSION_COOKIE_NAME,
  MCP_SESSION_TTL_SECONDS,
  resolveMcpSecret,
} from "../../utils/mcpSession";

/**
 * Exchanges a verified Auth0 Bearer JWT for a short-lived HttpOnly signed cookie
 * so the browser can complete the MCP OAuth 2.1 authorization & consent flow.
 */
export default defineApiHandler(async (event, { userId }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const config = useRuntimeConfig(event);
  const secret = resolveMcpSecret(typeof config.mcpSecret === "string" ? config.mcpSecret : undefined);
  const token = await createMcpSessionToken(userId, secret);

  setCookie(event, MCP_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MCP_SESSION_TTL_SECONDS,
  });

  return { success: true };
});
