<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    icon?: string;
    iconTone?: "primary" | "error";
  }>(),
  {
    icon: undefined,
    iconTone: "primary",
  }
);

const iconContainerClass = computed(() =>
  props.iconTone === "error"
    ? "bg-error/10 text-error"
    : "bg-primary/10 text-primary"
);
</script>

<template>
  <div class="max-w-md w-full rounded-xl border border-default bg-default p-6 text-center space-y-5 shadow-xs">
    <div
      v-if="icon"
      class="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
      :class="iconContainerClass"
    >
      <UIcon :name="icon" class="w-6 h-6" />
    </div>

    <slot />

    <div v-if="$slots.actions" class="space-y-2">
      <slot name="actions" />
    </div>
  </div>
</template>
