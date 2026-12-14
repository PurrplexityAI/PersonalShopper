export default defineNuxtConfig({
  ssr: false, // Pure client-side SPA mode (ready for Capacitor mobile build)
  modules: ["@nuxt/ui", "@pinia/nuxt", "@vueuse/nuxt", "@nuxt/test-utils/module", "@nuxt/eslint"],
  css: ["~/assets/css/main.css"],
  future: {
    compatibilityVersion: 4,
  },
  compatibilityDate: "2026-09-25",
  runtimeConfig: {
    public: {
      auth0: {
        domain: "",
        clientId: "",
        audience: "",
      },
    },
  },
  $production: {
    nitro: {
      preset: "cloudflare_module",
    },
  },
  nitro: {
    alias: {
      "pg-native": "unenv/mock/empty",
    },
  },
  app: {
    head: {
      title: "Personal Shopper - Pantry & Shopping List",
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" },
        { name: "theme-color", content: "#f8fafc" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-title", content: "Personal Shopper" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
        { name: "description", content: "Smart pantry inventory and cadence-driven shopping list" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/pantry-icon.svg" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
        { rel: "manifest", href: "/manifest.json" },
      ],
      script: [
        {
          innerHTML:
            "window.__deferredInstallPrompt=null;window.__pwaInstalled=false;window.addEventListener(\"beforeinstallprompt\",function(e){e.preventDefault();window.__deferredInstallPrompt=e;try{localStorage.setItem(\"personal_shopper_pwa_installable\",\"1\");}catch(_){}});window.addEventListener(\"appinstalled\",function(){window.__deferredInstallPrompt=null;window.__pwaInstalled=true;try{localStorage.removeItem(\"personal_shopper_pwa_installable\");}catch(_){}});",
        },
      ],
    },
  },
});
