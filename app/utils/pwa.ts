import { ref } from "vue";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const PWA_INSTALLABLE_KEY = "personal_shopper_pwa_installable";

export const deferredInstallPrompt = ref<BeforeInstallPromptEvent | null>(null);
export const pwaInstalledInSession = ref(false);

export function setDeferredInstallPrompt(event: BeforeInstallPromptEvent | null): void {
  deferredInstallPrompt.value = event;
  if (typeof window !== "undefined") {
    try {
      if (event) {
        localStorage.setItem(PWA_INSTALLABLE_KEY, "1");
      } else {
        localStorage.removeItem(PWA_INSTALLABLE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
}

export function markPwaInstalled(): void {
  pwaInstalledInSession.value = true;
  setDeferredInstallPrompt(null);
}

export function isRunningAsPwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
}

export function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
}

export function isPwaInstallPossible(): boolean {
  if (typeof window === "undefined") return false;
  if (isRunningAsPwa() || pwaInstalledInSession.value) return false;
  if (isIosDevice()) return true;
  if (deferredInstallPrompt.value !== null) return true;
  try {
    return localStorage.getItem(PWA_INSTALLABLE_KEY) === "1" && deferredInstallPrompt.value !== null;
  } catch {
    return false;
  }
}

export async function triggerPwaInstallPrompt(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const promptEvent = deferredInstallPrompt.value;
  if (!promptEvent) return "unavailable";

  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice.outcome === "accepted") {
    markPwaInstalled();
  } else {
    // Prompt can only be called once per event; clear it until browser fires another
    deferredInstallPrompt.value = null;
  }
  return choice.outcome;
}
