import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FetchContext, FetchOptions } from "ofetch";
import { createApiFetch, type ApiFetch } from "~~/app/utils/apiFetch";
import { redirectToLogin, resetAuthSessionLatch } from "~~/app/composables/useAuthSession";

function createMockFetchFactory(
  responder: (url: string, headers: Headers, options?: FetchOptions) => Promise<unknown>
): ApiFetch["create"] {
  return ((defaults: FetchOptions) => {
    const fn = async (request: RequestInfo | URL, options?: FetchOptions) => {
      const headers = new Headers(options?.headers as HeadersInit | undefined);
      const ctx = {
        request,
        options: { ...options, headers },
      } as unknown as FetchContext;

      if (typeof defaults.onRequest === "function") {
        await defaults.onRequest(ctx);
      }

      const url = typeof request === "string" ? request : request.toString();
      return responder(url, ctx.options.headers as Headers, options);
    };
    return fn as unknown as ApiFetch;
  }) as ApiFetch["create"];
}

describe("createApiFetch & redirectToLogin latch", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionLatch();
  });

  it("attaches Bearer token for /api requests and omits it for external URLs", async () => {
    const seenHeaders: Record<string, string | null> = {};
    const api = createApiFetch({
      baseFetchFactory: createMockFetchFactory(async (url, headers) => {
        seenHeaders[url] = headers.get("Authorization");
        return { ok: true };
      }),
      getAccessToken: vi.fn().mockResolvedValue("token-1"),
      onUnauthorized: vi.fn(),
    });

    await api("/api/household");
    await api("https://example.com/public");

    expect(seenHeaders["/api/household"]).toBe("Bearer token-1");
    expect(seenHeaders["https://example.com/public"]).toBeNull();
  });

  it("forces a token refresh and retries once on 401", async () => {
    let attempts = 0;
    const getAccessToken = vi
      .fn()
      .mockResolvedValueOnce("stale-token")
      .mockResolvedValueOnce("fresh-token");
    const onUnauthorized = vi.fn();

    const api = createApiFetch({
      baseFetchFactory: createMockFetchFactory(async (_url, headers) => {
        attempts++;
        if (attempts === 1) {
          expect(headers.get("Authorization")).toBe("Bearer stale-token");
          throw { statusCode: 401 };
        }
        expect(headers.get("Authorization")).toBe("Bearer fresh-token");
        return { success: true };
      }),
      getAccessToken,
      onUnauthorized,
    });

    const res = await api("/api/household");
    expect(res).toEqual({ success: true });
    expect(attempts).toBe(2);
    expect(getAccessToken).toHaveBeenNthCalledWith(2, { cacheMode: "off" });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("latches redirectToLogin so concurrent 401s trigger only one interactive login", async () => {
    const loginWithRedirect = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);

    const api = createApiFetch({
      baseFetchFactory: createMockFetchFactory(async () => {
        throw { statusCode: 401 };
      }),
      getAccessToken: vi.fn().mockResolvedValue("bad-token"),
      onUnauthorized: () => redirectToLogin("/household/123") as Promise<never>,
    });

    const p1 = api("/api/household/123/pantry");
    const p2 = api("/api/household/123/pantry/categories");
    const p3 = api("/api/household");

    // Wait a tick for all three requests + single coalesced refresh + retries to settle into the latch
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(loginWithRedirect).toHaveBeenCalledTimes(1);
    expect(loginWithRedirect).toHaveBeenCalledWith({
      appState: { target: "/household/123" },
      openUrl: expect.any(Function),
    });

    // Latched callers stay pending while browser redirects (no cascading error toasts)
    const raced = await Promise.race([
      Promise.all([p1, p2, p3]).then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("pending"), 10)),
    ]);
    expect(raced).toBe("pending");
  });
});
