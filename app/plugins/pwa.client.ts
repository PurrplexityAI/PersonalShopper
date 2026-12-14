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
    console.log("[pwa] appinstalled already captured before plugin init");
    markPwaInstalled();
  } else if (window.__deferredInstallPrompt) {
    console.log("[pwa] beforeinstallprompt captured before plugin init");
    setDeferredInstallPrompt(window.__deferredInstallPrompt);
  }

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    console.log("[pwa] beforeinstallprompt fired");
    window.__deferredInstallPrompt = e as BeforeInstallPromptEvent;
    setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
  });

  window.addEventListener("appinstalled", () => {
    console.log("[pwa] appinstalled fired");
    window.__deferredInstallPrompt = null;
    window.__pwaInstalled = true;
    markPwaInstalled();
  });
});
