<script setup lang="ts">
import { onMounted, ref } from "vue";
import { redirectToLogin } from "~~/app/composables/useAuthSession";

const route = useRoute();
const { $auth0 } = useNuxtApp();

const callbackError = ref<string | null>(null);
const FRIENDLY_LOGIN_ERROR = "Sorry, there was a problem logging you in right now.";

onMounted(async () => {
  const oauthError = route.query.error;
  if (oauthError) {
    // TODO(logging): Forward OAuth callback failures to centralized telemetry/logging when available.
    console.error("[auth] OAuth callback error:", {
      error: oauthError,
      errorDescription: route.query.error_description,
    });
    callbackError.value = FRIENDLY_LOGIN_ERROR;
    return;
  }

  const code = route.query.code;
  const state = route.query.state;
  if (typeof code === "string" && typeof state === "string") {
    try {
      const result = await $auth0.handleRedirectCallback();
      const target =
        typeof result?.appState?.target === "string" && result.appState.target
          ? result.appState.target
          : "/";
      await navigateTo(target, { replace: true });
    } catch (err) {
      // TODO(logging): Forward callback token-exchange failures to centralized telemetry/logging when available.
      console.error("[auth] Failed to complete sign-in callback:", err);
      callbackError.value = FRIENDLY_LOGIN_ERROR;
    }
    return;
  }

  await navigateTo("/", { replace: true });
});
</script>

<template>
  <div class="min-h-screen bg-muted flex flex-col items-center justify-center px-4 font-sans">
    <div v-if="callbackError" class="max-w-md w-full text-center space-y-4">
      <UAlert
        color="error"
        variant="subtle"
        icon="i-lucide-alert-triangle"
        title="Sign in failed"
        :description="callbackError"
      />
      <UButton
        color="primary"
        variant="solid"
        @click="redirectToLogin('/')"
      >
        Try again
      </UButton>
    </div>

    <div v-else class="flex flex-col items-center space-y-3 text-muted">
      <div class="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
      <p class="font-medium">Completing sign in...</p>
    </div>
  </div>
</template>
