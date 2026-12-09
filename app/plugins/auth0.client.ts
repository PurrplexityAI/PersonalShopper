import { createAuth0 } from "@auth0/auth0-vue";

export default defineNuxtPlugin({
  name: "auth0",
  setup(nuxtApp) {
    const { domain, clientId, audience } = useRuntimeConfig().public.auth0;
    if (!domain || !clientId || !audience) {
      throw new Error(
        "[auth0] Missing NUXT_PUBLIC_AUTH0_DOMAIN, NUXT_PUBLIC_AUTH0_CLIENT_ID, or NUXT_PUBLIC_AUTH0_AUDIENCE"
      );
    }

    const auth0 = createAuth0(
      {
        domain,
        clientId,
        authorizationParams: {
          redirect_uri: `${window.location.origin}/auth/callback`,
          audience,
        },
        useRefreshTokens: true,
        cacheLocation: "localstorage",
      },
      {
        // Let app/pages/auth/callback.vue handle ?code&state and ?error responses explicitly
        skipRedirectCallback: true,
      }
    );

    nuxtApp.vueApp.use(auth0);

    return {
      provide: {
        auth0,
      },
    };
  },
});
