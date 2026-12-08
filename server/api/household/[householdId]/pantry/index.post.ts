export default defineHouseholdApiHandler(async (event, { db }) => {
  const body = await readBody(event);
  const newItem = await db.pantryRepository.create(body);
  setResponseStatus(event, 201);
  return { success: true, data: newItem };
});
