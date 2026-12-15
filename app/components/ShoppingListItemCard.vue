<script setup lang="ts">
import { nextTick } from "vue";
import { usePantryStore } from "~~/app/stores/pantry";
import type { PantryItem } from "~~/shared/types";

interface Props {
  item: PantryItem;
  checked?: boolean;
  hideDelete?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  checked: false,
  hideDelete: false,
});

defineEmits<{
  (e: "toggle-check"): void;
}>();

const store = usePantryStore();

function handleDelete(e: Event) {
  const currentScroll = typeof window !== "undefined" ? window.scrollY : 0;
  (e.currentTarget as HTMLElement)?.blur();
  if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  store.deleteFromShoppingList(props.item);
  nextTick(() => {
    if (typeof window !== "undefined" && window.scrollY !== currentScroll) {
      window.scrollTo({ top: currentScroll, behavior: "instant" });
    }
  });
}
</script>

<template>
  <UCard :ui="{ body: 'p-3.5 sm:p-4' }">
    <div
      class="flex justify-between gap-3"
      :class="item.aisle || item.notes ? 'items-start' : 'items-center'"
    >
      <div
        class="flex gap-3 min-w-0 flex-1"
        :class="item.aisle || item.notes ? 'items-start' : 'items-center'"
      >
        <!-- Checkbox: hover reveals tick without changing background or border color -->
        <button
          type="button"
          class="w-8 h-8 rounded-full border border-primary flex items-center justify-center transition-opacity group/check shrink-0 cursor-pointer"
          :class="[
            item.aisle || item.notes ? 'mt-2' : '',
            checked
              ? 'bg-primary border-primary text-inverted'
              : 'text-primary'
          ]"
          :title="checked ? 'Mark unpurchased (add back to shopping list)' : 'Tick off (Bought - reset cadence & mark in stock)'"
          :aria-label="checked ? 'Mark unpurchased' : 'Tick off'"
          @mousedown.prevent
          @click="$emit('toggle-check')"
        >
          <UIcon
            name="i-lucide-check"
            class="w-5 h-5 transition-opacity"
            :class="[
              checked ? 'opacity-100' : 'opacity-0 group-hover/check:opacity-100'
            ]"
          />
        </button>

        <!-- Title, optional Aisle and optional Note -->
        <div class="min-w-0 flex-1 flex flex-col gap-0.5">
          <button
            type="button"
            class="font-semibold text-highlighted text-lg hover:text-primary transition-colors cursor-pointer text-left block truncate"
            @click="store.openEditItemModal(item)"
          >
            {{ item.name }}
          </button>

          <p v-if="item.aisle || item.notes" class="text-sm text-muted break-words">
            <span v-if="item.aisle">{{ item.aisle }}</span>
            <span v-if="item.aisle && item.notes"> • </span>
            <span v-if="item.notes">{{ item.notes }}</span>
          </p>
        </div>
      </div>

      <!-- Delete Button (anchored at assumed minimum height vertical center) -->
      <div v-if="!hideDelete" class="shrink-0" :class="item.aisle || item.notes ? 'mt-2' : ''">
        <UButton
          color="neutral"
          variant="ghost"
          size="md"
          icon="i-lucide-trash-2"
          tabindex="-1"
          title="Didn't buy it (Remove from list without resetting cadence)"
          aria-label="Didn't buy it"
          @mousedown.prevent
          @click.stop.prevent="handleDelete"
        />
      </div>
    </div>
  </UCard>
</template>
