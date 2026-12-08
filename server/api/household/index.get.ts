import { createError } from "h3";
import { defineApiHandler } from "../../utils/apiHandler";

export default defineApiHandler(async (_event, { userId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const memberships = await db.client.orm.public.HouseholdMember.where({ userId }).all();

  if (memberships.length > 1) {
    // Reserved for future multi-household selection support
    throw createError({
      statusCode: 501,
      statusMessage: "Multiple households per user is not yet supported",
    });
  }

  if (memberships.length === 1) {
    return {
      success: true,
      data: {
        householdId: memberships[0].householdId,
      },
    };
  }

  const householdId = crypto.randomUUID();
  const memberId = crypto.randomUUID();

  await db.client.transaction(async (tx) => {
    await tx.orm.public.Household.create({
      id: householdId,
      name: "My Household",
      createdBy: userId,
      updatedBy: userId,
    });
    await tx.orm.public.HouseholdMember.create({
      id: memberId,
      householdId,
      userId,
      createdBy: userId,
      updatedBy: userId,
    });
  });

  return {
    success: true,
    data: {
      householdId,
    },
  };
});
