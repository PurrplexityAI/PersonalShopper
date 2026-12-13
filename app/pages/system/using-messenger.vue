<script setup lang="ts">
import { computed } from "vue";
import SingleScreenCard from "~~/app/components/SingleScreenCard.vue";
import {
  buildExternalBrowserUrl,
  sanitizeRedirectUrl,
  setMessengerContinueCookie,
} from "~~/app/utils/messenger";

definePageMeta({ layout: "centered" });

const route = useRoute();

const redirectUrl = computed(() => {
  const raw = route.query.redirectUrl;
  return sanitizeRedirectUrl(Array.isArray(raw) ? raw[0] : raw);
});

async function openInBrowser(): Promise<void> {
  // Set the session cookie as a failsafe so webviews that stay in-app on
  // window.open (e.g. iOS) or cancel an Android intent do not loop back here.
  setMessengerContinueCookie();

  if (typeof window === "undefined") return;

  const fullUrl = new URL(redirectUrl.value, window.location.origin).toString();
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const { url, isIntent } = buildExternalBrowserUrl(fullUrl, userAgent);

  if (isIntent) {
    window.location.href = url;
    return;
  }

  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    await navigateTo(redirectUrl.value, { replace: true });
  }
}

async function continueHere(): Promise<void> {
  setMessengerContinueCookie();
  await navigateTo(redirectUrl.value, { replace: true });
}
</script>

<template>
  <SingleScreenCard icon="i-lucide-message-circle" icon-tone="primary">
    <p class="text-base text-highlighted font-medium leading-relaxed">
      Looks like you're opening Personal Shopper from your messenger. Would you like to open in your browser for the best experience?
    </p>
    <template #actions>
      <UButton
        color="primary"
        variant="solid"
        icon="i-lucide-external-link"
        block
        @click="openInBrowser"
      >
        Open in browser
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        block
        @click="continueHere"
      >
        Continue here
      </UButton>
    </template>
  </SingleScreenCard>
</template>
