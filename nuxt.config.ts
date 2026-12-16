export default defineNuxtConfig({
  ssr: false, // Pure client-side SPA mode (ready for Capacitor mobile build)
  modules: ["@nuxt/ui", "@pinia/nuxt", "@vueuse/nuxt", "@nuxt/test-utils/module", "@nuxt/eslint"],
  css: ["~/assets/css/main.css"],
  future: {
    compatibilityVersion: 4,
  },
  compatibilityDate: "2026-09-25",
  runtimeConfig: {
    usage: {
      freeTierMaxQuota: 50,
      globalFreeMaxQuota: 5000,
      planQuotas: {
        subscriber: 1000,
      },
      featureWeights: {
        image_recognition: 5,
        auto_completion: 1,
      },
    },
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
        { src: "/pwa-init.js" },
      ],
    },
  },
});
