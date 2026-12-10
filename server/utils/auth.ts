import { ApiClient } from "@auth0/auth0-api-js";
import { AuthClient, type UserInfoResponse } from "@auth0/auth0-auth-js";
import { getHeader, type H3Event } from "h3";

export interface AuthContext {
  userId: string | null;
}

export type AuthUserInfo = UserInfoResponse;

let apiClient: ApiClient | undefined;
let cachedApiConfigKey = "";

let authClient: AuthClient | undefined;
let cachedAuthConfigKey = "";

function extractBearerToken(event: H3Event): string | null {
  const authHeader = getHeader(event, "authorization");
  const match = authHeader?.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

/**
 * Resolves the caller's authentication context from an Auth0 Bearer JWT.
 * Returns `{ userId: null }` when no valid token is present so `defineApiHandler`
 * can enforce `allowAnonymous` and return 401 consistently.
 */
export async function resolveAuth(event: H3Event): Promise<AuthContext> {
  const accessToken = extractBearerToken(event);
  if (!accessToken) {
    return { userId: null };
  }

  const { domain, audience } = useRuntimeConfig(event).public.auth0;
  if (!domain || !audience) {
    console.warn("[auth] Auth0 runtimeConfig (domain/audience) is not configured");
    return { userId: null };
  }

  const configKey = `${domain}|${audience}`;
  if (!apiClient || cachedApiConfigKey !== configKey) {
    apiClient = new ApiClient({ domain, audience });
    cachedApiConfigKey = configKey;
  }

  try {
    const claims = await apiClient.verifyAccessToken({ accessToken });
    return { userId: typeof claims.sub === "string" && claims.sub ? claims.sub : null };
  } catch (err) {
    console.warn("[auth] Access token rejected:", (err as Error).message);
    return { userId: null };
  }
}

/**
 * Fetches the caller's OIDC profile from Auth0's `/userinfo` endpoint using
 * the incoming Bearer access token. Returns `null` when unavailable or if
 * the upstream request fails so callers can degrade gracefully.
 */
export async function getAuthUserInfo(
  event: H3Event,
  expectedSubject?: string
): Promise<AuthUserInfo | null> {
  const accessToken = extractBearerToken(event);
  if (!accessToken) {
    return null;
  }

  const { domain, clientId } = useRuntimeConfig(event).public.auth0;
  if (!domain || !clientId) {
    console.warn("[auth] Auth0 runtimeConfig (domain/clientId) is not configured");
    return null;
  }

  const configKey = `${domain}|${clientId}`;
  if (!authClient || cachedAuthConfigKey !== configKey) {
    authClient = new AuthClient({ domain, clientId });
    cachedAuthConfigKey = configKey;
  }

  try {
    return await authClient.getUserInfo({
      accessToken,
      expectedSubject,
    });
  } catch (err) {
    console.warn("[auth] Failed to fetch /userinfo:", (err as Error).message);
    return null;
  }
}
