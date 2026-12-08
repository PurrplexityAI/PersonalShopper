export default defineHouseholdApiHandler(async (event, { db }) => {
  const body = await readBody(event);
  const { itemIds } = body;
  if (!Array.isArray(itemIds)) {
    throw createError({ statusCode: 400, statusMessage: "itemIds array is required" });
  }
  const updated = await db.pantryRepository.addBulkToShoppingList(itemIds);
  return {
    success: true,
    data: updated,
    message: `Added ${updated.length} items to shopping list`,
  };
});
