<script setup lang="ts">
import { computed } from "vue";
import { useMediaQuery } from "@vueuse/core";

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    confirmColor?: "primary" | "error" | "warning" | "neutral";
    loading?: boolean;
  }>(),
  {
    cancelLabel: "No - cancel",
    confirmColor: "error",
    loading: false,
  }
);

const emit = defineEmits<{
  "update:open": [value: boolean];
  confirm: [];
  cancel: [];
}>();

const isDesktop = useMediaQuery("(min-width: 640px)");

const isOpen = computed({
  get: () => props.open,
  set: (val: boolean) => {
    if (!props.loading) {
      emit("update:open", val);
    }
  },
});

function handleCancel() {
  if (props.loading) return;
  emit("cancel");
  emit("update:open", false);
}
</script>

<template>
  <!-- Desktop: UModal -->
  <UModal
    v-if="isDesktop"
    v-model:open="isOpen"
    :title="title"
    :close="!loading"
    :dismissible="!loading"
    :ui="{
      content: 'sm:max-w-md',
      header: 'p-4 sm:p-5 border-b border-default',
      title: 'text-lg font-bold text-highlighted',
      body: 'p-4 sm:p-5 space-y-5'
    }"
  >
    <template #body>
      <p class="text-sm text-toned leading-relaxed">
        {{ message }}
      </p>

      <div class="flex flex-col gap-2 pt-1">
        <UButton
          :color="confirmColor"
          block
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          block
          :disabled="loading"
          @click="handleCancel"
        >
          {{ cancelLabel }}
        </UButton>
      </div>
    </template>
  </UModal>

  <!-- Mobile: UDrawer (direction bottom) -->
  <UDrawer
    v-else
    v-model:open="isOpen"
    direction="bottom"
    :title="title"
    :handle="false"
    :close="!loading"
    :dismissible="!loading"
    :ui="{
      container: 'p-4 pb-8 space-y-4 max-h-[85vh] overflow-y-auto',
      header: 'pb-2 border-b border-default',
      title: 'text-lg font-bold text-highlighted',
      body: 'space-y-4 p-0'
    }"
  >
    <template #body>
      <p class="text-sm text-toned leading-relaxed">
        {{ message }}
      </p>

      <div class="flex flex-col gap-2 pt-1">
        <UButton
          :color="confirmColor"
          block
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          block
          :disabled="loading"
          @click="handleCancel"
        >
          {{ cancelLabel }}
        </UButton>
      </div>
    </template>
  </UDrawer>
</template>
