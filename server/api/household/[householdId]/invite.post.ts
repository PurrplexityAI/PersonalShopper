import { createError } from "h3";
import { defineHouseholdApiHandler } from "../../../utils/apiHandler";
import type { HouseholdInviteDto } from "~~/shared/types";

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

function toIsoString(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export default defineHouseholdApiHandler(async (_event, { userId, householdId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const household = await db.client.orm.public.Household.where({
    id: householdId,
  }).first();

  if (!household || household.ownerId !== userId) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only the household owner can share this household",
    });
  }

  const nowMs = Date.now();
  const existingInvites = await db.client.orm.public.HouseholdInvite.where({
    householdId,
  }).all();

  const activeInvite = existingInvites
    .filter((inv) => {
      const expiresMs = Date.parse(toIsoString(inv.expiresAt));
      return !Number.isNaN(expiresMs) && expiresMs > nowMs;
    })
    .sort((a, b) => Date.parse(toIsoString(b.expiresAt)) - Date.parse(toIsoString(a.expiresAt)))[0];

  if (activeInvite) {
    const dto: HouseholdInviteDto = {
      id: activeInvite.id,
      householdId: activeInvite.householdId,
      householdName: activeInvite.householdName,
      expiresAt: toIsoString(activeInvite.expiresAt),
    };
    return {
      success: true,
      data: dto,
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + INVITE_TTL_MS).toISOString();
  const inviteId = crypto.randomUUID();

  await db.client.orm.public.HouseholdInvite.create({
    id: inviteId,
    householdId,
    householdName: household.name,
    ownerId: userId,
    expiresAt: expiresAtIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: userId,
    updatedBy: userId,
  });

  const dto: HouseholdInviteDto = {
    id: inviteId,
    householdId,
    householdName: household.name,
    expiresAt: expiresAtIso,
  };

  return {
    success: true,
    data: dto,
  };
});
