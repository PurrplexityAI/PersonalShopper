export default defineHouseholdApiHandler(async (event, { db }) => {
  const body = await readBody(event);
  const { nameOrId, quantity, category, frequencyDays, unit } = body;
  if (!nameOrId || typeof nameOrId !== "string") {
    throw createError({ statusCode: 400, statusMessage: "nameOrId is required" });
  }

  const result = await db.pantryRepository.addToShoppingList(nameOrId, {
    quantity: Number(quantity) || 1,
    category,
    frequencyDays: Number(frequencyDays) || 7,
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
