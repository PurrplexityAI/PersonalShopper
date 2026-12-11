<script setup lang="ts">
import { computed } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import type { DropdownMenuItem } from "@nuxt/ui";

const props = withDefaults(
  defineProps<{
    title: string;
    showBack?: boolean;
    menuItems?: DropdownMenuItem[][];
  }>(),
  {
    showBack: false,
    menuItems: undefined,
  }
);

const emit = defineEmits<{
  back: [];
}>();

const store = usePantryStore();

const defaultMenuItems = computed<DropdownMenuItem[][]>(() => {
  const items: DropdownMenuItem[] = [];

  if (store.isOwner) {
    items.push({
      label: "Share",
      icon: "i-lucide-share-2",
      onSelect: () => {
        void navigateTo("/settings/share");
      },
    });
  }

  items.push(
    {
      label: "Refresh",
      icon: "i-lucide-refresh-cw",
      disabled: store.isRefreshing,
      onSelect: () => {
        store.loadData(false);
      },
    },
    {
      label: "Settings",
      icon: "i-lucide-settings",
      onSelect: () => {
        void navigateTo("/settings");
      },
    }
  );

  return [items];
});

const resolvedMenuItems = computed<DropdownMenuItem[][]>(() =>
  props.menuItems !== undefined ? props.menuItems : defaultMenuItems.value
);

const hasMenuItems = computed(() =>
  resolvedMenuItems.value.some((group) => group.length > 0)
);
</script>

<template>
  <div class="flex items-center justify-between mt-2 sm:mt-3 mb-4">
    <div class="flex items-center gap-1">
      <UButton
        v-if="showBack"
        color="neutral"
        variant="ghost"
        icon="i-lucide-chevron-left"
        aria-label="Back to shopping list"
        @click="emit('back')"
      />
      <h1 class="text-xl font-bold tracking-tight text-highlighted">
        {{ title }}
      </h1>
    </div>

    <div class="flex items-center gap-2">
      <slot name="actions" />

      <UDropdownMenu v-if="hasMenuItems" :items="resolvedMenuItems" :content="{ align: 'end' }">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-ellipsis-vertical"
          aria-label="Screen context menu"
          title="More options"
        />
      </UDropdownMenu>
    </div>
  </div>
</template>
