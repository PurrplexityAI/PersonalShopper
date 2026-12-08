export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const updated = await db.pantryRepository.checkOffShoppingItem(id);
  return {
    success: true,
    data: updated,
    message: `Marked "${updated.name}" as purchased! In stock and cadence timer reset.`,
  };
});
