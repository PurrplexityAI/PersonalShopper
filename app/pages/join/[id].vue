<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import SingleScreenCard from "~~/app/components/SingleScreenCard.vue";
import { usePantryStore } from "~~/app/stores/pantry";
import type { InviteValidationDto } from "~~/shared/types";

definePageMeta({ layout: "centered" });

const route = useRoute();
const store = usePantryStore();

const isLoading = ref(true);
const isJoining = ref(false);
const errorMessage = ref<string | null>(null);
const pendingInvite = ref<Extract<InviteValidationDto, { status: "valid" }> | null>(null);

const inviteId = computed(() => {
  const param = route.params.id;
  return Array.isArray(param) ? param[0] : param;
});

const confirmationMessage = computed(() => {
  if (!pendingInvite.value) return "";
  const targetName = pendingInvite.value.householdName;
  if (pendingInvite.value.hasOtherMembers) {
    return `Would you like to join ${targetName}? Your current shopping list and pantry data will still be accessible to your family/friends.`;
  }
  return `Would you like to join ${targetName}? Your current shopping list and pantry data will be deleted.`;
});

async function acceptInvite() {
  if (!inviteId.value || isJoining.value) return;
  isJoining.value = true;
  errorMessage.value = null;
  try {
    const { $api } = useNuxtApp();
    await $api(`/api/invites/${inviteId.value}/accept`, {
      method: "POST",
    });
    store.resetHouseholdState();
    await navigateTo("/", { replace: true });
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
    pendingInvite.value = null;
    isJoining.value = false;
  }
}

async function validateInvite() {
  isLoading.value = true;
  errorMessage.value = null;
  pendingInvite.value = null;

  if (!inviteId.value) {
    errorMessage.value = "This invite link is invalid or no longer exists.";
    isLoading.value = false;
    return;
  }

  try {
    const { $api } = useNuxtApp();
    const res = await $api<{ success: boolean; data: InviteValidationDto }>(
      `/api/invites/${inviteId.value}`
    );
    const data = res?.data;
    if (!data) {
      throw new Error("Unable to validate invite");
    }

    if (data.status === "not_found") {
      errorMessage.value = "This invite link is invalid or no longer exists.";
      return;
    }

    if (data.status === "expired") {
      errorMessage.value = "This invite link has expired.";
      return;
    }

    if (data.status === "already_member") {
      errorMessage.value = `You are already a member of ${data.householdName}.`;
      return;
    }

    if (!data.needsConfirmation) {
      await acceptInvite();
      return;
    }

    pendingInvite.value = data;
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err);
  } finally {
    isLoading.value = false;
  }
}

onMounted(() => {
  void validateInvite();
});
</script>

<template>
  <div v-if="isLoading" class="flex flex-col items-center space-y-3 text-muted">
    <div class="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
    <p class="font-medium">
      {{ isJoining ? 'Joining household...' : 'Checking invite...' }}
    </p>
  </div>

  <SingleScreenCard
    v-else-if="errorMessage"
    icon="i-lucide-alert-circle"
    icon-tone="error"
  >
    <p class="text-base text-highlighted font-medium leading-relaxed">
      {{ errorMessage }}
    </p>
    <template #actions>
      <UButton to="/" color="primary" block>
        Return to homepage
      </UButton>
    </template>
  </SingleScreenCard>

  <SingleScreenCard
    v-else-if="pendingInvite"
    icon="i-lucide-users"
    icon-tone="primary"
  >
    <p class="text-base text-highlighted font-medium leading-relaxed">
      {{ confirmationMessage }}
    </p>
    <template #actions>
      <UButton
        color="primary"
        block
        :loading="isJoining"
        @click="acceptInvite"
      >
        {{ `Join ${pendingInvite.householdName}` }}
      </UButton>
      <UButton
        to="/"
        color="neutral"
        variant="outline"
        block
        :disabled="isJoining"
      >
        Cancel
      </UButton>
    </template>
  </SingleScreenCard>
</template>
