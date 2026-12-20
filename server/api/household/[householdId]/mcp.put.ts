import { createError, readBody } from "h3";
import { defineHouseholdApiHandler } from "../../../utils/apiHandler";

export default defineHouseholdApiHandler(async (event, { userId, householdId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const body = await readBody<{ mcpEnabled?: unknown }>(event);
  if (typeof body?.mcpEnabled !== "boolean") {
    throw createError({
      statusCode: 400,
      statusMessage: "mcpEnabled boolean is required",
    });
  }

  const household = await db.client.orm.public.Household.where({
    id: householdId,
  }).first();

  if (!household) {
    throw createError({
      statusCode: 404,
      statusMessage: "Household not found",
    });
  }

  if (household.ownerId !== userId) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only the household owner can change MCP settings",
    });
  }

  const nowIso = new Date().toISOString();
  await db.client.orm.public.Household.where({ id: householdId }).update({
    mcpEnabled: body.mcpEnabled,
    updatedAt: nowIso,
    updatedBy: userId,
  });

  return {
    success: true,
    data: {
      mcpEnabled: body.mcpEnabled,
    },
  };
});
