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
    aisle: {
      type: ["string", "null"],
      description: "Exact aisle name from the allowed list, or null if no aisle matches.",
    },
    frequencyDays: {
      type: ["integer", "null"],
      description: "Standard cadence in days from the allowed list, or null if no aisle matches.",
    },
  },
  required: ["aisle", "frequencyDays"],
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

/**
 * Validates and normalizes the raw structured LLM payload against allowed aisles and cadences.
 * If no valid aisle is matched, returns `{ aisle: null, frequencyDays: null }`.
 */
export function parseAutoCompleteResponse(rawContent: string): AutoCompletePantryItemResult {
  const parsed = JSON.parse(rawContent) as {
    aisle?: unknown;
    frequencyDays?: unknown;
  };

  const rawAisle = typeof parsed?.aisle === "string" ? parsed.aisle.trim() : "";
  if (!rawAisle || !ALLOWED_AISLES.has(rawAisle)) {
    return { aisle: null, frequencyDays: null };
  }

  const rawFrequency =
    typeof parsed?.frequencyDays === "number"
      ? parsed.frequencyDays
      : typeof parsed?.frequencyDays === "string" && parsed.frequencyDays.trim() !== ""
        ? Number(parsed.frequencyDays)
        : NaN;

  const frequencyDays = Number.isInteger(rawFrequency) && ALLOWED_CADENCE_DAYS.has(rawFrequency)
    ? rawFrequency
    : null;

  return {
    aisle: rawAisle,
    frequencyDays,
  };
}

/**
 * Calls the configured LLM to auto-complete aisle and standard purchase cadence for a pantry item.
 * Separated from HTTP endpoint handling so server code can invoke it directly.
 */
export async function autoCompletePantryItem(
  itemName: string,
  event?: H3Event
): Promise<AutoCompletePantryItemResult> {
  const trimmedName = itemName.trim();
  if (!trimmedName) {
    return { aisle: null, frequencyDays: null };
  }

  const client = createAiClient(event);
  const model = getFeatureModel("auto_completion", event);
  const systemPrompt = await buildAutoCompleteSystemPrompt();

  const completion = await withAiRetry(() =>
    client.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: trimmedName },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "pantry_auto_complete",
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

  return parseAutoCompleteResponse(content);
}

export interface MeteredAutoCompleteParams {
  itemName: string;
  useSubscription: ApiContext["useSubscription"];
  event?: H3Event;
}

/**
 * Metered wrapper around `autoCompletePantryItem`.
 * Consumes `auto_completion` quota before invoking the LLM and rolls back on failure.
 */
export async function meteredAutoCompletePantryItem({
  itemName,
  useSubscription,
  event,
}: MeteredAutoCompleteParams): Promise<AutoCompletePantryItemResult> {
  const subscription = await useSubscription();
  const usage = await subscription.consumeQuota("auto_completion");

  if (!usage.success) {
    throw createError({
      statusCode: 429,
      statusMessage: "Usage quota exceeded",
    });
  }

  try {
    return await autoCompletePantryItem(itemName, event);
  } catch (err) {
    await usage.undo();
    throw err;
  }
}
