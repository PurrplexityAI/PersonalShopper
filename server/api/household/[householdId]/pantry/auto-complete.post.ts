import { createError, readBody } from "h3";
import { defineHouseholdApiHandler } from "~~/server/utils/apiHandler";
import { meteredAutoCompletePantryItem } from "~~/server/utils/autoComplete";

export default defineHouseholdApiHandler(async (event, { useSubscription }) => {
  const body = await readBody<{ name?: unknown }>(event);
  const name = typeof body?.name === "string" ? body.name.trim() : "";

  if (!name) {
    throw createError({
      statusCode: 400,
      statusMessage: "name is required",
    });
  }

  const data = await meteredAutoCompletePantryItem({
    itemName: name,
    useSubscription,
    event,
  });

  return {
    success: true,
    data,
  };
});
