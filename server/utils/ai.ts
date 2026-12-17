import { createError, type H3Event } from "h3";
import OpenAI from "openai";
import type { FeatureCode } from "~~/shared/types";

const DEFAULT_AI_RETRY_ATTEMPTS = 3;
const DEFAULT_AI_RETRY_BASE_DELAY_MS = 1000;
const DEFAULT_AI_RETRY_MAX_JITTER_MS = 500;

export interface AiRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxJitterMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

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
      ...(params.leg ? { leg: params.leg } : {}),
      model: params.model,
      usage: params.usage ?? null,
    })
  );
}

/**
 * Returns true if the error represents an upstream 503 Service Unavailable / model demand spike.
 */
export function isAiServiceUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }

  const record = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
    error?: { code?: unknown; status?: unknown } | Array<{ error?: { code?: unknown; status?: unknown } }>;
  };

  if (record.status === 503 || record.statusCode === 503 || record.code === 503) {
    return true;
  }

  if (Array.isArray(record.error)) {
    const first = record.error[0]?.error;
    if (first?.code === 503 || first?.status === "UNAVAILABLE") {
      return true;
    }
  } else if (record.error && typeof record.error === "object") {
    if (record.error.code === 503 || record.error.status === "UNAVAILABLE") {
      return true;
    }
  }

  if (typeof record.message === "string" && /^503\b/.test(record.message.trim())) {
    return true;
  }

  return false;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an AI provider call with bounded retries on upstream 503 responses.
 * Backs off at least `baseDelayMs` (1s) exponentially with random jitter, up to `maxAttempts` (3) total attempts.
 */
export async function withAiRetry<T>(
  operation: () => Promise<T>,
  options?: AiRetryOptions
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? DEFAULT_AI_RETRY_ATTEMPTS);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? DEFAULT_AI_RETRY_BASE_DELAY_MS);
  const maxJitterMs = Math.max(0, options?.maxJitterMs ?? DEFAULT_AI_RETRY_MAX_JITTER_MS);
  const sleep = options?.sleep ?? defaultSleep;
  const random = options?.random ?? Math.random;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (!isAiServiceUnavailableError(err) || attempt >= maxAttempts) {
        throw err;
      }

      const exponentialDelay = baseDelayMs * Math.pow(2, attempt - 1);
      const jitter = Math.floor(random() * maxJitterMs);
      await sleep(exponentialDelay + jitter);
    }
  }

  throw lastError;
}

/**
 * Creates an OpenAI-compatible client configured from Nuxt runtimeConfig.ai.
 * Disables the SDK's built-in sub-second retry loop so `withAiRetry` controls backoff.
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
    maxRetries: 0,
  });
}
