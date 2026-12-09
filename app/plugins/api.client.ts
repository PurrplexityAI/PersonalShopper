import { createApiFetch } from "~~/app/utils/apiFetch";

export default defineNuxtPlugin({
  name: "api",
  dependsOn: ["auth0"],
  setup() {
    const api = createApiFetch({
      getAccessToken: (options) => useAuthSession().getAccessTokenSilently(options),
      onUnauthorized: () => useAuthSession().redirectToLogin() as Promise<never>,
    });

    return {
      provide: {
        api,
      },
    };
  },
});
