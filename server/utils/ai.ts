import { createError, type H3Event } from "h3";
import OpenAI from "openai";
import type { FeatureCode } from "~~/shared/types";

/**
 * Returns true when AI usage metadata logging is enabled via runtimeConfig.ai.logUsage (NUXT_AI_LOG_USAGE).
 */
export function isAiUsageLoggingEnabled(event?: H3Event): boolean {
  const { ai } = useRuntimeConfig(event);
  return ai?.logUsage === true || String(ai?.logUsage).toLowerCase() === "true";
}

/**
 * Logs AI token/usage metadata to the console when gated logging is enabled.
 */
export function logAiUsage(
  params: {
    feature: FeatureCode;
    leg?: string;
    model: string;
    usage?: unknown;
  },
  event?: H3Event
): void {
  if (!isAiUsageLoggingEnabled(event)) {
    return;
  }

  console.info(
    "[AI Usage]",
    JSON.stringify({
      feature: params.feature,
      leg: params.leg,
      model: params.model,
      usage: params.usage ?? null,
    })
  );
}

/**
 * Creates an OpenAI-compatible client configured from Nuxt runtimeConfig.ai.
 */
export function createAiClient(event?: H3Event): OpenAI {
  const { ai } = useRuntimeConfig(event);
  const apiKey = typeof ai?.apiKey === "string" ? ai.apiKey.trim() : "";
  const baseURL = typeof ai?.apiUrl === "string" ? ai.apiUrl.trim() : "";

  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "AI API key is not configured",
    });
  }

  return new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });
}
