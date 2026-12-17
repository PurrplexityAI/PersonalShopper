<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useAiScanStore } from "~~/app/stores/aiScan";
import UsageLimitAlert from "../UsageLimitAlert.vue";
import AiScanReconciliation from "./AiScanReconciliation.vue";
import AiScanTrigger from "./AiScanTrigger.vue";

const aiScanStore = useAiScanStore();
const globalScanTriggerRef = ref<InstanceType<typeof AiScanTrigger> | null>(null);

const scrollContainerRef = ref<HTMLElement | null>(null);
const contentRef = ref<HTMLElement | null>(null);
const canScrollDown = ref(false);
const isSubmitting = ref(false);

let resizeObserver: ResizeObserver | null = null;
const SCROLL_LEEWAY_PX = 24;

const stepKey = computed(() => `${aiScanStore.phase}:${aiScanStore.errorMode ?? ""}`);

const title = computed(() => {
  switch (aiScanStore.phase) {
    case "scanning":
      return "Scanning your photo...";
    case "saving":
      return "Saving your changes...";
    case "error":
      return "Sorry, that didn't work";
    case "reconciling":
      return "Review scanned items";
    default:
      return "";
  }
});

const icon = computed(() => {
  switch (aiScanStore.phase) {
    case "scanning":
      return "i-lucide-camera";
    case "saving":
      return "i-lucide-check-circle";
    case "error":
      return "i-lucide-alert-circle";
    case "reconciling":
      return "i-lucide-scan-line";
    default:
      return "i-lucide-camera";
  }
});

const showFooterButton = computed(
  () => aiScanStore.phase === "error" || aiScanStore.phase === "reconciling"
);

const footerButtonLabel = computed(() => {
  if (aiScanStore.phase === "reconciling") {
    return aiScanStore.hasChanges ? "Save changes" : "Close";
  }
  return "Close";
});

const footerButtonColor = computed<"primary" | "neutral">(() => {
  if (aiScanStore.phase === "reconciling" && aiScanStore.hasChanges) {
    return "primary";
  }
  return "neutral";
});

function updateScrollIndicator() {
  const el = scrollContainerRef.value;
  if (!el) {
    canScrollDown.value = false;
    return;
  }
  const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
  canScrollDown.value = remaining > SCROLL_LEEWAY_PX;
}

function disconnectObservers() {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
}

async function prepareStep() {
  await nextTick();
  disconnectObservers();

  const el = scrollContainerRef.value;
  const content = contentRef.value;
  if (el) {
    el.scrollTop = 0;
  }
  updateScrollIndicator();

  if (typeof ResizeObserver !== "undefined" && el && content) {
    resizeObserver = new ResizeObserver(() => {
      updateScrollIndicator();
    });
    resizeObserver.observe(el);
    resizeObserver.observe(content);
  }
}

watch(
  [() => aiScanStore.isOpen, stepKey],
  ([isOpen]) => {
    if (isOpen) {
      void prepareStep();
    } else {
      disconnectObservers();
    }
  },
  { immediate: true }
);

onMounted(() => {
  aiScanStore.registerTrigger(() => {
    globalScanTriggerRef.value?.trigger();
  });
});

onBeforeUnmount(() => {
  aiScanStore.registerTrigger(null);
  disconnectObservers();
});

async function handleAction() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    if (aiScanStore.phase === "reconciling") {
      await aiScanStore.saveChanges();
      return;
    }
    aiScanStore.close();
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <UDrawer
    :open="aiScanStore.isOpen"
    direction="right"
    :handle="false"
    :dismissible="false"
    :overlay="false"
    :modal="true"
    :title="title"
    :ui="{
      content: 'inset-0 w-full !max-w-full h-full rounded-none ring-0 shadow-none bg-default flex-col z-50',
      container: 'p-0 h-full flex flex-col gap-0 overflow-hidden'
    }"
    data-testid="ai-scan-drawer"
    @update:open="(val) => { if (!val && aiScanStore.isOpen) aiScanStore.close(); }"
  >
    <template #content>
      <div
        class="h-full w-full bg-default flex flex-col safe-top"
        data-testid="ai-scan-overlay"
      >
        <!-- Scrollable Step Content -->
        <div class="relative flex-1 min-h-0 flex flex-col">
          <div
            ref="scrollContainerRef"
            class="flex-1 overflow-y-auto px-6 pb-10"
            @scroll="updateScrollIndicator"
          >
            <div
              :key="stepKey"
              ref="contentRef"
              class="max-w-md w-full mx-auto mt-14 sm:mt-24"
            >
              <!-- Centered Icon & Title -->
              <div class="flex flex-col items-center text-center mb-8">
                <UIcon :name="icon" class="w-12 h-12 text-default mb-4" />
                <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-highlighted">
                  {{ title }}
                </h1>
              </div>

              <!-- Scanning / Saving Spinner -->
              <div
                v-if="aiScanStore.phase === 'scanning' || aiScanStore.phase === 'saving'"
                class="flex flex-col items-center justify-center py-10"
                data-testid="ai-scan-spinner"
              >
                <div class="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
              </div>

              <!-- Error States -->
              <div
                v-else-if="aiScanStore.phase === 'error'"
                class="space-y-4"
                data-testid="ai-scan-error"
              >
                <UsageLimitAlert v-if="aiScanStore.errorMode === 'quota'" />

                <p
                  v-else-if="aiScanStore.errorMode === 'nothing_detected'"
                  class="text-center text-muted text-base"
                >
                  We didn't see anything in your photo we could add into your pantry.
                </p>

                <p
                  v-else
                  class="text-center text-muted text-base"
                >
                  Something went wrong. Please try again later.
                </p>
              </div>

              <!-- Reconciliation UI -->
              <AiScanReconciliation v-else-if="aiScanStore.phase === 'reconciling'" />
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
                data-testid="ai-scan-scroll-indicator"
              />
            </Transition>
          </div>
        </div>

        <!-- Fixed Bottom Action -->
        <footer
          v-if="showFooterButton"
          class="shrink-0 bg-default px-6 pt-3 pb-5 sm:pb-12 safe-bottom"
        >
          <div class="max-w-md w-full mx-auto">
            <UButton
              block
              size="xl"
              :color="footerButtonColor"
              :loading="isSubmitting"
              :ui="{ base: 'relative justify-center' }"
              data-testid="ai-scan-footer-button"
              @click="handleAction"
            >
              {{ footerButtonLabel }}
            </UButton>
          </div>
        </footer>
      </div>
    </template>
  </UDrawer>
  <AiScanTrigger ref="globalScanTriggerRef" />
</template>
