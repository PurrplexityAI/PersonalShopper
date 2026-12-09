import { ApiClient } from "@auth0/auth0-api-js";
import { getHeader, type H3Event } from "h3";

export interface AuthContext {
  userId: string | null;
}

let apiClient: ApiClient | undefined;
let cachedConfigKey = "";

/**
 * Resolves the caller's authentication context from an Auth0 Bearer JWT.
 * Returns `{ userId: null }` when no valid token is present so `defineApiHandler`
 * can enforce `allowAnonymous` and return 401 consistently.
 */
export async function resolveAuth(event: H3Event): Promise<AuthContext> {
  const authHeader = getHeader(event, "authorization");
  const match = authHeader?.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return { userId: null };
  }

  const { domain, audience } = useRuntimeConfig(event).public.auth0;
  if (!domain || !audience) {
    console.warn("[auth] Auth0 runtimeConfig (domain/audience) is not configured");
    return { userId: null };
  }

  const configKey = `${domain}|${audience}`;
  if (!apiClient || cachedConfigKey !== configKey) {
    apiClient = new ApiClient({ domain, audience });
    cachedConfigKey = configKey;
  }

  try {
    const claims = await apiClient.verifyAccessToken({ accessToken: match[1] });
    return { userId: typeof claims.sub === "string" && claims.sub ? claims.sub : null };
  } catch (err) {
    console.warn("[auth] Access token rejected:", (err as Error).message);
    return { userId: null };
  }
}
