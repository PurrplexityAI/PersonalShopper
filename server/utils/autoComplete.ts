import { createError, type H3Event } from "h3";
import { useStorage } from "nitropack/runtime";
import type { AutoCompletePantryItemResult } from "~~/shared/types";
import { UK_SUPERMARKET_AISLES } from "~~/shared/aisles";
import { CADENCE_OPTIONS } from "~~/app/utils/cadence";
import type { ApiContext } from "./apiHandler";
import { createAiClient, logAiUsage, withAiRetry } from "./ai";
import { getFeatureModel } from "./usage";

const ALLOWED_AISLES = new Set<string>(UK_SUPERMARKET_AISLES);
const ALLOWED_CADENCE_DAYS = new Set<number>(CADENCE_OPTIONS.map((opt) => opt.days));

const AUTO_COMPLETE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      description: "1:1 auto-completion results for each requested item name.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: {
            type: "string",
            description: "Exact item name from the input.",
          },
          aisle: {
            type: ["string", "null"],
            description: "Exact aisle name from the allowed list, or null if no aisle matches.",
          },
          frequencyDays: {
            type: ["integer", "null"],
            description: "Standard cadence in days from the allowed list, or null if no aisle matches.",
          },
        },
        required: ["name", "aisle", "frequencyDays"],
      },
    },
  },
  required: ["items"],
} as const;

async function loadAutoCompletePromptTemplate(): Promise<string> {
  try {
    const raw = await useStorage("assets:server").getItem<string>("prompts:auto-complete.md");
    if (typeof raw === "string" && raw.length > 0) {
      return raw;
    }
  } catch {
    // Nitro storage may not be initialized in standalone unit test environments
  }

  const { readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  return readFile(resolve(process.cwd(), "server/assets/prompts/auto-complete.md"), "utf-8");
}

export async function buildAutoCompleteSystemPrompt(): Promise<string> {
  const template = await loadAutoCompletePromptTemplate();
  const aisleList = UK_SUPERMARKET_AISLES.map((aisle) => `- ${aisle}`).join("\n");
  const cadenceList = CADENCE_OPTIONS.map((opt) => `- ${opt.days} (${opt.label})`).join("\n");

  return template
    .replace("{{AISLES}}", aisleList)
    .replace("{{CADENCES}}", cadenceList);
}

function normalizeAutoCompleteEntry(entry: unknown): AutoCompletePantryItemResult | null {
  if (!entry || typeof entry !== "object") return null;
  const record = entry as { name?: unknown; aisle?: unknown; frequencyDays?: unknown };
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (!name) return null;

  const rawAisle = typeof record.aisle === "string" ? record.aisle.trim() : "";
  if (!rawAisle || !ALLOWED_AISLES.has(rawAisle)) {
    return { name, aisle: null, frequencyDays: null };
  }

  const rawFrequency =
    typeof record.frequencyDays === "number"
      ? record.frequencyDays
      : typeof record.frequencyDays === "string" && record.frequencyDays.trim() !== ""
        ? Number(record.frequencyDays)
        : NaN;

  const frequencyDays =
    Number.isInteger(rawFrequency) && ALLOWED_CADENCE_DAYS.has(rawFrequency)
      ? rawFrequency
      : null;

  return {
    name,
    aisle: rawAisle,
    frequencyDays,
  };
}

/**
 * Validates and normalizes the raw structured LLM batch payload against allowed aisles and cadences.
 * When `requestedNames` is provided, aligns results 1:1 in requested order.
 */
export function parseAutoCompleteResponse(
  rawContent: string,
  requestedNames?: string[]
): AutoCompletePantryItemResult[] {
  const parsed = JSON.parse(rawContent) as { items?: unknown };
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

  const normalized: AutoCompletePantryItemResult[] = [];
  for (const entry of rawItems) {
    const item = normalizeAutoCompleteEntry(entry);
    if (item) {
      normalized.push(item);
    }
  }

  if (!requestedNames) {
    return normalized;
  }

  const byLowerName = new Map<string, AutoCompletePantryItemResult>();
  for (const item of normalized) {
    const key = item.name.toLowerCase();
    if (!byLowerName.has(key)) {
      byLowerName.set(key, item);
    }
  }

  return requestedNames.map((requestedName) => {
    const match = byLowerName.get(requestedName.toLowerCase());
    return match
      ? { name: requestedName, aisle: match.aisle, frequencyDays: match.frequencyDays }
      : { name: requestedName, aisle: null, frequencyDays: null };
  });
}

function normalizeRequestedItemNames(itemNames: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of itemNames) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

/**
 * Calls the configured LLM to batch auto-complete aisle and standard purchase cadence for pantry items.
 * Separated from HTTP endpoint handling so server code can invoke it directly.
 */
export async function autoCompletePantryItems(
  itemNames: string[],
  event?: H3Event
): Promise<AutoCompletePantryItemResult[]> {
  const normalizedNames = normalizeRequestedItemNames(itemNames);
  if (normalizedNames.length === 0) {
    return [];
  }

  const client = createAiClient(event);
  const model = getFeatureModel("auto_completion", event);
  const systemPrompt = await buildAutoCompleteSystemPrompt();
  const userPayload = JSON.stringify({ items: normalizedNames });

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
          name: "pantry_auto_complete_batch",
          strict: true,
          schema: AUTO_COMPLETE_SCHEMA,
        },
      },
    })
  );

  logAiUsage(
    {
      feature: "auto_completion",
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

  return parseAutoCompleteResponse(content, normalizedNames);
}

export interface MeteredAutoCompleteBatchParams {
  itemNames: string[];
  useSubscription: ApiContext["useSubscription"];
  event?: H3Event;
}

/**
 * Metered wrapper around `autoCompletePantryItems`.
 * Consumes `auto_completion` quota scaled by item count before invoking the LLM and rolls back on failure.
 */
export async function meteredAutoCompletePantryItems({
  itemNames,
  useSubscription,
  event,
}: MeteredAutoCompleteBatchParams): Promise<AutoCompletePantryItemResult[]> {
  const normalizedNames = normalizeRequestedItemNames(itemNames);
  if (normalizedNames.length === 0) {
    return [];
  }

  const subscription = await useSubscription();
  const usage = await subscription.consumeQuota("auto_completion", normalizedNames.length);

  if (!usage.success) {
    throw createError({
      statusCode: 429,
      statusMessage: "Usage quota exceeded",
    });
  }

  try {
    return await autoCompletePantryItems(normalizedNames, event);
  } catch (err) {
    await usage.undo();
    throw err;
  }
}

export interface MeteredAutoCompleteParams {
  itemName: string;
  useSubscription: ApiContext["useSubscription"];
  event?: H3Event;
}

/**
 * Single-item convenience wrapper around `meteredAutoCompletePantryItems`.
 */
export async function meteredAutoCompletePantryItem({
  itemName,
  useSubscription,
  event,
}: MeteredAutoCompleteParams): Promise<AutoCompletePantryItemResult> {
  const trimmed = itemName.trim();
  if (!trimmed) {
    return { name: "", aisle: null, frequencyDays: null };
  }

  const results = await meteredAutoCompletePantryItems({
    itemNames: [trimmed],
    useSubscription,
    event,
  });

  return results[0] ?? { name: trimmed, aisle: null, frequencyDays: null };
}
