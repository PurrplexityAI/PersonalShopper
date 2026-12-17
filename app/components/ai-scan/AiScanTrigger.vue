<script setup lang="ts">
import { ref } from "vue";
import { useAiScanStore } from "~~/app/stores/aiScan";

const emit = defineEmits<{
  (e: "selected", file: File): void;
}>();

const aiScanStore = useAiScanStore();
const fileInputRef = ref<HTMLInputElement | null>(null);

function trigger() {
  fileInputRef.value?.click();
}

function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  emit("selected", file);
  void aiScanStore.startScan(file);
}

defineExpose({
  trigger,
});
</script>

<template>
  <input
    ref="fileInputRef"
    type="file"
    accept="image/*"
    capture="environment"
    class="hidden"
    data-testid="ai-scan-file-input"
    @change="handleFileChange"
  >
</template>
