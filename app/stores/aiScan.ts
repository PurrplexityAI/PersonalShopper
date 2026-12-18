import { defineStore } from "pinia";
import type {
  AiScanActionGroup,
  AiScanReconciledItem,
  AiScanResult,
  CreatePantryItemDto,
} from "~~/shared/types";
import { resizeImageToBlob } from "~~/app/utils/image";
import { usePantryStore } from "./pantry";

export type AiScanPhase = "scanning" | "error" | "reconciling" | "saving";
export type AiScanErrorMode = "quota" | "nothing_detected" | "unexpected";
export type AiScanAutoCompleteStatus = "idle" | "pending" | "done";

export interface AiScanItemState extends AiScanReconciledItem {
  autoCompleteStatus: AiScanAutoCompleteStatus;
  isDirty: boolean;
}

function getHttpStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { statusCode?: unknown; status?: unknown; response?: { status?: unknown } };
  const raw = record.statusCode ?? record.status ?? record.response?.status;
  return typeof raw === "number" ? raw : undefined;
}

export const useAiScanStore = defineStore("aiScan", {
  state: () => ({
    isOpen: false,
    phase: "scanning" as AiScanPhase,
    errorMode: null as AiScanErrorMode | null,
    items: [] as AiScanItemState[],
    markPurchasedToday: true,
    scanGeneration: 0,
    autoCompletePromise: null as Promise<void> | null,
    triggerHandler: null as (() => void) | null,
  }),

  getters: {
    markInStockItems(state): AiScanItemState[] {
      return state.items.filter((item) => item.group === "mark_in_stock");
    },

    ignoredItems(state): AiScanItemState[] {
      return state.items.filter((item) => item.group === "ignore");
    },

    hasChanges(): boolean {
      if (this.markInStockItems.length > 0) {
        return true;
      }
      return this.ignoredItems.some((item) => !item.isNew && item.isDirty);
    },
  },

  actions: {
    registerTrigger(fn: (() => void) | null) {
      this.triggerHandler = fn;
    },

    openCamera() {
      this.triggerHandler?.();
    },

    close() {
      this.scanGeneration += 1;
      this.isOpen = false;
      this.phase = "scanning";
      this.errorMode = null;
      this.items = [];
      this.markPurchasedToday = true;
      this.autoCompletePromise = null;
    },

    async startScan(file: File) {
      const pantryStore = usePantryStore();
      if (!pantryStore.householdId) return;

      const generation = ++this.scanGeneration;
      this.isOpen = true;
      this.phase = "scanning";
      this.errorMode = null;
      this.items = [];
      this.markPurchasedToday = true;
      this.autoCompletePromise = null;

      try {
        const resizedBlob = await resizeImageToBlob(file, 1600, 0.82);
        if (this.scanGeneration !== generation) return;

        const formData = new FormData();
        formData.append("image", resizedBlob, "scan.jpg");

        const { $api } = useNuxtApp();
        const res = await $api<{ success: boolean; data: AiScanResult }>(
          pantryStore.householdApi("/pantry/scan"),
          {
            method: "POST",
            body: formData,
          }
        );

        if (this.scanGeneration !== generation) return;

        const scannedItems = res?.data?.items ?? [];
        if (scannedItems.length === 0) {
          this.phase = "error";
          this.errorMode = "nothing_detected";
          return;
        }

        this.items = scannedItems.map((item) => ({
          ...item,
          draft: { ...item.draft },
          autoCompleteStatus: item.isNew ? "pending" : "idle",
          isDirty: false,
        }));
        this.phase = "reconciling";

        this.autoCompletePromise = this.runNewItemAutoCompletes(generation);
      } catch (err) {
        if (this.scanGeneration !== generation) return;
        const statusCode = getHttpStatusCode(err);
        this.phase = "error";
        this.errorMode = statusCode === 429 ? "quota" : "unexpected";
      }
    },

    async runNewItemAutoCompletes(generation: number) {
      const pantryStore = usePantryStore();
      const pendingItems = this.items.filter(
        (item) => item.isNew && item.autoCompleteStatus === "pending"
      );
      if (pendingItems.length === 0) return;

      try {
        const result = await pantryStore.autoCompletePantryItems(
          pendingItems.map((item) => item.draft.name),
          { silent: true }
        );
        if (this.scanGeneration !== generation) return;

        if (result.status === "ok") {
          const byName = new Map(
            result.data.map((entry) => [entry.name.toLowerCase(), entry])
          );
          for (const item of pendingItems) {
            const match = byName.get(item.draft.name.trim().toLowerCase());
            if (!match) continue;
            if (match.aisle) {
              item.draft.aisle = match.aisle;
            }
            if (match.frequencyDays) {
              item.draft.frequencyDays = match.frequencyDays;
            }
          }
        }
      } catch {
        // Failed auto-completes are ignored per specification
      } finally {
        if (this.scanGeneration === generation) {
          for (const item of pendingItems) {
            item.autoCompleteStatus = "done";
          }
        }
      }
    },

    moveItemToGroup(scanId: string, group: AiScanActionGroup) {
      const item = this.items.find((i) => i.scanId === scanId);
      if (!item) return;
      item.group = group;
    },

    updateItemDraft(scanId: string, data: CreatePantryItemDto) {
      const item = this.items.find((i) => i.scanId === scanId);
      if (!item) return;
      item.name = data.name;
      item.draft = { ...item.draft, ...data };
      item.isDirty = true;
    },

    async saveChanges() {
      if (!this.hasChanges) {
        this.close();
        return;
      }

      const pantryStore = usePantryStore();
      if (!pantryStore.householdId) {
        this.close();
        return;
      }

      const generation = this.scanGeneration;
      this.phase = "saving";

      try {
        if (this.autoCompletePromise) {
          await this.autoCompletePromise;
        }
        if (this.scanGeneration !== generation) return;

        const { $api } = useNuxtApp();
        const nowIso = new Date().toISOString();

        for (const item of this.items) {
          if (item.group === "mark_in_stock") {
            if (item.isNew) {
              await $api(pantryStore.householdApi("/pantry"), {
                method: "POST",
                body: {
                  ...item.draft,
                  inStock: true,
                  lastPurchasedAt: this.markPurchasedToday ? nowIso : null,
                },
              });
            } else if (item.matchedItemId) {
              if (this.markPurchasedToday) {
                if (item.inShoppingList) {
                  if (item.isDirty) {
                    await $api(pantryStore.householdApi(`/pantry/${item.matchedItemId}`), {
                      method: "PUT",
                      body: {
                        ...item.draft,
                      },
                    });
                  }
                  await $api(
                    pantryStore.householdApi(`/shopping-list/${item.matchedItemId}/check`),
                    {
                      method: "POST",
                    }
                  );
                } else {
                  await $api(pantryStore.householdApi(`/pantry/${item.matchedItemId}`), {
                    method: "PUT",
                    body: {
                      ...(item.isDirty ? item.draft : {}),
                      inStock: true,
                      lastPurchasedAt: nowIso,
                    },
                  });
                }
              } else {
                await $api(pantryStore.householdApi(`/pantry/${item.matchedItemId}`), {
                  method: "PUT",
                  body: {
                    ...(item.isDirty ? item.draft : {}),
                    inStock: true,
                  },
                });
              }
            }
          } else if (item.group === "ignore") {
            // New items moved to Ignored are not created.
            // Existing items in Ignored only persist if edited via the editor.
            if (!item.isNew && item.isDirty && item.matchedItemId) {
              await $api(pantryStore.householdApi(`/pantry/${item.matchedItemId}`), {
                method: "PUT",
                body: {
                  ...item.draft,
                },
              });
            }
          }
        }

        await pantryStore.loadData(true);
        if (this.scanGeneration === generation) {
          pantryStore.activeTab = "pantry";
          this.close();
        }
      } catch {
        if (this.scanGeneration === generation) {
          this.phase = "error";
          this.errorMode = "unexpected";
        }
      }
    },
  },
});
