<script setup lang="ts">
import { computed } from "vue";
import { getOrdinalSuffix } from "~~/app/utils/format";

const resetDateLabel = computed(() => {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthName = nextMonth.toLocaleDateString("en-GB", { month: "long" });
  return `1${getOrdinalSuffix(1)} ${monthName}`;
});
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
