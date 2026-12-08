export default defineHouseholdApiHandler(async (event, { db }) => {
  const body = await readBody<{ itemIds?: string[] }>(event);
  const itemIds = body?.itemIds || [];
  if (itemIds.length > 0) {
    await db.pantryRepository.markSuggested(itemIds);
  }
  return { success: true };
});
