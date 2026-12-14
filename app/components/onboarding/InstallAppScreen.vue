<script setup lang="ts">
import { computed, ref } from "vue";
import {
  isIosDevice,
  pwaInstalledInSession,
  triggerPwaInstallPrompt,
  deferredInstallPrompt,
} from "~~/app/utils/pwa";

const isIos = computed(() => isIosDevice());
const isInstalling = ref(false);
const installStatus = ref<"idle" | "installed" | "dismissed" | "unavailable">("idle");

const isInstalled = computed(() => pwaInstalledInSession.value || installStatus.value === "installed");
const canPrompt = computed(() => deferredInstallPrompt.value !== null);

async function handleInstallClick() {
  if (isInstalling.value) return;
  isInstalling.value = true;
  try {
    const outcome = await triggerPwaInstallPrompt();
    if (outcome === "accepted") {
      installStatus.value = "installed";
    } else if (outcome === "dismissed") {
      installStatus.value = "dismissed";
    } else {
      installStatus.value = "unavailable";
    }
  } finally {
    isInstalling.value = false;
  }
}
</script>

<template>
  <div class="space-y-6 text-base sm:text-[17px] leading-relaxed text-muted">
    <p class="onboarding-reveal">
      Personal Shopper works best as an app on your device.
    </p>

    <!-- iOS Safari manual install instructions + clean UI mockup -->
    <template v-if="isIos">
      <div class="onboarding-reveal space-y-4">
        <ol class="space-y-3 text-sm sm:text-base text-default">
          <li class="flex items-start gap-3">
            <span class="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary font-semibold text-sm flex items-center justify-center mt-0.5">
              1
            </span>
            <span>
              Tap the <strong class="font-semibold text-highlighted">Share</strong> button in your browser toolbar.
            </span>
          </li>
          <li class="flex items-start gap-3">
            <span class="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary font-semibold text-sm flex items-center justify-center mt-0.5">
              2
            </span>
            <span>
              Scroll down and tap <strong class="font-semibold text-highlighted">Add to Home Screen</strong>.
            </span>
          </li>
          <li class="flex items-start gap-3">
            <span class="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary font-semibold text-sm flex items-center justify-center mt-0.5">
              3
            </span>
            <span>
              Tap <strong class="font-semibold text-highlighted">Add</strong> in the top right corner.
            </span>
          </li>
        </ol>

        <!-- Clean visual how-to mockup -->
        <div
          class="rounded-2xl border border-default bg-muted p-4 space-y-3 shadow-xs"
          aria-hidden="true"
        >
          <!-- Step 1: Safari bottom bar -->
          <div class="rounded-xl bg-default border border-default px-4 py-2.5 flex items-center justify-between text-dimmed">
            <UIcon name="i-lucide-chevron-left" class="w-5 h-5" />
            <UIcon name="i-lucide-chevron-right" class="w-5 h-5 opacity-40" />
            <div class="relative flex items-center justify-center">
              <span class="absolute -inset-2 rounded-full bg-primary/15 ring-2 ring-primary/40" />
              <UIcon name="i-lucide-share" class="w-5 h-5 text-primary relative" />
            </div>
            <UIcon name="i-lucide-book-open" class="w-5 h-5" />
            <UIcon name="i-lucide-copy" class="w-5 h-5" />
          </div>

          <!-- Step 2: Share sheet row -->
          <div class="rounded-xl bg-default border border-primary/30 ring-1 ring-primary/20 px-4 py-3 flex items-center justify-between">
            <span class="text-sm font-medium text-highlighted">Add to Home Screen</span>
            <div class="w-7 h-7 rounded-md bg-elevated flex items-center justify-center text-default">
              <UIcon name="i-lucide-plus-square" class="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Android / Desktop self-serve PWA install -->
    <template v-else>
      <div class="onboarding-reveal space-y-3">
        <UAlert
          v-if="isInstalled"
          color="primary"
          variant="soft"
          icon="i-lucide-check-circle-2"
          title="App installed!"
          description="You can now switch into Personal Shopper from your apps. Try it now!"
          data-testid="pwa-installed-label"
        />

        <template v-else>
          <UButton
            block
            size="xl"
            color="secondary"
            variant="subtle"
            icon="i-lucide-download"
            :loading="isInstalling"
            :disabled="!canPrompt"
            data-testid="pwa-install-button"
            @click="handleInstallClick"
          >
            Install the app
          </UButton>

          <p v-if="installStatus === 'dismissed'" class="text-sm text-muted text-center">
            Installation was cancelled. You can still install anytime from your browser menu, or continue below.
          </p>
          <p v-else-if="installStatus === 'unavailable' || !canPrompt" class="text-sm text-muted text-center">
            Use your browser's install option in the address bar or menu to add Personal Shopper to your device.
          </p>
        </template>
      </div>
    </template>
  </div>
</template>
