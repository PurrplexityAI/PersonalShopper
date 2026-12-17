import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { createError, readBody } from "h3";
import { registerEndpoint } from "@nuxt/test-utils/runtime";
import {
  useOnboardingStore,
  ONBOARDING_LAST_CHECKED_KEY,
  ONBOARDING_CHECK_COOLDOWN_MS,
  shouldCheckOnboardingToday,
} from "~~/app/stores/onboarding";
import {
  setDeferredInstallPrompt,
  markPwaInstalled,
  pwaInstalledInSession,
  type BeforeInstallPromptEvent,
} from "~~/app/utils/pwa";

describe("onboarding store & cooldown", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    setDeferredInstallPrompt(null);
    pwaInstalledInSession.value = false;
  });

  it("enforces a 24-hour cooldown via localStorage", () => {
    const now = 1_700_000_000_000;
    expect(shouldCheckOnboardingToday(now)).toBe(true);

    localStorage.setItem(ONBOARDING_LAST_CHECKED_KEY, String(now));
    expect(shouldCheckOnboardingToday(now + 1000)).toBe(false);
    expect(shouldCheckOnboardingToday(now + ONBOARDING_CHECK_COOLDOWN_MS - 1)).toBe(false);
    expect(shouldCheckOnboardingToday(now + ONBOARDING_CHECK_COOLDOWN_MS)).toBe(true);
  });

  it("skips fetching when within the 24-hour cooldown", async () => {
    localStorage.setItem(ONBOARDING_LAST_CHECKED_KEY, String(Date.now()));
    const fetchSpy = vi.fn(() => ({ success: true, data: [] }));
    registerEndpoint("/api/household/hh-skip/onboarding", fetchSpy);

    const store = useOnboardingStore();
    const started = await store.checkAndStartOnboarding({
      householdId: "hh-skip",
      isOwner: true,
      items: [],
    });

    expect(started).toBe(false);
    expect(store.isOpen).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("starts onboarding with eligible desktop screens in order and completes them sequentially", async () => {
    const originalWidth = window.innerWidth;
    window.innerWidth = 1024;
    try {
      registerEndpoint("/api/household/hh-1/onboarding", () => ({
        success: true,
        data: [],
      }));

      const completedPayloads: Array<{ screenId: string; scope: string }> = [];
      registerEndpoint("/api/household/hh-1/onboarding/complete", {
        method: "POST",
        handler: async (event) => {
          const body = await readBody(event);
          completedPayloads.push(body);
          return {
            success: true,
            data: {
              screenId: body.screenId,
              scope: body.scope,
              completedAt: "2026-12-14T12:00:00.000Z",
            },
          };
        },
      });

      // Simulate a deferred PWA install prompt being captured
      const mockPromptEvent = {
        platforms: ["web"],
        userChoice: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
        prompt: vi.fn(async () => {}),
      } as unknown as BeforeInstallPromptEvent;
      setDeferredInstallPrompt(mockPromptEvent);

      const store = useOnboardingStore();
      const started = await store.checkAndStartOnboarding({
        householdId: "hh-1",
        isOwner: true,
        items: [],
      });

      expect(started).toBe(true);
      expect(store.isOpen).toBe(true);
      expect(store.activeScreens.map((s) => s.id)).toEqual([
        "welcome",
        "switch-to-mobile",
        "install-app",
      ]);
      expect(store.currentIndex).toBe(0);
      expect(localStorage.getItem(ONBOARDING_LAST_CHECKED_KEY)).toBeTruthy();

      await store.completeCurrentStep("hh-1");
      expect(store.currentIndex).toBe(1);
      expect(store.isOpen).toBe(true);

      await store.completeCurrentStep("hh-1");
      expect(store.currentIndex).toBe(2);
      expect(store.isOpen).toBe(true);

      await store.completeCurrentStep("hh-1");
      expect(store.isOpen).toBe(false);
      expect(completedPayloads).toEqual([
        { screenId: "welcome", scope: "user" },
        { screenId: "switch-to-mobile", scope: "user" },
        { screenId: "install-app", scope: "user" },
      ]);
    } finally {
      window.innerWidth = originalWidth;
    }
  });

  it("includes scan-cupboards as the last household-scoped step on mobile and supports breaking out", async () => {
    const originalWidth = window.innerWidth;
    window.innerWidth = 390;
    try {
      registerEndpoint("/api/household/hh-mobile/onboarding", () => ({
        success: true,
        data: [
          { screenId: "welcome", scope: "user", completedAt: "2026-12-14T10:00:00.000Z" },
        ],
      }));

      const completedPayloads: Array<{ screenId: string; scope: string }> = [];
      registerEndpoint("/api/household/hh-mobile/onboarding/complete", {
        method: "POST",
        handler: async (event) => {
          const body = await readBody(event);
          completedPayloads.push(body);
          return {
            success: true,
            data: {
              screenId: body.screenId,
              scope: body.scope,
              completedAt: "2026-12-14T12:00:00.000Z",
            },
          };
        },
      });

      const store = useOnboardingStore();
      const started = await store.checkAndStartOnboarding({
        householdId: "hh-mobile",
        isOwner: true,
        items: [],
      });

      expect(started).toBe(true);
      expect(store.activeScreens.map((s) => s.id)).toEqual(["scan-cupboards"]);

      await store.completeAndBreakOut("hh-mobile");
      expect(store.isOpen).toBe(false);
      expect(store.suppressSuggestionsOnClose).toBe(true);
      expect(completedPayloads).toEqual([
        { screenId: "scan-cupboards", scope: "household" },
      ]);
    } finally {
      window.innerWidth = originalWidth;
    }
  });

  it("does not start onboarding when all eligible screens are already completed", async () => {
    const originalWidth = window.innerWidth;
    window.innerWidth = 1024;
    try {
      registerEndpoint("/api/household/hh-2/onboarding", () => ({
        success: true,
        data: [
          { screenId: "welcome", scope: "user", completedAt: "2026-12-14T10:00:00.000Z" },
          { screenId: "switch-to-mobile", scope: "user", completedAt: "2026-12-14T10:00:00.000Z" },
        ],
      }));

      // No PWA prompt and not iOS -> install-app condition is false
      markPwaInstalled();

      const store = useOnboardingStore();
      const started = await store.checkAndStartOnboarding({
        householdId: "hh-2",
        isOwner: true,
        items: [],
      });

      expect(started).toBe(false);
      expect(store.isOpen).toBe(false);
    } finally {
      window.innerWidth = originalWidth;
    }
  });

  it("handles API errors gracefully without recording cooldown and logs error toast", async () => {
    registerEndpoint("/api/household/hh-err/onboarding", () => {
      throw createError({ statusCode: 500, statusMessage: "Database failure" });
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const store = useOnboardingStore();
      const started = await store.checkAndStartOnboarding({
        householdId: "hh-err",
        isOwner: true,
        items: [],
      });

      expect(started).toBe(false);
      expect(store.isOpen).toBe(false);
      expect(localStorage.getItem(ONBOARDING_LAST_CHECKED_KEY)).toBeNull();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
