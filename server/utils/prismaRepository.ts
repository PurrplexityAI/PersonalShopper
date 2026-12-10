import { and } from "@prisma/orm-postgres/orm-client";
import type {
  PantryItem,
  ShoppingSuggestion,
  CreatePantryItemDto,
  UpdatePantryItemDto,
  AddToShoppingListDto,
} from "~~/shared/types";
import type { PantryRepository } from "./repository";
import { calculateNextDueDate, getFrequencyLabel, generateSuggestions } from "~~/app/utils/cadence";
import { createPrismaClient, type DbClient } from "./prismaClient";
import { isUuid } from "./uuid";

export interface RepositoryScope {
  householdId: string;
  userId?: string | null;
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as { toISOString?: () => string }).toISOString === "function") {
    return (val as { toISOString: () => string }).toISOString();
  }
  if (typeof (val as { toString?: () => string }).toString === "function") {
    return (val as { toString: () => string }).toString();
  }
  return String(val);
}

export interface PantryItemRow {
  id: string;
  householdId?: string;
  name: string;
  category: string;
  inStock: boolean;
  quantity: number;
  unit: string;
  frequencyDays: number;
  frequencyLabel: string;
  autoFrequency?: boolean;
  lastSuggestedAt?: unknown;
  lastPurchasedAt: unknown;
  lastPurchasedAtPrevious?: unknown;
  nextDueDate: unknown;
  inShoppingList: boolean;
  shoppingListQuantity: number;
  notes?: string | null;
  createdAt: unknown;
  updatedAt: unknown;
  createdBy?: string;
  updatedBy?: string;
}

export function toPantryItem(row: PantryItemRow): PantryItem {
  const r = (row as unknown) as Record<string, unknown>;
  const autoFreq = r.autoFrequency !== undefined ? r.autoFrequency : r.auto_frequency;
  const householdId = (r.householdId ?? r.household_id) as string | undefined;
  const createdBy = (r.createdBy ?? r.created_by) as string | undefined;
  const updatedBy = (r.updatedBy ?? r.updated_by) as string | undefined;
  return {
    id: row.id,
    householdId,
    name: row.name,
    category: row.category,
    inStock: Boolean(row.inStock),
    quantity: Number(row.quantity),
    unit: row.unit,
    frequencyDays: Math.round(Number(row.frequencyDays)),
    frequencyLabel: row.frequencyLabel,
    autoFrequency: autoFreq !== undefined ? Boolean(autoFreq) : true,
    lastSuggestedAt: toIsoString(r.lastSuggestedAt ?? r.last_suggested_at),
    lastPurchasedAt: toIsoString(r.lastPurchasedAt ?? r.last_purchased_at),
    lastPurchasedAtPrevious: toIsoString(r.lastPurchasedAtPrevious ?? r.last_purchased_at_previous),
    nextDueDate: toIsoString(r.nextDueDate ?? r.next_due_date),
    inShoppingList: Boolean(row.inShoppingList),
    shoppingListQuantity: Number(row.shoppingListQuantity),
    notes: row.notes || undefined,
    createdAt: toIsoString(r.createdAt ?? r.created_at) || new Date().toISOString(),
    updatedAt: toIsoString(r.updatedAt ?? r.updated_at) || new Date().toISOString(),
    createdBy,
    updatedBy,
  };
}

type DbOrmClient = Pick<DbClient, "orm">;

export class PrismaPantryRepository implements PantryRepository {
  private client: DbClient;
  private householdId: string;
  private actorId: string;

  constructor(client: DbClient | undefined, scope: RepositoryScope) {
    this.client = client ?? createPrismaClient();
    this.householdId = scope.householdId;
    this.actorId = scope.userId || "system";
  }

  private async touchHousehold(db: DbOrmClient, timestampIso: string): Promise<void> {
    await db.orm.public.Household.where({ id: this.householdId }).update({
      updatedAt: timestampIso,
      updatedBy: this.actorId,
    });
  }

  async getAll(): Promise<PantryItem[]> {
    const rows = await this.client.orm.public.PantryItem.where({
      householdId: this.householdId,
    }).all();
    return rows.map(toPantryItem);
  }

  async getById(id: string): Promise<PantryItem | null> {
    if (!isUuid(id)) return null;
    const row = await this.client.orm.public.PantryItem.where({
      id,
      householdId: this.householdId,
    }).first();
    return row ? toPantryItem(row) : null;
  }

  async findByName(name: string): Promise<PantryItem | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const row = await this.client.orm.public.PantryItem.where((p) =>
      and(p.householdId.eq(this.householdId), p.name.ilike(trimmed))
    ).first();
    return row ? toPantryItem(row) : null;
  }

  async getCategories(): Promise<string[]> {
    const defaultCategories = [
      "Dairy & Eggs",
      "Produce",
      "Bakery",
      "Meat & Seafood",
      "Pantry Staples",
      "Beverages",
      "Snacks",
      "Condiments & Spices",
      "Frozen",
      "Household",
      "Personal Care",
      "General",
    ];
    const items = await this.getAll();
    const itemCategories = items.map((i) => i.category);
    return Array.from(new Set([...defaultCategories, ...itemCategories])).filter(Boolean).sort();
  }

  async create(data: CreatePantryItemDto): Promise<PantryItem> {
    const trimmedName = data.name.trim();
    if (!trimmedName) {
      throw new Error("Item name is required");
    }

    const existing = await this.findByName(trimmedName);
    if (existing) {
      throw new Error(`An item named "${trimmedName}" already exists in the pantry.`);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const frequencyDays = data.frequencyDays ?? 7;
    const frequencyLabel = getFrequencyLabel(Math.round(frequencyDays));
    const lastPurchasedAt =
      data.lastPurchasedAt !== undefined
        ? data.lastPurchasedAt
        : data.inStock !== false
          ? nowIso
          : null;
    const nextDueDate = calculateNextDueDate(lastPurchasedAt, Math.round(frequencyDays));
    const autoFrequency = data.autoFrequency ?? true;
    const lastSuggestedAt = data.lastSuggestedAt ? toIsoString(data.lastSuggestedAt) : null;
    const lastPurchasedAtPrevious = data.lastPurchasedAtPrevious
      ? toIsoString(data.lastPurchasedAtPrevious)
      : null;

    const row = await this.client.transaction(async (tx) => {
      const created = await tx.orm.public.PantryItem.create({
        householdId: this.householdId,
        name: trimmedName,
        category: data.category?.trim() || "General",
        inStock: data.inStock ?? true,
        quantity: data.quantity ?? 1,
        unit: data.unit?.trim() || "items",
        frequencyDays,
        frequencyLabel,
        autoFrequency,
        lastSuggestedAt,
        lastPurchasedAt: lastPurchasedAt || null,
        lastPurchasedAtPrevious,
        nextDueDate: nextDueDate || null,
        inShoppingList: data.inShoppingList ?? false,
        shoppingListQuantity: data.shoppingListQuantity ?? 1,
        notes: data.notes?.trim() || null,
        createdBy: this.actorId,
        updatedBy: this.actorId,
      });
      await this.touchHousehold(tx, nowIso);
      return created;
    });

    return toPantryItem(row);
  }

  async update(id: string, updates: UpdatePantryItemDto): Promise<PantryItem> {
    const current = await this.getById(id);
    if (!current) {
      throw new Error(`Item with id "${id}" not found`);
    }

    if (updates.name && updates.name.trim()) {
      const trimmed = updates.name.trim();
      const existing = await this.findByName(trimmed);
      if (existing && existing.id !== id) {
        throw new Error(`Another item named "${trimmed}" already exists in the pantry.`);
      }
      updates.name = trimmed;
    }

    const nowIso = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      updatedAt: nowIso,
      updatedBy: this.actorId,
    };
    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.category !== undefined) updateData.category = updates.category;
    if (updates.inStock !== undefined) updateData.inStock = updates.inStock;
    if (updates.quantity !== undefined) updateData.quantity = updates.quantity;
    if (updates.unit !== undefined) updateData.unit = updates.unit;
    if (updates.inShoppingList !== undefined) updateData.inShoppingList = updates.inShoppingList;
    if (updates.shoppingListQuantity !== undefined) updateData.shoppingListQuantity = updates.shoppingListQuantity;
    if (updates.notes !== undefined) updateData.notes = updates.notes;
    if (updates.autoFrequency !== undefined) updateData.autoFrequency = updates.autoFrequency;
    if (updates.lastSuggestedAt !== undefined) updateData.lastSuggestedAt = updates.lastSuggestedAt;
    if (updates.lastPurchasedAtPrevious !== undefined) {
      updateData.lastPurchasedAtPrevious = updates.lastPurchasedAtPrevious;
    }

    const frequencyDays = updates.frequencyDays !== undefined ? updates.frequencyDays : current.frequencyDays;
    const lastPurchasedAt =
      updates.lastPurchasedAt !== undefined ? updates.lastPurchasedAt : current.lastPurchasedAt;

    if (updates.frequencyDays !== undefined) {
      updateData.frequencyDays = updates.frequencyDays;
      updateData.frequencyLabel = getFrequencyLabel(Math.round(updates.frequencyDays));
    }
    if (updates.lastPurchasedAt !== undefined) {
      updateData.lastPurchasedAt = lastPurchasedAt || null;
    }
    if (updates.frequencyDays !== undefined || updates.lastPurchasedAt !== undefined) {
      updateData.nextDueDate = calculateNextDueDate(lastPurchasedAt, Math.round(frequencyDays)) || null;
    }

    const row = await this.client.transaction(async (tx) => {
      const updated = await tx.orm.public.PantryItem.where({
        id,
        householdId: this.householdId,
      }).update(updateData);
      await this.touchHousehold(tx, nowIso);
      return updated;
    });
    return toPantryItem(row);
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.getById(id);
    if (!existing) {
      return false;
    }
    const nowIso = new Date().toISOString();
    await this.client.transaction(async (tx) => {
      await tx.orm.public.PantryItem.where({
        id,
        householdId: this.householdId,
      }).delete();
      await this.touchHousehold(tx, nowIso);
    });
    return true;
  }

  async getShoppingList(): Promise<PantryItem[]> {
    const rows = await this.client.orm.public.PantryItem.where({
      householdId: this.householdId,
      inShoppingList: true,
    }).all();
    return rows.map(toPantryItem);
  }

  async addToShoppingList(
    nameOrId: string,
    options?: AddToShoppingListDto
  ): Promise<{ item: PantryItem; createdInPantry: boolean }> {
    const existing = (await this.getById(nameOrId)) || (await this.findByName(nameOrId));

    if (existing) {
      const updated = await this.update(existing.id, {
        inShoppingList: true,
        shoppingListQuantity: options?.quantity ?? Math.max(existing.shoppingListQuantity || 1, 1),
      });
      return { item: updated, createdInPantry: false };
    }

    const newItem = await this.create({
      name: nameOrId,
      category: options?.category || "General",
      inStock: false,
      quantity: 0,
      unit: options?.unit || "items",
      frequencyDays: options?.frequencyDays ?? 7,
      inShoppingList: true,
      shoppingListQuantity: options?.quantity ?? 1,
      lastPurchasedAt: null,
    });

    return { item: newItem, createdInPantry: true };
  }

  async checkOffShoppingItem(id: string): Promise<PantryItem> {
    const item = await this.getById(id);
    if (!item) {
      throw new Error(`Item with id "${id}" not found`);
    }

    const now = new Date().toISOString();

    return this.update(id, {
      inStock: true,
      lastPurchasedAtPrevious: item.lastPurchasedAt,
      lastPurchasedAt: now,
      lastSuggestedAt: null,
      inShoppingList: false,
      quantity: item.shoppingListQuantity > 0 ? item.shoppingListQuantity : 1,
    });
  }

  async deleteFromShoppingList(id: string): Promise<PantryItem> {
    const item = await this.getById(id);
    if (!item) {
      throw new Error(`Item with id "${id}" not found`);
    }

    return this.update(id, {
      inShoppingList: false,
    });
  }

  async updateShoppingQuantity(id: string, quantity: number): Promise<PantryItem> {
    if (!quantity || quantity < 1) {
      throw new Error("Valid quantity is required");
    }
    return this.update(id, { shoppingListQuantity: quantity });
  }

  async getSuggestions(now: Date = new Date()): Promise<ShoppingSuggestion[]> {
    const items = await this.getAll();
    return generateSuggestions(items, now);
  }

  async addBulkToShoppingList(itemIds: string[]): Promise<PantryItem[]> {
    const updated: PantryItem[] = [];
    for (const id of itemIds) {
      const item = await this.getById(id);
      if (item && !item.inShoppingList) {
        const res = await this.update(id, { inShoppingList: true, shoppingListQuantity: 1 });
        updated.push(res);
      }
    }
    return updated;
  }

  async markSuggested(itemIds: string[], now: Date = new Date()): Promise<void> {
    const validIds = (itemIds || []).filter(isUuid);
    if (validIds.length === 0) return;
    const nowIso = now.toISOString();
    await this.client.transaction(async (tx) => {
      await tx.orm.public.PantryItem.where((p) =>
        and(p.householdId.eq(this.householdId), p.id.in(validIds))
      ).update({
        lastSuggestedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: this.actorId,
      });
      await this.touchHousehold(tx, nowIso);
    });
  }
}
