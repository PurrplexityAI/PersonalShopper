<script setup lang="ts">
import { computed } from "vue";
import { formatQuotaResetDate } from "~~/app/utils/format";

const resetDateLabel = computed(() => formatQuotaResetDate());
</script>

<template>
  <UAlert
    color="warning"
    variant="soft"
    icon="i-lucide-alert-triangle"
    title="You've hit your usage limit."
    :description="`Your limit resets ${resetDateLabel}`"
  />
</template>
