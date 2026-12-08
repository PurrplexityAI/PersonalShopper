export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const updated = await db.pantryRepository.deleteFromShoppingList(id);
  return {
    success: true,
    data: updated,
    message: `Removed "${updated.name}" from shopping list without marking as purchased.`,
  };
});
