import { createError, type H3Event } from "h3";
import { useStorage } from "nitropack/runtime";
import type {
  AiScanActionGroup,
  AiScanReconciledItem,
  AiScanResult,
  PantryItem,
} from "~~/shared/types";
import type { ApiContext } from "./apiHandler";
import { createAiClient, logAiUsage, withAiRetry } from "./ai";
import { getFeatureModel } from "./usage";

const VISION_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      description: "Distinct UK household/grocery product names detected in the photo.",
      items: {
        type: "string",
      },
    },
  },
  required: ["items"],
} as const;

const RECONCILE_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    matches: {
      type: "array",
      description: "1:1 mapping from each found item name to an existing pantry item name or null.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          foundItem: {
            type: "string",
          },
          matchedPantryItem: {
            type: ["string", "null"],
          },
        },
        required: ["foundItem", "matchedPantryItem"],
      },
    },
  },
  required: ["matches"],
} as const;

export interface ReconciliationMatch {
  foundItem: string;
  matchedPantryItem: string | null;
}

async function loadPromptTemplate(storageKey: string, fileName: string): Promise<string> {
  try {
    const raw = await useStorage("assets:server").getItem<string>(storageKey);
    if (typeof raw === "string" && raw.length > 0) {
      return raw;
    }
  } catch {
    // Nitro storage may not be initialized in standalone unit test environments
  }

  const { readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  return readFile(resolve(process.cwd(), `server/assets/prompts/${fileName}`), "utf-8");
}

export async function loadScanVisionSystemPrompt(): Promise<string> {
  return loadPromptTemplate("prompts:scan-vision.md", "scan-vision.md");
}

export async function loadScanReconcileSystemPrompt(): Promise<string> {
  return loadPromptTemplate("prompts:scan-reconcile.md", "scan-reconcile.md");
}

/**
 * Parses and deduplicates the raw structured JSON response from the vision model.
 */
export function parseVisionResponse(rawContent: string): string[] {
  const parsed = JSON.parse(rawContent) as { items?: unknown };
  if (!Array.isArray(parsed?.items)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of parsed.items) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

/**
 * Parses the raw structured JSON response from the reconciliation model.
 */
export function parseReconcileResponse(rawContent: string): ReconciliationMatch[] {
  const parsed = JSON.parse(rawContent) as { matches?: unknown };
  if (!Array.isArray(parsed?.matches)) {
    return [];
  }

  const result: ReconciliationMatch[] = [];
  for (const entry of parsed.matches) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as { foundItem?: unknown; matchedPantryItem?: unknown };
    const foundItem = typeof record.foundItem === "string" ? record.foundItem.trim() : "";
    if (!foundItem) continue;
    const matchedPantryItem =
      typeof record.matchedPantryItem === "string" && record.matchedPantryItem.trim().length > 0
        ? record.matchedPantryItem.trim()
        : null;
    result.push({ foundItem, matchedPantryItem });
  }

  return result;
}

/**
 * Calls the vision model to extract UK household product names from an image buffer.
 */
export async function extractItemsFromImage(
  imageBuffer: Uint8Array,
  mimeType: string,
  event?: H3Event
): Promise<string[]> {
  const client = createAiClient(event);
  const model = getFeatureModel("image_recognition", event);
  const systemPrompt = await loadScanVisionSystemPrompt();

  const base64 = Buffer.from(imageBuffer).toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64}`;

  const completion = await withAiRetry(() =>
    client.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "ai_scan_vision",
          strict: true,
          schema: VISION_RESPONSE_SCHEMA,
        },
      },
    })
  );

  logAiUsage(
    {
      feature: "image_recognition",
      leg: "vision",
      model: completion.model || model,
      usage: completion.usage,
    },
    event
  );

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw createError({
      statusCode: 500,
      statusMessage: "AI provider returned an empty response",
    });
  }

  return parseVisionResponse(content);
}

/**
 * Calls the reconciliation model to match found items 1:1 against existing pantry item names.
 */
export async function reconcileFoundItems(
  foundItems: string[],
  existingItems: PantryItem[],
  event?: H3Event
): Promise<ReconciliationMatch[]> {
  if (foundItems.length === 0) {
    return [];
  }

  // If the pantry is empty, every found item is automatically a new item.
  if (existingItems.length === 0) {
    return foundItems.map((foundItem): ReconciliationMatch => ({
      foundItem,
      matchedPantryItem: null,
    }));
  }

  const client = createAiClient(event);
  const model = getFeatureModel("image_recognition", event);
  const systemPrompt = await loadScanReconcileSystemPrompt();

  const userPayload = JSON.stringify({
    foundItems,
    existingPantryItems: existingItems.map((item) => item.name),
  });

  const completion = await withAiRetry(() =>
    client.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPayload },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "ai_scan_reconcile",
          strict: true,
          schema: RECONCILE_RESPONSE_SCHEMA,
        },
      },
    })
  );

  logAiUsage(
    {
      feature: "image_recognition",
      leg: "reconcile",
      model: completion.model || model,
      usage: completion.usage,
    },
    event
  );

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw createError({
      statusCode: 500,
      statusMessage: "AI provider returned an empty response",
    });
  }

  return parseReconcileResponse(content);
}

function toExistingReconciledItem(existing: PantryItem): AiScanReconciledItem {
  const group: AiScanActionGroup =
    !existing.inStock || existing.inShoppingList ? "mark_in_stock" : "ignore";

  return {
    scanId: `existing:${existing.id}`,
    name: existing.name,
    isNew: false,
    matchedItemId: existing.id,
    group,
    draft: {
      name: existing.name,
      aisle: existing.aisle ?? null,
      inStock: existing.inStock,
      quantity: existing.quantity || 1,
      unit: existing.unit || "items",
      frequencyDays: existing.frequencyDays || 7,
      autoFrequency: existing.autoFrequency !== false,
      notes: existing.notes || "",
    },
    inStock: existing.inStock,
    inShoppingList: existing.inShoppingList,
  };
}

export function toSentenceCase(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function toNewReconciledItem(name: string, index: number): AiScanReconciledItem {
  const sentenceName = toSentenceCase(name);
  return {
    scanId: `new:${index}:${crypto.randomUUID()}`,
    name: sentenceName,
    isNew: true,
    matchedItemId: null,
    group: "mark_in_stock",
    draft: {
      name: sentenceName,
      aisle: null,
      inStock: true,
      quantity: 1,
      unit: "items",
      frequencyDays: 7,
      autoFrequency: true,
      notes: "",
    },
    inStock: false,
    inShoppingList: false,
  };
}

/**
 * Normalizes reconciliation matches into initial action groups while strictly enforcing 1:1 matching.
 * - First match to any existing pantry item wins; duplicate matches are silently dropped.
 * - Exact case-insensitive name collisions with existing pantry items are auto-matched (or dropped if already claimed).
 * - Grouping:
 *   - "mark_in_stock": new items, out-of-stock existing items, or existing items currently on the shopping list.
 *   - "ignore": existing items already in stock and not on the shopping list.
 */
export function buildScanReconciliation(
  foundItems: string[],
  matches: ReconciliationMatch[],
  existingItems: PantryItem[]
): AiScanResult {
  const existingByExactName = new Map<string, PantryItem>();
  const existingByLowerName = new Map<string, PantryItem>();

  for (const item of existingItems) {
    existingByExactName.set(item.name, item);
    existingByLowerName.set(item.name.trim().toLowerCase(), item);
  }

  const matchMap = new Map<string, string | null>();
  for (const match of matches) {
    const key = match.foundItem.trim().toLowerCase();
    if (!matchMap.has(key)) {
      matchMap.set(key, match.matchedPantryItem);
    }
  }

  const claimedExistingIds = new Set<string>();
  const seenNewNames = new Set<string>();
  const items: AiScanReconciledItem[] = [];

  for (let i = 0; i < foundItems.length; i++) {
    const foundName = foundItems[i]!.trim();
    if (!foundName) continue;
    const foundKey = foundName.toLowerCase();

    const suggestedMatchName = matchMap.get(foundKey) ?? null;

    let matchedExisting: PantryItem | undefined;
    if (suggestedMatchName) {
      matchedExisting =
        existingByExactName.get(suggestedMatchName) ??
        existingByLowerName.get(suggestedMatchName.trim().toLowerCase());
    }

    // Fallback: prevent case-insensitive collision with an existing pantry item
    if (!matchedExisting) {
      matchedExisting = existingByLowerName.get(foundKey);
    }

    if (matchedExisting) {
      if (claimedExistingIds.has(matchedExisting.id)) {
        // Enforce 1:1: first match wins, silently drop duplicate
        continue;
      }
      claimedExistingIds.add(matchedExisting.id);
      items.push(toExistingReconciledItem(matchedExisting));
      continue;
    }

    if (seenNewNames.has(foundKey)) {
      continue;
    }
    seenNewNames.add(foundKey);
    items.push(toNewReconciledItem(foundName, i));
  }

  return { items };
}

export interface MeteredAiScanParams {
  imageBuffer: Uint8Array;
  mimeType: string;
  existingItems: PantryItem[];
  useSubscription: ApiContext["useSubscription"];
  event?: H3Event;
}

/**
 * Metered AI Scan pipeline.
 * Consumes `image_recognition` quota once before invoking the vision and reconciliation models.
 * Rolls back quota via `usage.undo()` on downstream AI/unexpected errors,
 * but keeps quota consumed when the vision model succeeds with 0 detected items.
 */
export async function meteredAiScan({
  imageBuffer,
  mimeType,
  existingItems,
  useSubscription,
  event,
}: MeteredAiScanParams): Promise<AiScanResult> {
  const subscription = await useSubscription();
  const usage = await subscription.consumeQuota("image_recognition");

  if (!usage.success) {
    throw createError({
      statusCode: 429,
      statusMessage: "Usage quota exceeded",
    });
  }

  try {
    const foundItems = await extractItemsFromImage(imageBuffer, mimeType, event);
    if (foundItems.length === 0) {
      return { items: [] };
    }

    const matches = await reconcileFoundItems(foundItems, existingItems, event);
    return buildScanReconciliation(foundItems, matches, existingItems);
  } catch (err) {
    await usage.undo();
    throw err;
  }
}
