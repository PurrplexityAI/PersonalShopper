import { createError } from "h3";
import { defineApiHandler } from "../../utils/apiHandler";
import { getAuthUserInfo } from "../../utils/auth";
import type { HouseholdSummary } from "~~/shared/types";

export default defineApiHandler(async (event, { userId, db }) => {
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
    const householdId = memberships[0]!.householdId;
    const household = await db.client.orm.public.Household.where({
      id: householdId,
    }).first();

    if (!household) {
      throw createError({
        statusCode: 404,
        statusMessage: "Household not found",
      });
    }

    const isOwner = household.ownerId === userId;
    let hasOtherMembers = !isOwner;
    if (isOwner) {
      const members = await db.client.orm.public.HouseholdMember.where({
        householdId,
      }).all();
      hasOtherMembers = members.length > 1;
    }

    const summary: HouseholdSummary = {
      householdId,
      name: household.name,
      ownerId: household.ownerId,
      isOwner,
      hasOtherMembers,
      mcpEnabled: Boolean(household.mcpEnabled),
    };

    return {
      success: true,
      data: summary,
    };
  }

  const userInfo = await getAuthUserInfo(event, userId);
  const fullName = typeof userInfo?.name === "string" ? userInfo.name.trim() : "";
  const householdName = fullName ? `${fullName}'s household` : "My Household";

  const householdId = crypto.randomUUID();
  const memberId = crypto.randomUUID();

  await db.client.transaction(async (tx) => {
    await tx.orm.public.Household.create({
      id: householdId,
      name: householdName,
      ownerId: userId,
      createdBy: userId,
      updatedBy: userId,
    });
    await tx.orm.public.HouseholdMember.create({
      id: memberId,
      householdId,
      userId,
      ownerId: userId,
      createdBy: userId,
      updatedBy: userId,
    });
  });

  const summary: HouseholdSummary = {
    householdId,
    name: householdName,
    ownerId: userId,
    isOwner: true,
    hasOtherMembers: false,
    mcpEnabled: false,
  };

  return {
    success: true,
    data: summary,
  };
});
