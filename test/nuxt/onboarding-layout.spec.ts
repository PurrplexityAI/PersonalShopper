import { describe, it, expect, beforeEach, vi } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import { defineComponent, h, nextTick } from "vue";
import OnboardingLayout from "~~/app/components/onboarding/OnboardingLayout.vue";
import WelcomeScreen from "~~/app/components/onboarding/WelcomeScreen.vue";
import InstallAppScreen from "~~/app/components/onboarding/InstallAppScreen.vue";
import {
  setDeferredInstallPrompt,
  pwaInstalledInSession,
  type BeforeInstallPromptEvent,
} from "~~/app/utils/pwa";

describe("OnboardingLayout & initial screens", () => {
  beforeEach(() => {
    localStorage.clear();
    setDeferredInstallPrompt(null);
    pwaInstalledInSession.value = false;
  });

  it("renders title, default Continue button, and manages loading state during async onContinue", async () => {
    vi.useFakeTimers();
    try {
      let resolveContinue: (() => void) | null = null;
      const onContinue = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveContinue = resolve;
          })
      );

      const Host = defineComponent({
        render() {
          return h(
            OnboardingLayout,
            {
              open: true,
              stepKey: "welcome",
              currentStepIndex: 0,
              stepperItems: [{ icon: "i-lucide-sparkles", value: 0 }],
              title: "Welcome to Personal Shopper",
              icon: "i-lucide-sparkles",
              onContinue,
            },
            {
              default: () => h(WelcomeScreen),
            }
          );
        },
      });

      await mountSuspended(Host);
      await nextTick();
      vi.advanceTimersByTime(400);
      await nextTick();

      const overlay = document.body.querySelector("[data-testid='onboarding-overlay']");
      expect(overlay).toBeTruthy();
      expect(overlay?.querySelector("header")).toBeNull();
      expect(overlay?.textContent).toContain("Welcome to Personal Shopper");
      expect(overlay?.textContent).toContain("Personal Shopper is the shopping list app");

      const btn = document.body.querySelector<HTMLButtonElement>("[data-testid='onboarding-continue-button']");
      expect(btn).toBeTruthy();
      expect(btn?.textContent).toContain("Continue");

      btn?.click();
      await nextTick();
      expect(onContinue).toHaveBeenCalledTimes(1);

      resolveContinue?.();
      await nextTick();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders InstallAppScreen with self-serve install button and swaps to installed label on accept", async () => {
    const promptMock = vi.fn(async () => {});
    const mockEvent = {
      platforms: ["web"],
      userChoice: Promise.resolve({ outcome: "accepted" as const, platform: "web" }),
      prompt: promptMock,
    } as unknown as BeforeInstallPromptEvent;
    setDeferredInstallPrompt(mockEvent);

    const wrapper = await mountSuspended(InstallAppScreen);
    const installBtn = wrapper.find("[data-testid='pwa-install-button']");
    expect(installBtn.exists()).toBe(true);
    expect(installBtn.text()).toContain("Install the app");

    await installBtn.trigger("click");
    await nextTick();

    expect(promptMock).toHaveBeenCalledTimes(1);
    const installedAlert = wrapper.find("[data-testid='pwa-installed-label']");
    expect(installedAlert.exists()).toBe(true);
    expect(installedAlert.text()).toContain("App installed!");
    expect(installedAlert.text()).toContain("You can now switch into Personal Shopper from your apps. Try it now!");
  });
});
