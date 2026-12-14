window.__deferredInstallPrompt = null;
window.__pwaInstalled = false;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.__deferredInstallPrompt = event;
  try {
    localStorage.setItem("personal_shopper_pwa_installable", "1");
  } catch {
    // ignore storage errors
  }
});

window.addEventListener("appinstalled", () => {
  window.__deferredInstallPrompt = null;
  window.__pwaInstalled = true;
  try {
    localStorage.removeItem("personal_shopper_pwa_installable");
  } catch {
    // ignore storage errors
  }
});
