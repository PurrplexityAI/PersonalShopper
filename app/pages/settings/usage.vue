<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import { formatQuotaResetDate } from "~~/app/utils/format";
import AppNavbar from "~~/app/components/AppNavbar.vue";
import AppScreenHeader from "~~/app/components/AppScreenHeader.vue";
import type { UsageSummaryDto } from "~~/shared/types";

const store = usePantryStore();
let isNavigating = false;

const usage = ref<UsageSummaryDto | null>(null);
const isLoading = ref(true);
const errorMessage = ref<string | null>(null);

const percentUsed = computed(() => {
  const raw = usage.value?.quota?.percentUsed ?? 0;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(raw) ? raw : 0));
  return Math.round(clamped * 100);
});

const resetDateLabel = computed(() => formatQuotaResetDate());

function goBackToSettings() {
  if (isNavigating) return;
  isNavigating = true;
  void navigateTo("/settings");
}

function navigateToHousehold() {
  if (isNavigating) return;
  isNavigating = true;
  const target = store.householdId ? `/household/${store.householdId}` : "/";
  void navigateTo(target);
}

async function loadUsage() {
  isLoading.value = true;
  errorMessage.value = null;
  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: UsageSummaryDto }>("/api/usage");
    if (!res?.data?.quota) {
      throw new Error("Failed to load usage details");
    }
    usage.value = res.data;
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
  } finally {
    isLoading.value = false;
  }
}

onMounted(() => {
  store.activeTab = null;
  void loadUsage();
});

watch(
  () => store.activeTab,
  (tab) => {
    if (tab !== null) {
      navigateToHousehold();
    }
  }
);
</script>

<template>
  <div class="min-h-screen bg-muted flex flex-col font-sans">
    <!-- Main Navigation (Desktop Top & Mobile Bottom) -->
    <AppNavbar />

    <!-- Main Content Area -->
    <main class="flex-1 max-w-5xl w-full mx-auto px-4 pt-2 sm:pt-16 pb-24 sm:pb-6">
      <AppScreenHeader
        title="Usage"
        :show-back="true"
        :menu-items="[]"
        @back="goBackToSettings"
      />

      <div v-if="isLoading" class="max-w-xl space-y-4">
        <USkeleton class="h-10 w-full rounded-lg" />
        <USkeleton class="h-32 w-full rounded-lg" />
      </div>

      <div v-else-if="errorMessage" class="max-w-xl space-y-4">
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-alert-triangle"
          title="Unable to load usage"
          :description="errorMessage"
        />
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          @click="loadUsage"
        >
          Retry
        </UButton>
      </div>

      <div v-else-if="usage" class="max-w-xl space-y-4">
        <p class="text-sm text-toned leading-relaxed">
          Your plan's limits determine how much you can use AI features in Personal Shopper over time.
        </p>

        <UCard title="Current usage">
          <div class="space-y-3">
            <UProgress
              :model-value="percentUsed"
              size="2xl"
              color="neutral"
            />
            <p class="text-sm text-muted">
              {{ percentUsed }}% used. Resets {{ resetDateLabel }}.
            </p>
          </div>
        </UCard>
      </div>
    </main>
  </div>
</template>
