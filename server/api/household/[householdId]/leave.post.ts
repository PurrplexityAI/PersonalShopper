import { createError } from "h3";
import { defineHouseholdApiHandler } from "../../../utils/apiHandler";
import { offboardUserFromHousehold } from "../../../utils/householdLifecycle";

export default defineHouseholdApiHandler(async (_event, { userId, householdId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  await db.client.transaction(async (tx) => {
    await offboardUserFromHousehold(tx, userId, householdId);
  });

  return {
    success: true,
  };
});
