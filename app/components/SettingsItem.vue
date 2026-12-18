<script setup lang="ts">
import { computed, useAttrs } from "vue";

defineOptions({
  inheritAttrs: false,
});

const props = defineProps<{
  title: string;
  description?: string;
  icon?: string;
  to?: string;
  external?: boolean;
}>();

const attrs = useAttrs();

const clickHandler = computed(
  () => attrs.onClick as ((event: MouseEvent) => void) | undefined
);

const isInteractive = computed(() => Boolean(props.to || clickHandler.value));

const passthroughAttrs = computed(() => {
  const { onClick: _onClick, class: _class, ...rest } = attrs;
  return rest;
});

const cardClasses = computed(() => [
  "w-full flex items-center justify-between gap-4 rounded-lg border border-default bg-default px-4 py-3.5 text-left transition-colors",
  isInteractive.value ? "hover:bg-elevated/60 cursor-pointer" : "",
  attrs.class,
]);
</script>

<template>
  <NuxtLink
    v-if="to"
    :to="to"
    :external="external"
    v-bind="passthroughAttrs"
    :class="cardClasses"
  >
    <div class="flex items-center gap-4 min-w-0 flex-1">
      <UIcon
        v-if="icon"
        :name="icon"
        class="w-5 h-5 shrink-0 text-highlighted"
      />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-highlighted leading-snug">
          {{ title }}
        </p>
        <p v-if="description" class="text-sm text-muted mt-0.5 leading-snug">
          {{ description }}
        </p>
      </div>
    </div>

    <div class="flex items-center gap-3 shrink-0">
      <slot name="control" />
      <UIcon
        :name="external ? 'i-lucide-external-link' : 'i-lucide-chevron-right'"
        class="w-4 h-4 text-muted shrink-0"
      />
    </div>
  </NuxtLink>

  <button
    v-else-if="clickHandler"
    type="button"
    v-bind="passthroughAttrs"
    :class="cardClasses"
    @click="clickHandler"
  >
    <div class="flex items-center gap-4 min-w-0 flex-1">
      <UIcon
        v-if="icon"
        :name="icon"
        class="w-5 h-5 shrink-0 text-highlighted"
      />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-highlighted leading-snug">
          {{ title }}
        </p>
        <p v-if="description" class="text-sm text-muted mt-0.5 leading-snug">
          {{ description }}
        </p>
      </div>
    </div>

    <div class="flex items-center gap-3 shrink-0">
      <slot name="control" />
      <UIcon
        :name="external ? 'i-lucide-external-link' : 'i-lucide-chevron-right'"
        class="w-4 h-4 text-muted shrink-0"
      />
    </div>
  </button>

  <div
    v-else
    v-bind="passthroughAttrs"
    :class="cardClasses"
  >
    <div class="flex items-center gap-4 min-w-0 flex-1">
      <UIcon
        v-if="icon"
        :name="icon"
        class="w-5 h-5 shrink-0 text-highlighted"
      />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-highlighted leading-snug">
          {{ title }}
        </p>
        <p v-if="description" class="text-sm text-muted mt-0.5 leading-snug">
          {{ description }}
        </p>
      </div>
    </div>

    <div v-if="$slots.control" class="flex items-center gap-3 shrink-0">
      <slot name="control" />
    </div>
  </div>
</template>
