<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import AppNavbar from "~~/app/components/AppNavbar.vue";
import AppScreenHeader from "~~/app/components/AppScreenHeader.vue";
import ConfirmDrawerModal from "~~/app/components/ConfirmDrawerModal.vue";
import SettingsItem from "~~/app/components/SettingsItem.vue";
import type { HouseholdSummary } from "~~/shared/types";

const store = usePantryStore();
const { user, logout } = useAuthSession();

let isNavigating = false;

const household = ref<HouseholdSummary | null>(null);
const isLoadingHousehold = ref(true);
const householdError = ref<string | null>(null);

const isConfirmOpen = ref(false);
const confirmAction = ref<"fresh_start" | "leave" | null>(null);
const isSubmittingAction = ref(false);

async function loadHouseholdSummary() {
  isLoadingHousehold.value = true;
  householdError.value = null;
  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: HouseholdSummary }>("/api/household");
    if (!res?.data?.householdId) {
      throw new Error("Failed to load household details");
    }
    household.value = res.data;
    store.setHouseholdSummary(res.data);
  } catch (err) {
    householdError.value = err instanceof Error ? err.message : String(err);
  } finally {
    isLoadingHousehold.value = false;
  }
}

function navigateToHousehold() {
  if (isNavigating) return;
  isNavigating = true;
  const target = store.householdId ? `/household/${store.householdId}` : "/";
  void navigateTo(target);
}

function returnToShoppingList() {
  store.activeTab = "shopping";
  navigateToHousehold();
}

function handleLogout() {
  void logout();
}

function openFreshStartConfirm() {
  confirmAction.value = "fresh_start";
  isConfirmOpen.value = true;
}

function openLeaveConfirm() {
  confirmAction.value = "leave";
  isConfirmOpen.value = true;
}

const confirmModalProps = computed(() => {
  const h = household.value;
  if (!h) {
    return {
      title: "",
      message: "",
      confirmLabel: "",
    };
  }

  if (confirmAction.value === "fresh_start") {
    return {
      title: "Make a fresh start",
      message: h.hasOtherMembers
        ? "Your current shopping list and pantry data will still be accessible to your family/friends. They won't have access to your new data. Are you sure?"
        : "Your current shopping list and pantry data will be deleted. Are you sure?",
      confirmLabel: "Yes - start again",
    };
  }

  return {
    title: `Leave ${h.name}`,
    message: `You will no longer have access to ${h.name}. You will have your own empty shopping list and pantry which nobody else has access to. Are you sure?`,
    confirmLabel: "Yes - leave household",
  };
});

async function handleConfirmLeaveOrReset() {
  if (!household.value || isSubmittingAction.value) return;
  isSubmittingAction.value = true;
  try {
    const { $api } = useNuxtApp();
    await $api(`/api/household/${household.value.householdId}/leave`, {
      method: "POST",
    });
    isNavigating = true;
    isConfirmOpen.value = false;
    store.resetHouseholdState();
    await navigateTo("/", { replace: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    store.notify("Unable to update household", msg, "error");
  } finally {
    isSubmittingAction.value = false;
  }
}

onMounted(() => {
  store.activeTab = null;
  void loadHouseholdSummary();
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
        title="Settings"
        :show-back="true"
        :menu-items="[]"
        @back="returnToShoppingList"
      />

      <div class="space-y-8">
        <!-- Household Section -->
        <section aria-labelledby="household-settings-heading" class="space-y-3">
          <h2
            id="household-settings-heading"
            class="text-base font-semibold text-highlighted"
          >
            Household
          </h2>

          <div v-if="isLoadingHousehold" class="space-y-2">
            <USkeleton class="h-18 w-full rounded-lg" />
            <USkeleton class="h-18 w-full rounded-lg" />
          </div>

          <div v-else-if="householdError" class="space-y-3">
            <UAlert
              color="error"
              variant="subtle"
              icon="i-lucide-alert-triangle"
              title="Failed to load household settings"
              :description="householdError"
            />
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-refresh-cw"
              @click="loadHouseholdSummary"
            >
              Retry
            </UButton>
          </div>

          <div v-else-if="household" class="space-y-2">
            <template v-if="household.isOwner">
              <SettingsItem
                title="Share"
                description="Share your shopping list and pantry with someone else."
                icon="i-lucide-share-2"
                to="/settings/share"
              />

              <SettingsItem
                title="Connect your AI agent (MCP)"
                description="Use your AI agent to manage Personal Shopper."
                icon="i-lucide-bot"
                to="/settings/mcp"
              />

              <SettingsItem
                title="Make a fresh start"
                description="Start again from an empty shopping list and pantry."
                icon="i-lucide-rotate-ccw"
              >
                <template #control>
                  <UButton color="neutral" variant="outline" @click="openFreshStartConfirm">
                    Start again
                  </UButton>
                </template>
              </SettingsItem>
            </template>

            <template v-else>
              <SettingsItem
                title="Connect your AI agent (MCP)"
                description="Use your AI agent to manage Personal Shopper."
                icon="i-lucide-bot"
                to="/settings/mcp"
              />

              <SettingsItem
                :title="`Leave ${household.name}`"
                description="Stop sharing and start again from your own empty shopping list and pantry."
                icon="i-lucide-log-out"
              >
                <template #control>
                  <UButton color="neutral" variant="outline" @click="openLeaveConfirm">
                    Leave household
                  </UButton>
                </template>
              </SettingsItem>
            </template>
          </div>
        </section>

        <!-- Account Settings Section -->
        <section aria-labelledby="account-settings-heading" class="space-y-3">
          <h2
            id="account-settings-heading"
            class="text-base font-semibold text-highlighted"
          >
            Account settings
          </h2>

          <div class="flex items-center gap-3 py-1">
            <UAvatar
              :src="user?.picture"
              :alt="user?.name || user?.email || 'User'"
              icon="i-lucide-user"
              size="lg"
            />
            <div class="min-w-0">
              <p v-if="user?.name" class="text-base font-semibold text-highlighted truncate">
                {{ user.name }}
              </p>
              <p v-if="user?.email" class="text-sm text-muted truncate">
                {{ user.email }}
              </p>
            </div>
          </div>

          <div class="space-y-2">
            <SettingsItem
              title="Usage limits"
              description="Check your AI feature usage."
              icon="i-lucide-gauge"
              to="/settings/usage"
            />

            <SettingsItem
              title="Log out of Personal Shopper"
              description="Logs you out of the app and returns to the login page."
              icon="i-lucide-log-out"
            >
              <template #control>
                <UButton color="primary" @click="handleLogout">
                  Log out
                </UButton>
              </template>
            </SettingsItem>
          </div>
        </section>

        <!-- Legal Section -->
        <section aria-labelledby="legal-settings-heading" class="space-y-3">
          <h2
            id="legal-settings-heading"
            class="text-base font-semibold text-highlighted"
          >
            Legal
          </h2>

          <div class="space-y-2">
            <SettingsItem
              title="Privacy Policy"
              description="How your data is stored and processed."
              icon="i-lucide-shield"
              to="/privacy.html"
              external
              target="_blank"
              rel="noopener noreferrer"
            />

            <SettingsItem
              title="End User Licence Agreement"
              description="Terms for using the hosted Personal Shopper service."
              icon="i-lucide-file-text"
              to="/eula.html"
              external
              target="_blank"
              rel="noopener noreferrer"
            />
          </div>
        </section>
      </div>
    </main>

    <ConfirmDrawerModal
      v-model:open="isConfirmOpen"
      :title="confirmModalProps.title"
      :message="confirmModalProps.message"
      :confirm-label="confirmModalProps.confirmLabel"
      cancel-label="No - cancel"
      confirm-color="error"
      :loading="isSubmittingAction"
      @confirm="handleConfirmLeaveOrReset"
    />
  </div>
</template>
