<script setup lang="ts">
import { useAiScanStore } from "~~/app/stores/aiScan";
import { useOnboardingStore } from "~~/app/stores/onboarding";
import { usePantryStore } from "~~/app/stores/pantry";

const aiScanStore = useAiScanStore();
const onboardingStore = useOnboardingStore();
const pantryStore = usePantryStore();

function handleScanNow() {
  aiScanStore.openCamera();
  if (pantryStore.householdId) {
    void onboardingStore.completeAndBreakOut(pantryStore.householdId);
  } else {
    onboardingStore.suppressSuggestionsOnClose = true;
    onboardingStore.isOpen = false;
  }
}
</script>

<template>
  <div class="space-y-5 text-base sm:text-[17px] leading-relaxed text-muted text-center">
    <p class="onboarding-reveal">
      Personal Shopper can scan your fridge, cupboards, or supermarket receipts, and it will automatically update your pantry to mark items you just bought as in stock and check them off your shopping list.
    </p>
    <p class="onboarding-reveal">
      Scanning your fridge and cupboards now is a great way to get started, since Personal Shopper will remind you when you might be running low.
    </p>

    <div class="onboarding-reveal flex justify-center py-2">
      <img
        src="/onboarding-scan-fridge.jpg"
        alt="Illustration of a person taking a photo of an open fridge with their phone"
        class="w-full max-w-xs rounded-xl"
        data-testid="scan-cupboards-diagram"
      >
    </div>

    <div class="onboarding-reveal pt-1">
      <UButton
        block
        size="xl"
        color="primary"
        variant="soft"
        icon="i-lucide-camera"
        data-testid="onboarding-scan-now-button"
        @click="handleScanNow"
      >
        Scan now
      </UButton>
    </div>
  </div>
</template>
