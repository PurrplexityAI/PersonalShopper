export default defineHouseholdApiHandler(async (event, { db }) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "ID is required" });
  }
  const body = await readBody(event);
  const quantity = Number(body.quantity);
  if (!quantity || quantity < 1) {
    throw createError({ statusCode: 400, statusMessage: "Valid quantity is required" });
  }
  const updated = await db.pantryRepository.updateShoppingQuantity(id, quantity);
  return { success: true, data: updated };
});
