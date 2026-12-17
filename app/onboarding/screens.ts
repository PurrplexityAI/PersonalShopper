import type { Component } from "vue";
import type { OnboardingScope, PantryItem } from "~~/shared/types";
import { isPwaInstallPossible, isRunningAsPwa } from "~~/app/utils/pwa";
import WelcomeScreen from "~~/app/components/onboarding/WelcomeScreen.vue";
import SwitchToMobileScreen from "~~/app/components/onboarding/SwitchToMobileScreen.vue";
import InstallAppScreen from "~~/app/components/onboarding/InstallAppScreen.vue";
import ScanCupboardsScreen from "~~/app/components/onboarding/ScanCupboardsScreen.vue";

export const MOBILE_BREAKPOINT_PX = 640;

export function isMobileViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT_PX;
}

export function isDesktopViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth >= MOBILE_BREAKPOINT_PX;
}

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
    id: "switch-to-mobile",
    scope: "user",
    title: "Personal Shopper is better on your phone",
    icon: "i-lucide-qr-code",
    buttonLabel: "Continue here",
    condition: () => !isRunningAsPwa() && isDesktopViewport(),
    component: SwitchToMobileScreen,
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
  {
    id: "scan-cupboards",
    scope: "household",
    title: "Scan your fridge, cupboards & receipts",
    icon: "i-lucide-camera",
    buttonLabel: "Continue",
    condition: () => isMobileViewport(),
    component: ScanCupboardsScreen,
  },
];
