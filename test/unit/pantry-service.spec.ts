import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PantryItem, ShoppingSuggestion, SubscriptionWithQuota } from "~~/shared/types";
import type { PantryRepository } from "~~/server/utils/repository";
import * as autoCompleteModule from "~~/server/utils/autoComplete";
import {
  addItemToShoppingList,
  dismissSuggestedItem,
  readPantryAndSuggestions,
} from "~~/server/utils/pantryService";

vi.mock("~~/server/utils/autoComplete", () => ({
  meteredAutoCompletePantryItem: vi.fn(),
}));

function makeItem(overrides: Partial<PantryItem> = {}): PantryItem {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    name: "Milk",
    aisle: "Milk, Butter & Eggs",
    inStock: true,
    quantity: 1,
    unit: "items",
    frequencyDays: 7,
    frequencyLabel: "Weekly (7d)",
    autoFrequency: true,
    lastSuggestedAt: null,
    lastPurchasedAt: "2026-12-13T12:00:00.000Z",
    lastPurchasedAtPrevious: null,
    nextDueDate: "2026-12-20T12:00:00.000Z",
    inShoppingList: false,
    shoppingListQuantity: 1,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-13T12:00:00.000Z",
    ...overrides,
  };
}

function makeRepo(overrides: Partial<PantryRepository> = {}): PantryRepository {
  return {
    getAll: vi.fn().mockResolvedValue([]),
    getById: vi.fn().mockResolvedValue(null),
    findByName: vi.fn().mockResolvedValue(null),
    getAisles: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn(async (_id, updates) => makeItem(updates)),
    delete: vi.fn(),
    getShoppingList: vi.fn().mockResolvedValue([]),
    addToShoppingList: vi.fn(async (nameOrId, opts) => ({
      item: makeItem({
        name: nameOrId,
        aisle: opts?.aisle ?? null,
        frequencyDays: opts?.frequencyDays ?? 7,
        inShoppingList: true,
      }),
      createdInPantry: true,
    })),
    checkOffShoppingItem: vi.fn(),
    deleteFromShoppingList: vi.fn(),
    updateShoppingQuantity: vi.fn(),
    getSuggestions: vi.fn().mockResolvedValue([]),
    addBulkToShoppingList: vi.fn(),
    markSuggested: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("pantryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("addItemToShoppingList", () => {
    it("adds an existing item with normal cadence and returns aisle instruction", async () => {
      const now = new Date("2026-12-20T12:00:00.000Z"); // 7 days after lastPurchasedAt -> burn_ratio 1.0
      const milk = makeItem();
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
        update: vi.fn().mockResolvedValue({ ...milk, inShoppingList: true }),
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Milk",
        checkAnomaly: true,
        now,
      });

      expect(res.success).toBe(true);
      expect(res.anomalyRequired).toBe(false);
      expect(res.createdInPantry).toBe(false);
      expect(res.instruction).toBe(
        "Milk was added to the shopping list. Find it on the Milk, Butter & Eggs aisle."
      );
    });

    it("omits aisle sentence when existing item has no aisle", async () => {
      const now = new Date("2026-12-20T12:00:00.000Z");
      const item = makeItem({ aisle: null });
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(item),
        update: vi.fn().mockResolvedValue({ ...item, inShoppingList: true }),
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Milk",
        checkAnomaly: true,
        now,
      });

      expect(res.success).toBe(true);
      expect(res.instruction).toBe("Milk was added to the shopping list.");
    });

    it("triggers low-anomaly steering when item is needed sooner than expected", async () => {
      const now = new Date("2026-12-15T12:00:00.000Z"); // 2 days after lastPurchasedAt (expected 7 -> burn_ratio ~0.28 <= 0.5)
      const milk = makeItem();
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Milk",
        checkAnomaly: true,
        now,
      });

      expect(res.success).toBe(false);
      expect(res.anomalyRequired).toBe(true);
      expect(res.instruction).toContain("Before Milk is added");
      expect(res.instruction).toContain("You need \"Milk\" sooner than expected.");
      expect(res.instruction).toContain("suggest this more often");
      expect(res.instruction).toContain("keep the usual frequency");
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("adjusts frequency when anomalyHandling is adjust_frequency", async () => {
      const now = new Date("2026-12-15T12:00:00.000Z");
      const milk = makeItem();
      const update = vi.fn(async (_id, updates) => ({ ...milk, ...updates }));
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
        update,
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Milk",
        checkAnomaly: true,
        anomalyHandling: "adjust_frequency",
        now,
      });

      expect(res.success).toBe(true);
      expect(update).toHaveBeenCalledWith(
        milk.id,
        expect.objectContaining({
          inShoppingList: true,
          frequencyDays: 5, // 7 + 0.4 * (2 - 7) = 5
        })
      );
    });

    it("keeps usual frequency when anomalyHandling is keep_frequency", async () => {
      const now = new Date("2026-12-15T12:00:00.000Z");
      const milk = makeItem();
      const update = vi.fn(async (_id, updates) => ({ ...milk, ...updates }));
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
        update,
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Milk",
        checkAnomaly: true,
        anomalyHandling: "keep_frequency",
        now,
      });

      expect(res.success).toBe(true);
      expect(update).toHaveBeenCalledWith(
        milk.id,
        expect.not.objectContaining({ frequencyDays: expect.anything() })
      );
    });

    it("creates a new item with AI auto-completion and returns first-time instruction", async () => {
      const repo = makeRepo();
      vi.spyOn(autoCompleteModule, "meteredAutoCompletePantryItem").mockResolvedValueOnce({
        name: "Sourdough Bread",
        aisle: "Bread & Rolls",
        frequencyDays: 5,
      });

      const res = await addItemToShoppingList({
        pantryRepository: repo,
        nameOrId: "Sourdough Bread",
        autoAisle: true,
        autoCadence: true,
        checkAnomaly: true,
        useSubscription: vi.fn().mockResolvedValue({} as SubscriptionWithQuota),
      });

      expect(res.success).toBe(true);
      expect(res.createdInPantry).toBe(true);
      expect(res.instruction).toBe(
        "Sourdough Bread was added to the shopping list for the first time. Find it on the Bread & Rolls aisle."
      );
    });
  });

  describe("dismissSuggestedItem", () => {
    it("triggers high-anomaly steering when item lasted much longer than expected", async () => {
      const now = new Date("2026-12-30T12:00:00.000Z"); // lastSuggestedAt was 10 days ago on a 7-day item -> effective 17d -> burn_ratio ~2.43 >= 1.8
      const milk = makeItem({
        lastPurchasedAt: "2026-12-13T12:00:00.000Z",
        lastSuggestedAt: "2026-12-20T12:00:00.000Z",
      });
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
      });

      const res = await dismissSuggestedItem({
        pantryRepository: repo,
        nameOrId: "Milk",
        now,
      });

      expect(res.success).toBe(false);
      expect(res.anomalyRequired).toBe(true);
      expect(res.instruction).toContain("Before Milk is dismissed");
      expect(res.instruction).toContain("You didn't need \"Milk\" as often this time.");
      expect(res.instruction).toContain("suggest this less often");
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("dismisses normally and resets lastPurchasedAt when anomalyHandling is provided", async () => {
      const now = new Date("2026-12-30T12:00:00.000Z");
      const milk = makeItem({
        lastPurchasedAt: "2026-12-13T12:00:00.000Z",
        lastSuggestedAt: "2026-12-20T12:00:00.000Z",
      });
      const update = vi.fn(async (_id, updates) => ({ ...milk, ...updates }));
      const repo = makeRepo({
        findByName: vi.fn().mockResolvedValue(milk),
        update,
      });

      const res = await dismissSuggestedItem({
        pantryRepository: repo,
        nameOrId: "Milk",
        anomalyHandling: "adjust_frequency",
        now,
      });

      expect(res.success).toBe(true);
      expect(update).toHaveBeenCalledWith(
        milk.id,
        expect.objectContaining({
          inStock: true,
          lastPurchasedAt: now.toISOString(),
          lastSuggestedAt: null,
          frequencyDays: 11, // 7 + 0.4 * (17 - 7) = 11
        })
      );
    });
  });

  describe("readPantryAndSuggestions", () => {
    it("stamps lastSuggestedAt on newly surfaced suggestions only", async () => {
      const now = new Date("2026-12-20T12:00:00.000Z");
      const unStamped = makeItem({ id: "00000000-0000-4000-8000-000000000001", name: "Milk", lastSuggestedAt: null });
      const alreadyStamped = makeItem({
        id: "00000000-0000-4000-8000-000000000002",
        name: "Eggs",
        lastPurchasedAt: "2026-12-10T12:00:00.000Z",
        lastSuggestedAt: "2026-12-19T12:00:00.000Z",
      });
      const suggestions: ShoppingSuggestion[] = [
        { item: { ...unStamped }, reason: "Due today", urgency: "high", daysRemaining: 0 },
        { item: { ...alreadyStamped }, reason: "Overdue", urgency: "critical", daysRemaining: -3 },
      ];
      const markSuggested = vi.fn().mockResolvedValue(undefined);
      const repo = makeRepo({
        getAll: vi.fn().mockResolvedValue([unStamped, alreadyStamped]),
        getSuggestions: vi.fn().mockResolvedValue(suggestions),
        markSuggested,
      });

      const res = await readPantryAndSuggestions(repo, now);

      expect(markSuggested).toHaveBeenCalledWith([unStamped.id], now);
      expect(res.items[0]!.lastSuggestedAt).toBe(now.toISOString());
      expect(res.suggestions[0]!.item.lastSuggestedAt).toBe(now.toISOString());
      expect(res.items[1]!.lastSuggestedAt).toBe("2026-12-19T12:00:00.000Z");
    });
  });
});
