import { createError, getRouterParam } from "h3";
import { defineApiHandler } from "../../../utils/apiHandler";
import { offboardUserFromHousehold } from "../../../utils/householdLifecycle";
import { isUuid } from "../../../utils/uuid";

function toTimestampMs(val: unknown): number {
  if (val instanceof Date) return val.getTime();
  if (typeof val === "string") {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

export default defineApiHandler(async (event, { userId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const id = getRouterParam(event, "id");
  if (!id || !isUuid(id)) {
    throw createError({
      statusCode: 404,
      statusMessage: "Invite not found",
    });
  }

  const invite = await db.client.orm.public.HouseholdInvite.where({ id }).first();
  if (!invite) {
    throw createError({
      statusCode: 404,
      statusMessage: "Invite not found",
    });
  }

  if (toTimestampMs(invite.expiresAt) <= Date.now()) {
    throw createError({
      statusCode: 410,
      statusMessage: "This invite has expired",
    });
  }

  const memberships = await db.client.orm.public.HouseholdMember.where({ userId }).all();
  if (memberships.some((m) => m.householdId === invite.householdId)) {
    throw createError({
      statusCode: 409,
      statusMessage: "You are already a member of this household",
    });
  }

  const nowIso = new Date().toISOString();
  await db.client.transaction(async (tx) => {
    await offboardUserFromHousehold(tx, userId);

    await tx.orm.public.HouseholdMember.create({
      id: crypto.randomUUID(),
      householdId: invite.householdId,
      userId,
      ownerId: invite.ownerId,
      inviteId: invite.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: userId,
      updatedBy: userId,
    });
  });

  return {
    success: true,
    data: {
      householdId: invite.householdId,
    },
  };
});
