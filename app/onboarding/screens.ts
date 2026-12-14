import type { Component } from "vue";
import type { OnboardingScope, PantryItem } from "~~/shared/types";
import { isPwaInstallPossible } from "~~/app/utils/pwa";
import WelcomeScreen from "~~/app/components/onboarding/WelcomeScreen.vue";
import InstallAppScreen from "~~/app/components/onboarding/InstallAppScreen.vue";

export interface OnboardingConditionContext {
  householdId: string;
  isOwner: boolean | null;
  items: PantryItem[];
}

export type OnboardingButtonColor =
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "neutral";

export interface OnboardingScreenDefinition {
  id: string;
  scope: OnboardingScope;
  title: string;
  icon: string;
  buttonLabel?: string;
  buttonColor?: OnboardingButtonColor;
  buttonIcon?: string;
  condition?: (ctx: OnboardingConditionContext) => boolean;
  component: Component;
}

export const ONBOARDING_SCREENS: OnboardingScreenDefinition[] = [
  {
    id: "welcome",
    scope: "user",
    title: "Welcome to Personal Shopper",
    icon: "i-lucide-sparkles",
    buttonLabel: "Got it - let's go",
    component: WelcomeScreen,
  },
  {
    id: "install-app",
    scope: "user",
    title: "Install the app",
    icon: "i-lucide-smartphone",
    buttonLabel: "Continue here",
    condition: () => isPwaInstallPossible(),
    component: InstallAppScreen,
  },
];
