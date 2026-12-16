import { createError, type H3Event } from "h3";
import OpenAI from "openai";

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
