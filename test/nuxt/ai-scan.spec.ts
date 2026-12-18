import { describe, it, expect, vi, beforeEach } from "vitest";
import { mountSuspended, registerEndpoint } from "@nuxt/test-utils/runtime";
import { nextTick } from "vue";
import type { PantryItem, SubscriptionWithQuota } from "~~/shared/types";
import {
  buildScanReconciliation,
  meteredAiScan,
  parseReconcileResponse,
  parseVisionResponse,
} from "~~/server/utils/aiScan";
import { useAiScanStore } from "~~/app/stores/aiScan";
import { usePantryStore } from "~~/app/stores/pantry";
import AiScanOverlay from "~~/app/components/ai-scan/AiScanOverlay.vue";
import AiScanReconciliation from "~~/app/components/ai-scan/AiScanReconciliation.vue";
import PantryView from "~~/app/components/PantryView.vue";

function makePantryItem(overrides: Partial<PantryItem> & { id: string; name: string }): PantryItem {
  return {
    aisle: "Dairy & Eggs",
    inStock: true,
    quantity: 1,
    unit: "items",
    frequencyDays: 7,
    frequencyLabel: "Weekly",
    autoFrequency: true,
    lastSuggestedAt: null,
    lastPurchasedAt: "2026-01-01T00:00:00.000Z",
    lastPurchasedAtPrevious: null,
    nextDueDate: null,
    inShoppingList: false,
    shoppingListQuantity: 1,
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("server/utils/aiScan", () => {
  it("parseVisionResponse trims and deduplicates case-insensitively", () => {
    const raw = JSON.stringify({
      items: ["  Milk ", "milk", "Bread", "", "BREAD", "Eggs"],
    });
    expect(parseVisionResponse(raw)).toEqual(["Milk", "Bread", "Eggs"]);
  });

  it("parseReconcileResponse parses valid entries and null matches", () => {
    const raw = JSON.stringify({
      matches: [
        { foundItem: "Semi Skimmed Milk", matchedPantryItem: "Milk" },
        { foundItem: "Sourdough", matchedPantryItem: null },
        { foundItem: "  ", matchedPantryItem: "Ignored" },
      ],
    });
    expect(parseReconcileResponse(raw)).toEqual([
      { foundItem: "Semi Skimmed Milk", matchedPantryItem: "Milk" },
      { foundItem: "Sourdough", matchedPantryItem: null },
    ]);
  });

  it("buildScanReconciliation enforces 1:1 matching, drops duplicates, and assigns groups", () => {
    const existing: PantryItem[] = [
      makePantryItem({ id: "1", name: "Milk", inStock: true, inShoppingList: false }),
      makePantryItem({ id: "2", name: "Eggs", inStock: false, inShoppingList: false }),
      makePantryItem({ id: "3", name: "Bread", inStock: true, inShoppingList: true }),
    ];

    const foundItems = [
      "Semi Skimmed Milk",
      "Whole Milk", // Duplicate match to Milk -> should be silently dropped
      "Free Range Eggs",
      "bread", // Unmatched by model, but exact case-insensitive collision with Bread
      "PORRIDGE OATS", // New item -> should be sentence-cased
    ];

    const matches = [
      { foundItem: "Semi Skimmed Milk", matchedPantryItem: "Milk" },
      { foundItem: "Whole Milk", matchedPantryItem: "Milk" },
      { foundItem: "Free Range Eggs", matchedPantryItem: "Eggs" },
      { foundItem: "bread", matchedPantryItem: null },
      { foundItem: "PORRIDGE OATS", matchedPantryItem: null },
    ];

    const result = buildScanReconciliation(foundItems, matches, existing);

    expect(result.items).toHaveLength(4);

    const milk = result.items.find((i) => i.matchedItemId === "1");
    expect(milk?.group).toBe("ignore");
    expect(milk?.isNew).toBe(false);

    const eggs = result.items.find((i) => i.matchedItemId === "2");
    expect(eggs?.group).toBe("mark_in_stock");

    const bread = result.items.find((i) => i.matchedItemId === "3");
    expect(bread?.group).toBe("mark_in_stock");
    expect(bread?.inShoppingList).toBe(true);

    const oats = result.items.find((i) => i.isNew);
    expect(oats?.name).toBe("Porridge oats");
    expect(oats?.draft.name).toBe("Porridge oats");
    expect(oats?.group).toBe("mark_in_stock");
    expect(oats?.matchedItemId).toBeNull();
  });

  it("meteredAiScan throws 429 when quota is exceeded", async () => {
    const consumeQuota = vi.fn().mockResolvedValue({
      success: false,
      undo: vi.fn(),
    });
    const useSubscription = vi.fn().mockResolvedValue({
      consumeQuota,
    } as unknown as SubscriptionWithQuota);

    await expect(
      meteredAiScan({
        imageBuffer: new Uint8Array([1, 2, 3]),
        mimeType: "image/jpeg",
        existingItems: [],
        useSubscription,
      })
    ).rejects.toMatchObject({ statusCode: 429 });

    expect(consumeQuota).toHaveBeenCalledWith("image_recognition");
  });
});

describe("useAiScanStore", () => {
  beforeEach(() => {
    useAiScanStore().$reset();
    usePantryStore().$reset();
  });

  it("tracks hasChanges accurately across mark_in_stock and dirty ignored items", () => {
    const store = useAiScanStore();
    store.items = [
      {
        scanId: "existing:1",
        name: "Milk",
        isNew: false,
        matchedItemId: "1",
        group: "ignore",
        draft: { name: "Milk", aisle: "Dairy & Eggs", inStock: true },
        inStock: true,
        inShoppingList: false,
        autoCompleteStatus: "idle",
        isDirty: false,
      },
      {
        scanId: "new:1",
        name: "Oats",
        isNew: true,
        matchedItemId: null,
        group: "mark_in_stock",
        draft: { name: "Oats", aisle: null, inStock: true },
        inStock: false,
        inShoppingList: false,
        autoCompleteStatus: "done",
        isDirty: false,
      },
    ];

    expect(store.hasChanges).toBe(true);

    // Move new item to ignored -> no changes left
    store.moveItemToGroup("new:1", "ignore");
    expect(store.hasChanges).toBe(false);

    // Edit new item in ignored -> still no changes (new items in ignored are not created)
    store.updateItemDraft("new:1", { name: "Porridge Oats", aisle: "Cereals", inStock: true });
    expect(store.hasChanges).toBe(false);

    // Edit existing non-new item in ignored -> hasChanges becomes true
    store.updateItemDraft("existing:1", { name: "Milk", aisle: "Dairy & Eggs", notes: "Blue top" });
    expect(store.hasChanges).toBe(true);
  });

  it("runs batch auto-complete for new items in a single call and ignores missing matches", async () => {
    const pantryStore = usePantryStore();
    pantryStore.householdId = "00000000-0000-4000-8000-000000000001";

    const spy = vi.spyOn(pantryStore, "autoCompletePantryItems").mockResolvedValue({
      status: "ok",
      data: [
        { name: "Porridge", aisle: "Breakfast & Cereal", frequencyDays: 14 },
        { name: "Mystery Item", aisle: null, frequencyDays: null },
      ],
    });

    const aiScanStore = useAiScanStore();
    aiScanStore.scanGeneration = 1;
    aiScanStore.items = [
      {
        scanId: "new:0",
        name: "Porridge",
        isNew: true,
        matchedItemId: null,
        group: "mark_in_stock",
        draft: { name: "Porridge", aisle: null, frequencyDays: 7 },
        inStock: false,
        inShoppingList: false,
        autoCompleteStatus: "pending",
        isDirty: false,
      },
      {
        scanId: "new:1",
        name: "Mystery Item",
        isNew: true,
        matchedItemId: null,
        group: "mark_in_stock",
        draft: { name: "Mystery Item", aisle: null, frequencyDays: 7 },
        inStock: false,
        inShoppingList: false,
        autoCompleteStatus: "pending",
        isDirty: false,
      },
    ];

    await aiScanStore.runNewItemAutoCompletes(1);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(["Porridge", "Mystery Item"], { silent: true });
    expect(aiScanStore.items[0]?.draft.aisle).toBe("Breakfast & Cereal");
    expect(aiScanStore.items[0]?.draft.frequencyDays).toBe(14);
    expect(aiScanStore.items[0]?.autoCompleteStatus).toBe("done");
    expect(aiScanStore.items[1]?.draft.aisle).toBeNull();
    expect(aiScanStore.items[1]?.autoCompleteStatus).toBe("done");
  });

  it("saveChanges switches activeTab to pantry and closes on completion", async () => {
    const pantryStore = usePantryStore();
    const householdId = "00000000-0000-4000-8000-000000000001";
    pantryStore.householdId = householdId;
    pantryStore.activeTab = "shopping";
    vi.spyOn(pantryStore, "loadData").mockResolvedValue();

    const postMock = vi.fn(() => ({ success: true }));
    registerEndpoint(`/api/household/${householdId}/pantry`, {
      method: "POST",
      handler: postMock,
    });

    const aiScanStore = useAiScanStore();
    aiScanStore.isOpen = true;
    aiScanStore.phase = "reconciling";
    aiScanStore.scanGeneration = 1;
    aiScanStore.markPurchasedToday = true;
    aiScanStore.items = [
      {
        scanId: "new:0",
        name: "Oats",
        isNew: true,
        matchedItemId: null,
        group: "mark_in_stock",
        draft: { name: "Oats", aisle: "Breakfast & Cereal", frequencyDays: 7 },
        inStock: false,
        inShoppingList: false,
        autoCompleteStatus: "done",
        isDirty: false,
      },
    ];

    await aiScanStore.saveChanges();

    expect(postMock).toHaveBeenCalledTimes(1);
    expect(pantryStore.activeTab).toBe("pantry");
    expect(aiScanStore.isOpen).toBe(false);
    expect(aiScanStore.items).toEqual([]);
    expect(aiScanStore.phase).toBe("scanning");

    // Switching tabs after completion must not re-open or retain reconcile state
    pantryStore.activeTab = "shopping";
    await nextTick();
    pantryStore.activeTab = "pantry";
    await nextTick();
    expect(aiScanStore.isOpen).toBe(false);
    expect(aiScanStore.items).toEqual([]);
  });
});

describe("AI Scan UI components", () => {
  beforeEach(() => {
    useAiScanStore().$reset();
    usePantryStore().$reset();
  });

  it("AiScanOverlay renders inside UDrawer with quota alert, nothing detected, unexpected error, and no stepper", async () => {
    const aiScanStore = useAiScanStore();
    aiScanStore.isOpen = true;
    aiScanStore.phase = "error";
    aiScanStore.errorMode = "quota";

    const wrapper = await mountSuspended(AiScanOverlay, {
      global: {
        stubs: {
          UDrawer: {
            template: "<div><slot name='content' /></div>",
          },
        },
      },
    });
    await nextTick();

    expect(wrapper.text()).toContain("Sorry, that didn't work");
    expect(wrapper.text()).toContain("You've hit your usage limit.");
    expect(wrapper.text()).toContain("Close");
    expect(wrapper.findComponent({ name: "UStepper" }).exists()).toBe(false);

    aiScanStore.errorMode = "nothing_detected";
    await nextTick();
    expect(wrapper.text()).toContain(
      "We didn't see anything in your photo we could add into your pantry."
    );

    aiScanStore.errorMode = "unexpected";
    await nextTick();
    expect(wrapper.text()).toContain("Something went wrong. Please try again later.");
  });

  it("AiScanReconciliation renders updated heading, neutral soft badges, wrapped title, prefixed solid New badge, and nested ItemModal", async () => {
    const aiScanStore = useAiScanStore();
    aiScanStore.phase = "reconciling";
    aiScanStore.items = [
      {
        scanId: "new:1",
        name: "Very long porridge oats description that should wrap cleanly",
        isNew: true,
        matchedItemId: null,
        group: "mark_in_stock",
        draft: {
          name: "Very long porridge oats description that should wrap cleanly",
          aisle: "Breakfast & Cereal",
          notes: "Rolled",
        },
        inStock: false,
        inShoppingList: false,
        autoCompleteStatus: "done",
        isDirty: false,
      },
      {
        scanId: "existing:2",
        name: "Milk",
        isNew: false,
        matchedItemId: "2",
        group: "ignore",
        draft: { name: "Milk", aisle: "Dairy & Eggs", notes: "" },
        inStock: true,
        inShoppingList: false,
        autoCompleteStatus: "idle",
        isDirty: false,
      },
    ];

    const wrapper = await mountSuspended(AiScanReconciliation, {
      global: {
        stubs: {
          ItemModal: true,
        },
      },
    });
    await nextTick();

    expect(wrapper.text()).toContain("To be marked in stock");
    expect(wrapper.text()).toContain("Mark as purchased today.");
    expect(wrapper.text()).toContain("Very long porridge oats description that should wrap cleanly");
    expect(wrapper.text()).toContain("Breakfast & Cereal");
    expect(wrapper.text()).toContain("Rolled");
    expect(wrapper.text()).toContain("Ignored");

    const oatsCard = wrapper.find("[data-testid='ai-scan-item-new:1']");
    const titleButton = oatsCard.find("button");
    expect(titleButton.classes()).not.toContain("truncate");
    expect(titleButton.text()).not.toContain("New");

    const badges = wrapper.findAllComponents({ name: "UBadge" });
    const countBadges = badges.filter((b) => b.text() === "1");
    expect(countBadges).toHaveLength(2);
    for (const badge of countBadges) {
      expect(badge.props("color")).toBe("neutral");
      expect(badge.props("variant")).toBe("soft");
    }

    const newBadge = badges.find((b) => b.text() === "New");
    expect(newBadge?.props("color")).toBe("primary");
    expect(newBadge?.props("variant")).toBe("solid");

    const itemModal = wrapper.findComponent({ name: "ItemModal" });
    expect(itemModal.props("nested")).toBe(true);

    // Expand ignored section and verify in-stock, non-shopping-list item has NO restore button
    await wrapper.find("[data-testid='ai-scan-ignored-toggle']").trigger("click");
    await nextTick();
    const milkCard = wrapper.find("[data-testid='ai-scan-item-existing:2']");
    expect(milkCard.find("button[aria-label='Move to mark in stock']").exists()).toBe(false);
  });

  it("PantryView renders mobile-only neutral camera FAB next to plus FAB", async () => {
    const wrapper = await mountSuspended(PantryView);
    await nextTick();

    const cameraFab = wrapper.find("[data-testid='pantry-ai-scan-fab']");
    expect(cameraFab.exists()).toBe(true);
    expect(cameraFab.element.closest(".sm\\:hidden")).not.toBeNull();
  });
});
