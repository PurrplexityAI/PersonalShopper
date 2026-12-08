export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const current = await db.pantryRepository.getById(id);
  if (!current) {
    throw createError({ statusCode: 404, statusMessage: "Item not found" });
  }
  const updated = await db.pantryRepository.update(id, { inStock: !current.inStock });
  return { success: true, data: updated };
});
