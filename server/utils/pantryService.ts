import { createError, type H3Event } from "h3";
import type { PantryItem, ShoppingSuggestion, SubscriptionWithQuota } from "~~/shared/types";
import {
  calculateBurnRatio,
  formatAnomalyInstruction,
  type AnomalyHandling,
} from "~~/shared/frequency";
import type { PantryRepository } from "./repository";
import { meteredAutoCompletePantryItem } from "./autoComplete";

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: unknown; status?: unknown };
  return e.statusCode === 429 || e.status === 429;
}

export async function resolvePantryItem(
  pantryRepository: PantryRepository,
  nameOrId: string
): Promise<PantryItem> {
  const trimmed = nameOrId.trim();
  if (!trimmed) {
    throw createError({ statusCode: 400, statusMessage: "Item name or ID is required" });
  }

  const found =
    (await pantryRepository.getById(trimmed)) ||
    (await pantryRepository.findByName(trimmed));

  if (!found) {
    throw createError({
      statusCode: 404,
      statusMessage: `Pantry item "${trimmed}" not found`,
    });
  }

  return found;
}

export function buildAddedInstruction(item: PantryItem, createdInPantry: boolean): string {
  const base = createdInPantry
    ? `${item.name} was added to the shopping list for the first time.`
    : `${item.name} was added to the shopping list.`;

  if (item.aisle) {
    return `${base} Find it on the ${item.aisle} aisle.`;
  }
  return base;
}

export interface AddToShoppingListServiceParams {
  pantryRepository: PantryRepository;
  nameOrId: string;
  quantity?: number;
  aisle?: string | null;
  frequencyDays?: number;
  unit?: string;
  autoAisle?: boolean;
  autoCadence?: boolean;
  checkAnomaly?: boolean;
  anomalyHandling?: AnomalyHandling;
  useSubscription?: () => Promise<SubscriptionWithQuota>;
  event?: H3Event;
  now?: Date;
}

export interface AddToShoppingListServiceResult {
  success: boolean;
  anomalyRequired: boolean;
  item: PantryItem;
  createdInPantry: boolean;
  instruction: string;
}

export async function addItemToShoppingList(
  params: AddToShoppingListServiceParams
): Promise<AddToShoppingListServiceResult> {
  const {
    pantryRepository,
    nameOrId,
    quantity,
    aisle,
    frequencyDays,
    unit,
    autoAisle = false,
    autoCadence = false,
    checkAnomaly = false,
    anomalyHandling,
    useSubscription,
    event,
    now = new Date(),
  } = params;

  const trimmed = nameOrId.trim();
  if (!trimmed) {
    throw createError({ statusCode: 400, statusMessage: "nameOrId is required" });
  }

  const existing =
    (await pantryRepository.getById(trimmed)) ||
    (await pantryRepository.findByName(trimmed));

  if (existing && checkAnomaly) {
    const nowIso = now.toISOString();
    const targetQuantity = quantity && quantity > 0 ? quantity : existing.shoppingListQuantity || 1;

    if (existing.autoFrequency === false || !existing.lastPurchasedAt) {
      const updated = await pantryRepository.update(existing.id, {
        inShoppingList: true,
        shoppingListQuantity: targetQuantity,
        lastSuggestedAt: null,
      });
      return {
        success: true,
        anomalyRequired: false,
        item: updated,
        createdInPantry: false,
        instruction: buildAddedInstruction(updated, false),
      };
    }

    // Mirror imperative handleNeedIt(existing, true) in ShoppingListView.vue
    const evalItem = { ...existing, lastSuggestedAt: nowIso };
    const result = calculateBurnRatio(evalItem, now);

    if (result.classification !== "normal") {
      if (!anomalyHandling) {
        const anomalyType = result.classification === "high_anomaly" ? "high" : "low";
        return {
          success: false,
          anomalyRequired: true,
          item: existing,
          createdInPantry: false,
          instruction: formatAnomalyInstruction(
            existing.name,
            anomalyType,
            Math.round(existing.frequencyDays),
            Math.round(result.elapsedDays),
            "add"
          ),
        };
      }

      const updated = await pantryRepository.update(existing.id, {
        inShoppingList: true,
        shoppingListQuantity: targetQuantity,
        lastSuggestedAt: null,
        ...(anomalyHandling === "adjust_frequency"
          ? { frequencyDays: result.adjustedFrequencyDays }
          : {}),
      });
      return {
        success: true,
        anomalyRequired: false,
        item: updated,
        createdInPantry: false,
        instruction: buildAddedInstruction(updated, false),
      };
    }

    const updated = await pantryRepository.update(existing.id, {
      inShoppingList: true,
      shoppingListQuantity: targetQuantity,
      frequencyDays: result.adjustedFrequencyDays,
      lastSuggestedAt: null,
    });
    return {
      success: true,
      anomalyRequired: false,
      item: updated,
      createdInPantry: false,
      instruction: buildAddedInstruction(updated, false),
    };
  }

  let resolvedAisle: string | null | undefined = aisle;
  let resolvedFrequencyDays: number = Number(frequencyDays) || 7;

  if (!existing && (autoAisle || autoCadence)) {
    if (autoAisle) resolvedAisle = null;
    if (autoCadence) resolvedFrequencyDays = 30;

    if (useSubscription) {
      try {
        const autoResult = await meteredAutoCompletePantryItem({
          itemName: trimmed,
          useSubscription,
          event,
        });

        if (autoAisle && autoResult.aisle) {
          resolvedAisle = autoResult.aisle;
        }
        if (autoCadence && autoResult.frequencyDays) {
          resolvedFrequencyDays = autoResult.frequencyDays;
        }
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          throw err;
        }
      }
    }
  }

  const result = await pantryRepository.addToShoppingList(trimmed, {
    quantity: Number(quantity) || 1,
    aisle: resolvedAisle,
    frequencyDays: resolvedFrequencyDays,
    unit,
  });

  return {
    success: true,
    anomalyRequired: false,
    item: result.item,
    createdInPantry: result.createdInPantry,
    instruction: buildAddedInstruction(result.item, result.createdInPantry),
  };
}

export interface DismissSuggestionServiceParams {
  pantryRepository: PantryRepository;
  nameOrId: string;
  anomalyHandling?: AnomalyHandling;
  now?: Date;
}

export interface DismissSuggestionServiceResult {
  success: boolean;
  anomalyRequired: boolean;
  item: PantryItem;
  instruction: string;
}

export async function dismissSuggestedItem(
  params: DismissSuggestionServiceParams
): Promise<DismissSuggestionServiceResult> {
  const { pantryRepository, nameOrId, anomalyHandling, now = new Date() } = params;
  const item = await resolvePantryItem(pantryRepository, nameOrId);
  const nowIso = now.toISOString();

  if (item.autoFrequency === false || !item.lastPurchasedAt) {
    const updated = await pantryRepository.update(item.id, {
      inStock: true,
      lastPurchasedAtPrevious: item.lastPurchasedAt,
      lastPurchasedAt: nowIso,
      lastSuggestedAt: null,
    });
    return {
      success: true,
      anomalyRequired: false,
      item: updated,
      instruction: `Dismissed suggestion for ${updated.name}. Marked as in stock and reset when it will next be suggested.`,
    };
  }

  const result = calculateBurnRatio(item, now);
  if (result.classification !== "normal" && !anomalyHandling) {
    const anomalyType = result.classification === "high_anomaly" ? "high" : "low";
    return {
      success: false,
      anomalyRequired: true,
      item,
      instruction: formatAnomalyInstruction(
        item.name,
        anomalyType,
        Math.round(item.frequencyDays),
        Math.round(result.elapsedDays),
        "dismiss"
      ),
    };
  }

  const updated = await pantryRepository.update(item.id, {
    inStock: true,
    lastPurchasedAtPrevious: item.lastPurchasedAt,
    lastPurchasedAt: nowIso,
    lastSuggestedAt: null,
    ...(result.classification !== "normal" && anomalyHandling === "adjust_frequency"
      ? { frequencyDays: result.adjustedFrequencyDays }
      : {}),
  });

  return {
    success: true,
    anomalyRequired: false,
    item: updated,
    instruction: `Dismissed suggestion for ${updated.name}. Marked as in stock and reset when it will next be suggested.`,
  };
}

export async function readPantryAndSuggestions(
  pantryRepository: PantryRepository,
  now: Date = new Date()
): Promise<{ items: PantryItem[]; suggestions: ShoppingSuggestion[] }> {
  const [items, suggestions] = await Promise.all([
    pantryRepository.getAll(),
    pantryRepository.getSuggestions(now),
  ]);

  const toMark: string[] = [];
  for (const sug of suggestions) {
    const it = sug.item;
    if (!it.lastSuggestedAt) {
      toMark.push(it.id);
    } else if (
      it.lastPurchasedAt &&
      new Date(it.lastSuggestedAt).getTime() < new Date(it.lastPurchasedAt).getTime()
    ) {
      toMark.push(it.id);
    }
  }

  if (toMark.length > 0) {
    await pantryRepository.markSuggested(toMark, now);
    const nowIso = now.toISOString();
    const markedSet = new Set(toMark);
    for (const item of items) {
      if (markedSet.has(item.id)) {
        item.lastSuggestedAt = nowIso;
      }
    }
    for (const sug of suggestions) {
      if (markedSet.has(sug.item.id)) {
        sug.item.lastSuggestedAt = nowIso;
      }
    }
  }

  return { items, suggestions };
}
