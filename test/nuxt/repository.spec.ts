import { describe, it, expect, beforeEach, vi } from "vitest";
import { PrismaPantryRepository, type PantryItemRow } from "~~/server/utils/prismaRepository";
import { createMockContext, type MockContext } from "../context";
import type { DbClient } from "~~/server/utils/prismaClient";
import { UK_SUPERMARKET_AISLES } from "~~/shared/aisles";

describe("PrismaPantryRepository (Unit Tests with Mocked Prisma Client)", () => {
  let mockCtx: MockContext;
  let repo: PrismaPantryRepository;
  let householdUpdateMock: ReturnType<typeof vi.fn>;
  const householdId = "00000000-0000-4000-8000-000000000001";
  const userId = "stub_24601";
  const itemUuid1 = "00000000-0000-4000-8000-000000000101";
  const itemUuid2 = "00000000-0000-4000-8000-000000000102";
  const itemUuid3 = "00000000-0000-4000-8000-000000000103";
  const itemUuid4 = "00000000-0000-4000-8000-000000000104";
  const itemUuid5 = "00000000-0000-4000-8000-000000000105";
  const itemUuid6 = "00000000-0000-4000-8000-000000000106";
  const itemUuid7 = "00000000-0000-4000-8000-000000000107";

  beforeEach(() => {
    mockCtx = createMockContext();
    householdUpdateMock = vi.fn().mockResolvedValue({});
    mockCtx.db.orm.public.Household.where = vi.fn().mockReturnValue({
      update: householdUpdateMock,
    }) as unknown as never;
    mockCtx.db.transaction.mockImplementation(async (fn) =>
      fn(mockCtx.db as unknown as never)
    );
    repo = new PrismaPantryRepository(mockCtx.db as unknown as DbClient, {
      householdId,
      userId,
    });
  });

  it("creates pantry items and enforces case-insensitive name uniqueness", async () => {
    const mockCreated: PantryItemRow = {
      id: itemUuid1,
      name: "Organic Sourdough Bread",
      aisle: "Bread & Rolls",
      inStock: true,
      quantity: 1,
      unit: "loaf",
      frequencyDays: 7,
      frequencyLabel: "Weekly (7d)",
      lastPurchasedAt: null,
      nextDueDate: new Date().toISOString(),
      inShoppingList: false,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // First attempt: no existing item found
    const whereMock = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(null),
    });
    mockCtx.db.orm.public.PantryItem.where = whereMock as unknown as never;
    mockCtx.db.orm.public.PantryItem.create.mockResolvedValue(mockCreated as unknown as never);

    const item1 = await repo.create({
      name: "Organic Sourdough Bread",
      aisle: "Bread & Rolls",
      inStock: true,
      quantity: 1,
      unit: "loaf",
      frequencyDays: 7,
    });

    expect(item1.id).toBe(itemUuid1);
    expect(item1.name).toBe("Organic Sourdough Bread");
    expect(item1.frequencyLabel).toBe("Weekly (7d)");
    expect(item1.nextDueDate).toBeDefined();
    expect(mockCtx.db.orm.public.PantryItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId,
        createdBy: userId,
        updatedBy: userId,
      })
    );
    expect(householdUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        updatedBy: userId,
      })
    );

    // Second attempt: duplicate found with case-insensitive check
    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(mockCreated),
    }) as unknown as never;

    await expect(
      repo.create({
        name: "organic sourdough bread",
        aisle: "Bread & Rolls",
      })
    ).rejects.toThrow(/already exists/i);
  });

  it("auto-creates non-existent item in pantry when added to shopping list", async () => {
    // findByName checks by name; getById should not query Postgres with a non-UUID name
    const whereMock = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(null),
    });
    mockCtx.db.orm.public.PantryItem.where = whereMock as unknown as never;

    const mockCreated: PantryItemRow = {
      id: itemUuid2,
      name: "Fresh Basil",
      aisle: "Salad & Fresh Herbs",
      inStock: false,
      quantity: 0,
      unit: "items",
      frequencyDays: 14,
      frequencyLabel: "Every 2 weeks",
      lastPurchasedAt: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 2,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mockCtx.db.orm.public.PantryItem.create.mockResolvedValue(mockCreated as unknown as never);

    const result = await repo.addToShoppingList("Fresh Basil", {
      aisle: "Salad & Fresh Herbs",
      quantity: 2,
      frequencyDays: 14,
    });

    expect(result.createdInPantry).toBe(true);
    expect(result.item.name).toBe("Fresh Basil");
    expect(result.item.inShoppingList).toBe(true);
    expect(result.item.shoppingListQuantity).toBe(2);
    expect(result.item.inStock).toBe(false);
    // findByName runs in addToShoppingList and again in create; getById("Fresh Basil") short-circuits
    expect(whereMock).toHaveBeenCalledTimes(2);
    for (const call of whereMock.mock.calls) {
      expect(typeof call[0]).toBe("function");
    }
  });

  it("adds existing pantry item to shopping list without duplicate creation", async () => {
    const existing: PantryItemRow = {
      id: itemUuid3,
      name: "Ground Coffee",
      aisle: "Tea, Coffee & Hot Drinks",
      inStock: true,
      quantity: 1,
      unit: "items",
      frequencyDays: 14,
      frequencyLabel: "Every 2 weeks",
      lastPurchasedAt: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = {
      ...existing,
      inShoppingList: true,
      shoppingListQuantity: 3,
    };

    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(existing),
      update: vi.fn().mockResolvedValue(updated),
    }) as unknown as never;

    const result = await repo.addToShoppingList(existing.id, { quantity: 3 });
    expect(result.createdInPantry).toBe(false);
    expect(result.item.id).toBe(existing.id);
    expect(result.item.inShoppingList).toBe(true);
    expect(result.item.shoppingListQuantity).toBe(3);
  });

  it("ticks off item from shopping list: marks in-stock, resets cadence timer, clears from list", async () => {
    const pastDate = "2026-08-01T10:00:00.000Z";
    const existing: PantryItemRow = {
      id: itemUuid4,
      name: "Whole Milk",
      aisle: "Milk, Butter & Eggs",
      inStock: false,
      quantity: 0,
      unit: "bottle",
      frequencyDays: 7,
      frequencyLabel: "Weekly (7d)",
      lastPurchasedAt: pastDate,
      nextDueDate: pastDate,
      inShoppingList: true,
      shoppingListQuantity: 2,
      notes: null,
      createdAt: pastDate,
      updatedAt: pastDate,
    };

    const updated = {
      ...existing,
      inStock: true,
      inShoppingList: false,
      lastPurchasedAt: new Date().toISOString(),
      quantity: 2,
    };

    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(existing),
      update: vi.fn().mockResolvedValue(updated),
      all: vi.fn().mockResolvedValue([]),
    }) as unknown as never;

    const checked = await repo.checkOffShoppingItem(existing.id);
    expect(checked.inStock).toBe(true);
    expect(checked.inShoppingList).toBe(false);
    expect(checked.lastPurchasedAt).not.toBe(pastDate);
    expect(checked.quantity).toBe(2);

    const activeList = await repo.getShoppingList();
    expect(activeList.some((i) => i.id === existing.id)).toBe(false);
  });

  it("deletes from shopping list without resetting cadence or altering pantry inStock status", async () => {
    const originalDate = "2026-09-01T10:00:00.000Z";
    const existing: PantryItemRow = {
      id: itemUuid5,
      name: "Avocados",
      aisle: "Fruit & Vegetables",
      inStock: false,
      quantity: 0,
      unit: "items",
      frequencyDays: 5,
      frequencyLabel: "Every 5 days",
      lastPurchasedAt: originalDate,
      nextDueDate: originalDate,
      inShoppingList: true,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: originalDate,
      updatedAt: originalDate,
    };

    const updated = {
      ...existing,
      inShoppingList: false,
    };

    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(existing),
      update: vi.fn().mockResolvedValue(updated),
    }) as unknown as never;

    const removed = await repo.deleteFromShoppingList(existing.id);
    expect(removed.inShoppingList).toBe(false);
    expect(removed.inStock).toBe(false);
    expect(removed.lastPurchasedAt).toBe(originalDate);
  });

  it("updates shopping quantity accurately", async () => {
    const existing: PantryItemRow = {
      id: itemUuid6,
      name: "Butter",
      aisle: "Milk, Butter & Eggs",
      inStock: true,
      quantity: 1,
      unit: "block",
      frequencyDays: 14,
      frequencyLabel: "Every 2 weeks",
      lastPurchasedAt: null,
      nextDueDate: null,
      inShoppingList: true,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = {
      ...existing,
      shoppingListQuantity: 4,
    };

    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(existing),
      update: vi.fn().mockResolvedValue(updated),
    }) as unknown as never;

    const res = await repo.updateShoppingQuantity(existing.id, 4);
    expect(res.shoppingListQuantity).toBe(4);
  });

  it("deletes pantry item completely", async () => {
    const existing: PantryItemRow = {
      id: itemUuid7,
      name: "Paper Towels",
      aisle: "Toilet Roll, Kitchen Towel & Tissues",
      inStock: true,
      quantity: 1,
      unit: "pack",
      frequencyDays: 30,
      frequencyLabel: "Monthly",
      lastPurchasedAt: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let itemExists = true;
    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockImplementation(() => ({
      first: vi.fn().mockImplementation(async () => (itemExists ? existing : null)),
      delete: vi.fn().mockImplementation(async () => {
        itemExists = false;
        return undefined;
      }),
    })) as unknown as never;

    const deleted = await repo.delete(existing.id);
    expect(deleted).toBe(true);

    const found = await repo.getById(existing.id);
    expect(found).toBeNull();
  });

  it("marks suggested items with timestamp", async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      update: updateMock,
    }) as unknown as never;

    const testDate = new Date("2026-09-15T10:00:00.000Z");
    await repo.markSuggested([itemUuid1, itemUuid2], testDate);

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        lastSuggestedAt: testDate.toISOString(),
        updatedBy: userId,
      })
    );
    expect(householdUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        updatedBy: userId,
      })
    );
  });

  it("returns null from getById and no-ops markSuggested for non-UUID inputs", async () => {
    const whereMock = vi.fn();
    mockCtx.db.orm.public.PantryItem.where = whereMock as unknown as never;

    await expect(repo.getById("not-a-uuid")).resolves.toBeNull();
    await repo.markSuggested(["not-a-uuid"]);
    expect(whereMock).not.toHaveBeenCalled();
  });

  it("returns UK supermarket aisles from getAisles and defaults created aisle to null", async () => {
    const aisles = await repo.getAisles();
    expect(aisles).toEqual([...UK_SUPERMARKET_AISLES]);
    expect(aisles).not.toContain("General");

    const mockCreated: PantryItemRow = {
      id: itemUuid1,
      name: "Mystery Item",
      aisle: null,
      inStock: true,
      quantity: 1,
      unit: "items",
      frequencyDays: 7,
      frequencyLabel: "Weekly (7d)",
      lastPurchasedAt: null,
      nextDueDate: null,
      inShoppingList: false,
      shoppingListQuantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mockCtx.db.orm.public.PantryItem.where = vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue(null),
    }) as unknown as never;
    mockCtx.db.orm.public.PantryItem.create.mockResolvedValue(mockCreated as unknown as never);

    const created = await repo.create({ name: "Mystery Item" });
    expect(created.aisle).toBeNull();
    expect(mockCtx.db.orm.public.PantryItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        aisle: null,
      })
    );
  });
});

