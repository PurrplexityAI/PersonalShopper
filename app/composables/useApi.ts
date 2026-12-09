export const useApi = createUseFetch((opts) => ({
  ...opts,
  $fetch: useNuxtApp().$api as typeof $fetch,
}));
