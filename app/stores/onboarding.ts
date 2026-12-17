import { defineStore } from "pinia";
import { markRaw, watch } from "vue";
import type { OnboardingCompletionDto } from "~~/shared/types";
import {
  ONBOARDING_SCREENS,
  type OnboardingConditionContext,
  type OnboardingScreenDefinition,
} from "~~/app/onboarding/screens";
import { deferredInstallPrompt } from "~~/app/utils/pwa";

export const ONBOARDING_LAST_CHECKED_KEY = "personal_shopper_onboarding_last_checked_at";
export const ONBOARDING_CHECK_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function shouldCheckOnboardingToday(nowMs = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(ONBOARDING_LAST_CHECKED_KEY);
    if (!raw) return true;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return true;
    return nowMs - parsed >= ONBOARDING_CHECK_COOLDOWN_MS;
  } catch {
    return true;
  }
}

export function recordOnboardingChecked(nowMs = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ONBOARDING_LAST_CHECKED_KEY, String(nowMs));
  } catch {
    // ignore storage errors
  }
}

export const useOnboardingStore = defineStore("onboarding", {
  state: () => ({
    isOpen: false,
    isChecking: false,
    hasCheckedSession: false,
    suppressSuggestionsOnClose: false,
    activeScreens: [] as OnboardingScreenDefinition[],
    currentIndex: 0,
    completions: [] as OnboardingCompletionDto[],
  }),

  getters: {
    currentScreen(state): OnboardingScreenDefinition | null {
      return state.activeScreens[state.currentIndex] ?? null;
    },

    totalSteps(state): number {
      return state.activeScreens.length;
    },
  },

  actions: {
    resetSession() {
      this.isOpen = false;
      this.isChecking = false;
      this.hasCheckedSession = false;
      this.suppressSuggestionsOnClose = false;
      this.activeScreens = [];
      this.currentIndex = 0;
      this.completions = [];
    },

    isScreenCompleted(screen: Pick<OnboardingScreenDefinition, "id" | "scope">): boolean {
      return this.completions.some(
        (c) => c.screenId === screen.id && c.scope === screen.scope
      );
    },

    async checkAndStartOnboarding(ctx: OnboardingConditionContext): Promise<boolean> {
      if (this.hasCheckedSession) {
        return this.isOpen;
      }
      this.hasCheckedSession = true;

      if (!shouldCheckOnboardingToday()) {
        return false;
      }

      this.isChecking = true;

      try {
        const { $api } = useNuxtApp();
        const res = await $api<{ success: boolean; data: OnboardingCompletionDto[] }>(
          `/api/household/${ctx.householdId}/onboarding`
        );

        recordOnboardingChecked();

        const completions = Array.isArray(res?.data) ? res.data : [];
        this.completions = completions;

        const eligible = ONBOARDING_SCREENS.filter((screen) => {
          const alreadyCompleted = completions.some(
            (c) => c.screenId === screen.id && c.scope === screen.scope
          );
          if (alreadyCompleted) return false;
          return screen.condition ? screen.condition(ctx) : true;
        }).map((screen) => ({
          ...screen,
          component: markRaw(screen.component),
        }));

        if (eligible.length > 0) {
          this.activeScreens = eligible;
          this.currentIndex = 0;
          this.isOpen = true;

          // If beforeinstallprompt arrives shortly after onboarding opens, append newly eligible screens
          const stopPromptWatch = watch(deferredInstallPrompt, (promptEvent) => {
            if (!this.isOpen) {
              stopPromptWatch();
              return;
            }
            if (!promptEvent) return;
            for (const screen of ONBOARDING_SCREENS) {
              const alreadyInSession = this.activeScreens.some((s) => s.id === screen.id);
              const alreadyCompleted = this.isScreenCompleted(screen);
              if (alreadyInSession || alreadyCompleted) continue;
              if (!screen.condition || screen.condition(ctx)) {
                const screenOrder = ONBOARDING_SCREENS.findIndex((s) => s.id === screen.id);
                const insertAt = this.activeScreens.findIndex((existing, idx) => {
                  if (idx <= this.currentIndex) return false;
                  const existingOrder = ONBOARDING_SCREENS.findIndex((s) => s.id === existing.id);
                  return existingOrder > screenOrder;
                });
                const wrapped = {
                  ...screen,
                  component: markRaw(screen.component),
                };
                if (insertAt === -1) {
                  this.activeScreens.push(wrapped);
                } else {
                  this.activeScreens.splice(insertAt, 0, wrapped);
                }
              }
            }
          });

          return true;
        }

        return false;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          console.error("[App Error] Failed to load onboarding:", message);
          const nuxtApp = useNuxtApp();
          if (nuxtApp?.runWithContext) {
            nuxtApp.runWithContext(() => {
              const toast = useToast();
              toast?.add?.({
                title: "Failed to load onboarding",
                description: message,
                color: "error",
                icon: "i-lucide-alert-circle",
              });
            });
          } else {
            const toast = useToast();
            toast?.add?.({
              title: "Failed to load onboarding",
              description: message,
              color: "error",
              icon: "i-lucide-alert-circle",
            });
          }
        } catch {
          // In SSR / headless test environments where useToast may not be available
        }
        return false;
      } finally {
        this.isChecking = false;
      }
    },

    async completeCurrentStep(householdId: string): Promise<void> {
      const screen = this.currentScreen;
      if (!screen) {
        this.isOpen = false;
        return;
      }

      const { $api } = useNuxtApp();
      const res = await $api<{ success: boolean; data: OnboardingCompletionDto }>(
        `/api/household/${householdId}/onboarding/complete`,
        {
          method: "POST",
          body: {
            screenId: screen.id,
            scope: screen.scope,
          },
        }
      );

      if (res?.data) {
        this.completions.push(res.data);
      } else {
        this.completions.push({
          screenId: screen.id,
          scope: screen.scope,
          completedAt: new Date().toISOString(),
        });
      }

      if (this.currentIndex < this.activeScreens.length - 1) {
        this.currentIndex += 1;
      } else {
        this.isOpen = false;
        this.activeScreens = [];
        this.currentIndex = 0;
      }
    },

    async completeAndBreakOut(householdId: string): Promise<void> {
      const screen = this.currentScreen;
      this.suppressSuggestionsOnClose = true;
      this.isOpen = false;
      this.activeScreens = [];
      this.currentIndex = 0;

      if (!screen) return;

      try {
        const { $api } = useNuxtApp();
        const res = await $api<{ success: boolean; data: OnboardingCompletionDto }>(
          `/api/household/${householdId}/onboarding/complete`,
          {
            method: "POST",
            body: {
              screenId: screen.id,
              scope: screen.scope,
            },
          }
        );

        if (res?.data) {
          this.completions.push(res.data);
        } else {
          this.completions.push({
            screenId: screen.id,
            scope: screen.scope,
            completedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        console.error("[App Error] Failed to record onboarding completion:", err);
      }
    },
  },
});
