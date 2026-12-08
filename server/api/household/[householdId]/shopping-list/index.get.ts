export default defineHouseholdApiHandler(async (_event, { db }) => {
  const list = await db.pantryRepository.getShoppingList();
  return { success: true, data: list };
});
