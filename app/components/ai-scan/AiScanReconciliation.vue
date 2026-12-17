<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useAiScanStore, type AiScanItemState } from "~~/app/stores/aiScan";
import { usePantryStore } from "~~/app/stores/pantry";
import type { CreatePantryItemDto } from "~~/shared/types";
import ItemModal from "../ItemModal.vue";

const aiScanStore = useAiScanStore();
const pantryStore = usePantryStore();

const isMarkInStockOpen = ref(true);
const isIgnoredOpen = ref(false);

const editingScanId = ref<string | null>(null);
const isEditorOpen = ref(false);

watch(
  () => [aiScanStore.markInStockItems.length, aiScanStore.ignoredItems.length] as const,
  ([markCount, ignoredCount], prev) => {
    // Expand Ignored automatically when it is the only group on initial render or when To be marked in stock empties
    if (markCount === 0 && ignoredCount > 0) {
      isIgnoredOpen.value = true;
    } else if (!prev) {
      isIgnoredOpen.value = false;
    }
  },
  { immediate: true }
);

const markPurchasedLabel = computed(() => {
  const count = aiScanStore.markInStockItems.length;
  return count > 1
    ? `Mark all ${count} as purchased today.`
    : "Mark as purchased today.";
});

const sections = computed(() => {
  const list: Array<{
    key: "mark_in_stock" | "ignore";
    title: string;
    items: AiScanItemState[];
    sectionTestId: string;
    toggleTestId: string;
  }> = [];

  if (aiScanStore.markInStockItems.length > 0) {
    list.push({
      key: "mark_in_stock",
      title: "To be marked in stock",
      items: aiScanStore.markInStockItems,
      sectionTestId: "ai-scan-mark-in-stock-section",
      toggleTestId: "ai-scan-mark-in-stock-toggle",
    });
  }

  if (aiScanStore.ignoredItems.length > 0) {
    list.push({
      key: "ignore",
      title: "Ignored",
      items: aiScanStore.ignoredItems,
      sectionTestId: "ai-scan-ignored-section",
      toggleTestId: "ai-scan-ignored-toggle",
    });
  }

  return list;
});

function isSectionOpen(key: "mark_in_stock" | "ignore"): boolean {
  return key === "mark_in_stock" ? isMarkInStockOpen.value : isIgnoredOpen.value;
}

function setSectionOpen(key: "mark_in_stock" | "ignore", value: boolean) {
  if (key === "mark_in_stock") {
    isMarkInStockOpen.value = value;
  } else {
    isIgnoredOpen.value = value;
  }
}

const editingScanItem = computed<AiScanItemState | null>(() => {
  if (!editingScanId.value) return null;
  return aiScanStore.items.find((item) => item.scanId === editingScanId.value) ?? null;
});

const editorExistingNames = computed<string[]>(() => {
  const current = editingScanItem.value;
  const names: string[] = [];

  for (const item of pantryStore.items) {
    if (current?.matchedItemId && item.id === current.matchedItemId) {
      continue;
    }
    names.push(item.name);
  }

  for (const scanItem of aiScanStore.items) {
    if (!scanItem.isNew) continue;
    if (current && scanItem.scanId === current.scanId) continue;
    names.push(scanItem.draft.name);
  }

  return names;
});

function canRestoreFromIgnored(item: AiScanItemState): boolean {
  return item.isNew || !item.inStock || item.inShoppingList;
}

function hasSubtitleLine(item: AiScanItemState): boolean {
  return item.isNew || Boolean(item.draft.aisle) || Boolean(item.draft.notes);
}

function openItemEditor(item: AiScanItemState) {
  if (item.autoCompleteStatus === "pending") return;
  editingScanId.value = item.scanId;
  isEditorOpen.value = true;
}

function handleSaveItemEdit(data: CreatePantryItemDto) {
  if (!editingScanId.value) return;
  aiScanStore.updateItemDraft(editingScanId.value, data);
  isEditorOpen.value = false;
  editingScanId.value = null;
}

watch(isEditorOpen, (open) => {
  if (!open) {
    editingScanId.value = null;
  }
});
</script>

<template>
  <div class="space-y-6 text-left">
    <UCollapsible
      v-for="section in sections"
      :key="section.key"
      :open="isSectionOpen(section.key)"
      class="space-y-3"
      :data-testid="section.sectionTestId"
      @update:open="(val) => setSectionOpen(section.key, val)"
    >
      <button
        type="button"
        class="w-full flex items-center justify-between py-1.5 text-left cursor-pointer group"
        :data-testid="section.toggleTestId"
      >
        <div class="flex items-center gap-2">
          <h2 class="text-base font-medium text-highlighted">
            {{ section.title }}
          </h2>
          <UBadge
            color="neutral"
            variant="soft"
            size="sm"
          >
            {{ section.items.length }}
          </UBadge>
        </div>
        <UIcon
          name="i-lucide-chevron-down"
          class="w-5 h-5 text-muted transition-transform duration-200"
          :class="isSectionOpen(section.key) ? 'rotate-180' : ''"
        />
      </button>

      <template #content>
        <div class="space-y-3 pt-1">
          <!-- Mark as purchased today checkbox (only under To be marked in stock) -->
          <div v-if="section.key === 'mark_in_stock'" class="px-1">
            <UCheckbox
              v-model="aiScanStore.markPurchasedToday"
              :label="markPurchasedLabel"
              color="primary"
              :ui="{ container: 'h-6', wrapper: 'text-base', label: 'font-normal text-default' }"
              data-testid="ai-scan-purchased-checkbox"
            />
          </div>

          <!-- Items list -->
          <div class="space-y-2.5">
            <UCard
              v-for="item in section.items"
              :key="item.scanId"
              :ui="{ body: 'p-3.5 sm:p-4' }"
              :data-testid="`ai-scan-item-${item.scanId}`"
            >
              <div
                class="flex justify-between gap-3"
                :class="hasSubtitleLine(item) ? 'items-start' : 'items-center'"
              >
                <div class="min-w-0 flex-1 flex flex-col gap-1">
                  <button
                    type="button"
                    class="font-semibold text-highlighted text-lg leading-snug transition-colors text-left break-words whitespace-normal"
                    :class="
                      item.autoCompleteStatus === 'pending'
                        ? 'opacity-70 cursor-not-allowed'
                        : 'hover:text-primary cursor-pointer'
                    "
                    :disabled="item.autoCompleteStatus === 'pending'"
                    @click="openItemEditor(item)"
                  >
                    {{ item.draft.name }}
                  </button>

                  <div
                    v-if="hasSubtitleLine(item)"
                    class="flex flex-wrap items-center gap-1.5 text-sm text-muted break-words"
                  >
                    <UBadge
                      v-if="item.isNew"
                      color="primary"
                      variant="solid"
                      size="sm"
                      :icon="item.autoCompleteStatus === 'pending' ? 'i-lucide-loader-2' : 'i-lucide-sparkles'"
                      :ui="item.autoCompleteStatus === 'pending' ? { leadingIcon: 'animate-spin' } : undefined"
                      class="shrink-0"
                    >
                      New
                    </UBadge>
                    <p v-if="item.draft.aisle || item.draft.notes" class="text-sm text-muted break-words">
                      <span v-if="item.draft.aisle">{{ item.draft.aisle }}</span>
                      <span v-if="item.draft.aisle && item.draft.notes"> • </span>
                      <span v-if="item.draft.notes">{{ item.draft.notes }}</span>
                    </p>
                  </div>
                </div>

                <div
                  v-if="section.key === 'mark_in_stock'"
                  class="shrink-0"
                  :class="hasSubtitleLine(item) ? 'mt-0.5' : ''"
                >
                  <UButton
                    color="neutral"
                    variant="ghost"
                    size="md"
                    icon="i-lucide-minus-circle"
                    aria-label="Move to ignored"
                    title="Move to ignored"
                    @click="aiScanStore.moveItemToGroup(item.scanId, 'ignore')"
                  />
                </div>

                <div
                  v-else-if="canRestoreFromIgnored(item)"
                  class="shrink-0"
                  :class="hasSubtitleLine(item) ? 'mt-0.5' : ''"
                >
                  <UButton
                    color="primary"
                    variant="ghost"
                    size="md"
                    icon="i-lucide-plus-circle"
                    aria-label="Move to mark in stock"
                    title="Move to mark in stock"
                    @click="aiScanStore.moveItemToGroup(item.scanId, 'mark_in_stock')"
                  />
                </div>
              </div>
            </UCard>
          </div>
        </div>
      </template>
    </UCollapsible>

    <!-- Local Draft Item Editor (nested inside AI Scan drawer) -->
    <ItemModal
      v-model:open="isEditorOpen"
      :item="editingScanItem?.draft ?? null"
      :is-edit="true"
      :nested="true"
      :existing-names="editorExistingNames"
      :aisles="pantryStore.aisles"
      :on-save="handleSaveItemEdit"
    />
  </div>
</template>
