import { createError, getRouterParam } from "h3";
import { defineApiHandler } from "../../../utils/apiHandler";
import { isUuid } from "../../../utils/uuid";
import type { InviteValidationDto } from "~~/shared/types";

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
    const res: InviteValidationDto = { status: "not_found" };
    return { success: true, data: res };
  }

  const invite = await db.client.orm.public.HouseholdInvite.where({ id }).first();
  if (!invite) {
    const res: InviteValidationDto = { status: "not_found" };
    return { success: true, data: res };
  }

  if (toTimestampMs(invite.expiresAt) <= Date.now()) {
    const res: InviteValidationDto = { status: "expired" };
    return { success: true, data: res };
  }

  const memberships = await db.client.orm.public.HouseholdMember.where({ userId }).all();
  if (memberships.some((m) => m.householdId === invite.householdId)) {
    const res: InviteValidationDto = {
      status: "already_member",
      householdName: invite.householdName,
    };
    return { success: true, data: res };
  }

  const currentMembership = memberships[0];
  let needsConfirmation = false;
  let hasOtherMembers = false;

  if (currentMembership) {
    const currentHouseholdId = currentMembership.householdId;
    const firstPantryItem = await db.client.orm.public.PantryItem.where({
      householdId: currentHouseholdId,
    }).first();

    needsConfirmation = Boolean(firstPantryItem);

    if (needsConfirmation) {
      const currentHousehold = await db.client.orm.public.Household.where({
        id: currentHouseholdId,
      }).first();

      if (currentHousehold && currentHousehold.ownerId !== userId) {
        // Guests always share the household with at least the owner.
        hasOtherMembers = true;
      } else if (currentHousehold) {
        const members = await db.client.orm.public.HouseholdMember.where({
          householdId: currentHouseholdId,
        }).all();
        hasOtherMembers = members.length > 1;
      }
    }
  }

  const res: InviteValidationDto = {
    status: "valid",
    inviteId: invite.id,
    householdId: invite.householdId,
    householdName: invite.householdName,
    needsConfirmation,
    hasOtherMembers,
  };

  return {
    success: true,
    data: res,
  };
});
