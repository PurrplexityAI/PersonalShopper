import { watch } from "vue";
import { MESSENGER_HOLDING_PATH } from "~~/app/utils/messenger";

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;
  if (to.path === "/auth/callback" || to.path === MESSENGER_HOLDING_PATH) return;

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
