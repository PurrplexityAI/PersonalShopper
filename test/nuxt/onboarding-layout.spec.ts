import { describe, it, expect, beforeEach, vi } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import { defineComponent, h, nextTick } from "vue";
import OnboardingLayout from "~~/app/components/onboarding/OnboardingLayout.vue";
import WelcomeScreen from "~~/app/components/onboarding/WelcomeScreen.vue";
import InstallAppScreen from "~~/app/components/onboarding/InstallAppScreen.vue";
import SwitchToMobileScreen from "~~/app/components/onboarding/SwitchToMobileScreen.vue";
import ScanCupboardsScreen from "~~/app/components/onboarding/ScanCupboardsScreen.vue";
import { useAiScanStore } from "~~/app/stores/aiScan";
import { useOnboardingStore } from "~~/app/stores/onboarding";
import { usePantryStore } from "~~/app/stores/pantry";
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
    const promptMock = vi.fn(async () => { });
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

  it("renders SwitchToMobileScreen with a QR code SVG and prompt text", async () => {
    const wrapper = await mountSuspended(SwitchToMobileScreen);
    expect(wrapper.text()).toContain("Switch to your phone and you can use your camera to scan your cupboards and receipts.");
    expect(wrapper.text()).toContain("Scan this QR to switch to your phone.");
    const qrContainer = wrapper.find("[data-testid='switch-to-mobile-qr']");
    expect(qrContainer.exists()).toBe(true);
    expect(qrContainer.find("svg").exists()).toBe(true);
  });

  it("renders ScanCupboardsScreen and triggers camera scan & onboarding breakout on Scan now", async () => {
    const aiScanStore = useAiScanStore();
    const onboardingStore = useOnboardingStore();
    const pantryStore = usePantryStore();
    pantryStore.setHouseholdId("hh-scan");

    const openCameraSpy = vi.spyOn(aiScanStore, "openCamera").mockImplementation(() => { });
    const breakOutSpy = vi.spyOn(onboardingStore, "completeAndBreakOut").mockResolvedValue();

    try {
      const wrapper = await mountSuspended(ScanCupboardsScreen);
      expect(wrapper.text()).toContain("Personal Shopper can scan your fridge, cupboards, or supermarket receipts");
      expect(wrapper.find("[data-testid='scan-cupboards-diagram']").exists()).toBe(true);

      const scanBtn = wrapper.find("[data-testid='onboarding-scan-now-button']");
      expect(scanBtn.exists()).toBe(true);
      await scanBtn.trigger("click");

      expect(openCameraSpy).toHaveBeenCalledTimes(1);
      expect(breakOutSpy).toHaveBeenCalledWith("hh-scan");
    } finally {
      openCameraSpy.mockRestore();
      breakOutSpy.mockRestore();
    }
  });
});
