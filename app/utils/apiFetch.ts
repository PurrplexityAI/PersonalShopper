import type { GetTokenSilentlyOptions } from "@auth0/auth0-vue";
import type { FetchOptions } from "ofetch";
import { isAuthLostError } from "~~/app/composables/useAuthSession";

export type ApiFetch = typeof $fetch;

export interface CreateApiFetchOptions {
  baseFetchFactory?: ApiFetch["create"];
  getAccessToken: (options?: GetTokenSilentlyOptions) => Promise<string | undefined>;
  onUnauthorized: () => Promise<never>;
}

function isSameOriginApiRequest(request: RequestInfo | URL): boolean {
  const rawUrl =
    typeof request === "string"
      ? request
      : request instanceof URL
        ? request.href
        : request.url;

  if (rawUrl.startsWith("/api/") || rawUrl === "/api") {
    return true;
  }
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.origin === window.location.origin && parsed.pathname.startsWith("/api");
  } catch {
    return false;
  }
}

function isUnauthorizedResponse(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: unknown; status?: unknown; response?: { status?: unknown } };
  return e.statusCode === 401 || e.status === 401 || e.response?.status === 401;
}

/**
 * Builds a $fetch-compatible API client with automatic Bearer token injection,
 * transparent refresh, single 401 retry, and a latched unauthorized redirect.
 */
export function createApiFetch({
  baseFetchFactory = $fetch.create,
  getAccessToken,
  onUnauthorized,
}: CreateApiFetchOptions): ApiFetch {
  let refreshInFlight: Promise<string | undefined> | null = null;

  const acquireToken = async (options?: GetTokenSilentlyOptions): Promise<string> => {
    try {
      const token = await getAccessToken(options);
      if (!token) {
        return await onUnauthorized();
      }
      return token;
    } catch (err) {
      if (isAuthLostError(err)) {
        return await onUnauthorized();
      }
      throw err;
    }
  };

  const forceRefreshToken = async (): Promise<string> => {
    if (!refreshInFlight) {
      refreshInFlight = getAccessToken({ cacheMode: "off" }).finally(() => {
        refreshInFlight = null;
      });
    }
    try {
      const token = await refreshInFlight;
      if (!token) {
        return await onUnauthorized();
      }
      return token;
    } catch (err) {
      if (isAuthLostError(err)) {
        return await onUnauthorized();
      }
      throw err;
    }
  };

  const baseFetch = baseFetchFactory({
    async onRequest({ request, options }) {
      if (!isSameOriginApiRequest(request)) return;
      if (options.headers.has("Authorization")) return;
      const token = await acquireToken();
      options.headers.set("Authorization", `Bearer ${token}`);
    },
  });

  const api = (async (
    request: Parameters<ApiFetch>[0],
    options?: Parameters<ApiFetch>[1]
  ) => {
    try {
      return await baseFetch(request, options);
    } catch (err) {
      if (!isUnauthorizedResponse(err) || !isSameOriginApiRequest(request as RequestInfo | URL)) {
        throw err;
      }

      const freshToken = await forceRefreshToken();
      const retryHeaders = new Headers(
        (options as FetchOptions | undefined)?.headers as HeadersInit | undefined
      );
      retryHeaders.set("Authorization", `Bearer ${freshToken}`);

      try {
        return await baseFetch(request, {
          ...(options as Record<string, unknown> | undefined),
          headers: retryHeaders,
        } as Parameters<ApiFetch>[1]);
      } catch (retryErr) {
        if (isUnauthorizedResponse(retryErr)) {
          return await onUnauthorized();
        }
        throw retryErr;
      }
    }
  }) as ApiFetch;

  api.raw = baseFetch.raw;
  api.create = baseFetch.create;

  return api;
}
