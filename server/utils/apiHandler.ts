import {
  createError,
  defineEventHandler,
  getRouterParam,
  setHeader,
  type EventHandlerRequest,
  type H3Event,
} from "h3";
import { resolveAuth } from "./auth";
import { createRequestDb, type AppDb } from "./db";
import { PrismaPantryRepository } from "./prismaRepository";
import type { PantryRepository } from "./repository";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ApiHandlerOptions {
  /** Allow unauthenticated requests (default: false -> 401 Unauthorized). */
  allowAnonymous?: boolean;
}

export interface ApiContext {
  userId: string | null;
  db: AppDb;
}

export interface HouseholdAppDb extends AppDb {
  readonly pantryRepository: PantryRepository;
}

export interface HouseholdApiContext {
  userId: string | null;
  householdId: string;
  db: HouseholdAppDb;
}

export type ApiEventHandler<T = unknown> = (
  event: H3Event<EventHandlerRequest>,
  context: ApiContext
) => T | Promise<T>;

export type HouseholdApiEventHandler<T = unknown> = (
  event: H3Event<EventHandlerRequest>,
  context: HouseholdApiContext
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
      if (event.node?.res?.setHeader) {
        setHeader(event, "WWW-Authenticate", "Bearer");
      }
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

/**
 * Wraps a household-scoped Nitro event handler on top of defineApiHandler.
 * Validates the :householdId route parameter, verifies the household exists
 * (returning 404 if not found), and provides a household-scoped pantryRepository.
 */
export function defineHouseholdApiHandler<T = unknown>(
  handler: HouseholdApiEventHandler<T>,
  options?: ApiHandlerOptions
) {
  return defineApiHandler(async (event, { userId, db }) => {
    const householdId = getRouterParam(event, "householdId");
    if (!householdId || !UUID_REGEX.test(householdId)) {
      throw createError({
        statusCode: 400,
        statusMessage: "Valid householdId is required",
      });
    }

    // Verify the household exists: querying pantry items for a non-existent household
    // returns 0 rows, which is indistinguishable from an empty pantry.
    const household = await db.client.orm.public.Household.where({
      id: householdId,
    }).first();
    if (!household) {
      throw createError({
        statusCode: 404,
        statusMessage: "Household not found",
      });
    }

    const pantryRepository = new PrismaPantryRepository(db.client, {
      householdId,
      userId,
    });

    return handler(event, {
      userId,
      householdId,
      db: {
        client: db.client,
        pantryRepository,
      },
    });
  }, options);
}
