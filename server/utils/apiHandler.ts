import {
  createError,
  defineEventHandler,
  getRouterParam,
  setHeader,
  type EventHandlerRequest,
  type H3Event,
} from "h3";
import type {
  ConsumeQuotaResult,
  FeatureCode,
  PlanType,
  SubscriptionQuota,
  SubscriptionRecord,
  SubscriptionWithQuota,
  UseSubscriptionOptions,
} from "~~/shared/types";
import { resolveAuth } from "./auth";
import { createRequestDb, type AppDb, type RequestDbContext } from "./db";
import { PrismaPantryRepository } from "./prismaRepository";
import type { PantryRepository } from "./repository";
import {
  calculateFeatureCost,
  createSubscriptionQuota,
  getUsageConfig,
  type UsageConfig,
} from "./usage";
import { isUuid } from "./uuid";

export interface ApiHandlerOptions {
  /** Allow unauthenticated requests (default: false -> 401 Unauthorized). */
  allowAnonymous?: boolean;
}

export interface ApiContext {
  userId: string | null;
  db: AppDb;
  useSubscription: (options?: UseSubscriptionOptions) => Promise<SubscriptionWithQuota>;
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
  event: H3Event | undefined,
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

async function getUsageTotals(
  db: AppDb,
  params: {
    billingUserId: string;
    householdId: string | null;
    plan: PlanType | null;
  }
): Promise<{ userUsed: number; globalFreeUsed: number }> {
  const plan = db.client.raw.sql`
    SELECT "userUsed", "globalFreeUsed"
    FROM public.get_feature_usage_totals(
      ${params.billingUserId},
      NULLIF(${params.householdId ?? ""}, '')::uuid,
      NULLIF(${params.plan ?? ""}, '')
    )
  `.returnsRow({
    userUsed: "pg/int8number@1",
    globalFreeUsed: "pg/int8number@1",
  }).build();

  const rows = await db.client.runtime().query(plan);
  const first = rows[0];
  return {
    userUsed: first ? Number(first.userUsed) : 0,
    globalFreeUsed: first ? Number(first.globalFreeUsed) : 0,
  };
}

async function executeConsumeFeatureQuota(
  db: AppDb,
  params: {
    billingUserId: string;
    householdId: string | null;
    feature: FeatureCode;
    cost: number;
    quantity: number;
    config: UsageConfig;
  }
): Promise<{ success: boolean; usageId?: string }> {
  const plan = db.client.raw.sql`
    SELECT "success", "usageId"
    FROM public.consume_feature_quota(
      ${params.billingUserId},
      NULLIF(${params.householdId ?? ""}, '')::uuid,
      ${params.feature},
      ${params.cost}::int4,
      ${params.config.freeTierMaxQuota}::int4,
      ${params.config.globalFreeMaxQuota}::int4,
      ${JSON.stringify(params.config.planQuotas)}::jsonb,
      ${params.quantity}::int4
    )
  `.returnsRow({
    success: "pg/bool@1",
    usageId: { codecId: "pg/uuid@1", nullable: true },
  }).build();

  const rows = await db.client.runtime().query(plan);
  const first = rows[0];
  if (!first || !first.success) {
    return { success: false };
  }
  return {
    success: true,
    usageId: first.usageId ?? undefined,
  };
}

async function executeUndoFeatureQuota(db: AppDb, usageId: string): Promise<void> {
  const plan = db.client.raw.sql`
    SELECT public.undo_feature_quota(${usageId}::uuid) AS "undone"
  `.returnsRow({
    undone: "pg/bool@1",
  }).build();

  await db.client.runtime().query(plan);
}

/**
 * Base request context shared by standard and household-scoped API handlers.
 * Subclasses override `getBillingUserId()` and `getHouseholdId()` to redirect
 * subscription and quota attribution (e.g. to a household owner).
 */
class BaseApiContext<TDb extends AppDb = AppDb> implements ApiContext {
  readonly userId: string | null;
  readonly db: TDb;
  protected readonly event: H3Event | undefined;
  private subscriptionPromise: Promise<SubscriptionRecord> | null = null;

  constructor(event: H3Event | undefined, userId: string | null, db: TDb) {
    this.event = event;
    this.userId = userId;
    this.db = db;
  }

  protected getBillingUserId(): string | null {
    return this.userId;
  }

  protected getHouseholdId(): string | null {
    return null;
  }

  private ensureSubscriptionRecord(billingUserId: string): Promise<SubscriptionRecord> {
    if (!this.subscriptionPromise) {
      this.subscriptionPromise = (async () => {
        const existing = await this.db.client.orm.public.Subscription.where({
          userId: billingUserId,
        }).first();
        if (existing) {
          return existing;
        }

        try {
          return await this.db.client.orm.public.Subscription.create({
            userId: billingUserId,
          });
        } catch (err) {
          if (isUniqueViolation(err)) {
            const retried = await this.db.client.orm.public.Subscription.where({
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

    return this.subscriptionPromise;
  }

  readonly useSubscription = async (
    options?: UseSubscriptionOptions
  ): Promise<SubscriptionWithQuota> => {
    const billingUserId = this.getBillingUserId();
    if (!this.userId || !billingUserId) {
      throw new Error("useSubscription requires an authenticated user");
    }

    const householdId = this.getHouseholdId();
    const record = await this.ensureSubscriptionRecord(billingUserId);

    let quota: SubscriptionQuota | null = null;
    if (options?.includeQuota) {
      const config = getUsageConfig(this.event);
      const totals = await getUsageTotals(this.db, {
        billingUserId,
        householdId,
        plan: record.plan,
      });
      quota = createSubscriptionQuota({
        plan: record.plan,
        userUsed: totals.userUsed,
        globalFreeUsed: totals.globalFreeUsed,
        config,
      });
    }

    const consumeQuota = async (
      feature: FeatureCode,
      quantity: number = 1
    ): Promise<ConsumeQuotaResult> => {
      const config = getUsageConfig(this.event);
      const { cost, quantity: normalizedQuantity } = calculateFeatureCost(
        config.features[feature].weight,
        quantity
      );
      const result = await executeConsumeFeatureQuota(this.db, {
        billingUserId,
        householdId,
        feature,
        cost,
        quantity: normalizedQuantity,
        config,
      });

      if (!result.success || !result.usageId) {
        return {
          success: false,
          undo: async () => {},
        };
      }

      const createdUsageId = result.usageId;
      let undone = false;
      return {
        success: true,
        usageId: createdUsageId,
        undo: async () => {
          if (undone) return;
          undone = true;
          await executeUndoFeatureQuota(this.db, createdUsageId);
        },
      };
    };

    return {
      ...record,
      quota,
      consumeQuota,
    };
  };
}

class HouseholdApiContextImpl extends BaseApiContext<HouseholdAppDb> implements HouseholdApiContext {
  readonly householdId: string;
  private readonly ownerId: string;

  constructor(
    event: H3Event | undefined,
    userId: string | null,
    householdId: string,
    ownerId: string,
    db: HouseholdAppDb
  ) {
    super(event, userId, db);
    this.householdId = householdId;
    this.ownerId = ownerId;
  }

  protected override getBillingUserId(): string {
    return this.ownerId;
  }

  protected override getHouseholdId(): string {
    return this.householdId;
  }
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
      handler(event, new BaseApiContext(event, userId, db))
    );
  });
}

export interface HouseholdExecutionContext extends HouseholdApiContext {
  mcpEnabled: boolean;
  ownerId: string;
}

/**
 * Opens an RLS-bound request DB for a verified user and household, checks
 * household visibility, and runs `fn` with a household-scoped PantryRepository
 * and subscription helper. Disposes the DB connection automatically.
 */
export async function withHouseholdContext<T>(
  params: { userId: string | null; householdId: string; event?: H3Event },
  fn: (context: HouseholdExecutionContext) => T | Promise<T>
): Promise<T> {
  const { userId, householdId, event } = params;
  if (!householdId || !isUuid(householdId)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Valid householdId is required",
    });
  }

  return withRequestDb(event, { userId }, async (db) => {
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

    const apiCtx = new HouseholdApiContextImpl(event, userId, householdId, household.ownerId, {
      client: db.client,
      pantryRepository,
    });

    const execCtx: HouseholdExecutionContext = {
      userId: apiCtx.userId,
      householdId: apiCtx.householdId,
      db: apiCtx.db,
      useSubscription: apiCtx.useSubscription,
      mcpEnabled: Boolean(household.mcpEnabled),
      ownerId: household.ownerId,
    };

    return fn(execCtx);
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
    const householdId = getRouterParam(event, "householdId") ?? "";

    return withHouseholdContext({ userId, householdId, event }, (context) =>
      handler(event, context)
    );
  });
}
