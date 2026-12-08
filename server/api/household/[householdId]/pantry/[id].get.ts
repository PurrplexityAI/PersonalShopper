export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const item = await db.pantryRepository.getById(id);
  if (!item) {
    throw createError({ statusCode: 404, statusMessage: "Item not found" });
  }
  return { success: true, data: item };
});
