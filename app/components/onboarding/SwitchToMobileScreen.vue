<script setup lang="ts">
import { computed } from "vue";
import { renderSVG } from "uqr";

const appRootUrl = computed(() => {
  if (typeof window === "undefined") return "/";
  return `${window.location.origin}/`;
});

const qrSvg = computed(() =>
  renderSVG(appRootUrl.value, {
    blackColor: "currentColor",
    whiteColor: "transparent",
    border: 2,
  })
);
</script>

<template>
  <div class="space-y-6 text-base sm:text-[17px] leading-relaxed text-muted text-center">
    <p class="onboarding-reveal">
      Switch to your phone and you can use your camera to scan your cupboards and receipts.
    </p>

    <div class="onboarding-reveal flex justify-center">
      <!-- eslint-disable vue/no-v-html -->
      <div
        class="w-48 h-48 sm:w-52 sm:h-52 rounded-2xl border border-default bg-default p-3 shadow-xs text-primary [&>svg]:w-full [&>svg]:h-full"
        role="img"
        :aria-label="`QR code linking to ${appRootUrl}`"
        data-testid="switch-to-mobile-qr"
        v-html="qrSvg"
      />
      <!-- eslint-enable vue/no-v-html -->
    </div>

    <p class="onboarding-reveal text-sm sm:text-base text-muted">
      Scan this QR to switch to your phone.
    </p>
  </div>
</template>
