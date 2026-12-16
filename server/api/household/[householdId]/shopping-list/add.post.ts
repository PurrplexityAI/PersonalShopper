import { meteredAutoCompletePantryItem } from "~~/server/utils/autoComplete";

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: unknown; status?: unknown };
  return e.statusCode === 429 || e.status === 429;
}

export default defineHouseholdApiHandler(async (event, { db, useSubscription }) => {
  const body = await readBody(event);
  const { nameOrId, quantity, aisle, frequencyDays, unit, autoAisle, autoCadence } = body;
  if (!nameOrId || typeof nameOrId !== "string") {
    throw createError({ statusCode: 400, statusMessage: "nameOrId is required" });
  }

  let resolvedAisle: string | null | undefined = aisle;
  let resolvedFrequencyDays: number = Number(frequencyDays) || 7;

  const wantsAutoAisle = autoAisle === true;
  const wantsAutoCadence = autoCadence === true;

  if (wantsAutoAisle || wantsAutoCadence) {
    const existing =
      (await db.pantryRepository.getById(nameOrId)) ||
      (await db.pantryRepository.findByName(nameOrId));

    if (!existing) {
      if (wantsAutoAisle) resolvedAisle = null;
      if (wantsAutoCadence) resolvedFrequencyDays = 30;

      try {
        const autoResult = await meteredAutoCompletePantryItem({
          itemName: nameOrId.trim(),
          useSubscription,
          event,
        });

        if (wantsAutoAisle && autoResult.aisle) {
          resolvedAisle = autoResult.aisle;
        }
        if (wantsAutoCadence && autoResult.frequencyDays) {
          resolvedFrequencyDays = autoResult.frequencyDays;
        }
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          throw err;
        }
      }
    }
  }

  const result = await db.pantryRepository.addToShoppingList(nameOrId, {
    quantity: Number(quantity) || 1,
    aisle: resolvedAisle,
    frequencyDays: resolvedFrequencyDays,
    unit,
  });

  return {
    success: true,
    data: result.item,
    createdInPantry: result.createdInPantry,
    message: result.createdInPantry
      ? `Added "${result.item.name}" to shopping list and created it in pantry!`
      : `Added "${result.item.name}" to shopping list.`,
  };
});
