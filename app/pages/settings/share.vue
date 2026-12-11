<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import { formatTimeRemaining } from "~~/app/utils/format";
import AppNavbar from "~~/app/components/AppNavbar.vue";
import AppScreenHeader from "~~/app/components/AppScreenHeader.vue";
import type { HouseholdInviteDto, HouseholdSummary } from "~~/shared/types";

const store = usePantryStore();
let isNavigating = false;

const invite = ref<HouseholdInviteDto | null>(null);
const isLoading = ref(true);
const errorMessage = ref<string | null>(null);
const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

const shareUrl = computed(() => {
  if (!invite.value) return "";
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/join/${invite.value.id}`;
});

const expiresInText = computed(() => {
  if (!invite.value) return "";
  return formatTimeRemaining(invite.value.expiresAt);
});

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

async function loadInvite() {
  isLoading.value = true;
  errorMessage.value = null;
  try {
    const { $api } = useNuxtApp();
    const householdRes = await $api<{ success: boolean; data: HouseholdSummary }>("/api/household");
    const summary = householdRes?.data;
    if (!summary?.householdId) {
      throw new Error("Failed to load household");
    }

    store.setHouseholdSummary(summary);

    if (!summary.isOwner) {
      isNavigating = true;
      await navigateTo("/settings", { replace: true });
      return;
    }

    const inviteRes = await $api<{ success: boolean; data: HouseholdInviteDto }>(
      `/api/household/${summary.householdId}/invite`,
      { method: "POST" }
    );

    if (!inviteRes?.data) {
      throw new Error("Failed to create household invite");
    }

    invite.value = inviteRes.data;
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
  } finally {
    isLoading.value = false;
  }
}

async function copyShareUrl() {
  if (!shareUrl.value) return;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl.value);
    }
    copied.value = true;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch (err) {
    store.notify(
      "Could not copy link",
      err instanceof Error ? err.message : String(err),
      "error"
    );
  }
}

onMounted(() => {
  store.activeTab = null;
  void loadInvite();
});

watch(
  () => store.activeTab,
  (tab) => {
    if (tab !== null) {
      navigateToHousehold();
    }
  }
);

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>

<template>
  <div class="min-h-screen bg-muted flex flex-col font-sans">
    <!-- Main Navigation (Desktop Top & Mobile Bottom) -->
    <AppNavbar />

    <!-- Main Content Area -->
    <main class="flex-1 max-w-5xl w-full mx-auto px-4 pt-2 sm:pt-16 pb-24 sm:pb-6">
      <AppScreenHeader
        title="Share your household"
        :show-back="true"
        :menu-items="[]"
        @back="goBackToSettings"
      />

      <div v-if="isLoading" class="max-w-xl space-y-4">
        <USkeleton class="h-12 w-full rounded-lg" />
        <USkeleton class="h-10 w-full rounded-lg" />
        <USkeleton class="h-5 w-48 rounded-lg" />
      </div>

      <div v-else-if="errorMessage" class="max-w-xl space-y-4">
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-alert-triangle"
          title="Unable to load share link"
          :description="errorMessage"
        />
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          @click="loadInvite"
        >
          Retry
        </UButton>
      </div>

      <div v-else-if="invite" class="max-w-xl space-y-4">
        <p class="text-sm text-toned leading-relaxed">
          Share your shopping list and pantry with family/friends and manage your household together. Simply send them this link to get started.
        </p>

        <div class="space-y-2">
          <UFieldGroup class="w-full">
            <UInput
              readonly
              aria-label="Household invite link"
              :model-value="shareUrl"
              class="flex-1"
              @focus="($event.target as HTMLInputElement)?.select?.()"
            />
            <UButton
              color="neutral"
              variant="subtle"
              :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
              :label="copied ? 'Copied' : 'Copy'"
              @click="copyShareUrl"
            />
          </UFieldGroup>

          <p class="text-sm text-muted">
            This invite expires in {{ expiresInText }}.
          </p>
        </div>
      </div>
    </main>
  </div>
</template>
