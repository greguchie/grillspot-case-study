// Excerpt from GrillSpot (private repo). Trimmed for this case study.

// Shrinks a photo in the browser before upload, so restaurants can pick a
// 6 MB phone photo and we only send a small JPEG (storage limit is 2 MB,
// and customers on slow connections download it later). No library: the
// browser's own <canvas> does the resizing.

const MAX_BYTES = 2 * 1024 * 1024;

export class ImageError extends Error {}

/**
 * Resizes so the longest side is at most `maxSide` pixels and re-encodes as
 * JPEG, lowering quality (then size) until it's under 2 MB. Phone photos
 * taken sideways are rotated correctly (imageOrientation: "from-image").
 */
export async function compressImage(file: File, maxSide: number): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new ImageError("Please choose a photo.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // e.g. iPhone HEIC photos in Chrome.
    throw new ImageError("Couldn't read this photo. Try a JPG or PNG.");
  }

  try {
    let side = maxSide;
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const width = Math.round(bitmap.width * scale);
      const height = Math.round(bitmap.height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new ImageError("Your browser can't resize photos.");
      // White background so transparent PNGs don't turn black as JPEG.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const quality of [0.82, 0.7, 0.55]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (blob && blob.size <= MAX_BYTES) return blob;
      }
      side = Math.round(side * 0.75); // still too big: shrink and retry
    }
    throw new ImageError("This photo is too large. Try a smaller one.");
  } finally {
    bitmap.close();
  }
}
