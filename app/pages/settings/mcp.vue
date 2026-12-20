<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import AppNavbar from "~~/app/components/AppNavbar.vue";
import AppScreenHeader from "~~/app/components/AppScreenHeader.vue";
import SettingsItem from "~~/app/components/SettingsItem.vue";
import type { HouseholdSummary } from "~~/shared/types";

const store = usePantryStore();
let isNavigating = false;

const household = ref<HouseholdSummary | null>(null);
const isLoading = ref(true);
const errorMessage = ref<string | null>(null);
const isSavingToggle = ref(false);

const copiedUrl = ref(false);
const copiedPrompt = ref(false);
let copiedUrlTimer: ReturnType<typeof setTimeout> | null = null;
let copiedPromptTimer: ReturnType<typeof setTimeout> | null = null;

const mcpUrl = computed(() => {
  if (!household.value) return "";
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/mcp`;
});

const toggleDescription = computed(() => {
  if (household.value && !household.value.isOwner) {
    return "Your household owner can enable AI agents to connect to Personal Shopper using model context protocol (MCP).";
  }
  return "Allow AI agents to connect to Personal Shopper using model context protocol (MCP).";
});

const agentPrompt = computed(() => {
  if (!mcpUrl.value) return "";
  return `How do I connect you to my Personal Shopper MCP server?\n\nMCP server URL: ${mcpUrl.value}\n`;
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

async function loadHousehold() {
  isLoading.value = true;
  errorMessage.value = null;
  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: HouseholdSummary }>("/api/household");
    if (!res?.data?.householdId) {
      throw new Error("Failed to load household details");
    }
    household.value = res.data;
    store.setHouseholdSummary(res.data);
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
  } finally {
    isLoading.value = false;
  }
}

async function handleToggleMcp(nextValue: boolean) {
  if (!household.value || !household.value.isOwner || isSavingToggle.value) return;

  const previous = household.value.mcpEnabled;
  household.value = { ...household.value, mcpEnabled: nextValue };
  isSavingToggle.value = true;

  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: { mcpEnabled: boolean } }>(
      `/api/household/${household.value.householdId}/mcp`,
      {
        method: "PUT",
        body: { mcpEnabled: nextValue },
      }
    );
    if (household.value) {
      household.value = {
        ...household.value,
        mcpEnabled: Boolean(res?.data?.mcpEnabled ?? nextValue),
      };
    }
  } catch (err) {
    if (household.value) {
      household.value = { ...household.value, mcpEnabled: previous };
    }
    store.notify(
      "Unable to update MCP setting",
      err instanceof Error ? err.message : String(err),
      "error"
    );
  } finally {
    isSavingToggle.value = false;
  }
}

async function copyMcpUrl() {
  if (!mcpUrl.value) return;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(mcpUrl.value);
    }
    copiedUrl.value = true;
    if (copiedUrlTimer) clearTimeout(copiedUrlTimer);
    copiedUrlTimer = setTimeout(() => {
      copiedUrl.value = false;
    }, 2000);
  } catch (err) {
    store.notify(
      "Could not copy MCP URL",
      err instanceof Error ? err.message : String(err),
      "error"
    );
  }
}

async function copyAgentPrompt() {
  if (!agentPrompt.value) return;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(agentPrompt.value);
    }
    copiedPrompt.value = true;
    if (copiedPromptTimer) clearTimeout(copiedPromptTimer);
    copiedPromptTimer = setTimeout(() => {
      copiedPrompt.value = false;
    }, 2000);
  } catch (err) {
    store.notify(
      "Could not copy prompt",
      err instanceof Error ? err.message : String(err),
      "error"
    );
  }
}

onMounted(() => {
  store.activeTab = null;
  void loadHousehold();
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
  if (copiedUrlTimer) clearTimeout(copiedUrlTimer);
  if (copiedPromptTimer) clearTimeout(copiedPromptTimer);
});
</script>

<template>
  <div class="min-h-screen bg-muted flex flex-col font-sans">
    <!-- Main Navigation (Desktop Top & Mobile Bottom) -->
    <AppNavbar />

    <!-- Main Content Area -->
    <main class="flex-1 max-w-5xl w-full mx-auto px-4 pt-2 sm:pt-16 pb-24 sm:pb-6">
      <AppScreenHeader
        title="Connect your AI agent (MCP)"
        :show-back="true"
        :menu-items="[]"
        @back="goBackToSettings"
      />

      <div v-if="isLoading" class="space-y-4">
        <USkeleton class="h-18 w-full rounded-lg" />
        <USkeleton class="h-10 w-full rounded-lg" />
      </div>

      <div v-else-if="errorMessage" class="space-y-4">
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-alert-triangle"
          title="Unable to load MCP settings"
          :description="errorMessage"
        />
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          @click="loadHousehold"
        >
          Retry
        </UButton>
      </div>

      <div v-else-if="household" class="space-y-6">
        <SettingsItem
          title="Connect AI agents to Personal Shopper"
          :description="toggleDescription"
          icon="i-lucide-bot"
        >
          <template #control>
            <USwitch
              :model-value="household.mcpEnabled"
              :disabled="!household.isOwner || isSavingToggle"
              aria-label="Connect AI agents to personal shopper"
              @update:model-value="handleToggleMcp"
            />
          </template>
        </SettingsItem>

        <div v-if="household.mcpEnabled" class="space-y-5">
          <div class="space-y-2">
            <h2 class="text-base font-semibold text-highlighted">
              Connecting your AI agent
            </h2>
            <p class="text-sm text-toned leading-relaxed">
              Connect your agent using MCP.
            </p>
            <UFieldGroup class="w-full">
              <UInput
                readonly
                aria-label="MCP server URL"
                :model-value="mcpUrl"
                class="flex-1"
                @focus="($event.target as HTMLInputElement)?.select?.()"
              />
              <UButton
                color="neutral"
                variant="subtle"
                :icon="copiedUrl ? 'i-lucide-check' : 'i-lucide-copy'"
                :label="copiedUrl ? 'Copied' : 'Copy'"
                @click="copyMcpUrl"
              />
            </UFieldGroup>
          </div>

          <div class="space-y-2">
            <p class="text-sm text-toned leading-relaxed">
              You can ask your agent how to connect, since this can vary. Paste this prompt into your agent.
            </p>
            <UTextarea
              readonly
              aria-label="Agent connection prompt"
              :model-value="agentPrompt"
              :rows="6"
              class="w-full"
              @focus="($event.target as HTMLTextAreaElement)?.select?.()"
            />
            <div>
              <UButton
                color="neutral"
                variant="outline"
                :icon="copiedPrompt ? 'i-lucide-check' : 'i-lucide-copy'"
                :label="copiedPrompt ? 'Copied' : 'Copy prompt'"
                @click="copyAgentPrompt"
              />
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
