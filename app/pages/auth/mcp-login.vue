<script setup lang="ts">
import { onMounted, ref } from "vue";

definePageMeta({ layout: "centered" });

const route = useRoute();
const errorMessage = ref<string | null>(null);

function getSafeRedirectTarget(): string | null {
  const raw = route.query.redirect;
  if (typeof raw !== "string") return null;
  // Only allow relative paths under /mcp/ to prevent open redirects.
  if (!raw.startsWith("/mcp/") || raw.startsWith("//")) return null;
  return raw;
}

onMounted(async () => {
  const redirect = getSafeRedirectTarget();
  if (!redirect) {
    errorMessage.value = "Invalid authorization redirect URL.";
    return;
  }

  try {
    const { $api } = useNuxtApp();
    await $api("/api/auth/mcp-session", { method: "POST" });
    window.location.assign(redirect);
  } catch (err) {
    errorMessage.value =
      err instanceof Error ? err.message : "Unable to start AI agent authorization.";
  }
});
</script>

<template>
  <div v-if="errorMessage" class="max-w-md w-full text-center space-y-4">
    <UAlert
      color="error"
      variant="subtle"
      icon="i-lucide-alert-triangle"
      title="Authorization failed"
      :description="errorMessage"
    />
    <UButton color="neutral" variant="outline" to="/settings">
      Return to Settings
    </UButton>
  </div>

  <div v-else class="flex flex-col items-center space-y-3 text-muted">
    <div class="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
    <p class="font-medium">Continuing to AI agent authorization...</p>
  </div>
</template>
