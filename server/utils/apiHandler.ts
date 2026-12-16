import {
  createError,
  defineEventHandler,
  getRouterParam,
  setHeader,
  type EventHandlerRequest,
  type H3Event,
} from "h3";
import type { SubscriptionRecord } from "~~/shared/types";
import { resolveAuth } from "./auth";
import { createRequestDb, type AppDb, type RequestDbContext } from "./db";
import { PrismaPantryRepository } from "./prismaRepository";
import type { PantryRepository } from "./repository";
import { isUuid } from "./uuid";

export interface ApiHandlerOptions {
  /** Allow unauthenticated requests (default: false -> 401 Unauthorized). */
  allowAnonymous?: boolean;
}

export interface ApiContext {
  userId: string | null;
  db: AppDb;
  useSubscription: () => Promise<SubscriptionRecord>;
}

export interface HouseholdAppDb extends AppDb {
  readonly pantryRepository: PantryRepository;
}

export interface HouseholdApiContext extends ApiContext {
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

async function resolveAuthorizedUser(
  event: H3Event,
  options?: ApiHandlerOptions
): Promise<string | null> {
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

  return userId;
}

async function withRequestDb<T>(
  event: H3Event,
  context: RequestDbContext,
  fn: (db: AppDb) => T | Promise<T>
): Promise<T> {
  const requestDb = createRequestDb(event, context);
  try {
    return await fn(requestDb.db);
  } finally {
    requestDb.dispose();
  }
}

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  if (code === "23505") return true;
  const cause = (err as { cause?: unknown }).cause;
  return isUniqueViolation(cause);
}

function createUseSubscription(
  callerUserId: string | null,
  billingUserId: string | null,
  db: AppDb
): () => Promise<SubscriptionRecord> {
  let pending: Promise<SubscriptionRecord> | null = null;

  return () => {
    if (!callerUserId || !billingUserId) {
      return Promise.reject(new Error("useSubscription requires an authenticated user"));
    }

    if (!pending) {
      pending = (async () => {
        const existing = await db.client.orm.public.Subscription.where({
          userId: billingUserId,
        }).first();
        if (existing) {
          return existing;
        }

        try {
          return await db.client.orm.public.Subscription.create({
            userId: billingUserId,
          });
        } catch (err) {
          if (isUniqueViolation(err)) {
            const retried = await db.client.orm.public.Subscription.where({
              userId: billingUserId,
            }).first();
            if (retried) {
              return retried;
            }
          }
          throw err;
        }
      })();
    }

    return pending;
  };
}

/**
 * Wraps a Nitro event handler with authentication enforcement and a lazy,
 * request-scoped AppDb container whose connection is cleaned up automatically.
 */
export function defineApiHandler<T = unknown>(
  handler: ApiEventHandler<T>,
  options?: ApiHandlerOptions
) {
  return defineEventHandler(async (event) => {
    const userId = await resolveAuthorizedUser(event, options);
    return withRequestDb(event, { userId }, (db) =>
      handler(event, {
        userId,
        db,
        useSubscription: createUseSubscription(userId, userId, db),
      })
    );
  });
}

/**
 * Wraps a household-scoped Nitro event handler with authentication, route
 * validation, and RLS-bound request DB setup. Validates :householdId, opens the
 * request DB scoped to the caller's userId, verifies household visibility
 * under RLS (returning 404 if not found or inaccessible), and injects a
 * household-scoped pantryRepository.
 */
export function defineHouseholdApiHandler<T = unknown>(
  handler: HouseholdApiEventHandler<T>,
  options?: ApiHandlerOptions
) {
  return defineEventHandler(async (event) => {
    const userId = await resolveAuthorizedUser(event, options);

    const householdId = getRouterParam(event, "householdId");
    if (!householdId || !isUuid(householdId)) {
      throw createError({
        statusCode: 400,
        statusMessage: "Valid householdId is required",
      });
    }

    return withRequestDb(event, { userId }, async (db) => {
      // Verify the household is visible to this caller (RLS filters out non-member rows).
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
        useSubscription: createUseSubscription(userId, household.ownerId, db),
      });
    });
  });
}
