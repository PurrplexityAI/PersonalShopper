import type { GetTokenSilentlyOptions } from "@auth0/auth0-vue";

const AUTH_LOST_ERROR_CODES = new Set([
  "login_required",
  "missing_refresh_token",
  "invalid_grant",
  "consent_required",
  "interaction_required",
]);

let loginInFlight: Promise<never | false> | null = null;

export function isAuthLostError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { error?: unknown }).error;
  return typeof code === "string" && AUTH_LOST_ERROR_CODES.has(code);
}

/**
 * Resets the login redirect latch (for unit tests).
 */
export function resetAuthSessionLatch(): void {
  loginInFlight = null;
}

/**
 * Latched interactive login redirect: concurrent callers (e.g. multiple in-flight 401s)
 * trigger a single Auth0 authorize URL generation and hand it to Nuxt's external navigateTo.
 */
export function redirectToLogin(
  target = typeof window !== "undefined"
    ? window.location.pathname + window.location.search
    : "/"
): Promise<never | false> {
  if (!loginInFlight) {
    const { $auth0 } = useNuxtApp();
    loginInFlight = (async () => {
      let authorizeUrl: string | undefined;
      await $auth0.loginWithRedirect({
        appState: { target },
        openUrl: (url) => {
          authorizeUrl = url;
        },
      });

      if (authorizeUrl) {
        const navResult = await navigateTo(authorizeUrl, { external: true, replace: true });
        if (navResult === false) {
          return false as const;
        }
      }

      return new Promise<never>(() => {});
    })().catch((err) => {
      loginInFlight = null;
      throw err;
    });
  }
  return loginInFlight;
}

/**
 * Central access point for client-side Auth0 session state and token acquisition.
 */
export function useAuthSession() {
  const { $auth0 } = useNuxtApp();

  return {
    isAuthenticated: $auth0.isAuthenticated,
    isLoading: $auth0.isLoading,
    user: $auth0.user,
    error: $auth0.error,
    getAccessTokenSilently: (options?: GetTokenSilentlyOptions) =>
      $auth0.getAccessTokenSilently(options),
    redirectToLogin,
    logout: () =>
      $auth0.logout({
        logoutParams: {
          returnTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      }),
  };
}
