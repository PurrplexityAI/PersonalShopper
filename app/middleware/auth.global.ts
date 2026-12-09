import { watch } from "vue";

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;
  if (to.path === "/auth/callback") return;

  const { isLoading, isAuthenticated, redirectToLogin } = useAuthSession();

  if (isLoading.value) {
    await new Promise<void>((resolve) => {
      const stop = watch(
        isLoading,
        (loading) => {
          if (!loading) {
            stop();
            resolve();
          }
        },
        { immediate: true }
      );
    });
  }

  if (!isAuthenticated.value) {
    return await redirectToLogin(to.fullPath);
  }
});
