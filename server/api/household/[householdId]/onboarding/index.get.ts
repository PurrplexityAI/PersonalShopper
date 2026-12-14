import { createError } from "h3";
import { defineHouseholdApiHandler } from "../../../../utils/apiHandler";
import type { OnboardingCompletionDto, OnboardingScope } from "~~/shared/types";

function toIsoString(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as { toISOString?: () => string })?.toISOString === "function") {
    return (val as { toISOString: () => string }).toISOString();
  }
  return new Date().toISOString();
}

export default defineHouseholdApiHandler(async (_event, { userId, householdId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const [userRows, householdRows] = await Promise.all([
    db.client.orm.public.OnboardingCompletion.where({
      scope: "user",
      userId,
    }).all(),
    db.client.orm.public.OnboardingCompletion.where({
      scope: "household",
      householdId,
    }).all(),
  ]);

  const data: OnboardingCompletionDto[] = [
    ...userRows.map((row) => ({
      screenId: row.screenId,
      scope: "user" as OnboardingScope,
      completedAt: toIsoString(row.completedAt),
    })),
    ...householdRows.map((row) => ({
      screenId: row.screenId,
      scope: "household" as OnboardingScope,
      completedAt: toIsoString(row.completedAt),
    })),
  ];

  return {
    success: true,
    data,
  };
});
