import { describe, it, expect, beforeEach, vi } from "vitest";
import { registerEndpoint } from "@nuxt/test-utils/runtime";
import { readBody } from "h3";
import { setActivePinia, createPinia } from "pinia";
import { usePantryStore } from "~~/app/stores/pantry";
import type { PantryItem } from "~~/shared/types";

describe("Pinia Pantry Store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("initializes with default state", () => {
    const store = usePantryStore();
    expect(store.items).toEqual([]);
    expect(store.activeTab).toBe("shopping");
    expect(store.searchQuery).toBe("");
    expect(store.selectedAisle).toBeNull();
    expect(store.stockFilter).toBe("all");
    expect(store.shoppingList).toEqual([]);
    expect(store.suggestions).toEqual([]);
  });

  it("computes shoppingList and stock counts correctly", () => {
    const store = usePantryStore();

    const item1: PantryItem = {
      id: "1",
      name: "Oat Milk",
      aisle: "Milk, Butter & Eggs",
      inStock: true,
      quantity: 2,
      unit: "cartons",
      frequencyDays: 7,
      frequencyLabel: "Weekly (7d)",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const item2: PantryItem = {
      id: "2",
      name: "Apples",
      aisle: "Fruit & Vegetables",
      inStock: false,
      quantity: 0,
      unit: "bag",
      frequencyDays: 5,
      frequencyLabel: "Every 5 days",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    store.items = [item1, item2];

    expect(store.totalCount).toBe(2);
    expect(store.inStockCount).toBe(1);
    expect(store.outOfStockCount).toBe(1);
    expect(store.shoppingList.length).toBe(1);
    expect(store.shoppingList[0].id).toBe("1");
    // Since item2 is out of stock, it should generate a suggestion
    expect(store.suggestions.length).toBe(1);
    expect(store.suggestions[0].item.id).toBe("2");
  });

  it("filters items properly based on search query, aisle, and status", () => {
    const store = usePantryStore();

    store.items = [
      {
        id: "1",
        name: "Whole Grain Sourdough",
        aisle: "Bread & Rolls",
        inStock: true,
        quantity: 1,
        unit: "loaf",
        frequencyDays: 7,
        frequencyLabel: "Weekly",
        autoFrequency: true,
        lastSuggestedAt: null,
        lastPurchasedAt: null,
        lastPurchasedAtPrevious: null,
        nextDueDate: null,
        inShoppingList: false,
        shoppingListQuantity: 1,
        notes: "Rustic loaf",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: "2",
        name: "Whole Milk",
        aisle: "Milk, Butter & Eggs",
        inStock: false,
        quantity: 0,
        unit: "bottle",
        frequencyDays: 7,
        frequencyLabel: "Weekly",
        autoFrequency: true,
        lastSuggestedAt: null,
        lastPurchasedAt: null,
        lastPurchasedAtPrevious: null,
        nextDueDate: null,
        inShoppingList: false,
        shoppingListQuantity: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    // Filter by search query
    store.searchQuery = "sourdough";
    expect(store.filteredItems.length).toBe(1);
    expect(store.filteredItems[0].name).toBe("Whole Grain Sourdough");

    // Filter by aisle
    store.searchQuery = "";
    store.selectedAisle = "Milk, Butter & Eggs";
    expect(store.filteredItems.length).toBe(1);
    expect(store.filteredItems[0].name).toBe("Whole Milk");

    // Filter by stock status
    store.selectedAisle = null;
    store.stockFilter = "out-of-stock";
    expect(store.filteredItems.length).toBe(1);
    expect(store.filteredItems[0].name).toBe("Whole Milk");

    store.stockFilter = "in-stock";
    expect(store.filteredItems.length).toBe(1);
    expect(store.filteredItems[0].name).toBe("Whole Grain Sourdough");
  });

  it("handles modal controls correctly", () => {
    const store = usePantryStore();

    store.openAddItemModal();
    expect(store.isItemModalOpen).toBe(true);
    expect(store.editingItem).toBeNull();

    const mockItem: PantryItem = {
      id: "item-123",
      name: "Honey",
      aisle: "Jams, Honey & Spreads",
      inStock: true,
      quantity: 1,
      unit: "jar",
      frequencyDays: 30,
      frequencyLabel: "Monthly",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    store.openEditItemModal(mockItem);
    expect(store.isItemModalOpen).toBe(true);
    expect(store.editingItem?.id).toBe("item-123");

    store.closeItemModal();
    expect(store.isItemModalOpen).toBe(false);
    expect(store.editingItem).toBeNull();
  });

  it("handles setStock correctly", async () => {
    const store = usePantryStore();
    const item: PantryItem = {
      id: "stock-1",
      name: "Eggs",
      aisle: "Milk, Butter & Eggs",
      inStock: true,
      quantity: 12,
      unit: "pack",
      frequencyDays: 7,
      frequencyLabel: "Weekly",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    store.items = [item];

    let toggleCalled = false;
    store.toggleStock = async () => {
      toggleCalled = true;
    };

    // When already in stock, setting inStock: true should be a no-op
    await store.setStock("stock-1", true);
    expect(toggleCalled).toBe(false);

    // When in stock, setting inStock: false should call toggleStock
    await store.setStock("stock-1", false);
    expect(toggleCalled).toBe(true);
  });

  it("handles sessionPurchased management and clearSessionPurchased", () => {
    const store = usePantryStore();
    store.sessionPurchased = [
      { id: "1", name: "Milk", timestamp: "10:00" },
      { id: "2", name: "Bread", timestamp: "10:05" },
    ];
    expect(store.sessionPurchased.length).toBe(2);

    store.clearSessionPurchased();
    expect(store.sessionPurchased).toEqual([]);
  });

  it("handles checkOffShoppingItem by unshifting to sessionPurchased and deduplicating", async () => {
    const store = usePantryStore();
    const householdId = "00000000-0000-4000-8000-000000000001";
    store.setHouseholdId(householdId);
    registerEndpoint(`/api/household/${householdId}/shopping-list/item-1/check`, () => ({ success: true }));
    registerEndpoint(`/api/household/${householdId}/shopping-list/item-2/check`, () => ({ success: true }));
    store.loadData = vi.fn().mockResolvedValue(undefined);

    const item1: PantryItem = {
      id: "item-1",
      name: "Milk",
      aisle: "Milk, Butter & Eggs",
      inStock: false,
      quantity: 1,
      unit: "bottle",
      frequencyDays: 7,
      frequencyLabel: "Weekly",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const item2: PantryItem = {
      id: "item-2",
      name: "Bread",
      aisle: "Bread & Rolls",
      inStock: false,
      quantity: 1,
      unit: "loaf",
      frequencyDays: 5,
      frequencyLabel: "5 days",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: null,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Check off first item
    await store.checkOffShoppingItem(item1);
    expect(store.sessionPurchased.length).toBe(1);
    expect(store.sessionPurchased[0].id).toBe("item-1");

    // Check off second item -> should be unshifted to index 0
    await store.checkOffShoppingItem(item2);
    expect(store.sessionPurchased.length).toBe(2);
    expect(store.sessionPurchased[0].id).toBe("item-2");
    expect(store.sessionPurchased[1].id).toBe("item-1");

    // Check off first item again -> deduplicated and moved to index 0
    await store.checkOffShoppingItem(item1);
    expect(store.sessionPurchased.length).toBe(2);
    expect(store.sessionPurchased[0].id).toBe("item-1");
    expect(store.sessionPurchased[1].id).toBe("item-2");
  });

  it("handles uncheckShoppingItem by removing from sessionPurchased and calling PUT /api/household/:householdId/pantry/:id with rollback payload", async () => {
    const store = usePantryStore();
    const householdId = "00000000-0000-4000-8000-000000000001";
    store.setHouseholdId(householdId);
    let putPayload: Record<string, unknown> | null = null;
    registerEndpoint(`/api/household/${householdId}/pantry/item-1`, async (event) => {
      putPayload = await readBody(event);
      return { success: true };
    });
    store.loadData = vi.fn().mockResolvedValue(undefined);

    store.sessionPurchased = [
      { id: "item-1", name: "Milk", timestamp: "10:00" },
      { id: "item-2", name: "Bread", timestamp: "10:05" },
    ];

    const prevDate = "2026-08-01T12:00:00.000Z";
    const item1: PantryItem = {
      id: "item-1",
      name: "Milk",
      aisle: "Milk, Butter & Eggs",
      inStock: true,
      quantity: 1,
      unit: "bottle",
      frequencyDays: 7,
      frequencyLabel: "Weekly",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: "2026-09-01T12:00:00.000Z",
      lastPurchasedAtPrevious: prevDate,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await store.uncheckShoppingItem(item1);
    expect(store.sessionPurchased.length).toBe(1);
    expect(store.sessionPurchased[0].id).toBe("item-2");

    expect(putPayload).toEqual({
      lastPurchasedAt: prevDate,
      inShoppingList: true,
      inStock: false,
      lastPurchasedAtPrevious: null,
    });
  });

  it("restores pre-tick purchase date when unticking even if item.lastPurchasedAtPrevious was null", async () => {
    const store = usePantryStore();
    const householdId = "00000000-0000-4000-8000-000000000001";
    store.setHouseholdId(householdId);
    let putPayload: Record<string, unknown> | null = null;
    registerEndpoint(`/api/household/${householdId}/pantry/item-orig`, async (event) => {
      putPayload = await readBody(event);
      return { success: true };
    });
    registerEndpoint(`/api/household/${householdId}/shopping-list/item-orig/check`, () => ({
      success: true,
      data: { ...item, lastPurchasedAtPrevious: originalPurchaseDate, inStock: true, inShoppingList: false },
    }));
    store.loadData = vi.fn().mockResolvedValue(undefined);

    const originalPurchaseDate = "2026-09-10T10:00:00.000Z";
    const item: PantryItem = {
      id: "item-orig",
      name: "Apples",
      aisle: "Fruit & Vegetables",
      inStock: false,
      quantity: 1,
      unit: "bag",
      frequencyDays: 7,
      frequencyLabel: "Weekly",
      autoFrequency: true,
      lastSuggestedAt: null,
      lastPurchasedAt: originalPurchaseDate,
      lastPurchasedAtPrevious: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.items = [item];

    // User ticks item off
    await store.checkOffShoppingItem(item);
    expect(store.sessionPurchased[0].previousLastPurchasedAt).toBe(originalPurchaseDate);

    // User unticks item (simulate item with null lastPurchasedAtPrevious)
    const tickedItem: PantryItem = {
      ...item,
      lastPurchasedAt: "2026-10-01T12:00:00.000Z",
      lastPurchasedAtPrevious: null,
    };
    await store.uncheckShoppingItem(tickedItem);

    expect(putPayload?.lastPurchasedAt).toBe(originalPurchaseDate);
    expect(store.items[0].lastPurchasedAt).toBe(originalPurchaseDate);
  });

  it("substitutes lastSuggestedAt with now() in handleNeedIt and triggers low anomaly for imperative pantry add", async () => {
    const store = usePantryStore();
    const item: PantryItem = {
      id: "pantry-imperative-item",
      name: "Olive Oil",
      aisle: "Oils, Vinegars & Dressings",
      inStock: true,
      quantity: 1,
      unit: "bottle",
      frequencyDays: 30,
      frequencyLabel: "Monthly (30d)",
      autoFrequency: true,
      // Previous stale suggestedAt from days ago
      lastSuggestedAt: "2026-09-10T12:00:00.000Z",
      lastPurchasedAt: new Date().toISOString(),
      lastPurchasedAtPrevious: null,
      nextDueDate: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
      inShoppingList: false,
      shoppingListQuantity: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.items = [item];

    await store.handleNeedIt(item);

    expect(store.isAnomalyOpen).toBe(true);
    expect(store.anomalyType).toBe("low");
    expect(store.anomalyItem?.id).toBe("pantry-imperative-item");
  });
});
