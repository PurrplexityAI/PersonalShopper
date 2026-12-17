import { createError, readMultipartFormData } from "h3";
import { defineHouseholdApiHandler } from "~~/server/utils/apiHandler";
import { meteredAiScan } from "~~/server/utils/aiScan";

const ALLOWED_IMAGE_MIME_PREFIX = "image/";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB safety ceiling

export default defineHouseholdApiHandler(async (event, { db, useSubscription }) => {
  const formData = await readMultipartFormData(event);
  const imagePart = formData?.find((part) => part.name === "image") ?? formData?.[0];

  if (!imagePart || !imagePart.data || imagePart.data.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: "image file is required",
    });
  }

  if (imagePart.data.length > MAX_IMAGE_BYTES) {
    throw createError({
      statusCode: 413,
      statusMessage: "Image file is too large",
    });
  }

  const mimeType =
    typeof imagePart.type === "string" && imagePart.type.startsWith(ALLOWED_IMAGE_MIME_PREFIX)
      ? imagePart.type
      : "image/jpeg";

  const existingItems = await db.pantryRepository.getAll();

  const data = await meteredAiScan({
    imageBuffer: imagePart.data,
    mimeType,
    existingItems,
    useSubscription,
    event,
  });

  return {
    success: true,
    data,
  };
});
