<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import AppNavbar from "~~/app/components/AppNavbar.vue";
import AppScreenHeader from "~~/app/components/AppScreenHeader.vue";
import SettingsItem from "~~/app/components/SettingsItem.vue";

const store = usePantryStore();
const { user, logout } = useAuthSession();

const previousTab = store.activeTab ?? "shopping";
let isNavigating = false;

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

onMounted(() => {
  store.activeTab = null;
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
  if (store.activeTab === null) {
    store.activeTab = previousTab;
  }
});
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
    </main>
  </div>
</template>
