import { createError, readBody } from "h3";
import { defineHouseholdApiHandler } from "~~/server/utils/apiHandler";
import { meteredAutoCompletePantryItems } from "~~/server/utils/autoComplete";

export default defineHouseholdApiHandler(async (event, { useSubscription }) => {
  const body = await readBody<{ items?: unknown }>(event);
  const rawItems = Array.isArray(body?.items) ? body.items : [];
  const items = rawItems
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (items.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: "items must be a non-empty array of item names",
    });
  }

  const results = await meteredAutoCompletePantryItems({
    itemNames: items,
    useSubscription,
    event,
  });

  return {
    success: true,
    data: {
      items: results,
    },
  };
});
