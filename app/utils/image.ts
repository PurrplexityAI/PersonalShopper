/**
 * Resizes an image File on the client using an offscreen canvas so mobile camera
 * photos are bounded in resolution and file size before upload.
 */
export async function resizeImageToBlob(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<Blob> {
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to decode image"));
      image.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (!naturalWidth || !naturalHeight) {
      return file;
    }

    const longestEdge = Math.max(naturalWidth, naturalHeight);
    const scale = longestEdge > maxDimension ? maxDimension / longestEdge : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), "image/jpeg", quality);
    });

    return blob ?? file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
