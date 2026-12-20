import { addItemToShoppingList } from "~~/server/utils/pantryService";

export default defineHouseholdApiHandler(async (event, { db, useSubscription }) => {
  const body = await readBody(event);
  const { nameOrId, quantity, aisle, frequencyDays, unit, autoAisle, autoCadence } = body;
  if (!nameOrId || typeof nameOrId !== "string") {
    throw createError({ statusCode: 400, statusMessage: "nameOrId is required" });
  }

  const result = await addItemToShoppingList({
    pantryRepository: db.pantryRepository,
    nameOrId,
    quantity: Number(quantity) || 1,
    aisle,
    frequencyDays: Number(frequencyDays) || 7,
    unit,
    autoAisle: autoAisle === true,
    autoCadence: autoCadence === true,
    checkAnomaly: false,
    useSubscription,
    event,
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
