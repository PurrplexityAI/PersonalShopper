export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const deleted = await db.pantryRepository.delete(id);
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: "Item not found" });
  }
  return { success: true, message: "Item deleted from pantry" };
});
