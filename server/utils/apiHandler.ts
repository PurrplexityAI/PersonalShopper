import {
  createError,
  defineEventHandler,
  type EventHandlerRequest,
  type H3Event,
} from "h3";
import { resolveAuth } from "./auth";
import { createRequestDb, type AppDb } from "./db";

export interface ApiHandlerOptions {
  /** Allow unauthenticated requests (default: false -> 401 Unauthorized). */
  allowAnonymous?: boolean;
}

export interface ApiContext {
  userId: string | null;
  db: AppDb;
}

export type ApiEventHandler<T = unknown> = (
  event: H3Event<EventHandlerRequest>,
  context: ApiContext
) => T | Promise<T>;

/**
 * Wraps a Nitro event handler with authentication enforcement and a lazy,
 * request-scoped AppDb container whose connection is cleaned up automatically.
 */
export function defineApiHandler<T = unknown>(
  handler: ApiEventHandler<T>,
  options?: ApiHandlerOptions
) {
  return defineEventHandler(async (event) => {
    const { userId } = await resolveAuth(event);

    if (!userId && !options?.allowAnonymous) {
      throw createError({
        statusCode: 401,
        statusMessage: "Unauthorized",
      });
    }

    const requestDb = createRequestDb(event);
    try {
      return await handler(event, {
        userId,
        db: requestDb.db,
      });
    } finally {
      requestDb.dispose();
    }
  });
}
