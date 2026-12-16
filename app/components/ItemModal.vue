<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { TooltipProvider } from "reka-ui";
import { usePantryStore } from "~~/app/stores/pantry";
import { CADENCE_OPTIONS } from "~~/app/utils/cadence";
import { buildAisleSelectItems } from "~~/shared/aisles";
import UsageLimitAlert from "./UsageLimitAlert.vue";

const store = usePantryStore();

const name = ref("");
const aisle = ref<string | null>(null);
const inStock = ref(true);
const quantity = ref(1);
const unit = ref("items");
const frequencyDays = ref(7);
const isCustomCadence = ref(false);
const customDays = ref("7");
const autoFrequency = ref(true);
const notes = ref("");
const error = ref<string | null>(null);
const isSubmitting = ref(false);
const isAutoCompleting = ref(false);
const autoCompleteAlert = ref<"limit" | "no_match" | null>(null);

watch(
  () => [store.editingItem, store.isItemModalOpen],
  () => {
    if (store.editingItem) {
      name.value = store.editingItem.name;
      aisle.value = store.editingItem.aisle ?? null;
      inStock.value = store.editingItem.inStock;
      quantity.value = store.editingItem.quantity || 1;
      unit.value = store.editingItem.unit || "items";
      frequencyDays.value = store.editingItem.frequencyDays || 7;
      const isPreset = CADENCE_OPTIONS.some((p) => p.days === store.editingItem?.frequencyDays);
      isCustomCadence.value = !isPreset;
      customDays.value = String(store.editingItem.frequencyDays || 7);
      autoFrequency.value = store.editingItem.autoFrequency !== false;
      notes.value = store.editingItem.notes || "";
    } else {
      // Default item name to active search input if present
      name.value = store.searchQuery.trim();
      aisle.value = null;
      inStock.value = true;
      quantity.value = 1;
      unit.value = "items";
      frequencyDays.value = 7;
      isCustomCadence.value = false;
      customDays.value = "7";
      autoFrequency.value = true;
      notes.value = "";
    }
    error.value = null;
    autoCompleteAlert.value = null;
  }
);

async function handleAutoComplete() {
  const trimmed = name.value.trim();
  if (!trimmed || isAutoCompleting.value) return;

  isAutoCompleting.value = true;
  autoCompleteAlert.value = null;

  try {
    const result = await store.autoCompletePantryItem(trimmed);
    if (result.status === "ok") {
      if (result.data.aisle) {
        aisle.value = result.data.aisle;
      }
      if (result.data.frequencyDays) {
        frequencyDays.value = result.data.frequencyDays;
        isCustomCadence.value = false;
      }
    } else if (result.status === "limit" || result.status === "no_match") {
      autoCompleteAlert.value = result.status;
    }
  } finally {
    isAutoCompleting.value = false;
  }
}

const aisleSelectItems = computed(() =>
  buildAisleSelectItems({ label: "(Not selected)", value: null }, store.aisles)
);

const duplicateConflict = computed(() => {
  const trimmed = name.value.trim().toLowerCase();
  if (!trimmed) return null;
  return store.items.find(
    (item) =>
      item.name.trim().toLowerCase() === trimmed &&
      (!store.editingItem || item.id !== store.editingItem.id)
  );
});

async function handleSubmit() {
  if (!name.value.trim()) {
    error.value = "Item name is required";
    return;
  }

  if (duplicateConflict.value) {
    error.value = `An item named "${duplicateConflict.value.name}" already exists in the pantry. Pantry items must be unique.`;
    return;
  }

  const finalCadence = isCustomCadence.value ? parseInt(customDays.value, 10) || 7 : frequencyDays.value;

  isSubmitting.value = true;
  error.value = null;

  try {
    await store.savePantryItem({
      name: name.value.trim(),
      aisle: aisle.value,
      inStock: inStock.value,
      quantity: Math.max(0, quantity.value),
      unit: unit.value.trim() || "items",
      frequencyDays: finalCadence,
      autoFrequency: autoFrequency.value,
      notes: notes.value.trim(),
    });
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to save item";
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <UDrawer
    v-model:open="store.isItemModalOpen"
    direction="right"
    :dismissible="false"
    :close="true"
    :handle="false"
    :title="store.editingItem ? 'Edit Pantry Item' : 'Add New Pantry Item'"
    :ui="{
      content: 'w-full max-w-full sm:w-auto sm:max-w-md h-full',
      container: 'h-full flex flex-col justify-between p-4 sm:p-6 overflow-y-auto'
    }"
  >
    <template #body>
      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div v-if="error" class="p-3 bg-error/10 border border-error/20 rounded-xl flex items-start space-x-2 text-error">
          <UIcon name="i-lucide-alert-circle" class="w-4 h-4 mt-0.5 shrink-0" />
          <span>{{ error }}</span>
        </div>

        <!-- Item Name -->
        <UFormField
          label="Item Name"
          required
          :error="duplicateConflict ? 'Already in pantry. Choose a unique name or edit existing.' : undefined"
        >
          <UFieldGroup class="w-full">
            <UInput
              v-model="name"
              placeholder="e.g. Greek Yogurt, Whole Milk, Bananas"
              class="flex-1"
              :color="duplicateConflict ? 'error' : 'neutral'"
              :disabled="isAutoCompleting"
              required
              @input="() => { error = null; autoCompleteAlert = null; }"
            />
            <TooltipProvider>
              <UTooltip text="Auto-complete category and expected purchase frequency">
                <UButton
                  type="button"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-sparkles"
                  aria-label="Auto-complete category and expected purchase frequency"
                  :disabled="!name.trim() || isAutoCompleting"
                  :loading="isAutoCompleting"
                  @click="handleAutoComplete"
                />
              </UTooltip>
            </TooltipProvider>
          </UFieldGroup>

          <UsageLimitAlert
            v-if="autoCompleteAlert === 'limit'"
            class="mt-2"
          />
          <UAlert
            v-else-if="autoCompleteAlert === 'no_match'"
            color="warning"
            variant="soft"
            icon="i-lucide-help-circle"
            title="Sorry, we weren't sure where we might find that product."
            description="Please select manually."
            class="mt-2"
          />
        </UFormField>

        <!-- Aisle -->
        <UFormField label="Aisle">
          <template #label>
            <span class="flex items-center space-x-1">
              <UIcon name="i-lucide-tag" class="w-3.5 h-3.5 text-muted" />
              <span>Aisle</span>
            </span>
          </template>
          <USelectMenu
            :model-value="aisle"
            :items="aisleSelectItems"
            value-key="value"
            label-key="label"
            placeholder="(Not selected)"
            class="w-full"
            @update:model-value="(val) => (aisle = val ?? null)"
          />
        </UFormField>

        <!-- How often do you need buy this item? -->
        <UFormField label="How often do you need buy this item?">
          <template #label>
            <span class="flex items-center space-x-1">
              <UIcon name="i-lucide-calendar" class="w-3.5 h-3.5 text-muted" />
              <span>How often do you need buy this item?</span>
            </span>
          </template>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
            <UButton
              v-for="preset in CADENCE_OPTIONS"
              :key="preset.days"
              type="button"
              size="md"
              class="justify-center"
              :color="!isCustomCadence && frequencyDays === preset.days ? 'primary' : 'neutral'"
              :variant="!isCustomCadence && frequencyDays === preset.days ? 'subtle' : 'outline'"
              @click="() => { isCustomCadence = false; frequencyDays = preset.days; }"
            >
              {{ preset.label }}
            </UButton>
            <UButton
              type="button"
              size="md"
              class="justify-center"
              :color="isCustomCadence ? 'primary' : 'neutral'"
              :variant="isCustomCadence ? 'subtle' : 'outline'"
              @click="isCustomCadence = true"
            >
              Custom Days
            </UButton>
          </div>

          <div v-if="isCustomCadence" class="flex items-center space-x-2 mt-2">
            <span class="text-toned">Buy every:</span>
            <UInput
              v-model="customDays"
              type="number"
              min="1"
              max="365"
              class="w-24"
            />
            <span class="text-toned">days</span>
          </div>
        </UFormField>

        <!-- Smart frequency tracking -->
        <div class="bg-muted p-3 rounded-xl border border-default flex items-center justify-between">
          <USwitch
            v-model="autoFrequency"
            label="Smart frequency tracking"
            description="Automatically learn how often you need this item based on your buying habits."
            color="primary"
          />
        </div>

        <!-- Stock Status -->
        <div class="pt-1">
          <div class="bg-muted p-3 rounded-xl border border-default flex items-center justify-between">
            <USwitch
              v-model="inStock"
              label="In Stock"
              description="Currently in pantry"
              color="primary"
            />
          </div>
        </div>

        <!-- Notes -->
        <UFormField label="Notes (optional)">
          <template #label>
            <span class="flex items-center space-x-1">
              <UIcon name="i-lucide-file-text" class="w-3.5 h-3.5 text-muted" />
              <span>Notes (optional)</span>
            </span>
          </template>
          <UInput
            v-model="notes"
            placeholder="e.g. Brand preference"
            class="w-full"
          />
        </UFormField>
      </form>
    </template>

    <template #footer>
      <div class="flex items-center justify-start space-x-2 w-full">
        <!-- Buttons swapped: Add to pantry / Save changes is first, Cancel is second -->
        <UButton
          color="primary"
          icon="i-lucide-check"
          :disabled="isSubmitting || !!duplicateConflict"
          @click="handleSubmit"
        >
          <span>{{ isSubmitting ? 'Saving...' : store.editingItem ? 'Save Changes' : 'Add to Pantry' }}</span>
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          :disabled="isSubmitting"
          @click="store.closeItemModal()"
        >
          Cancel
        </UButton>
      </div>
    </template>
  </UDrawer>
</template>
