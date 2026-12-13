import { describe, it, expect, vi, beforeEach } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import { nextTick } from "vue";
import AuthCallbackPage from "~~/app/pages/auth/callback.vue";
import authGlobalMiddleware from "~~/app/middleware/02.auth.global";
import { resetAuthSessionLatch } from "~~/app/composables/useAuthSession";
import { mockAuthState } from "./setup";

describe("/auth/callback route & OAuth error handling", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionLatch();
    mockAuthState.isAuthenticated.value = true;
    mockAuthState.isLoading.value = false;
  });

  it("registers /auth/callback in Nuxt router and exempts it in 02.auth.global middleware", async () => {
    const router = useRouter();
    const resolved = router.resolve("/auth/callback?error=invalid_request&state=abc");
    expect(resolved.matched.length).toBeGreaterThan(0);
    expect(resolved.path).toBe("/auth/callback");

    mockAuthState.isAuthenticated.value = false;
    const loginSpy = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);

    const result = await authGlobalMiddleware(
      resolved,
      router.resolve("/")
    );

    expect(result).toBeUndefined();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("registers /system/using-messenger in Nuxt router and exempts it in 02.auth.global middleware", async () => {
    const router = useRouter();
    const resolved = router.resolve("/system/using-messenger?redirectUrl=%2Fjoin%2F123");
    expect(resolved.matched.length).toBeGreaterThan(0);
    expect(resolved.path).toBe("/system/using-messenger");

    mockAuthState.isAuthenticated.value = false;
    const loginSpy = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);

    const result = await authGlobalMiddleware(
      resolved,
      router.resolve("/")
    );

    expect(result).toBeUndefined();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("blocks navigation and redirects via Auth0 + navigateTo when unauthenticated", async () => {
    const router = useRouter();
    mockAuthState.isAuthenticated.value = false;
    const loginSpy = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);

    const targetPath = "/household/00000000-0000-4000-8000-000000000001";
    const guardResult = await Promise.race([
      Promise.resolve(authGlobalMiddleware(router.resolve(targetPath), router.resolve("/"))).then(
        (res) => ({ settled: true, res })
      ),
      new Promise<{ settled: false }>((resolve) =>
        setTimeout(() => resolve({ settled: false }), 25)
      ),
    ]);

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(loginSpy).toHaveBeenCalledWith({
      appState: { target: targetPath },
      openUrl: expect.any(Function),
    });
    // In middleware outside initial hydration it returns false (or stays pending during hydration);
    // either way it never resolves undefined to mount the target page.
    expect(guardResult.settled ? guardResult.res : false).toBe(false);
  });

  it("logs OAuth error query responses, displays friendly error + Try again, and does not loop", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const loginSpy = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);
    const handleCallbackSpy = vi.spyOn(useNuxtApp().$auth0, "handleRedirectCallback");

    const wrapper = await mountSuspended(AuthCallbackPage, {
      route: "/auth/callback?error=invalid_request&error_description=Service+not+found&state=xyz",
    });
    await nextTick();
    await nextTick();

    expect(errorSpy).toHaveBeenCalledWith(
      "[auth] OAuth callback error:",
      expect.objectContaining({
        error: "invalid_request",
        errorDescription: "Service not found",
      })
    );
    expect(handleCallbackSpy).not.toHaveBeenCalled();
    expect(loginSpy).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Sorry, there was a problem logging you in right now.");
    expect(wrapper.text()).toContain("Try again");
  });

  it("handles handleRedirectCallback failures gracefully without looping", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const loginSpy = vi
      .spyOn(useNuxtApp().$auth0, "loginWithRedirect")
      .mockResolvedValue(undefined);
    vi.spyOn(useNuxtApp().$auth0, "handleRedirectCallback").mockRejectedValueOnce(
      new Error("Invalid state")
    );

    const wrapper = await mountSuspended(AuthCallbackPage, {
      route: "/auth/callback?code=auth-code&state=xyz",
    });
    await nextTick();
    await nextTick();

    expect(errorSpy).toHaveBeenCalledWith(
      "[auth] Failed to complete sign-in callback:",
      expect.any(Error)
    );
    expect(loginSpy).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Sorry, there was a problem logging you in right now.");
    expect(wrapper.text()).toContain("Try again");
  });
});
