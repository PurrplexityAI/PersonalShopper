import {
  markPwaInstalled,
  setDeferredInstallPrompt,
  type BeforeInstallPromptEvent,
} from "~~/app/utils/pwa";

declare global {
  interface Window {
    __deferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __pwaInstalled?: boolean;
  }
}

export default defineNuxtPlugin(() => {
  if (typeof window === "undefined") return;

  if (window.__pwaInstalled) {
    markPwaInstalled();
  } else if (window.__deferredInstallPrompt) {
    setDeferredInstallPrompt(window.__deferredInstallPrompt);
  }

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    window.__deferredInstallPrompt = e as BeforeInstallPromptEvent;
    setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
  });

  window.addEventListener("appinstalled", () => {
    window.__deferredInstallPrompt = null;
    window.__pwaInstalled = true;
    markPwaInstalled();
  });
});
