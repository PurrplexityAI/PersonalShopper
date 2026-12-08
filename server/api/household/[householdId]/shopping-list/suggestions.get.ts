export default defineHouseholdApiHandler(async (_event, { db }) => {
  const suggestions = await db.pantryRepository.getSuggestions();
  return { success: true, data: suggestions };
});
