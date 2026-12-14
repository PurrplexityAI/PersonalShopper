<script setup lang="ts">
import { computed } from "vue";
import { useOnboardingStore } from "~~/app/stores/onboarding";
import { usePantryStore } from "~~/app/stores/pantry";
import OnboardingLayout, { type OnboardingStepperItem } from "./OnboardingLayout.vue";

const emit = defineEmits<{
  (e: "closed"): void;
}>();

const onboardingStore = useOnboardingStore();
const pantryStore = usePantryStore();
const toast = useToast();

const currentScreen = computed(() => onboardingStore.currentScreen);

const stepperItems = computed<OnboardingStepperItem[]>(() =>
  onboardingStore.activeScreens.map((screen, index) => ({
    icon: screen.icon,
    value: index,
  }))
);

async function handleContinue() {
  if (!pantryStore.householdId) return;
  try {
    await onboardingStore.completeCurrentStep(pantryStore.householdId);
  } catch {
    toast.add({
      color: "error",
      title: "Unable to save progress",
      description: "Please check your connection and try again.",
    });
  }
}
</script>

<template>
  <OnboardingLayout
    :open="onboardingStore.isOpen && Boolean(currentScreen)"
    :step-key="currentScreen?.id ?? ''"
    :current-step-index="onboardingStore.currentIndex"
    :stepper-items="stepperItems"
    :title="currentScreen?.title ?? ''"
    :icon="currentScreen?.icon ?? 'i-lucide-sparkles'"
    :button-label="currentScreen?.buttonLabel"
    :button-color="currentScreen?.buttonColor"
    :button-icon="currentScreen?.buttonIcon"
    :on-continue="handleContinue"
    @closed="emit('closed')"
  >
    <component :is="currentScreen.component" v-if="currentScreen" />
  </OnboardingLayout>
</template>
