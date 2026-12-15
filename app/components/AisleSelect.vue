<script setup lang="ts">
import { computed } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import { buildAisleSelectItems } from "~~/shared/aisles";

export type AisleSelectValue = string | null;

interface Props {
  aisles?: readonly string[];
  variant?: "outline" | "soft" | "subtle" | "ghost" | "none";
  icon?: string;
}

const props = withDefaults(defineProps<Props>(), {
  aisles: undefined,
  variant: "soft",
  icon: "i-lucide-tag",
});

const model = defineModel<AisleSelectValue>({ default: null });

const store = usePantryStore();

const availableAisles = computed(() => {
  return props.aisles ?? store.aisles;
});

const items = computed(() =>
  buildAisleSelectItems(
    { label: "All aisles", value: null },
    availableAisles.value
  )
);
</script>

<template>
  <USelectMenu
    :model-value="model"
    :items="items"
    :variant="variant"
    :icon="icon"
    value-key="value"
    label-key="label"
    placeholder="All aisles"
    class="w-full min-w-0"
    :ui="{ base: 'w-full min-w-0', value: 'truncate min-w-0' }"
    v-bind="$attrs"
    @update:model-value="(val) => (model = val ?? null)"
  />
</template>
