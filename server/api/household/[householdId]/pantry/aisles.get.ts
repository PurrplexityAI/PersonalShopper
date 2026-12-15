export default defineHouseholdApiHandler(async (_event, { db }) => {
  const aisles = await db.pantryRepository.getAisles();
  return { success: true, data: aisles };
});
