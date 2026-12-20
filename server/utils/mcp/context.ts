import { createError } from "h3";
import { z } from "zod";
import { mcpRefusal } from "@nuxtjs/mcp-toolkit/server";
import { UK_SUPERMARKET_AISLES } from "~~/shared/aisles";
import type { SubscriptionWithQuota } from "~~/shared/types";
import { createRequestDb } from "../db";
import { withHouseholdContext } from "../apiHandler";
import type { PantryRepository } from "../repository";

export interface McpToolExecutionContext {
  pantryRepository: PantryRepository;
  useSubscription: () => Promise<SubscriptionWithQuota>;
}

export const pantryItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  aisle: z.string().nullable(),
  inStock: z.boolean(),
  quantity: z.number(),
  unit: z.string(),
  frequencyDays: z.number(),
  frequencyLabel: z.string(),
  autoFrequency: z.boolean(),
  lastSuggestedAt: z.string().nullable(),
  lastPurchasedAt: z.string().nullable(),
  nextDueDate: z.string().nullable(),
  inShoppingList: z.boolean(),
  shoppingListQuantity: z.number(),
  notes: z.string().optional(),
});

export const suggestionSchema = z.object({
  item: pantryItemSchema,
  reason: z.string(),
  urgency: z.enum(["critical", "high", "medium", "low"]),
  daysRemaining: z.number(),
});

export const anomalyHandlingSchema = z
  .enum(["adjust_frequency", "keep_frequency"])
  .optional();

export const aisleEnumSchema = z.enum(UK_SUPERMARKET_AISLES as [string, ...string[]]);

async function resolveUserHousehold(userId: string): Promise<{
  householdId: string;
  mcpEnabled: boolean;
}> {
  const requestDb = createRequestDb(undefined, { userId });
  try {
    const memberships = await requestDb.db.client.orm.public.HouseholdMember.where({
      userId,
    }).all();

    if (memberships.length === 0) {
      throw mcpRefusal({
        status: 403,
        code: "MCP_NO_HOUSEHOLD",
        message: "No household found for this account.",
      });
    }

    if (memberships.length > 1) {
      throw mcpRefusal({
        status: 403,
        code: "MCP_MULTIPLE_HOUSEHOLDS",
        message: "Multiple households per user is not yet supported.",
      });
    }

    const householdId = memberships[0]!.householdId;
    const household = await requestDb.db.client.orm.public.Household.where({
      id: householdId,
    }).first();

    if (!household) {
      throw mcpRefusal({
        status: 403,
        code: "MCP_FORBIDDEN",
        message: "Access to this household is forbidden.",
      });
    }

    return {
      householdId,
      mcpEnabled: Boolean(household.mcpEnabled),
    };
  } finally {
    requestDb.dispose();
  }
}

/**
 * Authorizes an MCP caller (`sub`): verifies the user belongs to a household
 * AND that `household.mcpEnabled` is true. Throws a 403 `mcpRefusal` otherwise.
 */
export async function authorizeUserMcpAccess(sub: string | undefined): Promise<boolean> {
  if (!sub) {
    throw mcpRefusal({
      status: 403,
      code: "MCP_FORBIDDEN",
      message: "Access to Personal Shopper MCP is forbidden.",
    });
  }

  const { mcpEnabled } = await resolveUserHousehold(sub);
  if (!mcpEnabled) {
    throw mcpRefusal({
      status: 403,
      code: "MCP_DISABLED",
      message: "AI agent (MCP) access is disabled for this household.",
    });
  }

  return true;
}

/**
 * Runs an MCP tool callback inside the authenticated caller's household RLS context,
 * verifying `mcpEnabled` on every invocation.
 */
export async function runWithUserHousehold<T>(
  event: { context?: { oauth?: { sub?: string } } },
  fn: (ctx: McpToolExecutionContext) => Promise<T>
): Promise<T> {
  const sub = event.context?.oauth?.sub;
  if (!sub) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized" });
  }

  const { householdId, mcpEnabled } = await resolveUserHousehold(sub);
  if (!mcpEnabled) {
    throw createError({
      statusCode: 403,
      statusMessage: "AI agent (MCP) access is disabled for this household.",
    });
  }

  return withHouseholdContext({ userId: sub, householdId }, async (ctx) => {
    if (!ctx.mcpEnabled) {
      throw createError({
        statusCode: 403,
        statusMessage: "AI agent (MCP) access is disabled for this household.",
      });
    }
    return fn({
      pantryRepository: ctx.db.pantryRepository,
      useSubscription: ctx.useSubscription,
    });
  });
}
