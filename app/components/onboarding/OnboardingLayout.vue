<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import type { OnboardingButtonColor } from "~~/app/onboarding/screens";

export interface OnboardingStepperItem {
  title?: string;
  icon?: string;
  value?: number;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    stepKey: string | number;
    currentStepIndex: number;
    stepperItems: OnboardingStepperItem[];
    title: string;
    icon: string;
    buttonLabel?: string;
    buttonColor?: OnboardingButtonColor;
    buttonIcon?: string;
    onContinue?: () => Promise<void> | void;
  }>(),
  {
    buttonLabel: "Continue",
    buttonColor: "primary",
    buttonIcon: "i-lucide-chevron-right",
    onContinue: undefined,
  }
);

const emit = defineEmits<{
  (e: "continue" | "closed"): void;
}>();

const isDesktop = useMediaQuery("(min-width: 640px)");
const isSubmitting = ref(false);
const scrollContainerRef = ref<HTMLElement | null>(null);
const contentRef = ref<HTMLElement | null>(null);
const canScrollDown = ref(false);
const isContentReady = ref(false);
const isFooterVisible = ref(false);

let revealObserver: IntersectionObserver | null = null;
let resizeObserver: ResizeObserver | null = null;
let contentTimer: ReturnType<typeof setTimeout> | null = null;
let footerTimer: ReturnType<typeof setTimeout> | null = null;

const SCROLL_LEEWAY_PX = 24;

const transitionClasses = computed(() => {
  if (isDesktop.value) {
    return {
      enterActiveClass: "transition-opacity duration-200 ease-out",
      enterFromClass: "opacity-0",
      enterToClass: "opacity-100",
      // Immediate removal on desktop (no exit animation)
      leaveActiveClass: "",
      leaveFromClass: "",
      leaveToClass: "",
    };
  }
  return {
    enterActiveClass: "transition-transform duration-300 ease-out",
    enterFromClass: "translate-x-full",
    enterToClass: "translate-x-0",
    leaveActiveClass: "transition-transform duration-250 ease-in",
    leaveFromClass: "translate-x-0",
    leaveToClass: "translate-x-full",
  };
});

function clearTimers() {
  if (contentTimer) {
    clearTimeout(contentTimer);
    contentTimer = null;
  }
  if (footerTimer) {
    clearTimeout(footerTimer);
    footerTimer = null;
  }
}

function disconnectObservers() {
  if (revealObserver) {
    revealObserver.disconnect();
    revealObserver = null;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
}

function updateScrollIndicator() {
  const el = scrollContainerRef.value;
  if (!el) {
    canScrollDown.value = false;
    return;
  }
  const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
  canScrollDown.value = remaining > SCROLL_LEEWAY_PX;
}

function setupRevealAnimations() {
  disconnectObservers();
  const container = contentRef.value;
  if (!container) return;

  const elements = Array.from(container.querySelectorAll<HTMLElement>(".onboarding-reveal"));
  if (elements.length === 0) return;

  if (typeof IntersectionObserver === "undefined") {
    elements.forEach((el) => el.classList.add("onboarding-reveal--visible"));
    return;
  }

  let initialBatchIndex = 0;
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const target = entry.target as HTMLElement;
          const delay = Math.min(initialBatchIndex * 70, 280);
          initialBatchIndex += 1;
          target.style.transitionDelay = `${delay}ms`;
          target.classList.add("onboarding-reveal--visible");
          revealObserver?.unobserve(target);
        }
      }
    },
    {
      root: scrollContainerRef.value,
      threshold: 0.05,
    }
  );

  elements.forEach((el) => revealObserver?.observe(el));

  if (typeof ResizeObserver !== "undefined" && scrollContainerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      updateScrollIndicator();
    });
    resizeObserver.observe(scrollContainerRef.value);
    resizeObserver.observe(container);
  }
}

async function prepareStep() {
  await nextTick();
  if (scrollContainerRef.value) {
    scrollContainerRef.value.scrollTop = 0;
  }
  setupRevealAnimations();
  updateScrollIndicator();
}

watch(
  () => props.open,
  async (isOpen) => {
    clearTimers();
    if (isOpen) {
      if (isDesktop.value) {
        // Desktop sequence: background fades in first -> content animations -> fixed bottom fades in
        isContentReady.value = false;
        isFooterVisible.value = false;
        contentTimer = setTimeout(() => {
          isContentReady.value = true;
          void prepareStep();
        }, 160);
        footerTimer = setTimeout(() => {
          isFooterVisible.value = true;
        }, 320);
      } else {
        isContentReady.value = true;
        isFooterVisible.value = true;
        await prepareStep();
      }
    } else {
      disconnectObservers();
      isContentReady.value = false;
      isFooterVisible.value = false;
    }
  },
  { immediate: true }
);

watch(
  () => props.stepKey,
  async () => {
    if (!props.open) return;
    await prepareStep();
  }
);

async function handleContinue() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    if (props.onContinue) {
      await props.onContinue();
    } else {
      emit("continue");
    }
  } finally {
    isSubmitting.value = false;
  }
}

function handleAfterLeave() {
  emit("closed");
}

onMounted(() => {
  if (props.open) {
    void prepareStep();
  }
});

onBeforeUnmount(() => {
  clearTimers();
  disconnectObservers();
});
</script>

<template>
  <Teleport to="body">
    <Transition
      :enter-active-class="transitionClasses.enterActiveClass"
      :enter-from-class="transitionClasses.enterFromClass"
      :enter-to-class="transitionClasses.enterToClass"
      :leave-active-class="transitionClasses.leaveActiveClass"
      :leave-from-class="transitionClasses.leaveFromClass"
      :leave-to-class="transitionClasses.leaveToClass"
      @after-leave="handleAfterLeave"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-50 bg-default flex flex-col safe-top"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        data-testid="onboarding-overlay"
      >
        <!-- Top Stepper (hidden when there is only one step) -->
        <header v-if="stepperItems.length > 1" class="shrink-0 px-6 pt-5 sm:pt-8">
          <div class="max-w-md w-full mx-auto">
            <UStepper
              :model-value="currentStepIndex"
              :items="stepperItems"
              size="sm"
              disabled
              :ui="{ wrapper: 'hidden' }"
              class="w-full"
            />
          </div>
        </header>

        <!-- Scrollable Step Content -->
        <div class="relative flex-1 min-h-0 flex flex-col">
          <div
            ref="scrollContainerRef"
            class="flex-1 overflow-y-auto px-6 pb-10"
            @scroll="updateScrollIndicator"
          >
            <div
              v-if="isContentReady"
              :key="stepKey"
              ref="contentRef"
              class="max-w-md w-full mx-auto"
              :class="stepperItems.length > 1 ? 'mt-10 sm:mt-16' : 'mt-14 sm:mt-24'"
            >
              <!-- Centered Icon & Title -->
              <div class="onboarding-reveal flex flex-col items-center text-center mb-8">
                <div class="w-14 h-14 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mb-4">
                  <UIcon :name="icon" class="w-7 h-7" />
                </div>
                <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-highlighted">
                  {{ title }}
                </h1>
              </div>

              <!-- Step View Slot -->
              <slot />
            </div>
          </div>

          <!-- Mobile bottom fade + bobbing scroll indicator -->
          <div
            class="sm:hidden pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-default via-default/90 to-transparent flex items-end justify-center pb-2"
          >
            <Transition
              enter-active-class="transition-opacity duration-200"
              enter-from-class="opacity-0"
              enter-to-class="opacity-100"
              leave-active-class="transition-opacity duration-150"
              leave-from-class="opacity-100"
              leave-to-class="opacity-0"
            >
              <UIcon
                v-if="canScrollDown"
                name="i-lucide-chevron-down"
                class="w-5 h-5 text-dimmed animate-onboarding-bob"
                data-testid="onboarding-scroll-indicator"
              />
            </Transition>
          </div>
        </div>

        <!-- Fixed Bottom Action -->
        <footer
          class="shrink-0 bg-default px-6 pt-3 pb-5 sm:pb-12 safe-bottom transition-opacity duration-250"
          :class="isFooterVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'"
        >
          <div class="max-w-md w-full mx-auto">
            <slot name="footer" :loading="isSubmitting" :handle-continue="handleContinue">
              <UButton
                block
                size="xl"
                :color="buttonColor"
                :trailing-icon="buttonIcon"
                :loading="isSubmitting"
                :ui="{ base: 'relative justify-center', trailingIcon: 'ms-0 absolute right-3.5' }"
                data-testid="onboarding-continue-button"
                @click="handleContinue"
              >
                {{ buttonLabel }}
              </UButton>
            </slot>
          </div>
        </footer>
      </div>
    </Transition>
  </Teleport>
</template>
