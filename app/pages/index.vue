<script setup lang="ts">
import { onMounted, ref } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import type { HouseholdSummary } from "~~/shared/types";

const store = usePantryStore();
const errorMessage = ref<string | null>(null);
const isLoading = ref(true);

async function resolveAndRedirect() {
  isLoading.value = true;
  errorMessage.value = null;
  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: HouseholdSummary }>("/api/household");
    const householdId = res?.data?.householdId;
    if (!householdId) {
      throw new Error("No household returned from server");
    }
    store.setHouseholdSummary(res.data);
    await navigateTo(`/household/${householdId}`, { replace: true });
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
    isLoading.value = false;
  }
}

onMounted(() => {
  void resolveAndRedirect();
});
</script>

<template>
  <div class="min-h-screen bg-muted flex flex-col items-center justify-center px-4 font-sans">
    <div v-if="isLoading" class="flex flex-col items-center space-y-3 text-muted">
      <div class="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
      <p class="font-medium">Opening your household...</p>
    </div>

    <div v-else-if="errorMessage" class="max-w-md w-full text-center space-y-4">
      <UAlert
        color="error"
        variant="subtle"
        icon="i-lucide-alert-triangle"
        title="Failed to resolve household"
        :description="errorMessage"
      />
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-refresh-cw"
        @click="resolveAndRedirect()"
      >
        Retry
      </UButton>
    </div>
  </div>
</template>
