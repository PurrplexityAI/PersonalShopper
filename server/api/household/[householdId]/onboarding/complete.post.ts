import { createError, readBody } from "h3";
import { defineHouseholdApiHandler } from "../../../../utils/apiHandler";
import type {
  CompleteOnboardingRequestDto,
  OnboardingCompletionDto,
  OnboardingScope,
} from "~~/shared/types";

function toIsoString(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as { toISOString?: () => string })?.toISOString === "function") {
    return (val as { toISOString: () => string }).toISOString();
  }
  return new Date().toISOString();
}

export default defineHouseholdApiHandler(async (event, { userId, householdId, db }) => {
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
    });
  }

  const body = await readBody<Partial<CompleteOnboardingRequestDto>>(event).catch((): null => null);
  const screenId = typeof body?.screenId === "string" ? body.screenId.trim() : "";
  const scope = body?.scope;

  if (!screenId || screenId.length > 100) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid screenId",
    });
  }

  if (scope !== "user" && scope !== "household") {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid scope: must be 'user' or 'household'",
    });
  }

  const existing =
    scope === "user"
      ? await db.client.orm.public.OnboardingCompletion.where({
          scope: "user",
          userId,
          screenId,
        }).first()
      : await db.client.orm.public.OnboardingCompletion.where({
          scope: "household",
          householdId,
          screenId,
        }).first();

  if (existing) {
    const dto: OnboardingCompletionDto = {
      screenId: existing.screenId,
      scope: existing.scope as OnboardingScope,
      completedAt: toIsoString(existing.completedAt),
    };
    return {
      success: true,
      data: dto,
    };
  }

  const created = await db.client.orm.public.OnboardingCompletion.create({
    id: crypto.randomUUID(),
    scope,
    userId: scope === "user" ? userId : null,
    householdId: scope === "household" ? householdId : null,
    screenId,
    createdBy: userId,
  });

  const dto: OnboardingCompletionDto = {
    screenId: created.screenId,
    scope: created.scope as OnboardingScope,
    completedAt: toIsoString(created.completedAt),
  };

  return {
    success: true,
    data: dto,
  };
});
