import type { DbClient } from "./prismaClient";

export type DbOrmClient = Pick<DbClient, "orm">;

function toTimestampMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

/**
 * Offboards a user from their current (or specified) household.
 * - If the user is a guest, deletes only their membership row.
 * - If the user is the owner and other members exist, transfers ownership to
 *   the next oldest member BEFORE deleting the leaving owner's membership row.
 * - If the user is the owner and no other members exist, deletes their
 *   membership row and then deletes the household (cascading pantry & invites).
 */
export async function offboardUserFromHousehold(
  db: DbOrmClient,
  userId: string,
  householdId?: string
): Promise<void> {
  const membership = householdId
    ? await db.orm.public.HouseholdMember.where({
        householdId,
        userId,
      }).first()
    : await db.orm.public.HouseholdMember.where({ userId }).first();

  if (!membership) {
    return;
  }

  const targetHouseholdId = membership.householdId;
  const household = await db.orm.public.Household.where({
    id: targetHouseholdId,
  }).first();

  if (!household) {
    await db.orm.public.HouseholdMember.where({ id: membership.id }).delete();
    return;
  }

  if (household.ownerId !== userId) {
    await db.orm.public.HouseholdMember.where({ id: membership.id }).delete();
    return;
  }

  const members = await db.orm.public.HouseholdMember.where({
    householdId: targetHouseholdId,
  }).all();

  const otherMembers = members
    .filter((m) => m.userId !== userId)
    .sort((a, b) => {
      const diff = toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });

  if (otherMembers.length > 0) {
    const nextOwner = otherMembers[0]!;
    const nowIso = new Date().toISOString();
    await db.orm.public.HouseholdInvite.where({
      householdId: targetHouseholdId,
    }).update({
      ownerId: nextOwner.userId,
      updatedAt: nowIso,
      updatedBy: userId,
    });
    await db.orm.public.HouseholdMember.where({
      householdId: targetHouseholdId,
    }).update({
      ownerId: nextOwner.userId,
      updatedAt: nowIso,
      updatedBy: userId,
    });
    await db.orm.public.Household.where({ id: targetHouseholdId }).update({
      ownerId: nextOwner.userId,
      updatedAt: nowIso,
      updatedBy: userId,
    });
    await db.orm.public.HouseholdMember.where({ id: membership.id }).delete();
    return;
  }

  await db.orm.public.HouseholdMember.where({ id: membership.id }).delete();
  await db.orm.public.Household.where({ id: targetHouseholdId }).delete();
}
