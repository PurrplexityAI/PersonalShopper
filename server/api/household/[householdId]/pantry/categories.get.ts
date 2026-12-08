export default defineHouseholdApiHandler(async (_event, { db }) => {
  const categories = await db.pantryRepository.getCategories();
  return { success: true, data: categories };
});
